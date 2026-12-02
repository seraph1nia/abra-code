#!/usr/bin/env python3
"""Enroll Abra application resources in an existing stock AX-local installation.

Platform start/stop/delete and all bundled platform versions remain owned by AX.
"""
import argparse
import copy
import fcntl
import hashlib
import json
import os
from pathlib import Path
import re
import socket
import subprocess
import sys
import time
from credential_material import atomic, write_json, command, CredentialError

REPO = Path(__file__).resolve().parents[2]
RELEASE = json.loads((REPO / 'packages/runtime/src/sandbox/ax-release.json').read_text())
OWNER = 'abra.code/owner'
SUBJECT = {'kind': 'ServiceAccount', 'name': 'controller', 'namespace': 'abra-client'}
PRINCIPAL = 'system:serviceaccount:abra-client:controller'


def digest(value):
    return hashlib.sha256(json.dumps(value, sort_keys=True, separators=(',', ':'), ensure_ascii=False).encode()).hexdigest()


def yaml_documents(value):
    script = "import{parseAllDocuments}from'yaml';let s='';for await(const c of process.stdin)s+=c;console.log(JSON.stringify(parseAllDocuments(s).map(d=>d.toJSON())))"
    return json.loads(command(['pnpm', 'exec', 'node', '--input-type=module', '-e', script], value.encode()))


def operative(value):
    body = {k: v for k, v in value.items() if k not in ('metadata', 'status', 'kind', 'apiVersion')}
    if value.get('kind') == 'Namespace':
        body['labels'] = value['metadata'].get('labels', {})
        body['platform_version'] = value['metadata'].get('annotations', {}).get('ax.io/substrate-version')
    return body


