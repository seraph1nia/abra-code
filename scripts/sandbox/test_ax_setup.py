"""Persistent publication must preserve foreign resources and never repair shared policy."""
import copy
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
import ax_setup


def plan(root):
    owner = "owned-installation"
    return {"release": ax_setup.RELEASE, "owner": owner, "admin_kubeconfig": "/admin", "ax_cli": "/ax", "ate_cli": "/ate", "api_endpoint": "127.0.0.1:1", "ax_endpoint": "127.0.0.1:2", "atespace": "abra", "server_image": "server@sha256:" + "a" * 64, "profile": {"metadata": {"name": "worker-v1", "atespace": "abra"}, "containers": [{"image": "worker@sha256:" + "b" * 64}], "snapshotConfig": {"preferredFidelity": "SNAPSHOT_FIDELITY_MEMORY"}}, "workspace": {"kind": "Workspace", "metadata": {"name": "workspace-v1", "atespace": "abra"}, "spec": {"profile": {"ateTemplate": {"name": "worker-v1"}}}}, "gateway": {"kind": "Gateway", "metadata": {"name": "gateway-v1", "atespace": "abra"}, "spec": {"egress": [{"credentialUri": "ate-secret://k8s.io/default/models/key/value"}]}}, "providers": {"fixture": {"settings": {"apiKey": "ax-placeholder", "baseURL": "https://models.test/v1"}}}, "ports": {"ax_port": 18446}, "plan_directory": str(root)}


class Fake(ax_setup.Setup):
    def __init__(self, p):
        super().__init__(p, self.execute)
        self.objects = {}
        self.shared_objects = {}
        self.profiles = []
        self.writes = []
        self.sentinel = {"resource": "unrelated", "key": "never-rotate"}
        self.objects[("configmap", "k8s-credential-provider-namespace-policy", "ate-system")] = {"data": {"namespace-policy.yaml": json.dumps({"policies": [{"atespace": "abra", "allowedNamespaces": ["models"]}]})}}
        for d in self.declarations():
            if d["key"] in ("principal", "controller-role", "controller-binding", "credential-provider", "trust"):
                self.objects[(d["kind"], d["name"], d.get("namespace"))] = {"metadata": {"name": d["name"], "uid": "existing"}, "spec": {}}

    def get(self, kind, name, namespace=None):
        return copy.deepcopy(self.objects.get((kind.lower(), name, namespace)))

    def shared(self, kind, name):
        return copy.deepcopy(self.shared_objects.get((kind, name)))

    def execute(self, args, data=None, timeout=None):
        self.writes.append("install")
        self.objects[("deployment", "ax-server", "ax-system")] = {"spec": {"template": {"spec": {"containers": [{"image": self.p["server_image"]}]}}}}
        return b""

    def k(self, *args, data=None):
        if args[:2] == ("patch", "namespace/ax-system"):
            for operation in json.loads(args[-1]):
                if operation["path"] == "/metadata/labels": self.objects[("namespace", "ax-system", None)]["metadata"]["labels"] = operation["value"]
            self.writes.append("namespace-label")
            return b""
        if args[:2] == ("create", "-f"):
            value = json.loads(data)
            self.writes.append(value["metadata"]["name"])
            value["metadata"]["uid"] = "retained-" + str(len(self.writes))
            self.objects[(value["kind"].lower(), value["metadata"]["name"], value["metadata"].get("namespace"))] = value
            return b""
        raise AssertionError(args)

    def ate(self, *args):
        if args[:2] == ("get", "access-policy"):
            return json.dumps({"bindings": [{"members": ["user:" + ax_setup.PRINCIPAL], "role": "viewer"}]}).encode()
        if args[:2] == ("get", "actor-templates"):
            return json.dumps({"actorTemplates": self.profiles}).encode()
        if args[:2] == ("create", "actor-template"):
            value = json.loads(Path(args[-1]).read_text()); value["metadata"]["uid"] = "profile-uid"
            self.profiles.append(value); self.writes.append("profile")
            return b""
        if args[:2] == ("get", "actor-template"): return json.dumps(self.profiles[0]).encode()
        raise AssertionError(args)

    def ax(self, *args):
        value = json.loads(Path(args[-1]).read_text())
        self.shared_objects[(value["kind"].lower(), value["metadata"]["name"])] = value
        self.writes.append(value["metadata"]["name"])
        return b""


class Tests(unittest.TestCase):
    def test_persistent_repetition_keeps_identity_and_sentinels(self):
        with tempfile.TemporaryDirectory() as root, patch.object(ax_setup, "yaml_json", json.loads):
            s = Fake(plan(root)); sentinel = copy.deepcopy(s.sentinel)
            first = s.install(); objects = copy.deepcopy(s.objects); writes = list(s.writes)
            self.assertEqual(s.install(), first)
            self.assertEqual(s.objects, objects); self.assertEqual(s.writes, writes); self.assertEqual(s.sentinel, sentinel)

    def test_all_conflicts_and_prerequisites_precede_writes(self):
        for failure in ["release", "policy", "namespace", "profile", "shared"]:
            with self.subTest(failure=failure), tempfile.TemporaryDirectory() as root, patch.object(ax_setup, "yaml_json", json.loads):
                p = plan(root)
                if failure == "release":
                    p["release"] = {}; self.assertRaises(ValueError, Fake, p); continue
                s = Fake(p)
                if failure == "policy": del s.objects[("configmap", "k8s-credential-provider-namespace-policy", "ate-system")]
                if failure == "namespace": s.objects[("namespace", "ax-system", None)] = {"metadata": {"labels": {}}}
                if failure == "profile": s.profiles.append(copy.deepcopy(p["profile"]))
                if failure == "shared":
                    s.install(); s.writes.clear(); s.shared_objects[("gateway", "gateway-v1")]["metadata"]["labels"] = {}
                before = copy.deepcopy(s.objects); sentinel = copy.deepcopy(s.sentinel)
                self.assertRaises(ValueError, s.install)
                self.assertEqual(s.writes, []); self.assertEqual(s.objects, before); self.assertEqual(s.sentinel, sentinel)


if __name__ == "__main__": unittest.main()
