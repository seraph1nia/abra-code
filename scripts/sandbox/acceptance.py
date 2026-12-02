#!/usr/bin/env python3
"""Disposable native acceptance. No shared cluster or credential mutation."""
import argparse
import json
import os
from pathlib import Path
import shutil
import signal
import socket
import subprocess
import sys
import tempfile
import time
import uuid
import re

REPO = Path(__file__).resolve().parents[2]
def source_manifest():
    import hashlib
    paths = subprocess.check_output(["git", "ls-files", "--cached", "--others", "--exclude-standard", "-z"], cwd=REPO).decode().split("\0")
    result = {}
    for name in sorted(set(paths)):
        if not name or not (name.split("/")[0] in ("packages", "apps", "scripts") or ("/" not in name and Path(name).suffix in (".json", ".yaml", ".ts", ".mts"))):
            continue
        path = REPO / name
        if path.is_symlink(): value = ("link:" + os.readlink(path)).encode()
        elif path.is_file(): value = path.read_bytes()
        else: value = b"absent"
        result[name] = hashlib.sha256(value).hexdigest()
    return result


MARKER = "ABRACODE_ACCEPTANCE_RUN"
CASES = [
    ("ax-local-operation", "ax-local-operation.test.ts", None),
    ("ax-operations", "ax-operations.test.ts", None),
    ("sandbox-continuity", "sandbox-continuity.test.ts", None),
    ("sandbox-policy", "sandbox-policy.test.ts", None),
    ("actor-connection", "actor-connection.test.ts", None),
    ("sandbox-history", "sandbox-history.test.ts", None),
    ("verifier-custody", "verifier-custody.test.ts", None),
    ("sandbox-research", "native.test.ts", "sandbox-research"),
    ("preview-ingress", "preview-ingress.test.ts", None),
    ("sandbox-previews", "sandbox-previews.test.ts", None),
    ("sandbox-setup", "native.test.ts", "sandbox-setup"),
    ("sandbox-gateway", "native.test.ts", "sandbox-gateway"),
    ("sandbox-repair", "native.test.ts", "sandbox-repair"),
    ("sandbox-issue", "native.test.ts", "sandbox-issue"),

]


