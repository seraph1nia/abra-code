#!/usr/bin/env python3
"""Explicit AX publication/enrollment on a prepared isolated Substrate cluster.

No cluster creation, shared provider/trust repair, Secret mutation or resource deletion.
The private plan contains references and placeholder providers, never model keys.
"""
import argparse
import fcntl
import json
import os
from pathlib import Path
import re
import subprocess
import sys

from credentials import atomic, write_json, command, CredentialError

REPO = Path(__file__).resolve().parents[2]
RELEASE = json.loads((REPO / "packages/runtime/src/sandbox/ax-release.json").read_text())
OWNER = "abra.code/ax-owner"
PRINCIPAL = "system:serviceaccount:abra-client:controller"


def yaml_json(raw):
    return json.loads(command(["pnpm", "exec", "node", "--input-type=module", "-e", "import {parse} from 'yaml';let s='';for await(const c of process.stdin)s+=c;console.log(JSON.stringify(parse(s)))"], raw.encode()))


def content(value):
    result = {k: v for k, v in value.items() if k not in ("apiVersion", "kind", "metadata", "status")}
    if value.get("kind") == "NetworkPolicy":
        result["spec"] = {**result["spec"], "ingress": result["spec"].get("ingress", [])}
    return result


class Setup:
    def __init__(self, plan, execute=command):
        self.p = plan
        self.execute = execute
        if plan.get("release") != RELEASE or not re.fullmatch(r"[a-z0-9-]{8,64}", plan.get("owner", "")):
            raise ValueError("Pinned release or ownership input is incompatible")
        for image in [plan["server_image"], plan["profile"]["containers"][0]["image"]]:
            if not re.search(r"@sha256:[0-9a-f]{64}$", image):
                raise ValueError("Supply immutable server and worker image digests")
        if plan["workspace"]["metadata"]["atespace"] != plan["atespace"] or plan["gateway"]["metadata"]["atespace"] != plan["atespace"]:
            raise ValueError("Shared definitions must belong to the intended atespace")
        if re.search(r'"(?:apiKey|token|password|authorization)"\s*:\s*"(?!ax-placeholder")', json.dumps(plan["providers"]), re.I):
            raise ValueError("Provider configuration must contain placeholders only")

        from urllib.parse import urlparse
        for provider in plan["providers"].values():
            settings = provider["settings"]
            origin = urlparse(settings["baseURL"])
            if origin.scheme != "https" or not origin.hostname or origin.username or origin.password or origin.query or origin.fragment or origin.port not in (None, 443) or settings.get("apiKey") != "ax-placeholder":
                raise ValueError("Providers require public HTTPS origins and placeholder keys")
        ports = plan["ports"]
        if set(ports) - {"ax_port", "api_port", "router_port", "preview_port"} or "ax_port" not in ports or any(type(v) is not int or v < 1 or v > 65535 for v in ports.values()):
            raise ValueError("Invalid forwarding/preview ports")
        if len({ports["ax_port"], ports.get("api_port", 18443), ports.get("router_port", 18444)}) != 3 or ports.get("preview_port") in (80, 4096, 8099):
            raise ValueError("Forwarding ports must differ and preview must avoid native control ports")
        if plan["profile"].get("snapshotConfig", {}).get("preferredFidelity") != "SNAPSHOT_FIDELITY_MEMORY":
            raise ValueError("The qualified shared profile requires memory snapshots")
        reference = plan["workspace"]["spec"]["profile"]["ateTemplate"]
        if reference["name"] != plan["profile"]["metadata"]["name"] or reference.get("atespace", plan["atespace"]) != plan["atespace"]:
            raise ValueError("Workspace must reference the intended shared profile")

    def k(self, *args, data=None):
        try:
            return self.execute(["kubectl", "--kubeconfig", self.p["admin_kubeconfig"], "--request-timeout=10s", *args], data)
        except CredentialError:
            label = " ".join(args[:2])
            if data and args[0] == "create":
                value = json.loads(data)
                label = "create " + value.get("kind", "manifest") + " " + value.get("metadata", {}).get("name", "")
            raise ValueError("Prepared cluster request unavailable: " + label) from None

    def get(self, kind, name, namespace=None):
        raw = self.k("get", kind, name, *(["-n", namespace] if namespace else []), "--ignore-not-found", "-o", "json")
        return json.loads(raw) if raw.strip() else None

    def ate(self, *args):
        try:
            return self.execute([self.p["ate_cli"], "--kubeconfig", self.p["admin_kubeconfig"], "--endpoint", self.p["api_endpoint"], *args])
        except CredentialError:
            raise ValueError("Platform observation/publication unavailable: " + " ".join(args[:2])) from None

    def ax(self, *args):
        try:
            return self.execute([self.p["ax_cli"], "--server", self.p["ax_endpoint"], "-a", self.p["atespace"], *args])
        except CredentialError:
            raise ValueError("AX observation/publication unavailable: " + " ".join(args[:2])) from None

    def shared(self, kind, name):
        # List distinguishes absence from denied/unreachable without guessing from stderr.
        rows = self.ax("get", kind + "s").decode().splitlines()[1:]
        return yaml_json(self.ax("get", kind, name).decode()) if any(row.split() and row.split()[0] == name for row in rows) else None

    def declarations(self):
        entries = [
            ("principal", "serviceaccount", "controller", "abra-client"),
            ("controller-role", "role", "controller-route", "abra-client"),
            ("controller-binding", "rolebinding", "controller-route", "abra-client"),
            ("renewal-role", "role", "abra-ax-renewal", "abra-client"),
            ("renewal-binding", "rolebinding", "abra-ax-renewal", "abra-client"),
            ("ax-role", "role", "abra-ax-client", "ax-system"),
            ("ax-binding", "rolebinding", "abra-ax-client", "ax-system"),
            ("namespace-role", "clusterrole", "abra-ax-installation", None),
            ("namespace-binding", "clusterrolebinding", "abra-ax-installation", None),
            ("observation-role", "clusterrole", "abra-ax-observations", None),
            ("observation-binding", "clusterrolebinding", "abra-ax-observations", None),
            ("isolation", "networkpolicy", "ax-server", "ax-system"),
            ("credential-policy", "configmap", "k8s-credential-provider-namespace-policy", "ate-system"),
            ("credential-provider", "deployment", "k8s-credential-provider", "ate-system"),
            ("trust", "deployment", "atenet-egress", "ate-system"),
            ("viewer", "access-policy", "default", None),
            ("profile", "actor-template", self.p["profile"]["metadata"]["name"], None),
        ]
        for index, name in enumerate(self.p.get("trust_configmaps", [])):
            entries.append(("trust-" + str(index), "configmap", name, "ate-system"))
        return [{"key": key, "kind": kind, "name": name, **({"namespace": ns} if ns else {})} for key, kind, name, ns in entries]

    def resources(self):
        subject = [{"kind": "ServiceAccount", "name": "controller", "namespace": "abra-client"}]
        def r(kind, name, namespace=None, **fields):
            return {"apiVersion": "networking.k8s.io/v1" if kind == "NetworkPolicy" else "rbac.authorization.k8s.io/v1", "kind": kind, "metadata": {"name": name, **({"namespace": namespace} if namespace else {}), "labels": {OWNER: self.p["owner"]}}, **fields}
        role = r("Role", "abra-ax-client", "ax-system", rules=[
            {"apiGroups": [""], "resources": ["pods", "services"], "verbs": ["get", "list"]},
            {"apiGroups": [""], "resources": ["pods/portforward"], "verbs": ["get", "create"]}])
        nsrole = r("ClusterRole", "abra-ax-installation", rules=[{"apiGroups": [""], "resources": ["namespaces"], "resourceNames": ["ax-system"], "verbs": ["get"]}])
        observed = self.declarations()
        groups = {"role": ("rbac.authorization.k8s.io", "roles"), "rolebinding": ("rbac.authorization.k8s.io", "rolebindings"), "clusterrole": ("rbac.authorization.k8s.io", "clusterroles"), "clusterrolebinding": ("rbac.authorization.k8s.io", "clusterrolebindings"), "networkpolicy": ("networking.k8s.io", "networkpolicies"), "deployment": ("apps", "deployments"), "configmap": ("", "configmaps"), "serviceaccount": ("", "serviceaccounts")}
        rules = []
        for kind, (group, plural) in groups.items():
            rules.append({"apiGroups": [group], "resources": [plural], "resourceNames": sorted({d["name"] for d in observed if d["kind"] == kind}), "verbs": ["get"]})
        # Only the enrolled principal's own tokens and projected native identity.
        renewal_rules = [{"apiGroups": [""], "resources": ["serviceaccounts/token"], "resourceNames": ["controller"], "verbs": ["create"]}, {"apiGroups": [""], "resources": ["pods/exec"], "resourceNames": ["controller-tunnel"], "verbs": ["create"]}]
        observation = r("ClusterRole", "abra-ax-observations", rules=rules)
        renewal = r("Role", "abra-ax-renewal", "abra-client", rules=renewal_rules)
        roles = [role, nsrole, observation, renewal]
        bindings = [r("RoleBinding" if x["kind"] == "Role" else "ClusterRoleBinding", x["metadata"]["name"], x["metadata"].get("namespace"), roleRef={"apiGroup": "rbac.authorization.k8s.io", "kind": x["kind"], "name": x["metadata"]["name"]}, subjects=subject) for x in roles]
        return [*roles, *bindings, r("NetworkPolicy", "ax-server", "ax-system", spec={"podSelector": {"matchLabels": {"app.kubernetes.io/name": "ax-server"}}, "policyTypes": ["Ingress"], "ingress": []})]

    def prerequisites(self):
        policy = self.get("configmap", "k8s-credential-provider-namespace-policy", "ate-system")
        if not policy:
            raise ValueError("Administrator prerequisite: credential-provider namespace policy is absent")
        parsed = yaml_json(policy["data"]["namespace-policy.yaml"])
        permitted = next((p["allowedNamespaces"] for p in parsed["policies"] if p["atespace"] == self.p["atespace"]), [])
        references = re.findall(r"ate-secret://k8s.io/default/([^/]+)/", json.dumps(self.p["gateway"]))
        if not references or any(ns not in permitted for ns in references):
            raise ValueError("Administrator prerequisite: credential-provider policy does not allow the declared namespaces")
        for d in self.declarations():
            if d["key"] in ("principal", "controller-role", "controller-binding", "credential-provider", "trust") or d["key"].startswith("trust-"):
                if not self.get(d["kind"], d["name"], d.get("namespace")):
                    raise ValueError("Administrator prerequisite missing: " + d["key"])
        if self.p.get("trust_configmaps"):
            egress = json.dumps(self.get("deployment", "atenet-egress", "ate-system")["spec"])
            if any(name not in egress for name in self.p["trust_configmaps"]):
                raise ValueError("Administrator prerequisite: declared HTTPS trust is not mounted by egress")
        raw = self.ate("get", "access-policy", "-a", self.p["atespace"], "-o", "json").decode()
        viewer = json.loads(raw[raw.index("{"):])
        if viewer["bindings"] != [{"members": ["user:" + PRINCIPAL], "role": "viewer"}]:
            raise ValueError("Administrator prerequisite: isolated Substrate viewer policy differs")

    def inspect_publication(self):
        self.prerequisites()
        namespace = self.get("namespace", "ax-system")
        if namespace and namespace["metadata"].get("labels", {}).get(OWNER) != self.p["owner"]:
            raise ValueError("Ownership conflict: AX namespace belongs to another installation")
        resources = self.resources()
        missing = []
        for value in resources:
            old = self.get(value["kind"], value["metadata"]["name"], value["metadata"].get("namespace"))
            if old:
                if old["metadata"].get("labels", {}).get(OWNER) != self.p["owner"] or content(old) != content(value):
                    raise ValueError("Ownership/definition conflict: " + value["metadata"]["name"])
            else:
                missing.append(value)
        server = self.get("deployment", "ax-server", "ax-system")
        if server and self.p["server_image"] not in [c["image"] for c in server["spec"]["template"]["spec"]["containers"]]:
            raise ValueError("AX server image conflicts with the pinned publication")
        profiles = json.loads(self.ate("get", "actor-templates", "-a", self.p["atespace"], "-o", "json"))
        profile = next((v for v in profiles.get("actorTemplates", profiles.get("actor_templates", [])) if v["metadata"]["name"] == self.p["profile"]["metadata"]["name"]), None)
        # Template content may have API defaults. Compare the administrator's declared fields.
        def contains(actual, expected):
            if isinstance(expected, dict): return all(k in actual and contains(actual[k], v) for k, v in expected.items())
            return actual == expected
        profile_owner = self.get("configmap", "abra-profile-" + self.p["profile"]["metadata"]["name"], "ax-system")
        if profile and (not profile_owner or profile_owner["metadata"].get("labels", {}).get(OWNER) != self.p["owner"] or profile_owner["data"]["uid"] != profile["metadata"]["uid"] or not contains(profile, self.p["profile"])):
            raise ValueError("Worker profile ownership or definition conflicts")
        if profile_owner and not profile:
            raise ValueError("Owned worker profile is absent; inspect the original publication")
        shared = [self.p["workspace"], self.p["gateway"], *([self.p["verification_gateway"]] if self.p.get("verification_gateway") else [])]
        shared_missing = []
        for value in shared:
            old = self.shared(value["kind"].lower(), value["metadata"]["name"]) if server else None
            if old and (old["metadata"].get("labels", {}).get(OWNER) != self.p["owner"] or old["spec"] != value["spec"]):
                raise ValueError("Shared AX definition conflicts: " + value["metadata"]["name"])
            if not old: shared_missing.append(value)
        if namespace and not server:
            raise ValueError("Owned AX namespace has an incomplete installation; inspect its original upstream install before retrying")
        return namespace, server, profile, missing, shared_missing

    def install(self):
        namespace, server, profile, missing, shared_missing = self.inspect_publication()
        # All available conflicts checked before the first write. Never apply over existing definitions.
        if not namespace:
            self.k("create", "-f", "-", data=json.dumps({"apiVersion": "v1", "kind": "Namespace", "metadata": {"name": "ax-system", "labels": {OWNER: self.p["owner"]}}}).encode())
        created_namespace = self.get("namespace", "ax-system")
        if not server:
            self.execute(["env", "KUBECONFIG=" + self.p["admin_kubeconfig"], self.p["ax_cli"], "install", "--server-image", self.p["server_image"]], timeout=600)
            observed_namespace = self.get("namespace", "ax-system")
            if observed_namespace["metadata"]["uid"] != created_namespace["metadata"]["uid"]:
                raise ValueError("AX installation replaced its namespace; preserve the original publication identity")
            # Upstream replaces the namespace label map when enabling API access.
            # Restore our label only on the namespace created by this invocation.
            labels = {**observed_namespace["metadata"].get("labels", {}), OWNER: self.p["owner"]}
            self.k("patch", "namespace/ax-system", "--type=json", "--patch", json.dumps([
                {"op": "test", "path": "/metadata/uid", "value": created_namespace["metadata"]["uid"]},
                {"op": "add", "path": "/metadata/labels", "value": labels},
            ]))
        for value in missing:
            old = self.get(value["kind"], value["metadata"]["name"], value["metadata"].get("namespace"))
            if old:
                # ax install just created its pinned default ingress policy. Tighten
                # that known owned installation without adopting an existing policy.
                upstream = {"podSelector": {"matchLabels": {"app.kubernetes.io/name": "ax-server"}}, "policyTypes": ["Ingress"], "ingress": [{"from": [{"namespaceSelector": {}, "podSelector": {"matchExpressions": [{"key": "ate.dev/worker-pool", "operator": "DoesNotExist"}, {"key": "app", "operator": "NotIn", "values": ["atenet-egress"]}]}}]}]}
                if server or value["kind"] != "NetworkPolicy" or value["metadata"]["name"] != "ax-server" or old["spec"] != upstream:
                    raise ValueError("A resource appeared during installation; inspect its ownership before retrying")
                self.k("-n", "ax-system", "patch", "networkpolicy/ax-server", "--type=json", "--patch", json.dumps([
                    {"op": "test", "path": "/metadata/uid", "value": old["metadata"]["uid"]},
                    {"op": "test", "path": "/metadata/resourceVersion", "value": old["metadata"]["resourceVersion"]},
                    {"op": "add", "path": "/metadata/labels", "value": {OWNER: self.p["owner"]}},
                    {"op": "replace", "path": "/spec", "value": value["spec"]},
                ]))
            else:
                self.k("create", "-f", "-", data=json.dumps(value).encode())
        if not profile:
            path = Path(self.p["plan_directory"]) / "profile.json"
            write_json(path, self.p["profile"])
            self.ate("create", "actor-template", "-f", str(path))
            profile = json.loads(self.ate("get", "actor-template", self.p["profile"]["metadata"]["name"], "-a", self.p["atespace"], "-o", "json"))
            self.k("create", "-f", "-", data=json.dumps({"apiVersion": "v1", "kind": "ConfigMap", "metadata": {"name": "abra-profile-" + self.p["profile"]["metadata"]["name"], "namespace": "ax-system", "labels": {OWNER: self.p["owner"]}}, "data": {"uid": profile["metadata"]["uid"]}}).encode())
        for value in shared_missing:
            value = {**value, "metadata": {**value["metadata"], "labels": {OWNER: self.p["owner"]}}}
            path = Path(self.p["plan_directory"]) / (value["kind"] + "-" + value["metadata"]["name"] + ".json")
            write_json(path, value)
            self.ax("apply", "-f", str(path))
        return {"installation_uid": self.get("namespace", "ax-system")["metadata"]["uid"], "owner": self.p["owner"]}

    def enroll(self, state):
        requested = Path(state).absolute()
        state = requested.resolve()
        if requested != state: raise ValueError("Enrollment directory must not be redirected")
        state.mkdir(mode=0o700, parents=True, exist_ok=True)
        if state.is_symlink() or state.stat().st_mode & 0o077:
            raise ValueError("Enrollment directory must be private (0700)")
        for name in ["client", "bin"]:
            path = state / name
            if path.is_symlink() or (path.exists() and path.stat().st_mode & 0o077):
                raise ValueError("Enrollment material directories must be private and not redirected")
        namespace, server, profile, missing, shared_missing = self.inspect_publication()
        if not namespace or not server or not profile or missing or shared_missing:
            raise ValueError("Publication is incomplete; run explicit administrator installation first")
        if namespace["metadata"].get("labels", {}).get(OWNER) != self.p["owner"]:
            raise ValueError("Installation ownership conflict")
        enrolled = {"version": 1, "ax_revision": RELEASE["ax_revision"], "substrate_revision": RELEASE["substrate_revision"], "installation_uid": namespace["metadata"]["uid"], "atespace": self.p["atespace"], "principal": PRINCIPAL, "declarations": self.declarations()}
        old = state / "client/ax-enrollment.json"
        if old.exists() and json.loads(old.read_text()) != enrolled:
            raise ValueError("Routine enrollment identity conflict")
        # No administrator kubeconfig, publisher credential or model Secret is copied.
        raw = json.loads(self.k("config", "view", "--minify", "--raw", "-o", "json"))["clusters"][0]["cluster"]
        token = self.k("-n", "abra-client", "create", "token", "controller", "--duration=8h")
        api = self.k("-n", "abra-client", "create", "token", "controller", "--duration=8h", "--audience=api.ate-system.svc")
        import base64
        claims = json.loads(base64.urlsafe_b64decode(token.strip().split(b".")[1] + b"=="))
        if claims["sub"] != PRINCIPAL: raise ValueError("Enrolled principal conflicts")
        for name, value in [("kube.token", token), ("api.token", api), *[(name, self.k("-n", "abra-client", "exec", "controller-tunnel", "--", "cat", "/identity/" + name)) for name in ["client.pem", "ca.pem"]]]:
            atomic(state / "client" / name, value)
        config = {"apiVersion": "v1", "kind": "Config", "current-context": "abra", "clusters": [{"name": "abra", "cluster": {"server": raw["server"], "certificate-authority-data": raw["certificate-authority-data"]}}], "contexts": [{"name": "abra", "context": {"cluster": "abra", "user": "controller", "namespace": "abra-client"}}], "users": [{"name": "controller", "user": {"tokenFile": str(state / "client/kube.token")}}]}
        write_json(state / "client/kubeconfig", config)
        write_json(state / "client/ax-enrollment.json", enrolled)
        atomic(state / "bin/kubectl-ate", Path(self.p["ate_cli"]).read_bytes())
        (state / "bin/kubectl-ate").chmod(0o700)
        atomic(state / "bin/ax_credential_support.py", Path(__file__).with_name("credentials.py").read_bytes())
        atomic(state / "bin/abra-credentials", Path(__file__).with_name("ax_credentials.py").read_bytes())
        (state / "bin/abra-credentials").chmod(0o700)
        write_json(state / "client/credential-enrollment.json", {"schema_version": 1, "cluster_uid": namespace["metadata"]["uid"], "route_pod": "controller-tunnel", "principal": PRINCIPAL})
        self.execute([str(state / "bin/abra-credentials"), "ensure", str(state)])
        environment = {"mode": "ax", "state_directory": str(state), "installation_uid": namespace["metadata"]["uid"], "atespace": self.p["atespace"], "workspace": self.p["workspace"]["metadata"]["name"], "gateway": self.p["gateway"]["metadata"]["name"], "access_boundary": "isolated-installation", **self.p["ports"]}
        if self.p.get("verification_gateway"): environment["verification_gateway"] = self.p["verification_gateway"]["metadata"]["name"]
        write_json(state / "coding-execution.json", environment)
        write_json(state / "providers.json", self.p["providers"])
        return environment


def main():
    os.umask(0o077)
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=["install", "enroll"])
    parser.add_argument("plan", type=Path)
    parser.add_argument("--state", type=Path)
    args = parser.parse_args()
    plan = json.loads(args.plan.read_text())
    plan["plan_directory"] = str(args.plan.resolve().parent)
    with args.plan.with_suffix(".lock").open("a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        setup = Setup(plan)
        result = setup.install() if args.action == "install" else setup.enroll(args.state or parser.error("enroll requires --state"))
        print(json.dumps(result, indent=2))


if __name__ == "__main__":
    try:
        main()
    except json.JSONDecodeError:
        print("AX setup input is not valid JSON", file=sys.stderr)
        sys.exit(1)
    except ValueError as error:
        print("AX setup refused: " + str(error), file=sys.stderr)
        sys.exit(1)
    except (KeyError, OSError, CredentialError):
        print("AX setup failed: check pinned inputs, ownership/conflicts and prepared-cluster prerequisites. No shared provider/trust repair was attempted.", file=sys.stderr)
        sys.exit(1)
