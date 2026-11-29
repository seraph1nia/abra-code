"""Real filesystem/crypto/process boundaries; the Kubernetes issuer is a fixture."""
import base64
import fcntl
import json
import multiprocessing
from pathlib import Path
import subprocess
import sys
import tempfile
import time
import unittest

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path("scripts/sandbox").resolve()))
from credentials import Manager, CredentialError, read_json, validate, write_json


def token(principal, audience, now):
    payload = {"sub": principal, "aud": [audience], "iss": "https://fixture.invalid",
               "iat": int(now), "exp": int(now + 7200)}
    return b"header." + base64.urlsafe_b64encode(json.dumps(payload).encode()).rstrip(b"=") + b".fixture"


class Issuer:
    def __init__(self, root, clock):
        self.root, self.clock = Path(root), clock
        self.failure = None
        self.candidate_override = None

    def verify(self, enrollment):
        if self.failure:
            raise CredentialError(self.failure)

    def issue(self, enrollment):
        count = self.root / "count"
        count.write_text(str(int(count.read_text() if count.exists() else "0") + 1))
        if self.failure:
            raise CredentialError(self.failure)
        result = {"client.pem": (self.root / "client.pem").read_bytes(),
                  "ca.pem": (self.root / "ca.pem").read_bytes(),
                  "connection.json": json.dumps({"clusters": [{"cluster": {
                      "server": "https://127.0.0.1:12345", "certificate-authority-data": "fixture",
                      "proxy-url": "private-admin-secret"}}],
                      "users": [{"user": {"client-key-data": "private-admin-secret"}}]}).encode()}
        for file, role, audience in [("kube.token", "controller", "kube"),
                                     ("api.token", "controller", "api.ate-system.svc"),
                                     ("publisher.token", "worker-publisher", "kube")]:
            result[file] = token(enrollment["accounts"][role]["principal"], audience, self.clock())
        if self.candidate_override:
            result.update(self.candidate_override)
        return result


def concurrent_ensure(state, root):
    Manager(state, Issuer(root, time.time)).ensure()


