from fastapi.testclient import TestClient

from backend.app.main import create_app
from backend.tests.test_foundation import BASE, CREDENTIALS, ORIGIN


def test_contact_provenance_validation_scope_and_scoring(tmp_path):
    with TestClient(create_app(tmp_path, "bootstrap"), base_url=BASE) as client:
        assert client.get("/api/prospects/1/contacts").status_code == 401
        client.post("/api/auth/setup", json={**CREDENTIALS, "code": "bootstrap"}, headers=ORIGIN).raise_for_status()
        company = client.post("/api/prospects", json={"name": "Example", "website": "example.com"},
                              headers=ORIGIN).json()
        path = f"/api/prospects/{company['id']}/contacts"
        contact = {"name": "Example Person", "role": "Operations Director",
                   "source_url": "https://example.com/team", "business_email": "Role@EXAMPLE.COM",
                   "email_source": "guessed"}
        assert client.post(path, json={**contact, "business_email": "bad..address@example.com"},
                           headers=ORIGIN).status_code == 422
        assert client.post(path, json={**contact, "source_url": "https://user:secret@example.com/team"},
                           headers=ORIGIN).status_code == 422
        assert client.post(path, json={**contact, "email_source": "verified"}, headers=ORIGIN).status_code == 422
        response = client.post(path, json=contact, headers=ORIGIN)
        assert response.status_code == 201
        saved = response.json()
        assert saved["business_email"] == "Role@example.com"
        assert saved["email_source"] == "guessed"
        assert saved["source_url"] == "https://example.com/team"
        assert "identity_key" not in saved
        assert client.post(path, json=contact, headers=ORIGIN).status_code == 409
        assert client.get("/api/prospects/999/contacts").status_code == 404
        assert client.get(path).json() == {"contacts": [saved], "observed_emails": []}
        analysis = client.post(f"/api/workspace/prospects/{company['id']}/analyze", headers=ORIGIN,
                               json={"target_role": "Director"}).json()["report"]
        assert analysis["breakdown"]["Decision-maker relevance"] == 15
        assert analysis["matched_decision_makers"] == [
            {"name": "Example Person", "role": "Operations Director", "source_url": "https://example.com/team"}
        ]
