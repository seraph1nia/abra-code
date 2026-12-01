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
import hashlib
import hmac
import base64
import re

REPO = Path(__file__).resolve().parents[2]
MARKER = "ABRACODE_ACCEPTANCE_RUN"
CASES = [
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
    ("ax-operations", "ax-operations.test.ts", None),
]


def write_json(path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_suffix(path.suffix + ".tmp")
    temporary.write_text(json.dumps(value, indent=2) + "\n")
    temporary.replace(path)


def assert_sanitized_evidence(evidence, state):
    """Check retained text without printing or persisting any credential values."""
    profile = json.loads((state / "client/provider.json").read_text())
    secrets = [value.get("settings", {}).get("apiKey") for value in profile.get("providers", {}).values()]
    texts = [(path, path.read_text(errors="replace")) for path in evidence.rglob("*") if path.is_file() and path.suffix in [".json", ".log", ".txt"]]
    names = {name for _, content in texts for name in re.findall(r"\babra-[0-9a-f]{40,64}\b", content)}
    key = state / "client/actor.key"
    if key.exists():
        for name in names:
            password = hmac.new(key.read_bytes(), name.encode(), hashlib.sha256).hexdigest()
            secrets.extend([password, base64.b64encode(("opencode:" + password).encode()).decode()])
    findings = [str(path.relative_to(evidence)) for path, content in texts if any(secret and len(secret) >= 8 and secret in content for secret in secrets)]
    write_json(evidence / "secret-scan.json", {"text_files_checked": len(texts), "actor_passwords_checked": len(names), "findings": findings})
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


def preflight(profile, k3d):
    if sys.platform != "linux" or not hasattr(os, "pidfd_open") or not hasattr(signal, "pidfd_send_signal"):
        raise RuntimeError("Disposable k3d acceptance requires Linux with pidfd support")
    for tool in ["bash", "docker", "kubectl", "go", "git", "openssl", "jq", "flock", "pnpm", k3d]:
        if not shutil.which(tool):
            raise RuntimeError("Missing prerequisite: " + tool)
    data = json.loads(profile.read_text())
    provider = data.get("providers", {}).get("abra-gateway", {})
    if "abra-apply" not in provider.get("models", {}):
        raise RuntimeError("Select an existing provider.json containing abra-gateway/abra-apply")
    if not (REPO / "node_modules/.bin/vp").is_file():
        raise RuntimeError("Install frozen pnpm dependencies before acceptance")
    subprocess.run(["docker", "info"], check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    version = subprocess.check_output([k3d, "version"], text=True)
    if "k3d version v5.9.0" not in version:
        raise RuntimeError("Use pinned k3d v5.9.0")
    gateway = subprocess.check_output([
        "docker", "ps", "-q", "--filter", "label=com.docker.compose.project=abracode-llm",
        "--filter", "label=com.docker.compose.service=litellm", "--filter", "label=com.docker.compose.oneoff=False",
    ], text=True).split()
    if len(gateway) != 1:
        raise RuntimeError("Start the existing local model gateway before acceptance (scripts/sandbox/gateway/manage.sh up)")


def docker_present(kind, name):
    result = subprocess.run(["docker", kind, "inspect", name], stdout=subprocess.DEVNULL, stderr=subprocess.PIPE, text=True)
    if result.returncode == 0:
        return True
    if "no such " + kind in (result.stderr or "").lower():
        return False
    raise RuntimeError("Could not inspect owned " + kind + ": " + name)


class Acceptance:
    def __init__(self, evidence, k3d, cases=None, backend="substrate"):
        self.marker = uuid.uuid4().hex
        self.cluster = "abra-accept-" + self.marker[:10]
        self.root = Path(tempfile.mkdtemp(prefix=self.cluster + "-"))
        self.state = self.root / "state"
        self.evidence = evidence
        self.k3d = k3d
        fixtures = self.root / "fixtures"
        fixtures.mkdir(mode=0o700)
        self.env = {**os.environ, MARKER: self.marker, "TMPDIR": str(fixtures), "ABRACODE_TEST_INSTALL_ROOT": str(fixtures)}
        self.env["PATH"] = str(Path(shutil.which(k3d) or k3d).resolve().parent) + os.pathsep + self.env["PATH"]
        # Never inherit another deployment's route or harness selection.
        for name in ["ABRA_SANDBOX_STATE", "ABRA_WORKER_TEMPLATE", "ABRA_DIRECT_WORKER_TEMPLATE", "ABRA_API_PORT", "ABRA_ROUTER_PORT", "ABRACODE_TEST_JOURNEY", "ABRACODE_TEST_EVIDENCE_DIR", "ABRA_CODING_ENVIRONMENT"]:
            self.env.pop(name, None)
        self.children = []
        self.allocated = False
        self.tag = None
        self.extra_tags = []
        self.backend = backend
        self.ports = []
        self.results = []
        self.cases = cases if cases is not None else CASES
        self.steps = 0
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
        return ["kubectl", "--kubeconfig", self.state / "admin/kubeconfig", *args]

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

    def run(self, profile):
        self.command("browser-build", ["pnpm", "web:build"])
        clusters = json.loads(subprocess.check_output([self.k3d, "cluster", "list", "-o", "json"], text=True))
        if any(c["name"] == self.cluster for c in clusters):
            raise RuntimeError("Generated acceptance cluster name is already in use")
        self.allocated = True  # Register cleanup before bootstrap can allocate anything.
        self.command("bootstrap", ["bash", REPO / "scripts/sandbox/bootstrap.sh", self.cluster, self.state], timeout=1200)
        self.env["KUBECONFIG"] = str(self.state / "admin/kubeconfig")
        self.command("four-workers", self.kubectl("-n", "abra-workers", "patch", "workerpool/lightweight", "--type=merge", '-p={"spec":{"replicas":4}}'))
        self.command("workers-ready", self.kubectl("-n", "abra-workers", "wait", "--for=jsonpath={.status.readyReplicas}=4", "workerpool/lightweight", "--timeout=5m"))
        # Only network plumbing in this run's cluster; configure_provider would mint a key.
        code = "import importlib.util; from pathlib import Path; s=importlib.util.spec_from_file_location('gateway', 'scripts/sandbox/gateway/connect.py'); m=importlib.util.module_from_spec(s); s.loader.exec_module(m); m.connect_cluster(Path(__import__('sys').argv[1]))"
        self.command("gateway-route", [sys.executable, "-B", "-c", code, self.state])
        shutil.copyfile(profile, self.state / "client/provider.json")
        (self.state / "client/provider.json").chmod(0o600)
        api = self.forward("api-forward", "abra-client", "pod/controller-tunnel", 8443)
        router = self.forward("router-forward", "ate-system", "service/atenet-router", 8444)
        registry = self.forward("registry-forward", "ate-system", "service/kind-registry", 5000)
        self.env.update(ABRA_SANDBOX_STATE=str(self.state), ABRA_API_PORT=str(api), ABRA_ROUTER_PORT=str(router))
        self.tag = f"localhost:{registry}/abra-worker:{self.cluster}"
        self.command("worker-build", ["docker", "build", "-f", "scripts/sandbox/worker/Dockerfile", "-t", self.tag, "."], timeout=1200)
        pushed = self.command("worker-push", ["docker", "push", self.tag])
        import re
        match = re.search(r"digest: (sha256:[a-f0-9]{64})", pushed)
        if not match:
            raise RuntimeError("Image push did not report its immutable digest")
        template = "worker-" + match[1][7:55]
        self.command("publish-template", ["bash", "scripts/sandbox/publish-template.sh", self.tag + "@" + match[1]], timeout=360)
        self.env["ABRA_WORKER_TEMPLATE"] = template
        self.env["ABRA_DIRECT_WORKER_TEMPLATE"] = template
        write_json(self.evidence / "worker.json", {"image_digest": match[1], "template": template, "api_port": api, "router_port": router})
        if self.backend == "ax":
            from ax_install import install
            install(self, self.tag + "@" + match[1])
        for name, file, journey in self.cases:
            if name.startswith("ax-") and self.backend != "ax":
                continue
            directory = self.evidence / name
            directory.mkdir()
            env = {**self.env, "ABRACODE_TEST_EVIDENCE_DIR": str(directory)}
            if journey:
                env["ABRACODE_TEST_JOURNEY"] = journey
            result = {"case": name, "passed": False}
            try:
                self.command(name, ["pnpm", "test:one", "packages/runtime/tests/extended/" + file, "--maxWorkers=1"], timeout=720, env=env)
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
        remaining = self.command("remaining-actors", [self.state / "bin/kubectl-ate", "--kubeconfig", self.state / "client/kubeconfig", "--token-file", self.state / "client/api.token", "--endpoint", "127.0.0.1:" + str(api), "get", "actors", "-a", "abra-lightweight", "-o", "json"])

        if json.loads(remaining).get("actors"):
            raise RuntimeError("Fixture actors remain after native tests")
        if self.backend == "ax":
            environment = json.loads(self.env["ABRA_CODING_ENVIRONMENT"])
            final_port = self.forward("ax-final-api-forward", "ax-system", "service/ax-server", 8080)
            tasks = self.command("remaining-ax-tasks", [self.state / "bin/ax", "--server", f"127.0.0.1:{final_port}", "-a", environment["atespace"], "get", "tasks"])
            if len(tasks.strip().splitlines()) != 1:
                raise RuntimeError("Fixture AX Tasks remain after native tests")
            write_json(self.evidence / "final-inventory.json", {"actors": [], "tasks": [], "shared_workspace": environment["workspace"], "shared_gateway": environment["gateway"], "shared_template": environment["template"]})
        assert_sanitized_evidence(self.evidence, self.state)
        failures = [result["case"] for result in self.results if not result["passed"]]
        if failures:
            raise RuntimeError("Native cases failed: " + ", ".join(failures))

    def cleanup(self):
        if self.backend == "ax" and self.allocated:
            try:
                self.command("ax-final-server-observation", self.kubectl("-n", "ax-system", "logs", "deployment/ax-server", "--tail=200"), timeout=15)
            except Exception as error:
                write_json(self.evidence / "ax-final-observation.json", {"unavailable": str(error)})
        live = stop_owned_processes(self.marker)
        for child in self.children:
            try:
                child.wait(timeout=5)
            except subprocess.TimeoutExpired:
                live.append(child.pid)
        failures = []
        def clean(name, args):
            try:
                self.command(name, args, timeout=120)
            except Exception as error:
                failures.append(str(error))
        if self.allocated:
            clean("delete-cluster", [self.k3d, "cluster", "delete", self.cluster])
            # k3d intentionally preserves named user volumes.
            volume = "abra-" + self.cluster + "-ate"
            if docker_present("volume", volume):
                clean("delete-actor-volume", ["docker", "volume", "rm", volume])
        if self.tag and docker_present("image", self.tag):
            clean("delete-worker-tag", ["docker", "image", "rm", self.tag])
        for tag in self.extra_tags:
            if docker_present("image", tag):
                clean("delete-ax-tag", ["docker", "image", "rm", tag])
        ports_closed = True
        for port in self.ports:
            with socket.socket() as sock:
                ports_closed &= sock.connect_ex(("127.0.0.1", port)) != 0
        remaining = subprocess.check_output([self.k3d, "cluster", "list", "-o", "json"], env=self.env, text=True)
        absent = all(c["name"] != self.cluster for c in json.loads(remaining))
        volume_absent = not docker_present("volume", "abra-" + self.cluster + "-ate")
        image_absent = (not self.tag or not docker_present("image", self.tag)) and all(not docker_present("image", tag) for tag in self.extra_tags)
        if not failures and absent and volume_absent and image_absent and not live and ports_closed:
            shutil.rmtree(self.root)
        result = {"cluster_absent": absent, "actor_volume_absent": volume_absent, "image_tag_removed": image_absent, "owned_children_not_live": not live, "forward_ports_closed": ports_closed, "private_state_removed": not self.root.exists(), "errors": failures}
        write_json(self.evidence / "cleanup.json", result)
        return all(value for key, value in result.items() if key != "errors") and not failures


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--provider-profile", type=Path, required=True, help="Existing private provider.json with abra-gateway/abra-apply; copied, never modified")
    parser.add_argument("--k3d", help="Pinned k3d v5.9.0 executable")
    parser.add_argument("--evidence", type=Path, help="New directory outside private state; retained after cleanup")
    parser.add_argument("--case", action="append", choices=[case[0] for case in CASES], help="Run only these cases; repeat to select several (default: all)")
    parser.add_argument("--check", action="store_true", help="Read-only prerequisite check")
    parser.add_argument("--backend", choices=["substrate", "ax", "both"], default="substrate", help="Coding backend for the same disposable native fixtures")
    args = parser.parse_args()
    profile = args.provider_profile.resolve(strict=True)
    k3d = args.k3d or shutil.which("k3d") or str(profile.parent.parent / "bin/k3d")
    preflight(profile, k3d)
    if args.check:
        print("Native acceptance prerequisites passed")
        return 0
    os.umask(0o077)
    evidence = args.evidence.resolve() if args.evidence else Path(tempfile.mkdtemp(prefix="abra-acceptance-evidence-"))
    if args.evidence:
        evidence.mkdir(parents=True, exist_ok=False)
    if args.backend == "both":
        # Separate clusters and private credentials; the case list and entry point are identical.
        results = []
        child = None
        cancelled = False
        def cancel_comparison(signum, _frame):
            nonlocal cancelled
            cancelled = True
            if child is not None and child.poll() is None:
                child.send_signal(signum)
        for sig in (signal.SIGTERM, signal.SIGINT):
            signal.signal(sig, cancel_comparison)
        for backend in ["substrate", "ax"]:
            if cancelled:
                break
            command = [sys.executable, "-B", __file__, "--provider-profile", str(profile), "--k3d", k3d, "--backend", backend, "--evidence", str(evidence / backend)]
            for case in args.case or []:
                command.extend(["--case", case])
            child = subprocess.Popen(command)
            code = child.wait()
            results.append({"backend": backend, "exit_code": code})
        passed = not cancelled and len(results) == 2 and all(result["exit_code"] == 0 for result in results)
        write_json(evidence / "comparison.json", {"results": results, "passed": passed, "cancelled": cancelled})
        return 0 if passed else 1
    cases = [case for case in CASES if not args.case or case[0] in args.case]
    run = Acceptance(evidence, k3d, cases, backend=args.backend)
    print("Evidence: " + str(evidence), flush=True)
    def interrupted(signum, _frame):
        raise InterruptedError("Native acceptance interrupted by signal " + str(signum))
    for sig in (signal.SIGTERM, signal.SIGINT):
        signal.signal(sig, interrupted)
    error = None
    try:
        run.run(profile)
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
