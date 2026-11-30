"""Connect one bootstrapped k3d sandbox to the local Compose gateway."""

import fcntl
import json
import os
import ssl
import subprocess
import sys
import tempfile
import urllib.request
from pathlib import Path

HOST = "litellm.abra-client.svc.cluster.local"
MODEL = "abra-apply"
NETWORK = "abracode-llm_llm-route"


def output(*args):
    return subprocess.check_output(args, text=True).strip()


def connect_cluster(state):
    kubeconfig = state / "admin/kubeconfig"
    kubectl = ["kubectl", "--kubeconfig", str(kubeconfig)]
    context = output(*kubectl, "config", "current-context")
    if not context.startswith("k3d-") or not (state / "admin/platform").is_file():
        sys.exit("Expected a bootstrapped AbraCode k3d sandbox.")
    node = context + "-server-0"

    def refresh_api_port():
        # Docker can reallocate a dynamically published port when attaching a bridge.
        published = output("docker", "port", node, "6443/tcp")
        if not published.startswith("127.0.0.1:") or not published[10:].isdigit():
            sys.exit("Expected a loopback-only k3d API.")
        server = "https://" + published
        if (
            output(*kubectl, "--server", server, "get", "node", node, "-o", "name")
            != "node/" + node
        ):
            sys.exit("The authenticated node differs from the retained sandbox.")
        managed = (state / "client/credential-enrollment.json").exists()
        for owner in (("admin",) if managed else ("admin", "client", "publisher")):
            config = state / owner / "kubeconfig"
            current = output(
                "kubectl",
                "--kubeconfig",
                config,
                "config",
                "view",
                "--minify",
                "-o",
                "jsonpath={.clusters[0].cluster.server}",
            )
            if current != server:
                output(
                    "kubectl",
                    "--kubeconfig",
                    config,
                    "config",
                    "set-cluster",
                    context,
                    "--server=" + server,
                )
        if managed:
            health = json.loads(output(str(state / "bin/abra-credentials"), "refresh", str(state)))
            if health["state"] != "healthy":
                sys.exit("Scoped credentials are waiting for the updated cluster connection.")

    refresh_api_port()
    cid = output(
        "docker",
        "ps",
        "-q",
        "--filter",
        "label=com.docker.compose.project=abracode-llm",
        "--filter",
        "label=com.docker.compose.service=litellm",
        "--filter",
        "label=com.docker.compose.oneoff=False",
    )
    if not cid or "\n" in cid:
        sys.exit("Start one gateway with manage.sh up.")
    inspect = "{{json .NetworkSettings.Networks}}"
    ip = json.loads(output("docker", "inspect", "-f", inspect, cid))[NETWORK][
        "IPAddress"
    ]
    if NETWORK not in json.loads(output("docker", "inspect", "-f", inspect, node)):
        subprocess.run(
            ["docker", "network", "connect", "--gw-priority=-1", NETWORK, node],
            check=True,
        )

    refresh_api_port()
    labels = {"app.kubernetes.io/managed-by": "abracode-gateway"}
    endpoints = {
        "apiVersion": "discovery.k8s.io/v1",
        "kind": "EndpointSlice",
        "metadata": {
            "name": "litellm-compose",
            "namespace": "abra-client",
            "labels": {**labels, "kubernetes.io/service-name": "litellm"},
        },
        "addressType": "IPv4",
        "ports": [{"name": "https", "protocol": "TCP", "port": 8443}],
        "endpoints": [{"addresses": [ip], "conditions": {"ready": True}}],
    }
    service = {
        "apiVersion": "v1",
        "kind": "Service",
        "metadata": {"name": "litellm", "namespace": "abra-client", "labels": labels},
        "spec": {"ports": [{"name": "https", "port": 443, "targetPort": 8443}]},
    }
    for kind, resource in [("service", service), ("endpointslice", endpoints)]:
        previous = output(
            *kubectl,
            "-n",
            "abra-client",
            "get",
            kind,
            resource["metadata"]["name"],
            "--ignore-not-found",
            "-o",
            "json",
        )
        if (
            previous
            and json.loads(previous)["metadata"]
            .get("labels", {})
            .get("app.kubernetes.io/managed-by")
            != "abracode-gateway"
        ):
            sys.exit("Another application owns the requested " + kind)
    subprocess.run(
        [*kubectl, "apply", "-f", "-"],
        check=True,
        text=True,
        input=json.dumps(
            {"apiVersion": "v1", "kind": "List", "items": [service, endpoints]}
        ),
    )

    return context


def configure_provider(state, gateway, context):
    client = state / "client"
    ca = (gateway / "tls/ca.pem").read_text()
    url = "https://127.0.0.1:" + os.environ.get("ABRA_GATEWAY_PORT", "14000")
    tls = ssl.create_default_context(cafile=str(gateway / "tls/ca.pem"))

    def call(path, token, payload=None):
        body = json.dumps(payload).encode() if payload is not None else None
        req = urllib.request.Request(
            url + path,
            data=body,
            headers={
                "Authorization": "Bearer " + token,
                "Content-Type": "application/json",
            },
        )
        with urllib.request.urlopen(req, context=tls, timeout=30) as response:
            return json.load(response)

    def config(key):
        return {
            "tls_hostnames": [HOST],
            "tls_ca_pem": ca,
            "providers": {
                "abra-gateway": {
                    "package": "@opencode/ai/providers/openai-compatible",
                    "settings": {"baseURL": "https://" + HOST + "/v1", "apiKey": key},
                    "models": {MODEL: {"capabilities": {"tools": True}}},
                }
            },
        }

    target = client / "provider.json"
    with (client / "gateway.lock").open("a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        if target.exists():
            saved = json.loads(target.read_text())
            key = (
                saved.get("providers", {})
                .get("abra-gateway", {})
                .get("settings", {})
                .get("apiKey")
            )
            if not key or saved != config(key):
                sys.exit(
                    "Existing client/provider.json belongs to a different configuration."
                )
        else:
            settings = dict(
                line.split("=", 1)
                for line in (gateway / "proxy.env").read_text().splitlines()
            )
            key = call(
                "/key/generate",
                settings["LITELLM_MASTER_KEY"],
                {
                    "models": [MODEL],
                    "allowed_routes": [
                        "/v1/chat/completions",
                        "/chat/completions",
                        "/v1/responses",
                        "/responses",
                        "/v1/models",
                        "/models",
                    ],
                    "metadata": {"sandbox": context},
                },
            )["key"]
            with tempfile.NamedTemporaryFile(
                mode="w", dir=client, delete=False
            ) as temp:
                json.dump(config(key), temp)
            try:
                os.link(temp.name, target)
            finally:
                Path(temp.name).unlink()
        models = call("/v1/models", key)
        if {m["id"] for m in models["data"]} != {MODEL}:
            sys.exit("Worker key did not see exactly its assigned model.")
    print(f"{context} can use abra-gateway/{MODEL} at https://{HOST}/v1")


if __name__ == "__main__":
    state = Path(sys.argv[1]).resolve(strict=True)
    gateway = Path(os.environ["ABRA_GATEWAY_DIR"])
    configure_provider(state, gateway, connect_cluster(state))
