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
    ate = [run.state / "bin/kubectl-ate", "--kubeconfig", run.state / "client/kubeconfig", "--token-file", run.state / "client/api.token", "--endpoint", "127.0.0.1:" + run.env["ABRA_API_PORT"]]
    run.command("ax-worker-template", [*ate, "create", "actor-template", "-f", path])
    receipt = json.loads(run.command("ax-worker-template-receipt", [*ate, "get", "actor-template", template, "-a", "abra-lightweight", "-o", "json"]))
    provider = json.loads((run.state / "client/provider.json").read_text())
    egress = []
    if provider.get("hostnames"):
        egress.append({"http": {"hostnames": provider["hostnames"], "ports": {"numbers": [80]}}})
    if provider.get("tls_hostnames"):
        egress.append({"tlsPassthrough": {"hostnames": provider["tls_hostnames"], "ports": {"numbers": [443]}}})
    declarations = [
        {"apiVersion": "ax.io/v1alpha1", "kind": "Gateway", "metadata": {"name": "abra-model-v1", "atespace": "abra-lightweight"}, "spec": {"egress": egress}},
        {"apiVersion": "ax.io/v1alpha1", "kind": "Workspace", "metadata": {"name": "abra-workspace-v1", "atespace": "abra-lightweight"}, "spec": {"profile": {"ateTemplate": {"name": template, "atespace": "abra-lightweight"}}, "setup": {"commands": ["git init -q"]}}},
    ]
    for resource in declarations:
        path = run.state / ("admin/" + resource["kind"].lower() + ".json")
        path.write_text(json.dumps(resource))
        run.command("ax-" + resource["kind"].lower(), [cli, "--server", f"127.0.0.1:{port}", "-a", "abra-lightweight", "apply", "-f", path], timeout=360)
    (run.state / "ax").mkdir(exist_ok=True)
    # This receipt authorizes only this runner's disposable qualification fixtures.
    qualification = {"schema_version": 1, "ax_revision": REVISION, "installation_uid": namespace_uid, "atespace": "abra-lightweight", "template_uid": receipt["metadata"]["uid"], "image": profile["containers"][0]["image"], "profile": "memory", "workloads": {"writer": True, "commands": True}, "scope": "disposable-acceptance", "provisional": True}
    qualification["template_hash"] = hashlib.sha256(json.dumps([receipt.get(key) for key in ["containers", "resources", "workerSelector", "snapshotConfig", "volumes"]], sort_keys=True, separators=(",", ":"), ensure_ascii=False).encode()).hexdigest()
    (run.state / "ax/qualification.json").write_text(json.dumps(qualification))
    versions = run.state / "ax/qualifications"
    versions.mkdir(exist_ok=True)
    (versions / (receipt["metadata"]["uid"] + ".json")).write_text(json.dumps(qualification))
    environment = {"mode": "ax", "state_directory": str(run.state), "template": template, "installation_uid": namespace_uid, "atespace": "abra-lightweight", "workspace": "abra-workspace-v1", "gateway": "abra-model-v1", "access_boundary": "isolated-installation", "profile": "memory", "ax_port": port, "api_port": int(run.env["ABRA_API_PORT"]), "router_port": int(run.env["ABRA_ROUTER_PORT"])}
    run.env.update(ABRA_CODING_ENVIRONMENT=json.dumps(environment), ABRA_WORKER_TEMPLATE=template)
    from acceptance import write_json
    write_json(run.evidence / "ax-installation.json", {"environment": environment, "qualification": qualification, "images": references, "worker_image_digest": worker_digest})
