#!/usr/bin/env python3

import importlib.util
import json
import sqlite3
import tempfile
import unittest
from contextlib import closing
from pathlib import Path
from unittest.mock import patch

SCRIPT = Path(__file__).resolve().parents[1] / "mods/company-agents/session-history.py"
SPEC = importlib.util.spec_from_file_location("session_history", SCRIPT)
scanner = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(scanner)


class OpenCodeHistoryTest(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.home = Path(temp.name).resolve()
        self.data = self.home / "OpenCode #1"
        self.project = self.home / "My project"
        self.project.mkdir()
        self.metadata = self.data / "storage/session/global"
        self.metadata.mkdir(parents=True)

    def legacy(self, session_id, **changes):
        path = self.metadata / f"{session_id}.json"
        value = {"id": session_id, "directory": str(self.project), "title": "Saved title",
                 "time": {"updated": 1700000000123}, **changes}
        path.write_text(json.dumps(value), encoding="utf-8")

    def rows(self, override=""):
        with patch.dict("os.environ", {"OPENCODE_DB": override}):
            return list(scanner.opencode_rows(self.data, {self.project}))

    def test_legacy_metadata_supplies_exact_resume_id_folder_and_timestamp(self):
        self.legacy("ses_Local1")
        self.legacy("ses_Other", directory=str(self.home))
        self.legacy("ses_Wrong", id="ses_Mismatch")
        self.legacy("ses_Archived", time={"archived": 10})
        self.legacy("ses_Broken", directory="relative")
        self.legacy("ses_Invalid", directory="/invalid\0path")
        (self.metadata / "ses_Unreadable.json").write_text("{")
        row, = self.rows()
        self.assertEqual((row["id"], row["cliId"], row["title"], row["folder"], row["updated"]),
                         ("opencode:ses_Local1", "ses_Local1", "Saved title", str(self.project), 1700000000.123))
        self.assertTrue(row["available"])
        self.assertFalse((self.data / "opencode.db").exists())

    def test_database_is_authoritative_after_json_migration(self):
        self.legacy("ses_Deleted")
        self.legacy("ses_Archived")
        self.legacy("ses_Parent")
        db = self.data / "test #1.db"
        with closing(sqlite3.connect(db)) as connection:
            connection.execute("CREATE TABLE session (id, directory, title, parent_id, time_updated, time_archived)")
            connection.executemany("INSERT INTO session VALUES (?, ?, ?, ?, ?, ?)", [
                ("ses_Parent", str(self.project), "New title", None, 1700000000456, None),
                ("ses_Child", str(self.project / "gone"), "", "ses_Parent", 1700000000000, None),
                ("ses_Other", str(self.home), "Other project", None, 1700000000000, None),
                ("ses_Archived", str(self.project), "Archived", None, 1700000000000, 100),
                ("ses_;bad", str(self.project), "Bad ID", None, 1700000000000, None),
            ])
            connection.commit()
        rows = {row["cliId"]: row for row in self.rows(override=db.name)}
        self.assertEqual(set(rows), {"ses_Parent", "ses_Child"})
        self.assertEqual(rows["ses_Parent"]["title"], "New title")
        self.assertEqual(rows["ses_Parent"]["updated"], 1700000000.456)
        self.assertEqual(rows["ses_Child"]["_parent"], "opencode:ses_Parent")
        self.assertFalse(rows["ses_Child"]["available"])

    def test_unreadable_database_and_memory_override_do_not_load_stale_json(self):
        self.legacy("ses_Deleted")
        (self.data / "opencode.db").write_text("invalid database")
        self.assertEqual(self.rows(), [])
        self.assertEqual(self.rows(":memory:"), [])

    def test_v2_session_table_takes_precedence_over_old_sessions(self):
        db = self.data / "opencode.db"
        with closing(sqlite3.connect(db)) as connection:
            connection.execute("CREATE TABLE session (id, directory, title, parent_id, time_updated, time_archived)")
            connection.execute("INSERT INTO session VALUES ('ses_Deleted', ?, '', NULL, 1000, NULL)", (str(self.project),))
            connection.execute("CREATE TABLE session_v2 AS SELECT * FROM session WHERE 0")
            connection.execute("INSERT INTO session_v2 VALUES ('ses_Current', ?, 'Current', NULL, 2000, NULL)", (str(self.project),))
            connection.commit()
        row, = self.rows()
        self.assertEqual(row["cliId"], "ses_Current")


if __name__ == "__main__":
    unittest.main()