def write_json(path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_suffix(path.suffix + ".tmp")
    temporary.write_text(json.dumps(value, indent=2) + "\n")
    temporary.replace(path)


def assert_sanitized_evidence(evidence, state):
    """Check retained text without printing or persisting any credential values."""
    import base64,tarfile
    secrets=[]
    if (state/"private.json").exists():
        private=json.loads((state/"private.json").read_text());secrets += [private[k] for k in ['master_key','db_password','database_url']]
    if (state/"scoped.key").exists():secrets.append((state/"scoped.key").read_text().strip())
    if (state/"login.tar").exists():
        with tarfile.open(state/"login.tar") as archive:
            member=next(m for m in archive.getmembers() if m.name.lstrip('./')=='auth.json')
            auth=json.load(archive.extractfile(member));secrets += [auth[k] for k in ['access_token','refresh_token','id_token'] if auth.get(k)]
    # Fixtures can also supply explicit key material for the scan regression.
    if (state/"client/provider.json").exists():
        profile=json.loads((state/"client/provider.json").read_text());secrets += [v.get('settings',{}).get('apiKey') for v in profile.get('providers',{}).values()]
    secrets=[v for v in secrets if v and len(v)>=8 and v!='ax-placeholder']
    secrets += [base64.b64encode(v.encode()).decode() for v in list(secrets)]
    texts = [(path, path.read_text(errors="replace")) for path in evidence.rglob("*") if path.is_file() and path.suffix in [".json", ".log", ".txt"]]
    findings = [str(path.relative_to(evidence)) for path, content in texts if any(secret and len(secret) >= 8 and secret in content for secret in secrets)]
    write_json(evidence / "secret-scan.json", {"text_files_checked": len(texts), "findings": findings})
    if findings:
        raise RuntimeError("Private credentials appeared in retained evidence; inspect the private finding paths before exporting")


def stop_owned_processes(marker):
    """Use pidfds: marker checks and signal delivery cannot hit a reused PID."""
    handles = []
    for entry in Path("/proc").iterdir():
        if not entry.name.isdigit() or int(entry.name) == os.getpid():
            continue
        fd = None
        try:
            fd = os.pidfd_open(int(entry.name))
            if entry.stat().st_uid != os.getuid():
                continue
            if (MARKER + "=" + marker).encode() not in (entry / "environ").read_bytes().split(b"\0"):
                continue
            signal.pidfd_send_signal(fd, signal.SIGTERM)
            handles.append((int(entry.name), fd))
            fd = None
        except (FileNotFoundError, ProcessLookupError, PermissionError):
            pass
        finally:
            if fd is not None:
                os.close(fd)
    deadline = time.monotonic() + 5
    while handles and time.monotonic() < deadline:
        import select
        if all(select.select([fd], [], [], 0)[0] for _, fd in handles):
            break
        time.sleep(0.1)
    live = []
    for pid, fd in handles:
        try:
            import select
            if not select.select([fd], [], [], 0)[0]:
                signal.pidfd_send_signal(fd, signal.SIGKILL)
                if not select.select([fd], [], [], 5)[0]:
                    live.append(pid)
        except ProcessLookupError:
            pass
        finally:
            os.close(fd)
    return live


def preflight(state, ax):
    if sys.platform != "linux" or not hasattr(os,"pidfd_open"): raise RuntimeError("Native acceptance requires Linux pidfds")
    for tool in ["docker","kubectl","git","openssl","pnpm",ax]:
        if not shutil.which(tool): raise RuntimeError("Missing prerequisite: "+tool)
    if not (state/"private.json").is_file() or not (state/"scoped.key").is_file(): raise RuntimeError("Select the private current native gateway state")
    subprocess.run(["docker","info"],check=True,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
    from ax_worker import RELEASE
    if ("ax version "+RELEASE["ax_tag"]) not in subprocess.check_output([ax,"version"],text=True):raise RuntimeError("Use the supported stock AX executable before native acceptance")


def docker_present(kind, name):
    result = subprocess.run(["docker", kind, "inspect", name], stdout=subprocess.DEVNULL, stderr=subprocess.PIPE, text=True)
    if result.returncode == 0:
        return True
    if "no such " + kind in (result.stderr or "").lower():
        return False
    raise RuntimeError("Could not inspect owned " + kind + ": " + name)


class Acceptance:
    def __init__(self, evidence, ax, cases=None):
        self.marker = uuid.uuid4().hex
        self.cluster = "abra-accept-" + self.marker[:10]
        self.root = Path(tempfile.mkdtemp(prefix=self.cluster + "-"))
        self.state = self.root / "state"
        self.evidence = evidence
        self.ax = ax
        self.admin = self.root / "admin.kubeconfig"
        self.context = "kind-"+self.cluster
        self.gateway = self.root / "gateway"
        self.gateway_source = None
        self.gateway_source_config = None
        self.gateway_transferred = False
        self.gateway_returned = False
        fixtures = self.root / "fixtures"
        fixtures.mkdir(mode=0o700)
        self.env = {**os.environ, MARKER: self.marker, "TMPDIR": str(fixtures), "ABRACODE_TEST_INSTALL_ROOT": str(fixtures)}
        self.env["PATH"] = str(Path(ax).resolve().parent) + os.pathsep + self.env["PATH"]
        self.env["KUBECONFIG"] = str(self.admin)
        self.env["ABRA_AX_BIN"] = str(Path(ax).resolve())
        self.env["ABRA_AX_ADMIN_KUBECONFIG"] = str(self.admin)
        # Never inherit another deployment's route or harness selection.
        for name in ["ABRA_SANDBOX_STATE", "ABRA_WORKER_TEMPLATE", "ABRA_DIRECT_WORKER_TEMPLATE", "ABRA_API_PORT", "ABRA_ROUTER_PORT", "ABRACODE_TEST_JOURNEY", "ABRACODE_TEST_EVIDENCE_DIR", "ABRA_CODING_ENVIRONMENT"]:
            self.env.pop(name, None)
        self.children = []
        self.allocated = False
        self.tag = None
        self.extra_tags = []
        self.ports = []
        self.results = []
        self.cases = cases if cases is not None else CASES
        self.steps = 0
        self.source = source_manifest()
        write_json(evidence / "source-manifest.json", self.source)
        write_json(evidence / "run.json", {"cluster": self.cluster, "private_root": str(self.root), "marker": self.marker, "source_revision": subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=REPO, text=True).strip()})

    def command(self, name, args, *, timeout=600, background=False, env=None, cwd=REPO):
        directory = self.evidence / "steps" / (str(self.steps).zfill(2) + "-" + name)
        self.steps += 1
        directory.mkdir(parents=True)
        write_json(directory / "command.json", {"argv": list(map(str, args)), "cwd": str(cwd), "timeout_seconds": timeout})
        print(name + " …", flush=True)
        with (directory / "run.log").open("w") as log:
            child = subprocess.Popen(list(map(str, args)), cwd=cwd, env=env or self.env,
                                     stdout=log, stderr=subprocess.STDOUT, start_new_session=True)
        self.children.append(child)
        if background:
            return child
        started = time.monotonic()
        try:
            code = child.wait(timeout=timeout)
        except subprocess.TimeoutExpired:
            os.killpg(child.pid, signal.SIGTERM)
            try:
                child.wait(timeout=5)
            except subprocess.TimeoutExpired:
                os.killpg(child.pid, signal.SIGKILL)
                child.wait()
            code = 124
        finally:
            write_json(directory / "result.json", {"exit_code": child.poll(), "seconds": round(time.monotonic() - started, 2)})
        if code:
            raise RuntimeError(name + " failed; see " + str(directory / "run.log"))
        return (directory / "run.log").read_text()

    def kubectl(self, *args):
        return ["kubectl", "--kubeconfig", self.admin, *args]

    def forward(self, name, namespace, target, remote):
        with socket.socket() as sock:
            sock.bind(("127.0.0.1", 0))
            port = sock.getsockname()[1]
        self.ports.append(port)
        log = self.evidence / "steps" / (str(self.steps).zfill(2) + "-" + name) / "run.log"
        child = self.command(name, self.kubectl("-n", namespace, "port-forward", "--address=127.0.0.1", target, f"{port}:{remote}"), background=True)
        deadline = time.monotonic() + 30
        while time.monotonic() < deadline:
            if child.poll() is not None:
                raise RuntimeError(name + " exited")
            with socket.socket() as sock:
                if f"Forwarding from 127.0.0.1:{port} ->" in log.read_text() and sock.connect_ex(("127.0.0.1", port)) == 0:
                    return port
            time.sleep(0.1)
        raise RuntimeError(name + " did not listen")

    def model(self, action, state=None, kubeconfig=None, backup=None):
        argv=["pnpm","ax:gateway",action,"--kubeconfig",kubeconfig or self.admin,"--context",self.context if not kubeconfig else "ax-local","--state",state or self.gateway]
        if backup: argv += ["--backup",backup]
        return self.command("gateway-"+action,argv,timeout=600)

    def run(self, source, source_config):
        self.gateway_source,self.gateway_source_config=source,source_config
        self.command("browser-build",["pnpm","web:build"])
        nodes=subprocess.check_output(["docker","ps","-a","--filter","label=io.x-k8s.kind.cluster="+self.cluster,"--format","{{.ID}}"],text=True).strip()
        if nodes: raise RuntimeError("Generated native cluster identity already exists")
        self.allocated=True
        self.command("native-start",[self.ax,"local","start","--name",self.cluster],timeout=900)
        from ax_worker import registry,publish
        registry()
        self.tag="localhost:5001/abra-worker:"+self.cluster
        self.extra_tags=[self.tag+"-base"]
        image=publish(lambda n,a:self.command(n,a,timeout=1200),self.tag)
        write_json(self.evidence/"worker-image.json",{"image":image})
        plan=json.loads((REPO/"scripts/sandbox/ax/plan.example.json").read_text())
        plan.update(admin_kubeconfig=str(self.admin),ax_cli=self.ax,ate_cli=str(Path(self.ax).parent/"kubectl-ate"),owner=self.cluster,cluster=self.cluster,context=self.context)
        plan["profile"]["containers"][0]["image"]=image
        for key in ["ax_port","api_port","router_port"]:
            with socket.socket() as sock:
                sock.bind(("127.0.0.1",0));plan["ports"][key]=sock.getsockname()[1]
        plan.pop("model_access")
        plan_path=self.root/"enrollment.json";write_json(plan_path,plan)
        self.env["ABRA_AX_ENROLLMENT_PLAN"]=str(plan_path)
        self.env["ABRA_AX_GATEWAY_STATE"]=str(self.gateway)
        self.command("native-enroll",["pnpm","ax:enroll",plan_path,"--state",self.state],timeout=300)
        self.env["ABRA_CODING_ENVIRONMENT"]=(self.state/"coding-execution.json").read_text()
        self.env["ABRA_ROUTER_PORT"]=str(plan["ports"]["router_port"])
        # Prove direct credential injection in the fresh installation before LiteLLM exists.
        self.command("direct-api-without-litellm",["pnpm","test:one","packages/runtime/tests/extended/ax-native-qualification.test.ts","--maxWorkers=1"],env={**self.env,"ABRACODE_TEST_EVIDENCE_DIR":str(self.evidence/"direct-api")},timeout=600)
        direct=json.loads((self.evidence/"direct-api/ax-native-qualification.json").read_text())
        if not direct['litellm_absent_during_direct_probe'] or not direct['native_default_credential_policy_preserved']:raise RuntimeError("Direct API injection was not proved without LiteLLM and preserved native grants")
        self.model("export",state=source,kubeconfig=source_config,backup=self.root/"gateway-before")
        self.gateway_transferred=True
        self.model("restore",backup=self.root/"gateway-before")
        self.model("probe")
        plan["model_access"]="subscription";write_json(plan_path,plan)
        self.command("subscription-enroll",["pnpm","ax:enroll",plan_path,"--state",self.state],timeout=300)
        self.command("subscription-qualify",["pnpm","ax:qualify",self.state/"coding-execution.json",REPO/"scripts/sandbox/ax/probes.example.json",self.evidence/"qualification"],timeout=600)
        if source_manifest()!=self.source: raise RuntimeError("Source changed during installation; rerun final acceptance")
        for name, file, journey in self.cases:
            directory = self.evidence / name
            directory.mkdir()
            env = {**self.env, "ABRACODE_TEST_EVIDENCE_DIR": str(directory)}
            if journey:
                env["ABRACODE_TEST_JOURNEY"] = journey
            result = {"case": name, "passed": False}
            try:
                self.command(name, ["pnpm", "test:one", "packages/runtime/tests/extended/" + file, "--maxWorkers=1"], timeout=1200 if name == "sandbox-issue" else 720, env=env)
                if journey:
                    proof = json.loads((directory / "native-engineering.json").read_text())
                    resources = json.loads((directory / "resources.json").read_text())
                    if proof["result"] != "pass" or not proof["cleanup_complete"] or resources["cleanup"] != "removed" or Path(resources["fixture_root"]).exists():
                        raise RuntimeError(name + " did not confirm native cleanup")
                result["passed"] = True
            except InterruptedError:
                raise
            except Exception as error:
                result["error"] = str(error)
            self.results.append(result)
        if source_manifest() != self.source:
            raise RuntimeError("Source changed during native cases; rerun the affected verification")
        tasks=self.command("remaining-ax-tasks",[self.ax,"--context",self.context,"get","tasks"])
        if len(tasks.strip().splitlines())!=1: raise RuntimeError("Fixture Tasks remain after acceptance")
        write_json(self.evidence/"final-inventory.json",{"tasks":[],"cluster":self.cluster})
        self.recreate()
        self.return_gateway()
        failures = [result["case"] for result in self.results if not result["passed"]]
        if failures:
            raise RuntimeError("Native cases failed: " + ", ".join(failures))

    def recreate(self):
        custody=self.root/"original-custody.json"
        self.command("capture-before-recreation",["pnpm","exec","tsx","packages/runtime/tests/helpers/ax-recreation.ts","capture",custody],timeout=180)
        self.model("export",backup=self.root/"gateway-before-recreation")
        self.command("native-delete-for-recovery",[self.ax,"local","delete","--name",self.cluster],timeout=180)
        self.command("native-recreate",[self.ax,"local","start","--name",self.cluster],timeout=900)
        self.command("refuse-old-custody",["pnpm","exec","tsx","packages/runtime/tests/helpers/ax-recreation.ts","refuse",custody],timeout=180)
        empty=self.command("new-installation-empty",[self.ax,"get","tasks"])
        if len(empty.strip().splitlines())!=1: raise RuntimeError("Old custody caused successor allocation")
        old=json.loads((self.state/"coding-execution.json").read_text())
        self.gateway=self.root/"gateway-recreated"
        self.model("restore",backup=self.root/"gateway-before-recreation")
        self.model("probe")
        self.state=self.root/"state-recreated"
        self.command("reenroll-new-installation",["pnpm","ax:enroll",self.root/"enrollment.json","--state",self.state],timeout=300)
        current=json.loads((self.state/"coding-execution.json").read_text())
        if current['installation_uid']==old['installation_uid']: raise RuntimeError("Recreated cluster did not establish a fresh installation identity")
        self.env["ABRA_CODING_ENVIRONMENT"]=json.dumps(current)
        self.env["ABRA_AX_GATEWAY_STATE"]=str(self.gateway)
        self.command("requalify-new-installation",["pnpm","ax:qualify",self.state/"coding-execution.json",REPO/"scripts/sandbox/ax/probes.example.json",self.evidence/"recreated-qualification"],timeout=600)
        write_json(self.evidence/"recreation.json",{"old_installation":old['installation_uid'],"new_installation":current['installation_uid'],"old_custody_refused":True,"latest_login_and_keys_restored":True,"new_qualification_required":True})

    def return_gateway(self):
        if not self.gateway_transferred or self.gateway_returned: return
        self.model("export",backup=self.root/"gateway-after")
        self.model("recover",state=self.gateway_source,kubeconfig=self.gateway_source_config,backup=self.root/"gateway-after")
        self.gateway_returned=True
        assert_sanitized_evidence(self.evidence,self.root/"gateway-before")
        assert_sanitized_evidence(self.evidence,self.root/"gateway-after")
        write_json(self.evidence/"gateway-transfer.json",{"single_writer":True,"latest_state_returned":True,"keys_preserved":True})

    def cleanup(self):
        failures=[]
        if self.gateway_transferred and not self.gateway_returned:
            try: self.return_gateway()
            except Exception: failures.append("Current gateway state could not be returned; preserve private cluster/state for explicit recovery")
        live=stop_owned_processes(self.marker)
        for child in self.children:
            try:child.wait(timeout=5)
            except subprocess.TimeoutExpired:live.append(child.pid)
        if self.allocated and not failures:
            try:self.command("delete-cluster",[self.ax,"local","delete","--name",self.cluster],timeout=180)
            except Exception as error:failures.append(str(error))
        absent=not subprocess.check_output(["docker","ps","-a","--filter","label=io.x-k8s.kind.cluster="+self.cluster,"--format","{{.ID}}"],text=True).strip()
        for tag in [self.tag,*self.extra_tags]:
            if tag and docker_present("image",tag) and absent:
                try:self.command("delete-worker-tag",["docker","image","rm",tag],timeout=60)
                except Exception as error:failures.append(str(error))
        if not failures and absent and not live: shutil.rmtree(self.root)
        result={"cluster_absent":absent,"owned_children_not_live":not live,"private_state_removed":not self.root.exists(),"gateway_current_state_preserved":not self.gateway_transferred or self.gateway_returned,"errors":failures}
        write_json(self.evidence/"cleanup.json",result)
        return all(v for k,v in result.items() if k!="errors") and not failures


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--gateway-state",type=Path,required=True,help="Current private native gateway state, quiesced during acceptance")
    parser.add_argument("--gateway-kubeconfig",type=Path,required=True)
    parser.add_argument("--ax",default=str(Path.home()/".ax/bin/ax"))
    parser.add_argument("--evidence", type=Path, help="New directory outside private state; retained after cleanup")
    parser.add_argument("--case", action="append", choices=[case[0] for case in CASES], help="Run only these cases; repeat to select several (default: all)")
    parser.add_argument("--check", action="store_true", help="Read-only prerequisite check")
    args = parser.parse_args()
    source=args.gateway_state.resolve(strict=True);source_config=args.gateway_kubeconfig.resolve(strict=True)
    preflight(source,args.ax)
    if args.check:
        print("Native acceptance prerequisites passed")
        return 0
    os.umask(0o077)
    evidence = args.evidence.resolve() if args.evidence else Path(tempfile.mkdtemp(prefix="abra-acceptance-evidence-"))
    if args.evidence:
        evidence.mkdir(parents=True, exist_ok=False)
    cases = [case for case in CASES if not args.case or case[0] in args.case]
    run = Acceptance(evidence, args.ax, cases)
    print("Evidence: " + str(evidence), flush=True)
    def interrupted(signum, _frame):
        raise InterruptedError("Native acceptance interrupted by signal " + str(signum))
    for sig in (signal.SIGTERM, signal.SIGINT):
        signal.signal(sig, interrupted)
    error = None
    try:
        run.run(source,source_config)
    except (Exception, SystemExit) as failure:
        error = str(failure)
    finally:
        for sig in (signal.SIGTERM, signal.SIGINT):
            signal.signal(sig, signal.SIG_IGN)
        try:
            cleaned = run.cleanup()
        except Exception as failure:
            cleaned = False
            write_json(evidence / "cleanup.json", {"complete": False, "error": str(failure)})
        write_json(evidence / "summary.json", {"passed": error is None and cleaned, "selected_cases": [case[0] for case in run.cases], "cases": run.results, "error": error, "cleanup_complete": cleaned})
    print("Native acceptance " + ("passed" if error is None and cleaned else "failed") + "; evidence: " + str(evidence))
    return 0 if error is None and cleaned else 1


if __name__ == "__main__":
    try:
        sys.exit(main())
    except (Exception, KeyboardInterrupt) as error:
        print(str(error), file=sys.stderr)
        sys.exit(1)
