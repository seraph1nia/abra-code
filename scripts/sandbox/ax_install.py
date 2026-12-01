"""Pinned AX installation into the acceptance runner's exclusively owned cluster."""
import json
from pathlib import Path
import re
import hashlib

REVISION = "f4fe6429d4c07442cfefda27ce0d1d9f9aed5868"


def install(run, worker_image):
    repo = Path(__file__).resolve().parents[2]
    source = run.root / "ax-source"
    run.command("ax-source", ["git", "clone", "--quiet", "--depth=1", "--branch", "v0.4.0-rc.2", "https://github.com/google/ax.git", source])
    revision = run.command("ax-revision", ["git", "rev-parse", "HEAD"], cwd=source).strip()
    if revision != REVISION:
        raise RuntimeError("AX checkout differs from the accepted source revision")
    build = source / "bin/linux_amd64"
    build.mkdir(parents=True)
    build_env = {**run.env, "GOWORK": "off", "CGO_ENABLED": "0", "GOOS": "linux", "GOARCH": "amd64"}
    for binary in ["ax", "ax-server", "ax-runner"]:
        target = run.state / "bin/ax" if binary == "ax" else build / binary
        run.command("build-" + binary, ["go", "build", "-trimpath", "-o", target, "./cmd/" + binary], cwd=source, env=build_env)
    registry = worker_image.split("/", 1)[0]
    references = {}
    for component in ["ax-server", "ax-runner"]:
        tag = f"{registry}/{component}:{run.cluster}"
        run.extra_tags.append(tag)
        dockerfile = "Dockerfile.server" if component == "ax-server" else "Dockerfile.runner"
        run.command("image-" + component, ["docker", "build", "-t", tag, "-f", source / dockerfile, source], timeout=1200)
        pushed = run.command("push-" + component, ["docker", "push", tag])
        match = re.search(r"digest: (sha256:[a-f0-9]{64})", pushed)
        if not match:
            raise RuntimeError("AX image push omitted its immutable digest")
        references[component] = tag + "@" + match[1]
    worker_tag = f"{registry}/abra-worker:{run.cluster}-ax"
    run.extra_tags.append(worker_tag)
    run.command("ax-worker-image", ["docker", "build", "--build-arg", "AX_RUNNER_IMAGE=" + references["ax-runner"], "--build-arg", "ABRA_WORKER_IMAGE=" + worker_image, "-t", worker_tag, "-f", repo / "scripts/sandbox/ax/worker.Dockerfile", repo], timeout=1200)
    pushed = run.command("ax-worker-push", ["docker", "push", worker_tag])
    match = re.search(r"digest: (sha256:[a-f0-9]{64})", pushed)
    if not match:
        raise RuntimeError("AX worker push omitted its immutable digest")
    worker_digest = match[1]
    # containerd reloads hosts.toml on pulls. Configure only this disposable node.
    address = run.command("registry-service", run.kubectl("-n", "ate-system", "get", "service/kind-registry", "-o", "jsonpath={.spec.clusterIP}")).strip()
    hosts = run.root / "registry-hosts.toml"
    hosts.write_text(f'server = "http://{registry}"\n[host."http://{address}:5000"]\n  capabilities = ["pull", "resolve"]\n')
    target = "/var/lib/rancher/k3s/agent/etc/containerd/certs.d/" + registry
    node = "k3d-" + run.cluster + "-server-0"
    run.command("registry-hosts-directory", ["docker", "exec", node, "mkdir", "-p", target])
    run.command("registry-hosts", ["docker", "cp", hosts, node + ":" + target + "/hosts.toml"])
    cli = run.state / "bin/ax"
    run.command("install-ax", [cli, "install", "--context", "k3d-" + run.cluster, "--server-image", references["ax-server"]], timeout=600)
    port = run.forward("ax-api-forward", "ax-system", "service/ax-server", 8080)
    namespace_uid = run.command("ax-installation-uid", run.kubectl("get", "namespace", "ax-system", "-o", "jsonpath={.metadata.uid}")).strip()
    # Host clients use authenticated Kubernetes forwards. No pod receives AX API access.
    resources = [
        {"apiVersion": "rbac.authorization.k8s.io/v1", "kind": "Role", "metadata": {"name": "abra-ax-client", "namespace": "ax-system"}, "rules": [
            {"apiGroups": [""], "resources": ["pods", "services"], "verbs": ["get", "list"]},
            {"apiGroups": [""], "resources": ["pods/portforward"], "verbs": ["get", "create"]},
        ]},
        {"apiVersion": "rbac.authorization.k8s.io/v1", "kind": "RoleBinding", "metadata": {"name": "abra-ax-client", "namespace": "ax-system"}, "roleRef": {"apiGroup": "rbac.authorization.k8s.io", "kind": "Role", "name": "abra-ax-client"}, "subjects": [{"kind": "ServiceAccount", "name": "controller", "namespace": "abra-client"}]},
        {"apiVersion": "rbac.authorization.k8s.io/v1", "kind": "ClusterRole", "metadata": {"name": "abra-ax-installation"}, "rules": [{"apiGroups": [""], "resources": ["namespaces"], "resourceNames": ["ax-system"], "verbs": ["get"]}]},
        {"apiVersion": "rbac.authorization.k8s.io/v1", "kind": "ClusterRoleBinding", "metadata": {"name": "abra-ax-installation"}, "roleRef": {"apiGroup": "rbac.authorization.k8s.io", "kind": "ClusterRole", "name": "abra-ax-installation"}, "subjects": [{"kind": "ServiceAccount", "name": "controller", "namespace": "abra-client"}]},
        {"apiVersion": "networking.k8s.io/v1", "kind": "NetworkPolicy", "metadata": {"name": "ax-server", "namespace": "ax-system"}, "spec": {"podSelector": {"matchLabels": {"app.kubernetes.io/name": "ax-server"}}, "policyTypes": ["Ingress"], "ingress": []}},
    ]
    path = run.state / "admin/ax-client.json"
    path.write_text(json.dumps({"apiVersion": "v1", "kind": "List", "items": resources}))
    run.command("ax-routine-access", run.kubectl("apply", "-f", path))
    template = "worker-" + worker_digest[7:55]
    profile = {
        "metadata": {"name": template, "atespace": "abra-lightweight"},
        "resources": {"limits": {"cpuMillicores": "2000", "memoryBytes": "1610612736"}},
        "workerSelector": {"matchLabels": {"workload": "abra-lightweight"}},
        "containers": [{"name": "guest", "image": "localhost/abra-worker@" + worker_digest, "command": ["/usr/local/bin/ax-runner"], "securityContext": {"capabilities": {"add": ["SETUID", "SETGID", "CHOWN"]}}, "wakeupProbe": {"httpGet": {"path": "/readyz", "port": 80}, "timeoutSeconds": 30}, "volumeMounts": [{"name": "workspace", "mountPath": "/workspace"}, {"name": "egress-trust-bundle", "mountPath": "/run/ate/egress-trust-bundle"}]}],
        "volumes": [{"name": "workspace", "durableDir": {}}, {"name": "egress-trust-bundle", "systemInfo": {"dataSources": [{"trustBundle": {"names": ["egress-mitm.ate.dev", "system-roots.ate.dev"], "path": "trust-bundle.pem"}}]}}],
        "snapshotConfig": {"preferredFidelity": "SNAPSHOT_FIDELITY_MEMORY", "goldenSnapshotConfig": {"mode": "GOLDEN_SNAPSHOT_MODE_DISABLED"}},
    }
    path = run.state / "admin/ax-worker-template.json"
    path.write_text(json.dumps(profile))
    ate = [run.state / "bin/kubectl-ate", "--kubeconfig", run.state / "admin/kubeconfig", "--endpoint", "127.0.0.1:" + run.env["ABRA_API_PORT"]]
    run.command("ax-worker-template", [*ate, "create", "actor-template", "-f", path])
    raw_receipt = run.command("ax-worker-template-receipt", [*ate, "get", "actor-template", template, "-a", "abra-lightweight", "-o", "json"])
    # The administrator CLI prepends its shared-identity warning to merged output.
    receipt = json.loads(raw_receipt[raw_receipt.index("{"):])
    provider = json.loads((run.state / "client/provider.json").read_text())
    # Install actual keys in the standard platform provider, never Task metadata.
    public = json.loads(json.dumps(provider["providers"]))
    egress = []
    for index, (name, declaration) in enumerate(public.items()):
        from urllib.parse import urlparse
        settings = declaration["settings"]
        origin = urlparse(settings["baseURL"])
        if origin.scheme != "https" or not origin.hostname or origin.username or origin.password or origin.port not in (None, 443):
            raise RuntimeError("AX injection requires an explicit HTTPS provider origin on port 443")
        actual = settings.pop("apiKey")
        secret_name = "abra-model-" + str(index)
        secret_path = run.state / ("admin/" + secret_name + ".json")
        secret_path.write_text(json.dumps({"apiVersion": "v1", "kind": "Secret", "metadata": {"name": secret_name, "namespace": "abra-client"}, "stringData": {"key": actual}}))
        # command logs contain the file path, never its secret contents.
        run.command("ax-model-secret-" + str(index), run.kubectl("apply", "-f", secret_path))
        settings["apiKey"] = "ax-placeholder"
        egress.append({"https": {"hostnames": [origin.hostname], "effects": {"replaceHeaders": [{"header": "Authorization", "prefix": "Bearer ", "credentialUri": "ate-secret://k8s.io/default/abra-client/" + secret_name + "/key"}]}}})
    policy = {"apiVersion": "v1", "kind": "ConfigMap", "metadata": {"name": "k8s-credential-provider-namespace-policy", "namespace": "ate-system"}, "data": {"namespace-policy.yaml": "policies:\n- atespace: abra-lightweight\n  allowedNamespaces:\n  - abra-client\n"}}
    path = run.state / "admin/credential-policy.json"
    path.write_text(json.dumps(policy))
    run.command("ax-provider-policy", run.kubectl("apply", "-f", path))
    run.command("ax-provider-restart", run.kubectl("-n", "ate-system", "rollout", "restart", "deployment/k8s-credential-provider"))
    run.command("ax-provider-ready", run.kubectl("-n", "ate-system", "rollout", "status", "deployment/k8s-credential-provider", "--timeout=120s"))
    if provider.get("tls_ca_pem"):
        ca = {"apiVersion": "v1", "kind": "ConfigMap", "metadata": {"name": "abra-model-origin", "namespace": "ate-system"}, "data": {"ca.pem": provider["tls_ca_pem"]}}
        path = run.state / "admin/model-origin.json"
        path.write_text(json.dumps(ca))
        run.command("ax-origin-ca", run.kubectl("apply", "-f", path))
        deployment = json.loads(run.command("ax-egress-image", run.kubectl("-n", "ate-system", "get", "deployment/atenet-egress", "-o", "json")))
        image = next(c["image"] for c in deployment["spec"]["template"]["spec"]["containers"] if c["name"] == "envoy")
        patch = {"spec": {"template": {"spec": {
            "initContainers": [{"name": "abra-model-roots", "image": image, "command": ["sh", "-ec", "cat /etc/ssl/certs/ca-certificates.crt /origin/ca.pem > /roots/ca-certificates.crt"], "volumeMounts": [{"name": "abra-model-origin", "mountPath": "/origin", "readOnly": True}, {"name": "abra-model-roots", "mountPath": "/roots"}]}],
            "containers": [{"name": "envoy", "volumeMounts": [{"name": "abra-model-roots", "mountPath": "/etc/ssl/certs/ca-certificates.crt", "subPath": "ca-certificates.crt", "readOnly": True}]}],
            "volumes": [{"name": "abra-model-origin", "configMap": {"name": "abra-model-origin"}}, {"name": "abra-model-roots", "emptyDir": {}}]
        }}}}
        run.command("ax-origin-trust", run.kubectl("-n", "ate-system", "patch", "deployment/atenet-egress", "--type=strategic", "--patch", json.dumps(patch)))
        run.command("ax-egress-ready", run.kubectl("-n", "ate-system", "rollout", "status", "deployment/atenet-egress", "--timeout=120s"))
    declarations = [
        {"apiVersion": "ax.io/v1alpha1", "kind": "Gateway", "metadata": {"name": "abra-model-v1", "atespace": "abra-lightweight"}, "spec": {"egress": egress}},
        {"apiVersion": "ax.io/v1alpha1", "kind": "Workspace", "metadata": {"name": "abra-workspace-v1", "atespace": "abra-lightweight"}, "spec": {"profile": {"ateTemplate": {"name": template, "atespace": "abra-lightweight"}}, "setup": {"commands": ["git init -q", "date +%s%N > /opt/abra-workspace-prepared"]}}},
    ]
    for resource in declarations:
        path = run.state / ("admin/" + resource["kind"].lower() + ".json")
        path.write_text(json.dumps(resource))
        run.command("ax-" + resource["kind"].lower(), [cli, "--server", f"127.0.0.1:{port}", "-a", "abra-lightweight", "apply", "-f", path], timeout=360)
    import subprocess
    def decode_yaml(value):
        return json.loads(subprocess.check_output(["pnpm", "exec", "node", "--input-type=module", "-e", "import {parse} from 'yaml'; let s=''; for await (const c of process.stdin) s+=c; console.log(JSON.stringify(parse(s)))"], input=value, text=True, cwd=repo))
    workspace = decode_yaml(run.command("ax-workspace-receipt", [cli, "--server", f"127.0.0.1:{port}", "-a", "abra-lightweight", "get", "workspace", "abra-workspace-v1"]))
    # This receipt authorizes only this runner's disposable qualification fixtures.
    qualification = {"version": 2, "ax_revision": REVISION, "installation_uid": namespace_uid, "atespace": "abra-lightweight", "workspace_uid": workspace["metadata"]["uid"], "workspace_hash": hashlib.sha256(json.dumps(workspace["spec"], sort_keys=True, separators=(",", ":"), ensure_ascii=False).encode()).hexdigest(), "profile_uid": receipt["metadata"]["uid"], "profile": "memory", "providers": public, "workloads": {"writer": True, "commands": True}, "scope": "disposable-acceptance"}
    versions = run.state / "ax/native"
    versions.mkdir(parents=True, exist_ok=True)
    (versions / (workspace["metadata"]["uid"] + ".json")).write_text(json.dumps(qualification))
    environment = {"mode": "ax", "state_directory": str(run.state), "installation_uid": namespace_uid, "atespace": "abra-lightweight", "workspace": "abra-workspace-v1", "gateway": "abra-model-v1", "access_boundary": "isolated-installation", "ax_port": port, "api_port": int(run.env["ABRA_API_PORT"]), "router_port": int(run.env["ABRA_ROUTER_PORT"])}
    run.env.update(ABRA_CODING_ENVIRONMENT=json.dumps(environment))
    from acceptance import write_json
    write_json(run.evidence / "ax-installation.json", {"environment": environment, "qualification": qualification, "images": references, "worker_image_digest": worker_digest})
