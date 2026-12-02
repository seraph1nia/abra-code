"""Private atomic material and standard token/certificate validation; no issuer authority."""
import base64
import datetime
import json
import os
import re
import subprocess
import time
import uuid
from pathlib import Path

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
    if set(candidate) != {"kube.token", "api.token", "client.pem", "ca.pem", "connection.json"}:
        raise CredentialError("invalid_candidate")
    tokens = {}
    for name, audience in [("kube.token",enrollment["kube_audience"]),("api.token","api.ate-system.svc")]:
        tokens[name]=token_claims(candidate[name],enrollment["principal"],audience,now)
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
    raw = json.loads(candidate["connection.json"])["clusters"][0]["cluster"]
    for directory, account in [("client", "controller")]:
        config = {"apiVersion": "v1", "kind": "Config", "current-context": "abra",
                  "clusters": [{"name": "abra", "cluster": {
                      "server": raw["server"], "certificate-authority-data": raw["certificate-authority-data"]}}],
                  "contexts": [{"name": "abra", "context": {"cluster": "abra", "namespace": "abra-client", "user": account}}],
                  "users": [{"name": account, "user": {"tokenFile": str(state / directory / "kube.token")}}]}
        write_json(state / directory / "kubeconfig", config)
    write_json(state / "client/metadata.json", metadata)

