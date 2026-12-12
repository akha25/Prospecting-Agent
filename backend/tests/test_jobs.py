from fastapi.testclient import TestClient
from sqlalchemy import select

from backend.app.database import open_database
from backend.app.main import create_app
from backend.app.models import AnalysisJob, Prospect
from backend.tests.test_foundation import BASE, CREDENTIALS, ORIGIN


def test_queue_recovers_persisted_job_and_analytics(tmp_path):
    with TestClient(create_app(tmp_path, "bootstrap"), base_url=BASE) as client:
        client.post("/api/auth/setup", json={**CREDENTIALS, "code": "bootstrap"}, headers=ORIGIN).raise_for_status()
        prospect = client.post("/api/prospects", json={
            "name": "Cloud Tools", "website": "company.example.com", "industry": "Software",
            "description": "Developer tools for software teams.",
        }, headers=ORIGIN).json()

    engine, sessions = open_database(tmp_path)
    with sessions.begin() as db:
        prospect_id = db.scalar(select(Prospect.id))
        db.add(AnalysisJob(prospect_id=prospect_id, state="queued", attempts=0, created_at=1,
                           targets={"keywords": ["developer tools"], "industry": "Software"}))
        assert prospect_id == prospect["id"]
    engine.dispose()

    with TestClient(create_app(tmp_path), base_url=BASE) as client:
        import time
        client.post("/api/auth/login", json=CREDENTIALS, headers=ORIGIN).raise_for_status()
        deadline = time.monotonic() + 4
        while True:
            job = client.get("/api/jobs").json()["items"][0]
            if job["state"] != "queued" or time.monotonic() >= deadline:
                break
            time.sleep(0.05)
        assert (job["state"], job["attempts"]) == ("completed", 1)
        detail = client.get(f"/api/workspace/prospects/{prospect_id}").json()
        assert detail["review"]["score"] == 58
        assert detail["review"]["report"]["matched_keywords"] == ["developer tools"]
        review = client.put(f"/api/workspace/prospects/{prospect_id}/review", json={
            "stage": "Outreach Drafted", "draft": "Example draft",
        }, headers=ORIGIN).json()
        assert review["score"] == 58
        results = client.get("/api/workspace/analytics").json()
        assert (results["prospects"], results["average_score"], results["outreach_drafts"]) == (1, 58, 1)
        assert {"stage": "Outreach Drafted", "count": 1} in results["stages"]
