#!/usr/bin/env python3
"""Renew only the enrolled controller's own short-lived credentials. No admin access."""
import base64
import fcntl
import json
import os
from pathlib import Path
import sys
import time
from ax_credential_support import atomic, write_json, read_json, command, token_claims, certificate, CredentialError


def ensure(state):
    enrollment = read_json(state / "client/credential-enrollment.json")
    if not enrollment:
        raise CredentialError("enrollment_required")
    config = state / "client/kubeconfig"
    def kube(*args):
        return command(["kubectl", "--kubeconfig", str(config), "--request-timeout=5s", *args])
    who = json.loads(kube("auth", "whoami", "-o", "json"))["status"]["userInfo"]
    if who["username"] != enrollment["principal"]:
        raise CredentialError("identity_conflict")
    metadata = read_json(state / "client/metadata.json")
    now = time.time()
    if not metadata or metadata["renew_after"] <= now:
        kube_token = kube("-n", "abra-client", "create", "token", "controller", "--duration=8h")
        audience = json.loads(base64.urlsafe_b64decode(kube_token.strip().split(b".")[1] + b"=="))["aud"][0]
        api_token = kube("-n", "abra-client", "create", "token", "controller", "--duration=8h", "--audience=api.ate-system.svc")
        claims = [token_claims(kube_token, who["username"], audience, now), token_claims(api_token, who["username"], "api.ate-system.svc", now)]
        native = kube("-n", "abra-client", "exec", "controller-tunnel", "--", "cat", "/identity/client.pem")
        cert = certificate(native, now, "spiffe://cluster.local/ns/abra-client/sa/controller", True)
        roots = kube("-n", "abra-client", "exec", "controller-tunnel", "--", "cat", "/identity/ca.pem")
        expiry = min(v["expires_at"] for v in [*claims, cert])
        for name, value in [("kube.token", kube_token), ("api.token", api_token), ("client.pem", native), ("ca.pem", roots)]:
            atomic(state / "client" / name, value)
        metadata = {"expires_at": expiry, "renew_after": min(v["issued_at"] + (v["expires_at"]-v["issued_at"]) * .8 for v in [*claims, cert]), "cluster_uid": enrollment["cluster_uid"]}
        write_json(state / "client/metadata.json", metadata)
    health = {"schema_version": 1, "state": "healthy", "checked_at": int(now), **metadata}
    write_json(state / "client/credential-health.json", health)
    return health


if __name__ == "__main__":
    os.umask(0o077)
    try:
        if len(sys.argv) != 3 or sys.argv[1] != "ensure": raise CredentialError("invalid_request")
        state = Path(sys.argv[2]).resolve()
        if state != Path(__file__).resolve().parent.parent: raise CredentialError("invalid_state")
        with (state / "client/credentials.lock").open("a") as lock:
            fcntl.flock(lock, fcntl.LOCK_EX)
            print(json.dumps(ensure(state)))
    except (OSError, KeyError, ValueError, CredentialError) as error:
        print(json.dumps({"schema_version": 1, "state": "waiting", "reason": error.code if isinstance(error, CredentialError) else "invalid_state"}))
        sys.exit(1)