def hold_lock(state, ready):
    with (Path(state) / "admin/credentials.lock").open("a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        ready.send(True)
        time.sleep(60)


class Credentials(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(prefix="abra-credential-test-")
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.state = self.root / "state"
        self.now = [time.time()]
        self.clock = lambda: self.now[0]
        subprocess.run(["openssl", "req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "2",
                        "-keyout", str(self.root / "key"), "-out", str(self.root / "ca.pem"),
                        "-subj", "/CN=credential-test", "-addext", "basicConstraints=critical,CA:TRUE",
                        "-addext", "subjectAltName=URI:spiffe://fixture/controller"],
                       check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        (self.root / "client.pem").write_bytes((self.root / "key").read_bytes() + (self.root / "ca.pem").read_bytes())
        self.enrollment = {"cluster_uid": "cluster-one", "kube_audience": "kube",
                           "router_identity": "spiffe://fixture/controller",
                           "accounts": {role: {"principal": "system:serviceaccount:abra-client:" + role}
                                        for role in ["controller", "worker-publisher"]}}
        write_json(self.state / "admin/credential-enrollment.json", self.enrollment)
        write_json(self.state / "client/credential-enrollment.json", {"schema_version": 1, "cluster_uid": "cluster-one"})
        self.issuer = Issuer(self.root, self.clock)
        self.manager = Manager(self.state, self.issuer, self.clock)

    def test_concurrent_refresh_and_incomplete_files_recover(self):
        processes = [multiprocessing.Process(target=concurrent_ensure, args=(self.state, self.root)) for _ in range(4)]
        for process in processes:
            process.start()
            self.addCleanup(lambda p=process: p.kill() if p.is_alive() else None)
        for process in processes:
            process.join(10)
            self.assertEqual(process.exitcode, 0)
        self.assertEqual((self.root / "count").read_text(), "1")
        (self.state / "client/kubeconfig").unlink()
        self.assertEqual(self.manager.ensure()["state"], "healthy")
        self.assertTrue((self.state / "client/kubeconfig").is_file())
        for path in (self.state / "client").iterdir():
            self.assertEqual(path.stat().st_mode & 0o777, 0o600)
            self.assertNotIn(b"private-admin-secret", path.read_bytes())
        for name in ["client", "publisher"]:
            config = read_json(self.state / name / "kubeconfig")
            self.assertEqual(list(config["users"][0]["user"]), ["tokenFile"])
            self.assertEqual(Path(config["users"][0]["user"]["tokenFile"]), self.state / name / "kube.token")

    def test_offline_expiry_recovers_and_invalid_candidates_keep_last_valid(self):
        first = self.manager.ensure()
        self.issuer.candidate_override = {"api.token": token("wrong-principal", "api.ate-system.svc", self.clock())}
        self.now[0] = first["renew_after"] + 1
        failure = self.manager.ensure()
        self.assertEqual(failure["state"], "degraded")
        self.assertEqual(failure["reason"], "invalid_candidate")
        self.assertEqual(failure["generation"], first["generation"])
        self.issuer.candidate_override = None
        self.now[0] = first["expires_at"] + 1
        recovered = self.manager.ensure()
        self.assertEqual(recovered["state"], "healthy")
        self.assertNotEqual(recovered["generation"], first["generation"])

    def test_outage_backoff_survives_process_recreation_and_expiry(self):
        self.issuer.failure = "issuer_unavailable"
        first = self.manager.ensure()
        self.assertEqual(first["state"], "waiting")
        self.assertEqual(Manager(self.state, self.issuer, self.clock).ensure(), first)
        self.assertEqual((self.root / "count").read_text(), "1")
        self.now[0] = first["retry_at"] + 1
        self.issuer.failure = None
        valid = self.manager.ensure()
        self.now[0] = valid["renew_after"] + 1
        self.issuer.failure = "issuer_unavailable"
        self.assertEqual(self.manager.ensure()["state"], "degraded")
        self.now[0] = valid["expires_at"] + 1
        self.assertEqual(self.manager.ensure()["state"], "waiting")

    def test_identity_conflict_requires_explicit_enrollment_recovery(self):
        first = self.manager.ensure()
        self.now[0] = first["renew_after"] + 1
        self.issuer.failure = "identity_conflict"
        conflict = self.manager.ensure()
        self.assertEqual(conflict["state"], "identity_conflict")
        self.issuer.failure = None
        self.now[0] += 600
        self.assertEqual(self.manager.ensure(), conflict)
        self.assertEqual(read_json(self.state / "client/metadata.json")["generation"], first["generation"])

    def test_wrong_audience_or_private_key_never_publish(self):
        candidate = self.issuer.issue(self.enrollment)
        candidate["api.token"] = token(self.enrollment["accounts"]["controller"]["principal"], "kube", self.clock())
        with self.assertRaises(CredentialError):
            validate(candidate, self.enrollment, self.clock())
        candidate = self.issuer.issue(self.enrollment)
        candidate["client.pem"] = (self.root / "ca.pem").read_bytes()
        with self.assertRaises(CredentialError):
            validate(candidate, self.enrollment, self.clock())
        self.assertFalse((self.state / "client/metadata.json").exists())

    def test_removed_enrollment_and_missing_principal_are_explicit_revocation(self):
        self.manager.ensure()
        (self.state / "admin/credential-enrollment.json").unlink()
        self.assertEqual(self.manager.ensure()["state"], "enrollment_revoked")
        write_json(self.state / "admin/credential-enrollment.json", self.enrollment)
        self.assertEqual(self.manager.ensure()["state"], "enrollment_revoked")
        self.issuer.failure = "enrollment_revoked"
        self.assertEqual(self.manager.ensure(force=True)["state"], "enrollment_revoked")
        self.assertEqual(self.manager.status()["state"], "enrollment_revoked")

    def test_killed_maintenance_owner_releases_lock_without_replacing_committed_generation(self):
        first = self.manager.ensure()
        receive, send = multiprocessing.Pipe(duplex=False)
        self.addCleanup(receive.close)
        self.addCleanup(send.close)
        owner = multiprocessing.Process(target=hold_lock, args=(self.state, send))
        owner.start()
        try:
            self.assertTrue(receive.poll(5))
            self.assertTrue(receive.recv())
            owner.kill()
            owner.join(5)
            self.assertFalse(owner.is_alive())
            after = Manager(self.state, self.issuer, self.clock).ensure()
            self.assertEqual(after["generation"], first["generation"])
            self.assertEqual((self.root / "count").read_text(), "1")
        finally:
            if owner.is_alive():
                owner.kill()
                owner.join(5)



if __name__ == "__main__":
    unittest.main()
