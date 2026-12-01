"""Pinned AX installation into the acceptance runner's exclusively owned cluster."""
import json
from pathlib import Path
import re

from ax_setup import Setup, RELEASE
REVISION = RELEASE["ax_revision"]


def install(run, worker_image):
    repo = Path(__file__).resolve().parents[2]
    source = run.root / "ax-source"
    run.command("ax-source", ["git", "clone", "--quiet", "--depth=1", "--branch", RELEASE["ax_tag"], "https://github.com/google/ax.git", source])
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
    template = "worker-" + worker_digest[7:55]
    profile = {
        "metadata": {"name": template, "atespace": "abra-lightweight"},
        "resources": {"limits": {"cpuMillicores": "2000", "memoryBytes": "1610612736"}},
        "workerSelector": {"matchLabels": {"workload": "abra-lightweight"}},
        "containers": [{"name": "guest", "image": "localhost/abra-worker@" + worker_digest, "command": ["/usr/local/bin/ax-runner"], "securityContext": {"capabilities": {"add": ["SETUID", "SETGID", "CHOWN"]}}, "wakeupProbe": {"httpGet": {"path": "/readyz", "port": 80}, "timeoutSeconds": 30}, "volumeMounts": [{"name": "workspace", "mountPath": "/workspace"}, {"name": "egress-trust-bundle", "mountPath": "/run/ate/egress-trust-bundle"}]}],
        "volumes": [{"name": "workspace", "durableDir": {}}, {"name": "egress-trust-bundle", "systemInfo": {"dataSources": [{"trustBundle": {"names": ["egress-mitm.ate.dev", "system-roots.ate.dev"], "path": "trust-bundle.pem"}}]}}],
        "snapshotConfig": {"preferredFidelity": "SNAPSHOT_FIDELITY_MEMORY", "goldenSnapshotConfig": {"mode": "GOLDEN_SNAPSHOT_MODE_DISABLED"}},
    }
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
    # Disposable cluster preparation above may create fixture keys and trust.
    # The supported publisher below only verifies those prerequisites.
    plan = {
        "release": RELEASE, "owner": run.marker,
        "admin_kubeconfig": str(run.state / "admin/kubeconfig"),
        "ax_cli": str(run.state / "bin/ax"), "ate_cli": str(run.state / "bin/kubectl-ate"),
        "api_endpoint": "127.0.0.1:" + run.env["ABRA_API_PORT"], "ax_endpoint": "pending",
        "server_image": references["ax-server"], "atespace": "abra-lightweight", "profile": profile,
        "workspace": {"apiVersion": "ax.io/v1alpha1", "kind": "Workspace", "metadata": {"name": "abra-workspace-v1", "atespace": "abra-lightweight"}, "spec": {"profile": {"ateTemplate": {"name": template, "atespace": "abra-lightweight"}}, "setup": {"commands": ["git init -q", "date +%s%N > /opt/abra-workspace-prepared"]}}},
        "gateway": {"apiVersion": "ax.io/v1alpha1", "kind": "Gateway", "metadata": {"name": "abra-model-v1", "atespace": "abra-lightweight"}, "spec": {"egress": egress}},
        "providers": public, "trust_configmaps": ["abra-model-origin"] if provider.get("tls_ca_pem") else [],
        "ports": {"ax_port": 18446, "api_port": int(run.env["ABRA_API_PORT"]), "router_port": int(run.env["ABRA_ROUTER_PORT"])},
        "plan_directory": str(run.state / "admin")
    }
    class FixtureSetup(Setup):
        def ax(self, *args):
            if self.p["ax_endpoint"] == "pending":
                port = run.forward("ax-api-forward", "ax-system", "service/ax-server", 8080)
                self.p["ax_endpoint"] = "127.0.0.1:" + str(port)
                self.p["ports"]["ax_port"] = port
            return super().ax(*args)
    setup = FixtureSetup(plan)
    sentinel = "ax-sentinel-" + run.marker[:8]
    path = run.state / "admin/ax-sentinel.json"
    path.write_text(json.dumps({"apiVersion": "v1", "kind": "List", "items": [
        {"apiVersion": "v1", "kind": "ConfigMap", "metadata": {"name": sentinel, "namespace": "abra-client"}, "data": {"sentinel": run.marker}},
        {"apiVersion": "v1", "kind": "Secret", "metadata": {"name": sentinel, "namespace": "abra-client"}, "stringData": {"key": run.marker}},
    ]}))
    run.command("persistent-sentinels", run.kubectl("create", "-f", path))
    def sentinels():
        return [run.command("sentinel-" + kind, run.kubectl("-n", "abra-client", "get", kind, sentinel, "-o", "jsonpath={.metadata.uid}:{.metadata.resourceVersion}" )).strip() for kind in ["configmap", "secret"]]
    before = sentinels()
    setup.install()
    setup.install()  # Persistent repetition must preserve every published identity.
    from copy import deepcopy
    conflict = deepcopy(plan)
    conflict["gateway"]["spec"]["egress"].append({"http": {"hostnames": ["conflict.invalid"]}})
    try:
        FixtureSetup(conflict).install()
    except ValueError:
        pass
    else:
        raise RuntimeError("Conflicting persistent publication was accepted")
    if sentinels() != before: raise RuntimeError("Persistent publication changed unrelated sentinels")
    routine = run.root / "routine"
    environment = setup.enroll(routine)
    setup.enroll(routine)
    probes = {"providers": public, "preparation_marker": "/opt/abra-workspace-prepared", "requests": [{"url": p["settings"]["baseURL"].rstrip("/") + "/models", "status": 200} for p in public.values()]}
    path = run.state / "admin/qualification-probes.json"
    path.write_text(json.dumps(probes))
    run.command("qualify-ax", ["pnpm", "ax:qualify", routine / "coding-execution.json", path, run.evidence / "qualification"], timeout=600)
    qualified = next((routine / "ax/native").glob("*.json"))
    retained = qualified.read_bytes()
    failing = deepcopy(probes)
    failing["requests"][0]["status"] = 418
    failed_path = run.state / "admin/failing-probes.json"
    failed_path.write_text(json.dumps(failing))
    try:
        run.command("qualification-negative", ["pnpm", "ax:qualify", routine / "coding-execution.json", failed_path, run.evidence / "qualification-negative"], timeout=600)
    except RuntimeError:
        pass
    else:
        raise RuntimeError("Failed qualification unexpectedly issued authority")
    if qualified.read_bytes() != retained or sentinels() != before:
        raise RuntimeError("Failed qualification changed prior authority or unrelated resources")
    from acceptance import write_json
    write_json(run.evidence / "persistent-setup.json", {"repeat_publication": True, "conflict_refused": True, "failed_probe_no_receipt": True, "sentinel_uids_versions": before, "sentinels_unchanged": True})
    run.env.update(ABRA_CODING_ENVIRONMENT=json.dumps(environment))
    from acceptance import write_json
    write_json(run.evidence / "ax-installation.json", {"environment": environment, "images": references, "worker_image_digest": worker_digest, "persistent_enrollment": True, "repeat_publication": True, "no_routine_admin_or_publisher": not (routine / "admin").exists() and not (routine / "publisher").exists()})
