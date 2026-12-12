from fastapi.testclient import TestClient

from backend.app.main import create_app
from backend.tests.test_foundation import BASE, CREDENTIALS, ORIGIN


def test_prospect_import_preview_dedup_search_and_export(tmp_path):
    csv = "name,website,industry\n=Example,WWW.Example.com,Software\nAgain,example.com,Retail\nInvalid,bad-domain,\n"
    headers = {**ORIGIN, "content-type": "text/csv"}
    with TestClient(create_app(tmp_path, "bootstrap"), base_url=BASE) as client:
        assert client.get("/api/prospects").status_code == 401
        assert client.post("/api/auth/setup", json={**CREDENTIALS, "code": "bootstrap"}, headers=ORIGIN).status_code == 201
        preview = client.post("/api/prospects/import?preview=true", content=csv, headers=headers).json()
        assert (preview["added"], preview["duplicates"], preview["invalid"]) == (0, 1, 1)
        assert client.get("/api/prospects").json()["total"] == 0
        result = client.post("/api/prospects/import", content=csv, headers=headers).json()
        assert (result["added"], result["duplicates"], result["invalid"]) == (1, 1, 1)
        result = client.post("/api/prospects/import", content=csv, headers=headers).json()
        assert (result["added"], result["duplicates"]) == (0, 2)
        response = client.get("/api/prospects?q=software").json()
        assert response["total"] == 1
        assert response["items"][0]["domain"] == "example.com"
        assert "'=Example" in client.get("/api/prospects/export").text
        assert client.post("/api/prospects", json={"name": "Duplicate", "website": "https://example.com/path?private=value"}, headers=ORIGIN).status_code == 409
        assert client.post("/api/prospects/import", content='name,website\nValid,new.example.com\n"bad', headers=headers).status_code == 422
        assert client.get("/api/prospects").json()["total"] == 1

    with TestClient(create_app(tmp_path), base_url=BASE) as client:
        assert client.post("/api/auth/login", json=CREDENTIALS, headers=ORIGIN).status_code == 200
        assert client.get("/api/prospects").json()["total"] == 1
