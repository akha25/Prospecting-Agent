from uuid import uuid4

from fastapi.testclient import TestClient

from backend.app.main import create_app
from backend.tests.test_foundation import BASE, CREDENTIALS, ORIGIN


EXTENSION_ID = "abcdefghijklmnop" * 2
EXTENSION_ORIGIN = "chrome-extension://" + EXTENSION_ID


def test_extension_pair_scope_and_idempotent_sync(tmp_path):
    with TestClient(create_app(tmp_path, "bootstrap"), base_url=BASE) as client:
        client.post("/api/auth/setup", json={**CREDENTIALS, "code": "bootstrap"}, headers=ORIGIN).raise_for_status()
        preflight = client.options("/api/extension/pair", headers={"origin": EXTENSION_ORIGIN})
        assert preflight.status_code == 204
        assert preflight.headers["access-control-allow-origin"] == EXTENSION_ORIGIN
        code = client.post("/api/settings/extension/pairing", json={"extension_id": EXTENSION_ID}, headers=ORIGIN).json()["code"]
        assert client.post("/api/extension/pair", json={"code": code}, headers={"origin": "chrome-extension://" + "p" * 32}).status_code == 403
        response = client.post("/api/extension/pair", json={"code": code}, headers={"origin": EXTENSION_ORIGIN})
        token = response.json()["access_token"]
        assert client.post("/api/extension/pair", json={"code": code}, headers={"origin": EXTENSION_ORIGIN}).status_code == 403
        headers = {"origin": EXTENSION_ORIGIN, "authorization": "Bearer " + token}
        client.cookies.clear()
        assert client.get("/api/extension/status", headers=headers).status_code == 200
        assert client.get("/api/extension/status", headers={**headers, "origin": "chrome-extension://" + "p" * 32}).status_code == 401
        assert client.get("/api/prospects", headers=headers).status_code == 401
        capture = {
            "idempotency_key": str(uuid4()), "captured_at": "2026-12-01T12:00:00Z",
            "name": "Example Software", "website": "https://www.example.com/about?private=value",
            "description": "Example description", "public_email": "team@example.com",
        }
        results = client.post("/api/extension/sync", json={"items": [capture]}, headers=headers).json()
        recorded = results["items"][0]["id"]
        assert client.post("/api/extension/sync", json={"items": [capture]}, headers=headers).json() == results
        note = client.post("/api/extension/notes", json={"prospect_id": recorded, "text": "Call the main office."}, headers=headers)
        assert note.status_code == 201
        detail = client.get(f"/api/extension/prospects/{recorded}", headers=headers).json()
        assert detail["notes"][0]["text"] == "Call the main office."
        assert detail["sources"] == [{"url": "https://www.example.com/about", "captured_at": "2026-12-01T12:00:00+00:00"}]
