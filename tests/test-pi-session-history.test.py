#!/usr/bin/env python3

import importlib.util
import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

SCRIPT = Path(__file__).resolve().parents[1] / "mods/company-agents/session-history.py"
SPEC = importlib.util.spec_from_file_location("session_history", SCRIPT)
scanner = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(scanner)

SESSION = "10000000-0000-4000-8000-000000000009"


class PiSessionHistoryTest(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.home = Path(temp.name).resolve()
        self.project = self.home / "source code"
        self.project.mkdir()
        self.sessions = self.home / ".pi/agent/sessions"

    def write(self, filename, *records):
        path = self.sessions / "encoded-project" / filename
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text("".join(json.dumps(record) + "\n" for record in records), encoding="utf-8")
        return path

    def header(self, **fields):
        return {"type": "session", "version": 3, "id": SESSION, "cwd": str(self.project), **fields}

    def test_latest_name_at_tail_and_exact_transcript(self):
        path = self.write("with spaces.jsonl", self.header(),
                          {"type": "session_info", "name": "First name"},
                          {"type": "message", "message": {"role": "assistant", "content": "x" * scanner.READ_BYTES}},
                          {"type": "session_info", "name": "Final name"})
        row, = scanner.pi_rows(self.sessions, {self.project})
        self.assertEqual((row["id"], row["cliId"], row["folder"], row["title"]),
                         (f"pi:{SESSION}", SESSION, str(self.project), "Final name"))
        self.assertEqual((row["piCommand"], row["sessionPath"], row["available"]), ("pi", str(path), True))

    def test_user_prompt_and_project_filter_use_header(self):
        subdir = self.project / "service"
        subdir.mkdir()
        self.write("session.jsonl", self.header(cwd=str(subdir), id="custom-id"),
                   {"type": "message", "message": {"role": "assistant", "content": "Do not use"}},
                   {"type": "message", "message": {"role": "user", "content": [{"type": "text", "text": "A prompt"}]}})
        self.write("outside.jsonl", self.header(cwd=str(self.home)))
        self.write("relative.jsonl", self.header(cwd="relative"))
        self.write("invalid.jsonl", self.header(id=[]))
        self.write("non-session.jsonl", {"type": "custom", "id": SESSION, "cwd": str(self.project)})
        row, = scanner.pi_rows(self.sessions, {self.project})
        self.assertEqual((row["cliId"], row["title"], row["folder"]), ("custom-id", "A prompt", str(subdir)))

    def test_omp_title_slot_and_legacy_header_title(self):
        path = self.write("recent.jsonl", {"type": "title", "v": 1, "title": "Current name", "pad": "",
                                          "updatedAt": "2026-12-01T12:00:00Z"},
                          self.header(title="Old name", piCommand="from-file"))
        self.write("older.jsonl", self.header(id="legacy", title="Stored title"))
        rows = {row["cliId"]: row for row in scanner.pi_rows(self.sessions, {self.project}, "omp")}
        row = rows[SESSION]
        self.assertEqual((row["provider"], row["id"], row["title"], row["piCommand"], row["sessionPath"]),
                         ("pi", f"pi:omp:{SESSION}", "Current name", "omp", str(path)))
        self.assertEqual(rows["legacy"]["title"], "Stored title")

    def test_invalid_cwd_does_not_hide_valid_siblings(self):
        loop = self.project / "loop"
        loop.symlink_to(loop)
        self.write("broken.jsonl", self.header(cwd=str(loop)))
        self.write("null.jsonl", self.header(cwd=str(self.project) + "\0broken"))
        self.write("valid.jsonl", self.header())
        row, = scanner.pi_rows(self.sessions, {self.project})
        self.assertEqual(row["cliId"], SESSION)

    def test_xdg_omp_history(self):
        data = self.home / "xdg-data"
        self.sessions = data / "omp/sessions"
        self.write("omp.jsonl", self.header())
        with patch.dict("os.environ", {"XDG_DATA_HOME": str(data)}, clear=True):
            row, = scanner.load_sessions({"folders": [str(self.project)]}, self.home)
        self.assertEqual((row["piCommand"], row["id"]), ("omp", f"pi:omp:{SESSION}"))

    def test_plain_terminal_requires_writable_transcript_or_held_omp_lock(self):
        transcript = self.write("session.jsonl", self.header())
        lock_dir = self.home / ".omp/run/session-owners"
        lock = lock_dir / SESSION
        # lsof's NUL-terminated field format separates file records with newlines.
        def fd(path, access="u", lock_mode=" "):
            return f"f3\0a{access}\0l{lock_mode}\0n{path}\0\n"

        for command, records, visible in (
            ("pi", fd(transcript, "w"), True), ("pi", fd(transcript, "r"), False),
            ("omp", fd(lock, lock_mode="W"), True), ("omp", fd(lock), False),
            ("omp", fd(lock, lock_mode="W") + fd(lock_dir / "other", lock_mode="W"), False),
            ("omp", fd(self.project / "session-owners" / SESSION, lock_mode="W"), False),
        ):
            with self.subTest(command=command, records=records):
                row, = scanner.pi_rows(self.sessions, {self.project}, command)
                terminal = {"address": "t1", "provider": command, "pid": 42, "argv": [command]}
                with patch("subprocess.run") as run, patch.dict("os.environ", {}, clear=True):
                    run.return_value.stdout = f"p42\0\n{records}"
                    run.return_value.returncode = 0
                    live = scanner.running_sessions([terminal], [row], self.home, None, self.home, self.home)
                self.assertEqual(live, {row["id"]: "t1"} if visible else {})


if __name__ == "__main__":
    unittest.main()