class Enrollment:
    def __init__(self, plan):
        self.p = plan
        if plan.get('release') != RELEASE or not re.fullmatch(r'[a-z0-9-]{3,48}', plan.get('owner', '')):
            raise ValueError('Use the qualified native release and a stable application owner')
        if plan.get('atespace', 'default') != 'default':
            raise ValueError('Native enrollment currently uses the default atespace and preserves its standard grants')
        self.stage = 'native release validation'
        self.owner = plan['owner']
        self.context = plan.get('context', 'ax-local')
        self.cluster = plan.get('cluster', 'ax-local')
        self.cli = plan.get('ax_cli', str(Path.home() / '.ax/bin/ax'))
        self.ate_cli = plan.get('ate_cli', str(Path.home() / '.ax/bin/kubectl-ate'))
        self.forward = None
        self.endpoint = None
        self.receipt = None
        self.namespace = None
        self.ports = plan.get('ports', {'ax_port': 18446, 'api_port': 18443, 'router_port': 18444})
        ports = [self.ports.get('ax_port'), self.ports.get('api_port', 18443), self.ports.get('router_port', 18444)]
        if any(type(p) is not int or p < 1 or p > 65535 for p in self.ports.values()) or len(set(ports)) != 3 or self.ports.get('preview_port') in (80, 4096, 8099):
            raise ValueError('Invalid native/controller/preview ports')
        if not re.search(r'@sha256:[0-9a-f]{64}$', plan['profile']['containers'][0]['image']):
            raise ValueError('The approved worker image must have an immutable digest')
        if plan['profile'].get('snapshotConfig', {}).get('preferredFidelity') != 'SNAPSHOT_FIDELITY_MEMORY':
            raise ValueError('Abra requires a memory profile; native ROOTFS is insufficient')
        for provider in plan['providers'].values():
            from urllib.parse import urlparse
            settings = provider['settings']; url = urlparse(settings['baseURL'])
            if settings.get('apiKey') != 'ax-placeholder' or url.scheme != 'https' or not url.hostname or url.username or url.password or url.query or url.fragment:
                raise ValueError('Providers require public HTTPS origins and placeholder credentials')

    def k(self, *args, data=None):
        try:
            return command(['kubectl', '--kubeconfig', self.p['admin_kubeconfig'], '--context', self.context, *([] if any(a in ('wait','rollout') for a in args) else ['--request-timeout=10s']), *args], data, timeout=150 if any(a in ('wait','rollout') for a in args) else 15)
        except CredentialError:
            raise ValueError('Native Kubernetes operation unavailable: ' + ' '.join(args[:2])) from None

    def get(self, kind, name, namespace=None):
        raw = self.k('get', kind, name, *(['-n', namespace] if namespace else []), '--ignore-not-found', '-o', 'json')
        return json.loads(raw) if raw.strip() else None

    def ax(self, *args):
        return command(['env', 'KUBECONFIG=' + self.p['admin_kubeconfig'], self.cli, '--context', self.context, '-a', 'default', *args], timeout=180)

    def ate(self, *args):
        if not self.forward:
            sock = socket.socket(); sock.bind(('127.0.0.1', 0)); port = sock.getsockname()[1]; sock.close()
            self.endpoint = '127.0.0.1:' + str(port)
            self.forward = subprocess.Popen(['kubectl', '--kubeconfig', self.p['admin_kubeconfig'], '--context', self.context, '-n', 'ate-system', 'port-forward', '--address=127.0.0.1', 'service/api', str(port) + ':443'], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
            deadline = time.monotonic() + 10
            while time.monotonic() < deadline:
                try:
                    with socket.create_connection(('127.0.0.1', port), timeout=.2): break
                except OSError: time.sleep(.1)
            else: raise ValueError('The native API observation forward is unavailable')
        return command([self.ate_cli, '--kubeconfig', self.p['admin_kubeconfig'], '--endpoint', self.endpoint, *map(str, args)])

    def close(self):
        if self.forward:
            self.forward.terminate()
            try: self.forward.wait(timeout=10)
            except subprocess.TimeoutExpired: self.forward.kill(); self.forward.wait()

    def declarations(self):
        entries = [
            ('principal', 'serviceaccount', 'controller', 'abra-client'),
            ('trust-role', 'clusterrole', 'abra-read-trust', None),
            ('trust-binding', 'clusterrolebinding', 'abra-read-trust', None),
            ('controller-namespace', 'namespace', 'abra-client', None),
            ('controller-role', 'role', 'controller-route', 'abra-client'),
            ('controller-binding', 'rolebinding', 'controller-route', 'abra-client'),
            ('inventory-role', 'role', 'abra-worker-inventory', 'ate-workers'),
            ('inventory-binding', 'rolebinding', 'abra-worker-inventory', 'ate-workers'),
            ('renewal-role', 'role', 'abra-ax-renewal', 'abra-client'),
            ('renewal-binding', 'rolebinding', 'abra-ax-renewal', 'abra-client'),
            ('ax-role', 'role', 'abra-ax-client', 'ax-system'),
            ('ax-binding', 'rolebinding', 'abra-ax-client', 'ax-system'),
            ('namespace-role', 'clusterrole', 'abra-ax-installation', None),
            ('namespace-binding', 'clusterrolebinding', 'abra-ax-installation', None),
            ('observation-role', 'clusterrole', 'abra-ax-observations', None),
            ('observation-binding', 'clusterrolebinding', 'abra-ax-observations', None),
            ('isolation', 'networkpolicy', 'ax-server', 'ax-system'),
            ('credential-policy', 'configmap', 'k8s-credential-provider-namespace-policy', 'ate-system'),
            ('credential-provider', 'deployment', 'k8s-credential-provider', 'ate-system'),
            ('native-ingress', 'deployment', 'atenet-router', 'ate-system'),
            ('release-server', 'deployment', 'ax-server', 'ax-system'),
            ('release-api', 'deployment', 'ate-api-server', 'ate-system'),
            ('release-platform', 'namespace', 'ate-system', None),
            ('native-pool', 'workerpool', 'ax-workers', 'ate-workers'),
            ('trust', 'deployment', 'atenet-egress', 'ate-system'),
            ('viewer', 'access-policy', 'default', None),
            ('profile', 'actor-template', self.p['profile']['metadata']['name'], None),
        ]
        if self.p.get('model_access') == 'subscription':
            entries += [('model-service','service','litellm','abra-model'),('model-image','deployment','litellm','abra-model'),('model-network','networkpolicy','litellm','abra-model'),('model-persistence','persistentvolumeclaim','chatgpt-login','abra-model')]
        for i, name in enumerate(self.p.get('trust_configmaps', [])): entries.append(('trust-' + str(i), 'configmap', name, 'ate-system'))
        return [{'key': key, 'kind': kind, 'name': name, **({'namespace': ns} if ns else {})} for key, kind, name, ns in entries]

    def resources(self):
        base = yaml_documents((REPO / 'scripts/sandbox/client.yaml').read_text())
        def role(kind, name, ns=None, **body):
            return {'apiVersion': 'rbac.authorization.k8s.io/v1', 'kind': kind, 'metadata': {'name': name, **({'namespace': ns} if ns else {})}, **body}
        ax = role('Role', 'abra-ax-client', 'ax-system', rules=[{'apiGroups': [''], 'resources': ['pods', 'services'], 'verbs': ['get', 'list']}, {'apiGroups': [''], 'resources': ['pods/portforward'], 'verbs': ['get', 'create']}])
        ns = role('ClusterRole', 'abra-ax-installation', rules=[{'apiGroups': [''], 'resources': ['namespaces'], 'resourceNames': ['ax-system'], 'verbs': ['get']}])
        renewal = role('Role', 'abra-ax-renewal', 'abra-client', rules=[{'apiGroups': [''], 'resources': ['serviceaccounts/token'], 'resourceNames': ['controller'], 'verbs': ['create']}, {'apiGroups': [''], 'resources': ['pods/exec'], 'resourceNames': ['controller-tunnel'], 'verbs': ['create']}])
        groups = {'service': ('','services'), 'persistentvolumeclaim': ('','persistentvolumeclaims'), 'serviceaccount': ('', 'serviceaccounts'), 'namespace': ('', 'namespaces'), 'role': ('rbac.authorization.k8s.io', 'roles'), 'rolebinding': ('rbac.authorization.k8s.io', 'rolebindings'), 'clusterrole': ('rbac.authorization.k8s.io', 'clusterroles'), 'clusterrolebinding': ('rbac.authorization.k8s.io', 'clusterrolebindings'), 'networkpolicy': ('networking.k8s.io', 'networkpolicies'), 'configmap': ('', 'configmaps'), 'deployment': ('apps', 'deployments'), 'workerpool': ('ate.dev', 'workerpools')}
        declarations = self.declarations()
        fixed = {'configmap': {'abra-model-origin'}, 'service': {'litellm'}, 'persistentvolumeclaim': {'chatgpt-login'}, 'deployment': {'litellm'}, 'networkpolicy': {'litellm'}}
        names = {kind: {d['name'] for d in declarations if d['kind'] == kind} | fixed.get(kind, set()) for kind in groups}
        rules = [{'apiGroups': [group], 'resources': [plural], 'resourceNames': sorted(names[kind]), 'verbs': ['get']} for kind, (group, plural) in groups.items() if names[kind]]
        # Capacity observation is read-only and uses the native pool namespace.
        inventory = role('Role', 'abra-worker-inventory', 'ate-workers', rules=[{'apiGroups': [''], 'resources': ['pods'], 'verbs': ['get','list']}])
        observations = role('ClusterRole', 'abra-ax-observations', rules=rules)
        roles = [ax, ns, renewal, observations, inventory]
        bindings = [role('RoleBinding' if r['kind'] == 'Role' else 'ClusterRoleBinding', r['metadata']['name'], r['metadata'].get('namespace'), roleRef={'apiGroup': 'rbac.authorization.k8s.io', 'kind': r['kind'], 'name': r['metadata']['name']}, subjects=[SUBJECT]) for r in roles]
        for value in [*base, *roles, *bindings]: value['metadata'].setdefault('labels', {})[OWNER] = self.owner
        return [*base, *roles, *bindings]

    def validate_native(self):
        if ('ax version ' + RELEASE['ax_tag']) not in command([self.cli, 'version']).decode(): raise ValueError('Incompatible AX executable')
        ns = self.get('namespace', 'ax-system'); platform = self.get('namespace', 'ate-system')
        if not ns or not platform or platform['metadata'].get('annotations', {}).get('ax.io/substrate-version') != RELEASE['substrate_tag']:
            raise ValueError('Start the supported stock AX-local installation explicitly; its bundled platform is unavailable or incompatible')
        server = self.get('deployment', 'ax-server', 'ax-system')
        expected = RELEASE['ax_server_image'].split('@')[1]
        if not server or not any(c['image'].endswith('@' + expected) for c in server['spec']['template']['spec']['containers']): raise ValueError('The AX server does not match the qualified release image')
        api = self.get('deployment','ate-api-server','ate-system')
        if not api or not any(c['image'].endswith('@'+RELEASE['api_server_image'].split('@')[1]) for c in api['spec']['template']['spec']['containers']): raise ValueError('The native API image differs from the AX-bundled platform')
        policy = self.get('configmap', 'k8s-credential-provider-namespace-policy', 'ate-system')
        parsed = yaml_documents(policy['data']['namespace-policy.yaml'])[0] if policy else {}
        default = next((p for p in parsed.get('policies', []) if p['atespace'] == 'default'), None)
        if not default or not {'default', 'ax-system'}.issubset(default['allowedNamespaces']) or default.get('secretSelector', {}).get('matchLabels', {}).get('ax.io/credential') != 'true':
            raise ValueError('Native default labeled-credential grants are missing; inspect native reconciliation before enrollment')
        pool = self.get('workerpool', 'ax-workers', 'ate-workers')
        if not pool or pool['spec']['workerImage'] != RELEASE['worker_image']: raise ValueError('The native worker pool does not match the bundled platform')
        local = json.loads(command(['env','KUBECONFIG='+self.p['admin_kubeconfig'],self.cli,'local','status','--name',self.cluster,'-o','json']))
        if local['state']!='Running' or local['kubeContext']!=self.context or local['host']['runtime'] not in ('docker','podman') or len(local['nodes'])!=1:
            raise ValueError('The selected context does not identify a running native local installation')
        node=local['nodes'][0]; runtime=local['host']['runtime']
        node_id=command([runtime,'inspect',node,'--format','{{.Id}}']).decode().strip()
        self.local={'version':1,'installation_uid':ns['metadata']['uid'],'cluster':self.cluster,'context':self.context,'runtime':runtime,'node':node,'node_id':node_id,'ax_tag':RELEASE['ax_tag'],'substrate_tag':RELEASE['substrate_tag'],'studio_tag':RELEASE['studio_tag']}
        self.namespace = ns
        return ns['metadata']['uid']

    def shared(self, value):
        kind = value['kind'].lower(); name = value['metadata']['name']
        rows = self.ax('get', kind + 's').decode().splitlines()[1:]
        if not any(row.split() and row.split()[0] == name for row in rows): return None
        return yaml_documents(self.ax('get', kind, name).decode())[0]

    def marker(self):
        value = self.get('configmap', 'abra-enrollment', 'abra-client')
        if value and value['metadata'].get('labels', {}).get(OWNER) != self.owner: raise ValueError('Application enrollment marker belongs to another owner')
        return json.loads(value['data']['state']) if value else {'owner': self.owner, 'installation_uid': self.namespace['metadata']['uid'], 'resources': {}}

    def save_marker(self, receipt):
        old = self.get('configmap', 'abra-enrollment', 'abra-client')
        value = {'apiVersion': 'v1', 'kind': 'ConfigMap', 'metadata': {'name': 'abra-enrollment', 'namespace': 'abra-client', 'labels': {OWNER: self.owner}}, 'data': {'state': json.dumps(receipt, sort_keys=True)}}
        if old: value['metadata'].update(uid=old['metadata']['uid'], resourceVersion=old['metadata']['resourceVersion'])
        self.k('replace' if old else 'create', '-f', '-', data=json.dumps(value).encode())

    def enroll(self, state):
        state = Path(state).absolute()
        if state != state.resolve(): raise ValueError('Private state directory is redirected')
        installation = self.validate_native()
        existing = state / 'client/ax-enrollment.json'
        if existing.exists() and json.loads(existing.read_text())['installation_uid'] != installation: raise ValueError('Use fresh state for a recreated installation; old custody cannot be rebound')
        receipt = self.marker()
        if receipt['installation_uid'] != installation: raise ValueError('Application marker belongs to another installation')
        self.stage = 'application resource preflight'
        desired = self.resources(); missing = []
        for value in desired:
            m = value['metadata']; key = value['kind'] + '/' + m.get('namespace', '') + '/' + m['name']
            old = self.get(value['kind'], m['name'], m.get('namespace'))
            if old:
                captured = receipt['resources'].get(key)
                if old['metadata'].get('labels', {}).get(OWNER) != self.owner or not captured or captured['uid'] != old['metadata']['uid'] or captured['desired'] != digest(operative(value)) or captured['actual'] != digest(operative(old)):
                    raise ValueError('Application resource identity/definition conflict: ' + key)
            else: missing.append((key, value))
        shared = [self.p['workspace'], self.p['gateway'], *([self.p['verification_gateway']] if self.p.get('verification_gateway') else [])]
        shared_missing = []
        for value in shared:
            old = self.shared(value)
            if old and (old['metadata'].get('labels', {}).get(OWNER) != self.owner or old['spec'] != value['spec']): raise ValueError('Versioned AX definition conflicts: ' + value['metadata']['name'])
            if not old: shared_missing.append(value)
        profiles=json.loads(self.ate('get','actor-templates','-a','default','-o','json'))
        profile=next((v for v in profiles.get('actorTemplates',[]) if v['metadata']['name']==self.p['profile']['metadata']['name']),None)
        captured_profile = receipt.get('profiles', {}).get(self.p['profile']['metadata']['name'])
        if profile and (not captured_profile or captured_profile['uid'] != profile['metadata']['uid'] or captured_profile['recipe'] != digest(self.p['profile']) or captured_profile['actual'] != digest(operative(profile))): raise ValueError('Shared memory profile conflicts; preserve its original identity')
        self.stage = 'application resource publication'
        # Available conflicts have been checked before any application write.
        for key, value in missing:
            self.k('create', '-f', '-', data=json.dumps(value).encode())
            m=value['metadata']; observed=self.get(value['kind'], m['name'], m.get('namespace'))
            receipt['resources'][key]={'uid':observed['metadata']['uid'],'desired':digest(operative(value)),'actual':digest(operative(observed))}
            if self.get('namespace', 'abra-client'): self.save_marker(receipt)
        self.k('-n', 'abra-client', 'wait', '--for=condition=Ready', 'pod/controller-tunnel', '--timeout=120s')
        self.stage = 'native controller grant'
        self.grant_native_access()
        self.stage = 'memory Workspace publication'
        if not profile:
            path=state.parent / ('profile-'+self.owner+'.json'); write_json(path,self.p['profile']);self.ate('create','actor-template','-f',path)
            profile=json.loads(self.ate('get','actor-template',self.p['profile']['metadata']['name'],'-a','default','-o','json'))
            receipt.setdefault('profiles', {})[self.p['profile']['metadata']['name']] = {'uid': profile['metadata']['uid'], 'recipe': digest(self.p['profile']), 'actual': digest(operative(profile))};self.save_marker(receipt)
        for value in shared_missing:
            value=copy.deepcopy(value);value['metadata'].setdefault('labels',{})[OWNER]=self.owner
            path=state.parent/(value['kind']+'-'+value['metadata']['name']+'.json');write_json(path,value);self.ax('apply','-f',str(path))
        self.stage = 'private routine enrollment'
        self.write_routine(state, installation)
        environment={'mode':'ax','state_directory':str(state),'installation_uid':installation,'atespace':'default','workspace':self.p['workspace']['metadata']['name'],'gateway':self.p['gateway']['metadata']['name'],'access_boundary':'isolated-installation',**self.ports}
        if self.p.get('verification_gateway'): environment['verification_gateway']=self.p['verification_gateway']['metadata']['name']
        write_json(state/'coding-execution.json',environment);write_json(state/'providers.json',self.p['providers'])
        return environment

    def grant_native_access(self):
        # Append only Abra's ingress principal, retaining native AX/Studio access.
        deployment=self.get('deployment','atenet-router','ate-system');containers=deployment['spec']['template']['spec']['containers'];index=next(i for i,c in enumerate(containers) if c['name']=='atenet-router');args=containers[index]['args'];flag='--ingress-allowed-spiffe-ids='
        position=next(i for i,arg in enumerate(args) if arg.startswith(flag));members=args[position][len(flag):].split(',');identity='spiffe://cluster.local/ns/abra-client/sa/controller'
        if identity not in members:
            self.k('-n','ate-system','patch','deployment/atenet-router','--type=json','--patch',json.dumps([{'op':'test','path':'/metadata/resourceVersion','value':deployment['metadata']['resourceVersion']},{'op':'replace','path':f'/spec/template/spec/containers/{index}/args/{position}','value':flag+','.join([*members,identity])}]))
            self.k('-n','ate-system','rollout','status','deployment/atenet-router','--timeout=120s')
        spaces=json.loads(self.ate('get','atespaces','-o','json'))
        if not any(s['metadata']['name']=='default' for s in spaces.get('atespaces',[])): self.ate('create','atespace','default')
        # Absence is established by its parent; do not infer denied reads as absence.
        policy_raw=self.ate('get','access-policy','-a','default','-o','json')
        policy=json.loads(policy_raw) if policy_raw.strip() else None
        bindings=policy.get('bindings',[]) if policy else []
        member='user:'+PRINCIPAL
        if any(member in b['members'] and b['role']!='viewer' for b in bindings): raise ValueError('The routine principal already has a conflicting native grant')
        if not any(member in b['members'] for b in bindings):
            value=copy.deepcopy(policy) if policy else {'metadata':{'name':'default'},'bindings':[]};value['bindings']=[*bindings,{'role':'viewer','members':[member]}]
            path=Path(self.p['admin_kubeconfig']).parent/'abra-viewer.json';write_json(path,value);self.ate('update' if policy else 'create','access-policy','-a','default','-f',path)
        isolation=self.get('networkpolicy','ax-server','ax-system')
        target={'podSelector':{'matchLabels':{'app.kubernetes.io/name':'ax-server'}},'policyTypes':['Ingress'],'ingress':[]}
        current={**isolation['spec'],'ingress':isolation['spec'].get('ingress',[])}
        if current!=target:
            # Native's known default is the only policy eligible for explicit tightening.
            upstream={'podSelector':{'matchLabels':{'app.kubernetes.io/name':'ax-server'}},'policyTypes':['Ingress'],'ingress':[{'from':[{'namespaceSelector':{},'podSelector':{'matchExpressions':[{'key':'ate.dev/worker-pool','operator':'DoesNotExist'},{'key':'app','operator':'NotIn','values':['atenet-egress']}]}}]}]}
            if current!=upstream: raise ValueError('Native AX API isolation differs; inspect it explicitly')
            self.k('-n','ax-system','patch','networkpolicy/ax-server','--type=json','--patch',json.dumps([{'op':'test','path':'/metadata/resourceVersion','value':isolation['metadata']['resourceVersion']},{'op':'replace','path':'/spec','value':target}]))

    def write_routine(self,state,installation):
        state.mkdir(mode=0o700,parents=True,exist_ok=True)
        if state.stat().st_mode & 0o077: raise ValueError('Routine state must be private (0700)')
        for name in ['client','bin']:
            path=state/name
            if path.is_symlink() or (path.exists() and path.stat().st_mode & 0o077): raise ValueError('Routine material directories must be private and not redirected')
        account=self.get('serviceaccount','controller','abra-client')
        enrolled={'version':1,'ax_revision':RELEASE['ax_revision'],'substrate_revision':RELEASE['substrate_revision'],'installation_uid':installation,'atespace':'default','principal':PRINCIPAL,'declarations':self.declarations()}
        raw=json.loads(self.k('config','view','--minify','--raw','-o','json'))['clusters'][0]['cluster']
        for leaf,args in [('kube.token',['-n','abra-client','create','token','controller','--duration=8h']),('api.token',['-n','abra-client','create','token','controller','--duration=8h','--audience=api.ate-system.svc']),('client.pem',['-n','abra-client','exec','controller-tunnel','--','cat','/identity/client.pem']),('ca.pem',['-n','abra-client','exec','controller-tunnel','--','cat','/identity/ca.pem'])]: atomic(state/'client'/leaf,self.k(*args))
        config={'apiVersion':'v1','kind':'Config','current-context':'abra','clusters':[{'name':'abra','cluster':{'server':raw['server'],'certificate-authority-data':raw['certificate-authority-data']}}],'contexts':[{'name':'abra','context':{'cluster':'abra','user':'controller','namespace':'abra-client'}}],'users':[{'name':'controller','user':{'tokenFile':str(state/'client/kube.token')}}]}
        write_json(state/'client/kubeconfig',config);write_json(state/'client/ax-enrollment.json',enrolled);write_json(state/'client/local-installation.json',self.local)
        for source,target in [('credential_material.py','credential_material.py'),('ax_credentials.py','abra-credentials')]:
            atomic(state/'bin'/target,(REPO/'scripts/sandbox'/source).read_bytes());(state/'bin'/target).chmod(0o700)
        atomic(state/'bin/kubectl-ate',Path(self.ate_cli).read_bytes());(state/'bin/kubectl-ate').chmod(0o700)
        write_json(state/'client/credential-enrollment.json',{'schema_version':1,'cluster_uid':installation,'route_pod':'controller-tunnel','principal':PRINCIPAL,'principal_uid':account['metadata']['uid'],'kube_audience':json.loads(__import__('base64').urlsafe_b64decode((state/'client/kube.token').read_bytes().strip().split(b'.')[1]+b'=='))['aud'][0],'router_identity':'spiffe://cluster.local/ns/abra-client/sa/controller'})
        command([str(state/'bin/abra-credentials'),'refresh',str(state)],timeout=60)


def main():
    os.umask(0o077)
    parser=argparse.ArgumentParser(description=__doc__);parser.add_argument('plan',type=Path);parser.add_argument('--state',type=Path,required=True);args=parser.parse_args()
    plan=json.loads(args.plan.read_text())
    with args.plan.with_suffix('.lock').open('a') as lock:
        fcntl.flock(lock,fcntl.LOCK_EX);owner=Enrollment(plan)
        try: print(json.dumps(owner.enroll(args.state),indent=2))
        except CredentialError as error: raise ValueError(owner.stage + ': native operation unavailable (' + error.code + ')') from None
        except KeyError as error: raise ValueError(owner.stage + ': missing required field ' + str(error)[:80]) from None
        finally: owner.close()


if __name__=='__main__':
    try: main()
    except (ValueError,KeyError,OSError,CredentialError) as error:
        message=str(error) if isinstance(error,ValueError) and not isinstance(error,json.JSONDecodeError) else 'Invalid private inputs or native access unavailable; inspect enrollment and run stock AX setup explicitly'
        print('AX enrollment refused: '+message,file=sys.stderr);sys.exit(1)
