from sqlite3 import connect

import pytest
from fastapi.testclient import TestClient

from backend.app.backup import snapshot_workspace
from backend.app.database import DATABASE_NAME
from backend.app.main import create_app
from backend.tests.test_foundation import BASE, CREDENTIALS, ORIGIN


def test_live_backup_and_restore_are_non_overwriting_and_invalidate_sessions(tmp_path):
    current = tmp_path / "current"
    backup = tmp_path / "backups" / "snapshot.sqlite3"
    restored = tmp_path / "restored" / DATABASE_NAME
    with TestClient(create_app(current, "bootstrap"), base_url=BASE) as client:
        setup = client.post("/api/auth/setup", json={**CREDENTIALS, "code": "bootstrap"}, headers=ORIGIN)
        setup.raise_for_status()
        cookie = setup.headers["set-cookie"].split(";")[0]
        client.post("/api/prospects", json={"name": "Alpha", "website": "alpha.example"}, headers=ORIGIN).raise_for_status()
        assert snapshot_workspace(current / DATABASE_NAME, backup) == backup
        client.post("/api/prospects", json={"name": "Beta", "website": "beta.example"}, headers=ORIGIN).raise_for_status()
        assert client.get("/api/prospects").json()["total"] == 2

    assert snapshot_workspace(backup, restored, restore=True) == restored
    with pytest.raises(FileExistsError):
        snapshot_workspace(backup, restored, restore=True)
    with TestClient(create_app(restored.parent), base_url=BASE) as client:
        assert client.get("/api/prospects", headers={"cookie": cookie}).status_code == 401
        client.post("/api/auth/login", json=CREDENTIALS, headers=ORIGIN).raise_for_status()
        assert [item["name"] for item in client.get("/api/prospects").json()["items"]] == ["Alpha"]


def test_unrelated_sqlite_file_is_rejected_without_publishing_destination(tmp_path):
    source = tmp_path / "unrelated.sqlite3"
    with connect(source) as other:
        other.execute("CREATE TABLE unrelated (id INTEGER)")
    other.close()
    destination = tmp_path / "restored" / DATABASE_NAME
    with pytest.raises(ValueError, match="missing required"):
        snapshot_workspace(source, destination, restore=True)
    assert not destination.exists()
