#!/usr/bin/env python3

import hashlib
import importlib.util
import json
import re
import tempfile
import unittest
from collections import Counter
from pathlib import Path
from unittest.mock import patch

SCRIPT = Path(__file__).resolve().parents[1] / "mods/company-agents/session-history.py"
SPEC = importlib.util.spec_from_file_location("session_history", SCRIPT)
scanner = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(scanner)

PARENT = "10000000-0000-4000-8000-000000000001"
CHILD = "10000000-0000-4000-8000-000000000002"
CODEX = "10000000-0000-4000-8000-000000000003"
GEMINI = "10000000-0000-4000-8000-000000000004"
LEGACY_GEMINI = "10000000-0000-4000-8000-000000000005"
OUTSIDE = "10000000-0000-4000-8000-000000000006"


class SessionHistoryTest(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.home = Path(temporary.name).resolve()
        self.project = self.home / "Example project"
        self.worktree = self.project / ".claude/worktrees/example"
        self.other_project = self.home / "Different project"
        for folder in (self.worktree, self.other_project):
            folder.mkdir(parents=True)
        self.claude = self.home / ".claude"
        self.codex = self.home / ".codex"
        self.gemini = self.home / ".gemini"
        self.metadata = self.home / "Library/Application Support/Claude/claude-code-sessions/account/profile"
        self.record("local_parent", PARENT, self.project)
        self.record("local_child", CHILD, self.worktree, parent="local_parent")

    def save(self, path, *rows):
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text("".join(json.dumps(row) + "\n" for row in rows), encoding="utf-8")

    def record(self, key, session_id, folder, parent=None, **fields):
        row = {"sessionId": key, "cliSessionId": session_id, "title": key, "cwd": str(folder), **fields}
        if parent:
            row["spawnedFrom"] = {"sessionId": parent}
        self.save(self.metadata / f"{key}.json", row)

    def claude_log(self, session_id, folder, name=None):
        key = name or re.sub(r"[^A-Za-z0-9]", "-", str(folder))
        path = self.claude / "projects" / key / f"{session_id}.jsonl"
        self.save(path, {"type": "user", "sessionId": session_id, "cwd": str(folder)})
        return path

    def codex_log(self, session_id, folder, *events):
        path = self.codex / "sessions/2026/01/01" / f"rollout-{session_id}.jsonl"
        self.save(path, {"type": "session_meta", "payload": {"id": session_id, "cwd": str(folder)}}, *events)
        return path

    def gemini_log(self, config, session_id):
        self.save(config / "projects.json", {"projects": {str(self.project): "example-project"}})
        self.save(config / "tmp/example-project/chats/session-test.jsonl", {"sessionId": session_id})

    def history(self, folder=None, focused=None, live=None):
        with patch.dict("os.environ", {
            "CLAUDE_CONFIG_DIR": str(self.claude),
            "CODEX_HOME": str(self.codex),
            "GEMINI_CLI_HOME": str(self.home),
        }):
            return scanner.load_sessions(
                {"folders": [str(folder or self.project)], "focused": focused, "live": live or []}, self.home
            )

    def test_unified_sources_link_children_and_preserve_worktrees(self):
        self.claude_log(PARENT, self.project)
        self.claude_log(CHILD, self.worktree)
        self.save(self.claude / "sessions/42.json", {"sessionId": CHILD})
        for session_id, folder in ((CODEX, self.project), (OUTSIDE, self.other_project)):
            self.save(self.codex / "sessions/2026/01/01" / f"rollout-{session_id}.jsonl",
                      {"type": "session_meta", "payload": {"id": session_id, "cwd": str(folder), "source": "cli"}})
        self.save(self.codex / "session_index.jsonl", {"id": CODEX, "thread_name": "Codex title"})
        self.save(self.gemini / "projects.json", {"projects": {str(self.project): "example-project"}})
        self.save(self.gemini / "tmp/example-project/chats/session-current.jsonl",
                  {"sessionId": GEMINI}, {"$set": {"summary": "Gemini title"}})
        legacy_folder = hashlib.sha256(str(self.project).encode()).hexdigest()
        self.save(self.gemini / "tmp" / legacy_folder / "chats/session-legacy.json",
                  {"sessionId": LEGACY_GEMINI, "messages": [{"type": "user", "content": "Legacy Gemini"}]})

        rows = self.history(focused="t2", live=[
            {"address": "t1", "provider": "claude", "pid": 42},
            {"address": "t2", "provider": "claude", "pid": 42},
            {"address": "t3", "provider": "codex", "argv": ["codex", "resume", CODEX]},
        ])
        by_id = {row["cliId"]: row for row in rows}
        self.assertEqual(set(by_id), {PARENT, CODEX, GEMINI, LEGACY_GEMINI})
        child, = by_id[PARENT]["children"]
        self.assertEqual(child["cliId"], CHILD)
        self.assertEqual(child["folder"], str(self.worktree))
        self.assertTrue(child["available"] and child["active"])
        self.assertEqual(child["terminal"], "t2")
        self.assertEqual(by_id[CODEX]["terminal"], "t3")
        self.assertEqual(by_id[GEMINI]["title"], "Gemini title")
        self.assertEqual(by_id[LEGACY_GEMINI]["title"], "Legacy Gemini")

    def test_missing_parent_transcript_keeps_family_visible(self):
        self.claude_log(CHILD, self.worktree, name="duplicate-a")
        self.claude_log(CHILD, self.worktree, name="duplicate-b")
        self.record("local_parent", None, self.project)
        self.record("local_archived", OUTSIDE, self.worktree, parent="local_parent", isArchived=True)
        self.claude_log(OUTSIDE, self.worktree)
        parent, = self.history()
        self.assertEqual(parent["title"], "local_parent")
        self.assertFalse(parent["available"])
        child, = parent["children"]
        self.assertEqual(child["cliId"], CHILD)
        self.assertFalse(child["available"])
        self.assertEqual(child["children"], [])

    def test_claude_uses_the_newest_title_across_read_windows(self):
        path = self.claude_log(PARENT, self.project)
        self.save(
            path,
            {"type": "user", "cwd": str(self.project)},
            {"type": "custom-title", "customTitle": "First title"},
            {"type": "assistant", "content": "x" * (scanner.READ_BYTES * 3)},
            {"type": "custom-title", "customTitle": "Latest title"},
        )
        parent, = self.history()
        self.assertEqual(parent["title"], "Latest title")

    def test_codex_reads_events_only_for_matching_sessions_without_an_index_title(self):
        local = self.codex_log(CODEX, self.project,
                               {"type": "event_msg", "payload": {"type": "user_message", "message": "Local task"}})
        self.codex_log(OUTSIDE, self.other_project,
                       {"type": "event_msg", "payload": {"message": "x" * (scanner.READ_BYTES * 2)}})
        with patch.object(scanner, "json_lines", wraps=scanner.json_lines) as read_events:
            row, = scanner.codex_rows(self.codex, {self.project})
        read_events.assert_called_once_with(local)
        self.assertEqual(row["title"], "Local task")

        self.save(self.codex / "session_index.jsonl", {"id": CODEX, "thread_name": "Saved Codex title"})
        with patch.object(scanner, "json_lines") as read_events:
            row, = scanner.codex_rows(self.codex, {self.project})
        read_events.assert_not_called()
        self.assertEqual(row["title"], "Saved Codex title")

    def test_unreadable_gemini_store_keeps_other_providers_and_seatbelt_history(self):
        self.claude_log(PARENT, self.project)
        self.codex_log(CODEX, self.project)
        self.gemini_log(self.gemini, GEMINI)
        self.gemini_log(self.home / ".cache/.gemini", LEGACY_GEMINI)
        original_iterdir = Path.iterdir

        def iterdir(path):
            if path == self.gemini / "tmp":
                raise PermissionError(path)
            return original_iterdir(path)

        with patch.object(Path, "iterdir", iterdir):
            rows = self.history()
        by_id = {row["cliId"]: row for row in rows}
        self.assertEqual(set(by_id), {PARENT, CODEX, LEGACY_GEMINI})
        self.assertEqual(by_id[LEGACY_GEMINI]["geminiSandbox"], "sandbox-exec")

    def test_idle_gemini_uses_session_start_even_without_resume_arguments(self):
        self.gemini_log(self.gemini, GEMINI)
        live = {"address": "t7", "provider": "gemini", "pid": 41, "argv": ["gemini"],
                "folder": str(self.project)}
        scanner.record_gemini_session(
            {"hook_event_name": "SessionStart", "session_id": GEMINI}, self.home, "t7", 42
        )
        request = {"folder": str(self.project), "cliId": GEMINI, "live": [live]}
        with patch.object(scanner.os, "getpgid", return_value=41), \
                patch.object(scanner.subprocess, "run", wraps=scanner.subprocess.run) as command:
            row = next(row for row in self.history(live=[live], focused="t7") if row["cliId"] == GEMINI)
            found = scanner.find_gemini_terminal(request, self.home)
        self.assertEqual(row["terminal"], "t7")
        self.assertTrue(row["active"])
        self.assertEqual(found, {"terminal": "t7", "uncertain": False})
        self.assertFalse(any(Path(call.args[0][0]).name == "lsof" for call in command.call_args_list))

        with patch.object(scanner.os, "getpgid", side_effect=ProcessLookupError):
            found = scanner.find_gemini_terminal(request, self.home)
        self.assertEqual(found, {"terminal": None, "uncertain": True})

    def test_cycles_and_missing_parents_keep_each_row_reachable(self):
        def row(name, parent, updated):
            return {"id": name, "_parent": parent, "updated": updated, "children": []}

        entries = {item["id"]: item for item in (
            row("a", "b", 1), row("b", "a", 2), row("orphan", "missing", 3),
            row("parent", None, 4), row("child", "parent", 10),
        )}
        roots = scanner.nested_rows(entries)

        def walk(items):
            for item in items:
                yield item["id"]
                yield from walk(item["children"])

        self.assertEqual(Counter(walk(roots)), Counter(entries.keys()))
        self.assertEqual(roots[0]["id"], "parent")

    def test_pi_and_opencode_scan_and_match_the_explicitly_resumed_tab(self):
        path = self.home / ".pi/agent/sessions/project/pi session.jsonl"
        self.save(path, {"type": "session", "id": PARENT, "cwd": str(self.project)})
        self.save(self.home / ".omp/agent/sessions/project/omp.jsonl",
                  {"type": "session", "id": PARENT, "cwd": str(self.project)})
        self.save(self.home / ".local/share/opencode/storage/session/global/ses_ABC.json",
                  {"id": "ses_ABC", "title": "OpenCode task", "directory": str(self.project)})
        live = [
            {"provider": "pi", "address": "t1", "argv": ["pi", "--session", str(path)]},
            {"provider": "opencode", "address": "t2", "argv": ["opencode", "-s", "ses_ABC"]},
        ]
        with patch.dict("os.environ", {"XDG_DATA_HOME": "", "OPENCODE_DB": "",
                                       "PI_CODING_AGENT_DIR": "", "PI_CODING_AGENT_SESSION_DIR": ""}):
            rows = {row["id"]: row for row in self.history(live=live, focused="t2")}
        self.assertEqual(rows[f"pi:{PARENT}"]["terminal"], "t1")
        self.assertIsNone(rows[f"pi:omp:{PARENT}"]["terminal"])
        self.assertTrue(rows["opencode:ses_ABC"]["active"])

    def test_opencode_displayed_session_takes_precedence_over_launch_arguments(self):
        rows = [{"id": f"opencode:{value}", "provider": "opencode", "_log": None}
                for value in ("ses_Opened", "ses_Displayed")]
        term = {"provider": "opencode", "address": "t2", "pid": 12, "argv": ["opencode", "-s", "ses_Opened"]}
        def live(label):
            return scanner.running_sessions([{**term, "sessionLabel": label}], rows, self.claude, None, self.home)
        self.assertEqual(live("12:ses_Displayed"), {"opencode:ses_Displayed": "t2"})
        self.assertEqual(live("12:none"), {})
        with patch.object(scanner.os, "getpgid", side_effect=ProcessLookupError):
            self.assertEqual(live("13:ses_Displayed"), {"opencode:ses_Opened": "t2"})


if __name__ == "__main__":
    unittest.main()
