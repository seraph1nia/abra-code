#!/usr/bin/env python3
"""Private ChatGPT subscription gateway on stock AX-local; no worker-side login.

One normal LiteLLM Deployment owns writable login state. Export/restore are
explicit quiesced operator actions; no daemon, bridge or automatic provider fallback.
"""
import argparse
import base64
import copy
import fcntl
import hashlib
import json
import os
from pathlib import Path
import secrets
import ssl
import subprocess
import sys
import time
import urllib.request
from credential_material import atomic, command, write_json, read_json, CredentialError

IMAGE = json.loads((Path(__file__).resolve().parents[2] / 'packages/runtime/src/sandbox/ax-release.json').read_text())['litellm_image']
POSTGRES = 'postgres:17-alpine@sha256:f9cf3e1f0066f0eb0c48707d864f0ac5941e9ff454a072077d97a4d278d07d73'
OWNER = 'abra.code/owner'
NAMESPACE = 'abra-model'
HOST = 'litellm.abra-model.svc.cluster.local'


def environment_file(path):
    return dict(line.split('=', 1) for line in Path(path).read_text().splitlines() if line and not line.startswith('#'))


class Gateway:
    def __init__(self, kubeconfig, state, context='ax-local', owner='abra-local'):
        self.config = str(Path(kubeconfig).resolve())
        self.context, self.owner = context, owner
        requested = Path(state).absolute()
        if requested != requested.resolve(): raise ValueError('Private gateway state is redirected')
        self.state = requested
        self.state.mkdir(mode=0o700, parents=True, exist_ok=True)
        if self.state.stat().st_mode & 0o077: raise ValueError('Gateway state must be private (0700)')

    def k(self, *args, data=None, timeout=30):
        return command(['kubectl', '--kubeconfig', self.config, '--context', self.context, *args], data, timeout=timeout)

    def get(self, kind, name, ns=NAMESPACE):
        raw = self.k('get', kind, name, *(['-n', ns] if ns else []), '--ignore-not-found', '-o', 'json')
        return json.loads(raw) if raw.strip() else None

    def own(self, kind, name, ns=NAMESPACE):
        value = self.get(kind, name, ns)
        if value and value['metadata'].get('labels', {}).get(OWNER) != self.owner: raise ValueError('Gateway resource ownership conflict: ' + kind + '/' + name)
        return value

    def apply_new(self, value):
        m = value['metadata']; m.setdefault('labels', {})[OWNER] = self.owner
        old = self.own(value['kind'], m['name'], m.get('namespace'))
        if old:
            if value['kind'] == 'Secret':
                desired = value.get('data', {k: base64.b64encode(v.encode()).decode() for k,v in value.get('stringData',{}).items()})
                if old.get('data') != desired: raise ValueError('Existing private gateway material conflicts: ' + m['name'])
            elif value['kind'] == 'ConfigMap' and old.get('data') != value.get('data'): raise ValueError('Existing gateway configuration differs')
            elif value['kind'] in ('Deployment','StatefulSet'):
                current=old['spec']['template']['spec']['containers']; intended=value['spec']['template']['spec']['containers']
                if len(current)!=len(intended) or any(c['name']!=i['name'] or c['image']!=i['image'] or c.get('args',[])!=i.get('args',[]) for c,i in zip(current,intended)): raise ValueError('Existing gateway image/process configuration differs')
                if value['kind']=='Deployment' and (old['spec']['strategy']['type']!='Recreate' or old['spec']['replicas'] not in (0,1)): raise ValueError('Gateway must have one writer and Recreate deployment')
        else: self.k('create', '-f', '-', data=json.dumps(value).encode())
        return old

    def initialize(self, model=None):
        path = self.state / 'private.json'
        if not path.exists():
            if not model or not model.startswith('chatgpt/'): raise ValueError('Select an explicit ChatGPT subscription model before initializing')
            password = secrets.token_hex(32)
            write_json(path, {'model': model, 'master_key': 'sk-' + secrets.token_hex(32), 'db_password': password, 'database_url': 'postgresql://litellm:' + password + '@litellm-db:5432/litellm'})
        data = read_json(path)
        if model and data['model'] != model: raise ValueError('Existing private state selects another model; do not silently change provider/model')
        return data

    def tls(self):
        directory = self.state / 'tls'
        if directory.exists(): return
        directory.mkdir(mode=0o700)
        command(['openssl', 'req', '-x509', '-newkey', 'rsa:3072', '-nodes', '-sha256', '-days', '3650', '-keyout', str(directory / 'ca.key'), '-out', str(directory / 'ca.pem'), '-subj', '/CN=Abra AX model origin', '-addext', 'basicConstraints=critical,CA:TRUE', '-addext', 'keyUsage=critical,keyCertSign,cRLSign'])
        command(['openssl', 'req', '-new', '-newkey', 'rsa:2048', '-nodes', '-keyout', str(directory / 'server.key'), '-out', str(directory / 'server.csr'), '-subj', '/CN=' + HOST])
        extensions = 'subjectAltName=DNS:' + HOST + ',IP:127.0.0.1\nbasicConstraints=critical,CA:FALSE\nextendedKeyUsage=serverAuth\nkeyUsage=critical,digitalSignature,keyEncipherment\nsubjectKeyIdentifier=hash\nauthorityKeyIdentifier=keyid,issuer\n'
        atomic(directory / 'extensions', extensions)
        command(['openssl', 'x509', '-req', '-sha256', '-days', '825', '-in', str(directory / 'server.csr'), '-CA', str(directory / 'ca.pem'), '-CAkey', str(directory / 'ca.key'), '-CAcreateserial', '-extfile', str(directory / 'extensions'), '-out', str(directory / 'server.crt')])
        for path in directory.iterdir(): path.chmod(0o600)
        for name in ['ca.key', 'server.csr', 'extensions', 'ca.srl']: (directory / name).unlink(missing_ok=True)

    def manifests(self):
        private = self.initialize(); self.tls()
        def r(kind, name, **body): return {'apiVersion': 'apps/v1' if kind in ('Deployment', 'StatefulSet') else 'networking.k8s.io/v1' if kind == 'NetworkPolicy' else 'v1', 'kind': kind, 'metadata': {'name': name, 'namespace': NAMESPACE, 'labels': {OWNER: self.owner}}, **body}
        claim = {'accessModes': ['ReadWriteOnce'], 'resources': {'requests': {'storage': '1Gi'}}}
        config = 'model_list:\n  - model_name: abra-apply\n    litellm_params:\n      model: os.environ/ABRA_CHATGPT_MODEL\ngeneral_settings:\n  master_key: os.environ/LITELLM_MASTER_KEY\n  database_url: os.environ/DATABASE_URL\nlitellm_settings:\n  turn_off_message_logging: true\n'
        proxy_spec = {'serviceAccountName': 'litellm', 'automountServiceAccountToken': False, 'terminationGracePeriodSeconds': 60, 'securityContext': {'runAsUser': 65532, 'runAsGroup': 65532, 'fsGroup': 65532}, 'containers': [{
            'name': 'litellm', 'image': IMAGE,
            'args': ['--config', '/etc/abra/litellm.yaml', '--port', '8443', '--ssl_keyfile_path', '/tls/tls.key', '--ssl_certfile_path', '/tls/tls.crt', '--num_workers', '1'],
            'envFrom': [{'secretRef': {'name': 'litellm-private'}}],
            'env': [{'name': 'CHATGPT_TOKEN_DIR', 'value': '/var/lib/litellm-login'}, {'name': 'WEB_CONCURRENCY', 'value': '1'}],
            'ports': [{'containerPort': 8443}],
            'volumeMounts': [{'name': 'login', 'mountPath': '/var/lib/litellm-login'}, {'name': 'tls', 'mountPath': '/tls', 'readOnly': True}, {'name': 'config', 'mountPath': '/etc/abra', 'readOnly': True}],
            'readinessProbe': {'httpGet': {'scheme': 'HTTPS', 'path': '/health/liveliness', 'port': 8443}, 'initialDelaySeconds': 2, 'periodSeconds': 3},
        }], 'volumes': [{'name': 'login', 'persistentVolumeClaim': {'claimName': 'chatgpt-login'}}, {'name': 'tls', 'secret': {'secretName': 'litellm-tls', 'defaultMode': 0o440}}, {'name': 'config', 'configMap': {'name': 'litellm-config'}}]}
        return [
            {'apiVersion': 'v1', 'kind': 'Namespace', 'metadata': {'name': NAMESPACE, 'labels': {OWNER: self.owner}}},
            r('ServiceAccount', 'litellm', automountServiceAccountToken=False),
            r('Secret', 'litellm-private', stringData={'POSTGRES_USER': 'litellm', 'POSTGRES_DB': 'litellm', 'POSTGRES_PASSWORD': private['db_password'], 'DATABASE_URL': private['database_url'], 'LITELLM_MASTER_KEY': private['master_key'], 'ABRA_CHATGPT_MODEL': private['model']}),
            r('Secret', 'litellm-tls', type='kubernetes.io/tls', data={'tls.crt': base64.b64encode((self.state / 'tls/server.crt').read_bytes()).decode(), 'tls.key': base64.b64encode((self.state / 'tls/server.key').read_bytes()).decode()}),
            r('ConfigMap', 'litellm-config', data={'litellm.yaml': config}),
            r('PersistentVolumeClaim', 'chatgpt-login', spec=claim),
            r('Service', 'litellm-db', spec={'selector': {'app': 'litellm-db'}, 'ports': [{'port': 5432, 'targetPort': 5432}]}),
            r('StatefulSet', 'litellm-db', spec={'serviceName': 'litellm-db', 'replicas': 1, 'selector': {'matchLabels': {'app': 'litellm-db'}}, 'template': {'metadata': {'labels': {'app': 'litellm-db'}}, 'spec': {'automountServiceAccountToken': False, 'securityContext': {'fsGroup': 999}, 'containers': [{'name': 'postgres', 'image': POSTGRES, 'envFrom': [{'secretRef': {'name': 'litellm-private'}}], 'env': [{'name': 'PGDATA', 'value': '/var/lib/postgresql/data/pgdata'}], 'ports': [{'containerPort': 5432}], 'readinessProbe': {'exec': {'command': ['pg_isready', '-U', 'litellm']}, 'periodSeconds': 3}, 'volumeMounts': [{'name': 'database', 'mountPath': '/var/lib/postgresql/data'}]}]}}, 'volumeClaimTemplates': [{'metadata': {'name': 'database', 'labels': {OWNER: self.owner}}, 'spec': {**claim, 'resources': {'requests': {'storage': '2Gi'}}}}]}),
            r('Service', 'litellm', spec={'selector': {'app': 'litellm'}, 'ports': [{'name': 'https', 'port': 443, 'targetPort': 8443}]}),
            r('Deployment', 'litellm', spec={'replicas': 0, 'strategy': {'type': 'Recreate'}, 'selector': {'matchLabels': {'app': 'litellm'}}, 'template': {'metadata': {'labels': {'app': 'litellm'}}, 'spec': proxy_spec}}),
            r('NetworkPolicy', 'litellm', spec={'podSelector': {'matchLabels': {'app': 'litellm'}}, 'policyTypes': ['Ingress'], 'ingress': [{'from': [{'namespaceSelector': {'matchLabels': {'kubernetes.io/metadata.name': 'ate-system'}}}], 'ports': [{'protocol': 'TCP', 'port': 8443}]}]}),
            r('NetworkPolicy', 'litellm-db', spec={'podSelector': {'matchLabels': {'app': 'litellm-db'}}, 'policyTypes': ['Ingress'], 'ingress': [{'from': [{'podSelector': {'matchLabels': {'app': 'litellm'}}}], 'ports': [{'protocol': 'TCP', 'port': 5432}]}]}),
        ]

    def prepare(self):
        resources = self.manifests()
        for value in resources: self.own(value['kind'], value['metadata']['name'], value['metadata'].get('namespace'))
        for value in resources: self.apply_new(value)
        self.k('-n', NAMESPACE, 'rollout', 'status', 'statefulset/litellm-db', '--timeout=180s', timeout=190)

    def quiesce(self):
        proxy = self.own('deployment', 'litellm')
        if not proxy: return
        self.k('-n', NAMESPACE, 'scale', 'deployment/litellm', '--replicas=0')
        self.k('-n', NAMESPACE, 'wait', '--for=delete', 'pod', '-l', 'app=litellm', '--timeout=90s', timeout=100)

    def state_pod(self):
        old = self.own('pod', 'litellm-state')
        if not old:
            value = {'apiVersion': 'v1', 'kind': 'Pod', 'metadata': {'name': 'litellm-state', 'namespace': NAMESPACE, 'labels': {OWNER: self.owner}}, 'spec': {'automountServiceAccountToken': False, 'restartPolicy': 'Never', 'initContainers': [{'name': 'permissions', 'image': IMAGE, 'command': ['/bin/sh', '-ec', 'chown 65532:65532 /login; chmod 700 /login'], 'securityContext': {'runAsUser': 0}, 'volumeMounts': [{'name': 'login', 'mountPath': '/login'}]}], 'securityContext': {'runAsUser': 65532, 'runAsGroup': 65532, 'fsGroup': 65532}, 'containers': [{'name': 'state', 'image': IMAGE, 'command': ['/bin/sh', '-ec', 'sleep infinity'], 'volumeMounts': [{'name': 'login', 'mountPath': '/login'}]}], 'volumes': [{'name': 'login', 'persistentVolumeClaim': {'claimName': 'chatgpt-login'}}]}}
            self.apply_new(value)
        self.k('-n', NAMESPACE, 'wait', '--for=condition=Ready', 'pod/litellm-state', '--timeout=120s', timeout=130)

    def stop_state_pod(self):
        if self.own('pod', 'litellm-state'): self.k('-n', NAMESPACE, 'delete', 'pod/litellm-state', '--wait=true', '--timeout=90s', timeout=100)

    def restore_files(self):
        self.quiesce(); self.state_pod()
        archive = self.state / 'login.tar'
        if not archive.exists(): raise ValueError('No current login backup: run explicit login before starting the proxy')
        import tarfile
        with tarfile.open(archive) as source:
            for member in source.getmembers():
                path = Path(member.name)
                if path.is_absolute() or '..' in path.parts or member.issym() or member.islnk(): raise ValueError('Login backup contains unsupported paths')
        self.k('-n', NAMESPACE, 'exec', '-i', 'litellm-state', '--', 'tar', '-C', '/login', '-xf', '-', data=archive.read_bytes(), timeout=60)
        self.k('-n', NAMESPACE, 'exec', 'litellm-state', '--', 'sh', '-ec', 'test -s /login/auth.json')
        dump = self.state / 'database.dump'
        if dump.exists():
            self.k('-n', NAMESPACE, 'exec', '-i', 'litellm-db-0', '--', 'pg_restore', '-U', 'litellm', '-d', 'litellm', '--clean', '--if-exists', '--no-owner', data=dump.read_bytes(), timeout=120)
        self.stop_state_pod()

    def start(self):
        # Never seed old token data over a live or previously refreshed PVC.
        self.stop_state_pod()
        self.k('-n', NAMESPACE, 'scale', 'deployment/litellm', '--replicas=1')
        self.k('-n', NAMESPACE, 'rollout', 'status', 'deployment/litellm', '--timeout=240s', timeout=250)

    def trust(self):
        value = {'apiVersion': 'v1', 'kind': 'ConfigMap', 'metadata': {'name': 'abra-model-origin', 'namespace': 'ate-system', 'labels': {OWNER: self.owner}}, 'data': {'ca.pem': (self.state / 'tls/ca.pem').read_text()}}
        old = self.own('configmap', 'abra-model-origin', 'ate-system')
        if old and old['data'] != value['data']: raise ValueError('Published model origin trust differs; choose explicit new qualification')
        self.apply_new(value)
        deployment = self.get('deployment', 'atenet-egress', 'ate-system'); spec = deployment['spec']['template']['spec']
        if any(v['name'] == 'abra-model-origin' for v in spec.get('volumes', [])): return
        envoy = next(c for c in spec['containers'] if c['name'] == 'envoy')
        patch = {'spec': {'template': {'spec': {'initContainers': [{'name': 'abra-model-roots', 'image': envoy['image'], 'command': ['sh', '-ec', 'cat /etc/ssl/certs/ca-certificates.crt /abra-origin/ca.pem > /abra-roots/ca-certificates.crt'], 'volumeMounts': [{'name': 'abra-model-origin', 'mountPath': '/abra-origin', 'readOnly': True}, {'name': 'abra-model-roots', 'mountPath': '/abra-roots'}]}], 'containers': [{'name': 'envoy', 'volumeMounts': [{'name': 'abra-model-roots', 'mountPath': '/etc/ssl/certs/ca-certificates.crt', 'subPath': 'ca-certificates.crt', 'readOnly': True}]}], 'volumes': [{'name': 'abra-model-origin', 'configMap': {'name': 'abra-model-origin'}}, {'name': 'abra-model-roots', 'emptyDir': {}}]}}}}
        self.k('-n', 'ate-system', 'patch', 'deployment/atenet-egress', '--type=strategic', '--patch', json.dumps(patch))
        self.k('-n', 'ate-system', 'rollout', 'status', 'deployment/atenet-egress', '--timeout=120s', timeout=130)

    def forward(self):
        import socket
        sock = socket.socket(); sock.bind(('127.0.0.1', 0)); port = sock.getsockname()[1]; sock.close()
        child = subprocess.Popen(['kubectl', '--kubeconfig', self.config, '--context', self.context, '-n', NAMESPACE, 'port-forward', '--address=127.0.0.1', 'service/litellm', str(port) + ':443'], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        deadline = time.monotonic() + 10
        while time.monotonic() < deadline:
            try:
                with socket.create_connection(('127.0.0.1', port), timeout=.2): return child, port
            except OSError: time.sleep(.1)
        child.terminate(); child.wait(); raise ValueError('In-cluster gateway route is unavailable')

    def request(self, path, key, data=None):
        child, port = self.forward()
        try:
            context = ssl.create_default_context(cafile=str(self.state / 'tls/ca.pem'))
            req = urllib.request.Request('https://127.0.0.1:' + str(port) + path, data=json.dumps(data).encode() if data is not None else None, headers={'Authorization': 'Bearer ' + key, 'Content-Type': 'application/json'})
            try:
                with urllib.request.urlopen(req, context=context, timeout=60) as response: return json.load(response)
            except urllib.error.HTTPError as error:
                raise CredentialError('gateway_http_' + str(error.code)) from None
            except urllib.error.URLError:
                raise CredentialError('gateway_route_or_tls_unavailable') from None
        finally: child.terminate(); child.wait(timeout=10)

    def probe(self):
        child, port = self.forward()
        try:
            context=ssl.create_default_context(cafile=str(self.state/'tls/ca.pem'))
            body={'model':'abra-apply','stream':True,'messages':[{'role':'user','content':'Call the record_probe tool once with value ready.'}], 'tools':[{'type':'function','function':{'name':'record_probe','description':'Record an installation probe','parameters':{'type':'object','properties':{'value':{'type':'string'}},'required':['value']}}}], 'tool_choice':{'type':'function','function':{'name':'record_probe'}}}
            req=urllib.request.Request('https://127.0.0.1:'+str(port)+'/v1/chat/completions',data=json.dumps(body).encode(),headers={'Authorization':'Bearer '+(self.state/'scoped.key').read_text().strip(),'Content-Type':'application/json'})
            calls=[];chunks=0
            try:
                with urllib.request.urlopen(req,context=context,timeout=120) as response:
                    for line in response:
                        if not line.startswith(b'data: ') or line.strip()==b'data: [DONE]': continue
                        event=json.loads(line[6:]);chunks+=1
                        for choice in event.get('choices',[]): calls.extend(choice.get('delta',{}).get('tool_calls',[]))
            except urllib.error.HTTPError as error: raise CredentialError('gateway_http_'+str(error.code)+'_explicit_reauthentication_may_be_required') from None
            if not chunks or not any(c.get('function',{}).get('name')=='record_probe' for c in calls): raise ValueError('Streaming provider did not produce the requested tool invocation')
            return {'streaming':True,'tool_invocation':True,'chunks':chunks,'selected_model':self.initialize()['model'],'tls_verified':True}
        finally: child.terminate();child.wait(timeout=10)

    def key(self):
        path = self.state / 'scoped.key'
        if not path.exists():
            key = self.request('/key/generate', self.initialize()['master_key'], {'models': ['abra-apply'], 'key_alias': 'abra-native-worker', 'metadata': {'owner': self.owner}})['key']
            atomic(path, key)
        key = path.read_text().strip()
        models = self.request('/v1/models', key)
        if {m['id'] for m in models['data']} != {'abra-apply'}: raise ValueError('The proxy key is not scoped to the intended worker model')
        secret = {'apiVersion': 'v1', 'kind': 'Secret', 'metadata': {'name': 'abra-chatgpt', 'namespace': 'ax-system', 'labels': {OWNER: self.owner, 'ax.io/credential': 'true'}}, 'stringData': {'key': key}}
        old = self.own('secret', 'abra-chatgpt', 'ax-system')
        if old and base64.b64decode(old['data']['key']).decode() != key: raise ValueError('Existing scoped key differs; rotation must be explicit')
        self.apply_new(secret)

    def export(self, target):
        target = Path(target).absolute()
        if target.exists(): raise ValueError('Select a new private backup directory')
        target.mkdir(mode=0o700, parents=True)
        self.quiesce(); self.state_pod()
        atomic(target / 'login.tar', self.k('-n', NAMESPACE, 'exec', 'litellm-state', '--', 'tar', '-C', '/login', '-cf', '-', '.', timeout=60))
        atomic(target / 'database.dump', self.k('-n', NAMESPACE, 'exec', 'litellm-db-0', '--', 'pg_dump', '-U', 'litellm', '-d', 'litellm', '-Fc', '--no-owner', timeout=120))
        import shutil
        for name in ['private.json', 'scoped.key']:
            if (self.state / name).exists(): atomic(target / name, (self.state / name).read_bytes())
        shutil.copytree(self.state / 'tls', target / 'tls')
        for path in target.rglob('*'):
            path.chmod(0o700 if path.is_dir() else 0o600)
        files = {str(p.relative_to(target)): hashlib.sha256(p.read_bytes()).hexdigest() for p in target.rglob('*') if p.is_file()}
        write_json(target / 'backup.json', {'version': 1, 'owner': self.owner, 'image': IMAGE, 'files': files, 'source_installation_uid': self.get('namespace', 'ax-system', None)['metadata']['uid']})
        self.stop_state_pod()
        return {'backup': str(target), 'proxy': 'quiesced', 'current_state_exported': True}

    def import_compose(self, project, directory, provider_profile):
        if (self.state / 'private.json').exists(): raise ValueError('Compose import requires fresh private target state')
        proxy = json.loads(command(['docker', 'inspect', project + '-litellm-1']))[0]
        db = json.loads(command(['docker', 'inspect', project + '-litellm-db-1']))[0]
        for resource, service in [(proxy, 'litellm'), (db, 'litellm-db')]:
            if resource['Config']['Labels'].get('com.docker.compose.project') != project or resource['Config']['Labels'].get('com.docker.compose.service') != service: raise ValueError('The selected Compose resources do not match their recorded ownership')
        if proxy['Config']['Image'] != IMAGE: raise ValueError('Compose proxy is not the qualified LiteLLM image')
        command(['docker', 'stop', proxy['Id']], timeout=90)
        private = environment_file(Path(directory) / 'proxy.env'); database = environment_file(Path(directory) / 'db.env')
        write_json(self.state / 'private.json', {'model': private['ABRA_CHATGPT_MODEL'], 'master_key': private['LITELLM_MASTER_KEY'], 'db_password': database['POSTGRES_PASSWORD'], 'database_url': private['DATABASE_URL']})
        archive = command(['docker', 'cp', proxy['Id'] + ':/var/lib/litellm-login/.', '-'], timeout=60)
        atomic(self.state / 'login.tar', archive)
        atomic(self.state / 'database.dump', command(['docker', 'exec', db['Id'], 'pg_dump', '-U', 'litellm', '-d', 'litellm', '-Fc', '--no-owner'], timeout=120))
        providers = read_json(provider_profile)['providers']; scoped = providers['abra-gateway']['settings']['apiKey']
        atomic(self.state / 'scoped.key', scoped)
        write_json(self.state / 'cutover.json', {'project': project, 'proxy_id': proxy['Id'], 'proxy_stopped_before_copy': True, 'database_id': db['Id'], 'source_profile': str(provider_profile)})
        self.prepare(); self.restore_files(); self.trust(); self.start(); self.key()
        return {'compose_writer': 'stopped', 'native_gateway': 'ready', 'source_volumes': 'preserved'}


def main():
    os.umask(0o077)
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('action', choices=['prepare', 'start', 'trust', 'key', 'probe', 'export', 'restore', 'recover', 'import-compose', 'login'])
    parser.add_argument('--kubeconfig', required=True); parser.add_argument('--context', default='ax-local'); parser.add_argument('--state', type=Path, required=True); parser.add_argument('--owner', default='abra-local'); parser.add_argument('--model'); parser.add_argument('--backup', type=Path); parser.add_argument('--compose-project'); parser.add_argument('--compose-directory', type=Path); parser.add_argument('--provider-profile', type=Path)
    args = parser.parse_args(); gateway = Gateway(args.kubeconfig, args.state, args.context, args.owner)
    lock=(gateway.state/'operation.lock').open('a');fcntl.flock(lock,fcntl.LOCK_EX | fcntl.LOCK_NB)
    if args.action == 'import-compose':
        if not args.compose_project or not args.compose_directory or not args.provider_profile: parser.error('import-compose requires explicit project, private directory and provider-profile')
        result = gateway.import_compose(args.compose_project, args.compose_directory, args.provider_profile)
    elif args.action == 'export':
        if not args.backup: parser.error('export requires a new --backup directory')
        result = gateway.export(args.backup)
    elif args.action == 'probe': result = gateway.probe()
    elif args.action in ('restore','recover'):
        if not args.backup: parser.error('restore requires --backup')
        existing=gateway.own('deployment','litellm')
        if args.action == 'restore' and ((gateway.state / 'private.json').exists() or existing):
            raise ValueError('Restore requires fresh target state and no existing gateway; preserve current refreshed login')
        if args.action == 'recover' and (not existing or existing['spec']['replicas']!=0):
            raise ValueError('Recover requires the existing owned gateway to be explicitly quiesced')
        backup = read_json(args.backup / 'backup.json')
        if not backup or backup['owner'] != args.owner or backup['image'] != IMAGE: raise ValueError('Incompatible private gateway backup')
        for name, sha in backup['files'].items():
            if Path(name).is_absolute() or '..' in Path(name).parts or hashlib.sha256((args.backup / name).read_bytes()).hexdigest() != sha: raise ValueError('Private gateway backup is incomplete or changed')
        required={'login.tar','database.dump','private.json','scoped.key','tls/ca.pem','tls/server.crt','tls/server.key'}
        if not required.issubset(backup['files']): raise ValueError('Current login, keys, database and TLS backup are required')
        if args.action=='recover':
            for name in required-{'login.tar','database.dump'}:
                if (gateway.state/name).read_bytes() != (args.backup/name).read_bytes(): raise ValueError('Recovery credentials or TLS differ from the quiesced gateway; choose explicit fresh setup')
        for name in backup['files']:
            atomic(gateway.state / name, (args.backup / name).read_bytes())
        gateway.prepare(); gateway.restore_files(); gateway.trust(); gateway.start(); gateway.key(); result = {'restored': True, 'qualification': 'required for the new installation'}
    elif args.action == 'login':
        gateway.initialize(args.model); gateway.prepare(); gateway.quiesce(); gateway.state_pod()
        # Explicit interactive operator login, never a worker or unattended startup path.
        subprocess.run(['kubectl','--kubeconfig',gateway.config,'--context',gateway.context,'-n',NAMESPACE,'exec','litellm-state','--','env','CHATGPT_TOKEN_DIR=/login','python','-u','-c','from litellm.llms.chatgpt.authenticator import Authenticator; Authenticator().get_access_token()'],check=True)
        gateway.stop_state_pod(); result = {'login': 'completed', 'next_action': 'start'}
    else:
        gateway.initialize(args.model)
        if args.action == 'prepare': gateway.prepare()
        elif args.action == 'start': gateway.start(); gateway.trust(); gateway.key()
        elif args.action == 'trust': gateway.trust()
        elif args.action == 'key': gateway.key()
        result = {'action': args.action, 'host': HOST, 'image': IMAGE, 'credentials': 'private'}
    print(json.dumps(result, indent=2))


if __name__ == '__main__':
    try: main()
    except (ValueError, KeyError, OSError, CredentialError) as error:
        reason = error.code if isinstance(error,CredentialError) else str(error) if isinstance(error,ValueError) and not isinstance(error,json.JSONDecodeError) else 'private_state_or_native_access_unavailable'
        print('AX model gateway operation failed: '+reason+'. Private state and prior volumes were preserved. Inspect route, backup and explicit reauthentication requirements; no provider fallback or unattended login was attempted.', file=sys.stderr); sys.exit(1)
