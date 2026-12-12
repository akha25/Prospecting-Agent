from concurrent.futures import ThreadPoolExecutor

from fastapi.testclient import TestClient

from backend.app.main import create_app


ORIGIN = {"origin": "http://127.0.0.1:8765"}
CREDENTIALS = {"username": "owner", "password": "a long local password"}
BASE = "http://127.0.0.1:8765"


def test_setup_login_and_session_persist_after_restart(tmp_path):
    with TestClient(create_app(tmp_path, "bootstrap"), base_url=BASE) as client:
        assert client.get("/api/health").json() == {"status": "ready", "database": "connected"}
        assert client.get("/api/auth/status").json() == {"setup_required": True, "user": None}
        response = client.post("/api/auth/setup", json={**CREDENTIALS, "code": "bootstrap"}, headers=ORIGIN)
        assert response.status_code == 201
        assert "HttpOnly" in response.headers["set-cookie"]
        assert "SameSite=strict" in response.headers["set-cookie"]
        cookie = client.cookies.get("prospectx_session")
        assert client.post("/api/auth/setup", json={**CREDENTIALS, "code": "bootstrap"}, headers=ORIGIN).status_code == 409

    with TestClient(create_app(tmp_path), base_url=BASE) as client:
        client.cookies.set("prospectx_session", cookie)
        assert client.get("/api/auth/status").json()["user"]["username"] == "owner"
        assert client.post("/api/auth/logout", headers=ORIGIN).status_code == 204
        assert client.get("/api/auth/status").json()["user"] is None
        assert client.post("/api/auth/login", json=CREDENTIALS, headers=ORIGIN).status_code == 200


def test_rejects_invalid_origin_host_and_credentials(tmp_path):
    with TestClient(create_app(tmp_path, "bootstrap"), base_url=BASE) as client:
        assert client.get("/api/health", headers={"host": "external.example"}).status_code == 400
        assert client.post("/api/auth/login", json=CREDENTIALS).status_code == 403
        assert client.post("/api/auth/login", json=CREDENTIALS, headers={"origin": "http://external.example"}).status_code == 403
        assert client.post("/api/auth/setup", json={**CREDENTIALS, "code": "wrong"}, headers=ORIGIN).status_code == 403
        assert client.post("/api/auth/login", json=CREDENTIALS, headers=ORIGIN).status_code == 401
        assert client.get("/api/missing").status_code == 404


def test_concurrent_setup_creates_only_one_owner(tmp_path):
    with TestClient(create_app(tmp_path, "bootstrap"), base_url=BASE) as client, ThreadPoolExecutor(2) as workers:
        def initialize(index):
            return client.post("/api/auth/setup", json={**CREDENTIALS, "username": f"owner{index}", "code": "bootstrap"}, headers=ORIGIN).status_code

        assert sorted(workers.map(initialize, range(2))) == [201, 409]
