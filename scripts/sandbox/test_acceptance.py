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
    def test_evidence_scan_rejects_plaintext_model_credentials_without_echoing_them(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            state = root / "state"
            (state / "client").mkdir(parents=True)
            evidence = root / "evidence"
            evidence.mkdir()
            secret = "private-model-fixture-token"
            (state / "client/provider.json").write_text(json.dumps({"providers": {"fixture": {"settings": {"apiKey": secret}}}}))
            for value in [secret]:
                (evidence / "native.log").write_text("model " + value)
                with self.assertRaises(RuntimeError) as error:
                    acceptance.assert_sanitized_evidence(evidence, state)
                self.assertNotIn(value, str(error.exception))
                self.assertNotIn(value, (evidence / "secret-scan.json").read_text())
            (evidence / "native.log").write_text("model [redacted]")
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

    def test_cleanup_preserves_cluster_when_current_gateway_cannot_be_returned(self):
        with tempfile.TemporaryDirectory() as temp:
            evidence=Path(temp)/"evidence";evidence.mkdir();run=acceptance.Acceptance(evidence,"/fixture/ax");run.allocated=True;run.gateway_transferred=True
            calls=[]
            try:
                with mock.patch.object(run,"return_gateway",side_effect=RuntimeError("denied")),mock.patch.object(run,"command",side_effect=lambda *a,**k:calls.append(a)),mock.patch.object(acceptance.subprocess,"check_output",return_value="owned-node"):
                    self.assertFalse(run.cleanup())
                self.assertTrue(run.root.exists());self.assertEqual(calls,[])
            finally:acceptance.shutil.rmtree(run.root)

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
sys.argv = ['acceptance', '--gateway-state', str(Path(sys.argv[2]).parent), '--gateway-kubeconfig', sys.argv[2], '--ax', '/fixture/ax', '--evidence', sys.argv[3]]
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
            run = acceptance.Acceptance(evidence, "/fixture/ax")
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
