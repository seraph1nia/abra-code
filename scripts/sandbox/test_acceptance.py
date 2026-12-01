"""Regression coverage for ownership and failure cleanup, without Docker allocation."""
import importlib.util
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from unittest import mock
import uuid

spec = importlib.util.spec_from_file_location("acceptance", Path(__file__).with_name("acceptance.py"))
acceptance = importlib.util.module_from_spec(spec)
spec.loader.exec_module(acceptance)


class AcceptanceTests(unittest.TestCase):
    def test_evidence_scan_rejects_plaintext_model_and_native_credentials_without_echoing_them(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            state = root / "state"
            (state / "client").mkdir(parents=True)
            evidence = root / "evidence"
            evidence.mkdir()
            secret = "private-model-fixture-token"
            (state / "client/provider.json").write_text(json.dumps({"providers": {"fixture": {"settings": {"apiKey": secret}}}}))
            (state / "client/actor.key").write_bytes(b"private-native-key")
            actor = "abra-" + "a" * 44
            native = acceptance.hmac.new(b"private-native-key", actor.encode(), acceptance.hashlib.sha256).hexdigest()
            for value in [secret, native]:
                (evidence / "native.log").write_text(actor + " " + value)
                with self.assertRaises(RuntimeError) as error:
                    acceptance.assert_sanitized_evidence(evidence, state)
                self.assertNotIn(value, str(error.exception))
                self.assertNotIn(value, (evidence / "secret-scan.json").read_text())
            (evidence / "native.log").write_text(actor + " [redacted]")
            acceptance.assert_sanitized_evidence(evidence, state)
            self.assertEqual(json.loads((evidence / "secret-scan.json").read_text())["findings"], [])

    def test_pidfd_cleanup_only_stops_marked_children(self):
        if sys.platform != "linux" or not hasattr(os, "pidfd_open"):
            self.skipTest("Linux pidfds required by native acceptance")
        marker = uuid.uuid4().hex
        children = []
        try:
            for owned in [True, False]:
                env = dict(os.environ)
                env.pop(acceptance.MARKER, None)
                if owned:
                    env[acceptance.MARKER] = marker
                child = subprocess.Popen([sys.executable, "-u", "-c", "import time; print('ready', flush=True); time.sleep(60)"], env=env, stdout=subprocess.PIPE, text=True)
                children.append(child)
                self.assertEqual(child.stdout.readline().strip(), "ready")
            self.assertEqual(acceptance.stop_owned_processes(marker), [])
            self.assertLess(children[0].wait(timeout=5), 0)
            self.assertIsNone(children[1].poll())
        finally:
            for child in children:
                if child.poll() is None:
                    child.terminate()
                child.wait(timeout=5)
                child.stdout.close()

    def test_cleanup_keeps_recovery_state_on_failure_and_only_deletes_owned_names(self):
        with tempfile.TemporaryDirectory() as temp:
            evidence = Path(temp) / "evidence"
            evidence.mkdir()
            run = acceptance.Acceptance(evidence, "k3d")
            self.assertTrue(Path(run.env["TMPDIR"]).is_relative_to(run.root))
            self.assertEqual(run.env["TMPDIR"], run.env["ABRACODE_TEST_INSTALL_ROOT"])
            run.allocated = True
            run.tag = "localhost:12345/abra-worker:" + run.cluster
            volume_exists = True
            image_exists = True
            failed = True
            calls = []

            def command(name, argv, **_kwargs):
                nonlocal volume_exists, image_exists
                calls.append((name, list(map(str, argv))))
                if name == "delete-cluster" and failed:
                    raise RuntimeError("fixture deletion denied")
                if name == "delete-actor-volume":
                    volume_exists = False
                if name == "delete-worker-tag":
                    image_exists = False

            def execute(argv, **_kwargs):
                return subprocess.CompletedProcess(argv, 0 if (image_exists if argv[1] == "image" else volume_exists) else 1, stderr="no such " + argv[1])

            try:
                with mock.patch.object(run, "command", side_effect=command), mock.patch.object(acceptance.subprocess, "run", side_effect=execute), mock.patch.object(acceptance.subprocess, "check_output", side_effect=lambda *_args, **_kwargs: json.dumps([{"name": run.cluster}] if failed else [])):
                    self.assertFalse(run.cleanup())
                    self.assertTrue(run.root.exists())
                    proof = json.loads((evidence / "cleanup.json").read_text())
                    self.assertFalse(proof["cluster_absent"])
                    self.assertTrue(proof["errors"])
                    failed = False
                    self.assertTrue(run.cleanup())
                    self.assertFalse(run.root.exists())
                for name, argv in calls:
                    if name == "delete-cluster":
                        self.assertEqual(argv[-1], run.cluster)
                    elif name == "delete-actor-volume":
                        self.assertEqual(argv[-1], "abra-" + run.cluster + "-ate")
                    elif name == "delete-worker-tag":
                        self.assertEqual(argv[-1], run.tag)
            finally:
                if run.root.exists():
                    acceptance.shutil.rmtree(run.root)

    def test_termination_runs_final_cleanup_and_retains_failed_summary(self):
        with tempfile.TemporaryDirectory() as temp:
            profile = Path(temp) / "provider.json"
            profile.write_text("{}")
            evidence = Path(temp) / "evidence"
            driver = """
import importlib.util, os, signal, sys
from pathlib import Path
s = importlib.util.spec_from_file_location('acceptance', sys.argv[1])
a = importlib.util.module_from_spec(s); s.loader.exec_module(a)
a.preflight = lambda *_args: None
a.Acceptance.run = lambda *_args: os.kill(os.getpid(), signal.SIGTERM)
def cleanup(run):
    a.shutil.rmtree(run.root)
    a.write_json(run.evidence / 'cleanup.json', {'complete': True})
    return True
a.Acceptance.cleanup = cleanup
sys.argv = ['acceptance', '--provider-profile', sys.argv[2], '--k3d', 'fixture-k3d', '--evidence', sys.argv[3]]
sys.exit(a.main())
"""
            result = subprocess.run([sys.executable, "-B", "-c", driver, str(Path(acceptance.__file__)), str(profile), str(evidence)], stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, timeout=10)
            self.assertEqual(result.returncode, 1, result.stderr)
            summary = json.loads((evidence / "summary.json").read_text())
            self.assertFalse(summary["passed"])
            self.assertTrue(summary["cleanup_complete"])
            self.assertIn("signal", summary["error"])
            self.assertFalse(Path(json.loads((evidence / "run.json").read_text())["private_root"]).exists())

    def test_docker_unavailability_is_not_absence_proof(self):
        with mock.patch.object(acceptance.subprocess, "run", return_value=subprocess.CompletedProcess([], 1, stderr="permission denied")):
            with self.assertRaisesRegex(RuntimeError, "Could not inspect"):
                acceptance.docker_present("volume", "fixture")
        with mock.patch.object(acceptance.subprocess, "run", return_value=subprocess.CompletedProcess([], 1, stderr="Error response from daemon: No such volume: fixture")):
            self.assertFalse(acceptance.docker_present("volume", "fixture"))

    def test_failed_and_timed_out_commands_keep_reviewable_results(self):
        with tempfile.TemporaryDirectory() as temp:
            evidence = Path(temp) / "evidence"
            evidence.mkdir()
            run = acceptance.Acceptance(evidence, "k3d")
            try:
                with self.assertRaisesRegex(RuntimeError, "failed"):
                    run.command("fails", [sys.executable, "-c", "raise SystemExit(7)"])
                with self.assertRaisesRegex(RuntimeError, "failed"):
                    run.command("times-out", [sys.executable, "-c", "import time; time.sleep(60)"], timeout=0.1)
                result = json.loads((evidence / "steps/00-fails/result.json").read_text())
                self.assertEqual(result["exit_code"], 7)
                self.assertIsNotNone(json.loads((evidence / "steps/01-times-out/result.json").read_text())["exit_code"])
                self.assertEqual(acceptance.stop_owned_processes(run.marker), [])
            finally:
                acceptance.shutil.rmtree(run.root)


if __name__ == "__main__":
    unittest.main()
