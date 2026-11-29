#!/usr/bin/env python3
"""Refresh the existing scoped sandbox credentials on demand. No daemon or CA rotation."""
import base64
import datetime
import fcntl
import json
import os
import re
import subprocess
import sys
import time
import uuid
from pathlib import Path
sys.dont_write_bytecode = True


class CredentialError(Exception):
    def __init__(self, code):
        self.code = code
        super().__init__(code)


def command(args, data=None, timeout=15):
    try:
        result = subprocess.run(args, input=data, stdout=subprocess.PIPE,
                                stderr=subprocess.PIPE, timeout=timeout, check=True)
        return result.stdout
    except (subprocess.SubprocessError, OSError):
        # kubectl/openssl errors can quote submitted credentials. Retain only a code.
        raise CredentialError("issuer_unavailable") from None


def atomic(path, value):
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
    temp = path.with_name(path.name + "." + uuid.uuid4().hex)
    try:
        fd = os.open(temp, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
        with os.fdopen(fd, "wb") as target:
            target.write(value if isinstance(value, bytes) else value.encode())
            target.flush()
            os.fsync(target.fileno())
        os.replace(temp, path)
        directory = os.open(path.parent, os.O_RDONLY | os.O_DIRECTORY)
        try:
            os.fsync(directory)
        finally:
            os.close(directory)
    finally:
        temp.unlink(missing_ok=True)


def write_json(path, value):
    atomic(path, json.dumps(value, sort_keys=True) + "\n")


def read_json(path):
    try:
        return json.loads(Path(path).read_text())
    except (OSError, ValueError):
        return None


def token_claims(value, principal, audience, now):
    try:
        claims = json.loads(base64.urlsafe_b64decode(value.strip().split(b".")[1] + b"=="))
        expiry = int(claims["exp"])
        issued = int(claims["iat"])
        audiences = claims["aud"]
        if isinstance(audiences, str):
            audiences = [audiences]
        valid = (claims["sub"] == principal and expiry > now + 10
                 and issued <= now + 30 and expiry > issued
                 and bool(claims["iss"]) and audience in audiences)
    except (ValueError, TypeError, KeyError, IndexError):
        valid = False
    if not valid:
        raise CredentialError("invalid_candidate")
    return {"issued_at": issued, "expires_at": expiry, "audiences": audiences,
            "principal": principal, "issuer": claims["iss"]}


def certificate(value, now, uri=None, private=False):
    try:
        dates = command(["openssl", "x509", "-noout", "-dates"], value).decode()
        if private:
            public = command(["openssl", "x509", "-noout", "-pubkey"], value)
            if public != command(["openssl", "pkey", "-pubout"], value):
                raise CredentialError("invalid_candidate")
    except CredentialError:
        raise CredentialError("invalid_candidate") from None
    parsed = {}
    for line in dates.splitlines():
        key, text = line.split("=", 1)
        parsed[key] = datetime.datetime.strptime(text, "%b %d %H:%M:%S %Y %Z").replace(
            tzinfo=datetime.timezone.utc).timestamp()
    if parsed["notBefore"] > now + 30 or parsed["notAfter"] <= now + 10:
        raise CredentialError("invalid_candidate")
    if uri:
        san = command(["openssl", "x509", "-noout", "-ext", "subjectAltName"], value).decode()
        if re.findall(r"URI:([^,\s]+)", san) != [uri]:
            raise CredentialError("identity_conflict")
    return {"issued_at": int(parsed["notBefore"]), "expires_at": int(parsed["notAfter"])}


def validate(candidate, enrollment, now=None):
    now = time.time() if now is None else now
    if set(candidate) != {"kube.token", "api.token", "publisher.token", "client.pem", "ca.pem", "connection.json"}:
        raise CredentialError("invalid_candidate")
    accounts = enrollment["accounts"]
    tokens = {}
    for name, account, audience in [
        ("kube.token", "controller", enrollment["kube_audience"]),
        ("api.token", "controller", "api.ate-system.svc"),
        ("publisher.token", "worker-publisher", enrollment["kube_audience"]),
    ]:
        tokens[name] = token_claims(candidate[name], accounts[account]["principal"], audience, now)
    cert = certificate(candidate["client.pem"], now, enrollment["router_identity"], True)
    roots = re.findall(rb"-----BEGIN CERTIFICATE-----.*?-----END CERTIFICATE-----",
                       candidate["ca.pem"], re.S)
    if not roots:
        raise CredentialError("invalid_candidate")
    current_roots = []
    for root in roots:
        if b"CA:TRUE" not in command(["openssl", "x509", "-text", "-noout"], root):
            raise CredentialError("invalid_candidate")
        try:
            certificate(root, now)
            current_roots.append(root)
        except CredentialError:
            pass  # Expired overlap roots are retired, not retained as live trust.
    if not current_roots:
        raise CredentialError("invalid_candidate")
    candidate["ca.pem"] = b"\n".join(current_roots) + b"\n"
    connection = json.loads(candidate["connection.json"])["clusters"][0]["cluster"]
    if not connection.get("certificate-authority-data") or not connection.get("server", "").startswith("https://"):
        raise CredentialError("invalid_candidate")
    all_material = [*tokens.values(), cert]
    return {"schema_version": 1, "generation": uuid.uuid4().hex, "tokens": tokens,
            "certificate": cert, "expires_at": min(v["expires_at"] for v in all_material),
            "renew_after": min(v["expires_at"] - min(1800, (v["expires_at"] - v["issued_at"]) / 5)
                               for v in all_material),
            "cluster_uid": enrollment["cluster_uid"]}


def publish(state, candidate, metadata):
    state = Path(state)
    # Every replacement is independently valid for the same enrolled principal.
    # Publish metadata last so an interrupted refresh is retried on the next use.
    for name in ["kube.token", "api.token", "client.pem", "ca.pem"]:
        atomic(state / "client" / name, candidate[name])
    atomic(state / "publisher/kube.token", candidate["publisher.token"])
    raw = json.loads(candidate["connection.json"])["clusters"][0]["cluster"]
    for directory, account in [("client", "controller"), ("publisher", "worker-publisher")]:
        config = {"apiVersion": "v1", "kind": "Config", "current-context": "abra",
                  "clusters": [{"name": "abra", "cluster": {
                      "server": raw["server"], "certificate-authority-data": raw["certificate-authority-data"]}}],
                  "contexts": [{"name": "abra", "context": {"cluster": "abra", "namespace": "abra-client", "user": account}}],
                  "users": [{"name": account, "user": {"tokenFile": str(state / directory / "kube.token")}}]}
        write_json(state / directory / "kubeconfig", config)
    write_json(state / "client/metadata.json", metadata)


PIN = "20778a6dbb01f13024642851bb592bf67c9fec05"


class Platform:
    def __init__(self, state):
        self.state = Path(state)
        self.config = self.state / "admin/kubeconfig"

    def kube(self, *args, data=None):
        return command(["kubectl", "--kubeconfig", str(self.config),
                        "--request-timeout=10s", *args], data)

    def resource(self, kind, name, namespace=None):
        args = ["get", kind, name, "--ignore-not-found", "-o", "json"]
        if namespace:
            args += ["-n", namespace]
        result = self.kube(*args)
        if not result.strip():
            raise CredentialError("enrollment_revoked")
        return json.loads(result)

    def accounts(self):
        result = {}
        for name in ["controller", "worker-publisher"]:
            sa = self.resource("serviceaccount", name, "abra-client")
            result[name] = {"uid": sa["metadata"]["uid"],
                            "principal": "system:serviceaccount:abra-client:" + name}
        return result

    def enrollment(self, name):
        if not re.fullmatch(r"[a-z][a-z0-9-]{0,30}", name):
            raise CredentialError("identity_conflict")
        context = self.kube("config", "current-context").decode().strip()
        if context != "k3d-" + name:
            raise CredentialError("identity_conflict")
        node = "k3d-" + name + "-server-0"
        container = json.loads(command(["docker", "inspect", node]))[0]
        if container["Config"]["Labels"].get("k3d.cluster") != name:
            raise CredentialError("identity_conflict")
        uid = self.resource("namespace", "kube-system")["metadata"]["uid"]
        if (self.state / "admin/platform").read_text().strip() != uid + " " + PIN:
            raise CredentialError("identity_conflict")
        connection = json.loads(self.kube("config", "view", "--minify", "--raw", "-o", "json"))
        # Explicit allowlist: never copy administrator auth, exec plugins or paths.
        cluster = connection["clusters"][0]["cluster"]
        if not cluster.get("certificate-authority-data") or not cluster.get("server", "").startswith("https://"):
            raise CredentialError("invalid_candidate")
        sample = self.kube("-n", "abra-client", "create", "token", "controller", "--duration=10m")
        import base64
        claims = json.loads(base64.urlsafe_b64decode(sample.strip().split(b".")[1] + b"=="))
        audiences = claims["aud"]
        return {"schema_version": 1, "cluster_name": name, "cluster_uid": uid,
                "container_id": container["Id"], "node": node, "context": context,
                "accounts": self.accounts(), "kube_audience": audiences[0],
                "router_identity": "spiffe://cluster.local/ns/abra-client/sa/controller",
                "route_pod": "controller-tunnel"}

    def verify(self, enrollment):
        current = self.resource("namespace", "kube-system")["metadata"]["uid"]
        if current != enrollment["cluster_uid"] or self.accounts() != enrollment["accounts"]:
            raise CredentialError("identity_conflict")
        container = json.loads(command(["docker", "inspect", enrollment["node"]]))[0]
        if container["Id"] != enrollment["container_id"]:
            raise CredentialError("identity_conflict")

    def issue(self, enrollment):
        self.verify(enrollment)
        candidate = {}
        for name, account, audience in [
            ("kube.token", "controller", enrollment["kube_audience"]),
            ("api.token", "controller", "api.ate-system.svc"),
            ("publisher.token", "worker-publisher", enrollment["kube_audience"]),
        ]:
            token = self.kube("-n", "abra-client", "create", "token", account,
                              "--duration=8h", "--audience=" + audience)
            review = json.loads(self.kube("create", "--raw",
                "/apis/authentication.k8s.io/v1/tokenreviews", "-f", "-", data=json.dumps({
                    "apiVersion": "authentication.k8s.io/v1", "kind": "TokenReview",
                    "spec": {"token": token.decode().strip(), "audiences": [audience]}
                }).encode()))["status"]
            expected = enrollment["accounts"][account]
            if (not review.get("authenticated") or review["user"]["username"] != expected["principal"]
                    or review["user"]["uid"] != expected["uid"] or audience not in review["audiences"]):
                raise CredentialError("invalid_candidate")
            candidate[name] = token
        for name in ["client.pem", "ca.pem"]:
            candidate[name] = self.kube("-n", "abra-client", "exec", enrollment["route_pod"],
                                       "--", "cat", "/identity/" + name)
        raw = json.loads(self.kube("config", "view", "--minify", "--raw", "-o", "json"))
        cluster = raw["clusters"][0]["cluster"]
        candidate["connection.json"] = json.dumps({
            "apiVersion": "v1", "kind": "Config", "current-context": "abra",
            "clusters": [{"name": "abra", "cluster": {
                "server": cluster["server"], "certificate-authority-data": cluster["certificate-authority-data"]}}],
            "contexts": [{"name": "abra", "context": {"cluster": "abra", "namespace": "abra-client"}}],
        }).encode()
        self.verify(enrollment)
        return candidate


class Manager:
    def __init__(self, state, platform=None, clock=time.time):
        self.state = Path(state).resolve()
        self.platform = platform or Platform(self.state)
        self.clock = clock

    def status(self):
        value = read_json(self.state / "client/credential-health.json")
        if value and value["state"] in ("healthy", "degraded") and value["expires_at"] <= self.clock():
            return {**value, "state": "waiting", "reason": "credential_expired"}
        return value or {"schema_version": 1, "state": "enrollment_required",
                         "reason": "enrollment_required"}

    def ensure(self, enroll=None, force=False):
        admin = self.state / "admin"
        admin.mkdir(parents=True, exist_ok=True, mode=0o700)
        with (admin / "credentials.lock").open("a") as lock:
            fcntl.flock(lock, fcntl.LOCK_EX)
            enrollment = read_json(admin / "credential-enrollment.json")
            if enroll:
                proposed = self.platform.enrollment(enroll)
                if enrollment and proposed != enrollment:
                    raise CredentialError("identity_conflict")
                enrollment = proposed
                write_json(admin / "credential-enrollment.json", enrollment)
                write_json(self.state / "client/credential-enrollment.json", {
                    "schema_version": 1, "cluster_uid": enrollment["cluster_uid"],
                    "route_pod": enrollment["route_pod"]})
                force = True
            now = self.clock()
            if not enrollment:
                managed = (self.state / "client/credential-enrollment.json").exists()
                return self.terminal("enrollment_revoked" if managed else "enrollment_required", now)
            metadata = read_json(self.state / "client/metadata.json")
            if not all((self.state / path).is_file() for path in [
                    "client/kube.token", "client/api.token", "client/client.pem", "client/ca.pem",
                    "client/kubeconfig", "publisher/kube.token", "publisher/kubeconfig"]):
                metadata = None
            previous = self.status()
            if not force and previous["state"] in ("identity_conflict", "enrollment_revoked"):
                return previous
            if metadata and metadata["cluster_uid"] != enrollment["cluster_uid"]:
                return self.terminal("identity_conflict", now)
            if not force and previous.get("retry_at", 0) > now:
                if metadata and metadata["expires_at"] > now:
                    return previous
                return {**previous, "state": "waiting"}
            try:
                if not force and metadata and metadata["cluster_uid"] == enrollment["cluster_uid"]:
                    if metadata["renew_after"] > now and previous["state"] != "degraded":
                        self.platform.verify(enrollment)
                        return self.healthy(metadata, now)
                candidate = self.platform.issue(enrollment)
                metadata = validate(candidate, enrollment, now)
                publish(self.state, candidate, metadata)
                return self.healthy(metadata, now)
            except (CredentialError, OSError, ValueError, KeyError, TypeError) as error:
                reason = error.code if isinstance(error, CredentialError) else "invalid_candidate"
                failures = min(previous.get("failures", 0) + 1, 8)
                valid = metadata and metadata["expires_at"] > now
                health = {"schema_version": 1, "state": "degraded" if valid else "waiting",
                          "reason": reason, "failures": failures,
                          "retry_at": int(now + min(300, 5 * 2 ** failures)),
                          "checked_at": int(now), "expires_at": metadata["expires_at"] if metadata else None,
                          "generation": metadata["generation"] if metadata else None}
                if reason in ("identity_conflict", "enrollment_revoked"):
                    health["state"] = reason
                write_json(self.state / "client/credential-health.json", health)
                return health

    def terminal(self, state, now):
        health = {"schema_version": 1, "state": state, "reason": state,
                  "checked_at": int(now)}
        write_json(self.state / "client/credential-health.json", health)
        return health

    def healthy(self, metadata, now):
        health = {"schema_version": 1, "state": "healthy", "generation": metadata["generation"],
                  "expires_at": metadata["expires_at"], "renew_after": metadata["renew_after"],
                  "checked_at": int(now), "cluster_uid": metadata["cluster_uid"]}
        write_json(self.state / "client/credential-health.json", health)
        return health


if __name__ == "__main__":
    os.umask(0o077)
    try:
        if len(sys.argv) not in (3, 4) or sys.argv[1] not in ("enroll", "ensure", "refresh", "status"):
            raise CredentialError("invalid_request")
        action, state = sys.argv[1:3]
        if Path(state).resolve() != Path(__file__).resolve().parent.parent:
            raise CredentialError("invalid_state")
        manager = Manager(state)
        result = manager.status() if action == "status" else manager.ensure(
            enroll=sys.argv[3] if action == "enroll" and len(sys.argv) == 4 else None,
            force=action == "refresh")
        print(json.dumps(result))
        sys.exit(0 if result["state"] in ("healthy", "degraded") else 1)
    except (CredentialError, OSError, ValueError, KeyError) as error:
        print(json.dumps({"schema_version": 1, "state": "waiting",
                          "reason": error.code if isinstance(error, CredentialError) else "invalid_state"}))
        sys.exit(1)
