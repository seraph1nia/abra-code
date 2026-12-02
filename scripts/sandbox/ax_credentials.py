#!/usr/bin/env python3
"""Renew only the captured controller's own short-lived credentials; no admin or model Secret access."""
import base64
import fcntl
import json
import os
from pathlib import Path
import sys
import time
from credential_material import atomic,write_json,read_json,command,token_claims,certificate,CredentialError,validate,publish

class NativeIssuer:
    def __init__(self,state):self.state=Path(state)
    def kube(self,*args):return command(["kubectl","--kubeconfig",str(self.state/"client/kubeconfig"),"--request-timeout=5s",*args])
    def verify(self,e):
        who=json.loads(self.kube("auth","whoami","-o","json"))["status"]["userInfo"]
        if who["username"]!=e["principal"] or who["uid"]!=e["principal_uid"]:raise CredentialError("identity_conflict")
        installation=self.kube("get","namespace","ax-system","-o","jsonpath={.metadata.uid}").decode()
        if installation!=e["cluster_uid"]:raise CredentialError("identity_conflict")
    def issue(self,e):
        self.verify(e)
        candidate={}
        for name,audience in [("kube.token",e["kube_audience"]),("api.token","api.ate-system.svc")]:
            candidate[name]=self.kube("-n","abra-client","create","token","controller","--duration=8h","--audience="+audience)
        for name in ["client.pem","ca.pem"]:candidate[name]=self.kube("-n","abra-client","exec",e["route_pod"],"--","cat","/identity/"+name)
        raw=json.loads(self.kube("config","view","--minify","--raw","-o","json"))
        candidate["connection.json"]=json.dumps({"clusters":raw["clusters"]}).encode()
        self.verify(e)
        return candidate

class Manager:
    def __init__(self, state, issuer=None, clock=time.time):
        self.state = Path(state).resolve()
        self.issuer = issuer or NativeIssuer(self.state)
        self.clock = clock

    def status(self):
        value = read_json(self.state / "client/credential-health.json")
        if value and value["state"] in ("healthy", "degraded") and value["expires_at"] <= self.clock():
            return {**value, "state": "waiting", "reason": "credential_expired"}
        return value or {"schema_version": 1, "state": "enrollment_required",
                         "reason": "enrollment_required"}

    def ensure(self, force=False):
        client = self.state / "client"
        client.mkdir(parents=True, exist_ok=True, mode=0o700)
        with (client / "credentials.lock").open("a") as lock:
            os.chmod(client / "credentials.lock",0o600)
            fcntl.flock(lock, fcntl.LOCK_EX)
            enrollment = read_json(client / "credential-enrollment.json")
            now = self.clock()
            if not enrollment:
                managed = (self.state / "client/metadata.json").exists()
                return self.terminal("enrollment_revoked" if managed else "enrollment_required", now)
            metadata = read_json(self.state / "client/metadata.json")
            if not all((self.state / path).is_file() for path in [
                    "client/kube.token", "client/api.token", "client/client.pem", "client/ca.pem",
                    "client/kubeconfig"]):
                metadata = None
            if metadata and "generation" not in metadata: metadata = None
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
                        self.issuer.verify(enrollment)
                        return self.healthy(metadata, now)
                candidate = self.issuer.issue(enrollment)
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

if __name__=="__main__":
    os.umask(0o077)
    try:
        if len(sys.argv)!=3 or sys.argv[1] not in ("ensure","refresh","status"):raise CredentialError("invalid_request")
        state=Path(sys.argv[2]).resolve()
        if state!=Path(__file__).resolve().parent.parent:raise CredentialError("invalid_state")
        manager=Manager(state)
        result=manager.status() if sys.argv[1]=="status" else manager.ensure(force=sys.argv[1]=="refresh")
        print(json.dumps(result));sys.exit(0 if result["state"] in ("healthy","degraded") else 1)
    except (OSError,ValueError,KeyError,CredentialError):
        print(json.dumps({"schema_version":1,"state":"waiting","reason":"invalid_state_or_native_access_unavailable"}));sys.exit(1)
