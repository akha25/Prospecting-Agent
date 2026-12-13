import hmac
import logging
import secrets
import time
from collections import deque
from contextlib import asynccontextmanager
from pathlib import Path
from threading import Event, Thread

from fastapi import FastAPI, HTTPException, Request, Response
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from sqlalchemy import delete, select, text
from sqlalchemy.exc import SQLAlchemyError

from .auth import (
    SESSION_COOKIE, SESSION_SECONDS, Credentials, Setup, password_hash, password_matches, token_hash,
)
from .contacts import contact_routes
from .database import ROOT, Base, open_database
from .extension_api import EXTENSION_BASE, ORIGIN_PATTERN, extension_routes
from .intelligence import intelligence_routes
from .jobs import jobs_routes, worker
from .models import Session, Setting, User
from .prospects import prospect_routes
from .schools.routes import school_routes


LOGGER = logging.getLogger("uvicorn.error")
WEB_ORIGINS = {"http://127.0.0.1:8765", "http://127.0.0.1:5173"}
WEB_HOSTS = {"127.0.0.1", *(origin.removeprefix("http://") for origin in WEB_ORIGINS)}


def create_app(data_dir: Path | None = None, setup_code: str | None = None) -> FastAPI:
    @asynccontextmanager
    async def lifespan(application: FastAPI):
        database, sessions = open_database(data_dir)
        try:
            Base.metadata.create_all(database)
            application.state.sessions = sessions
            with sessions.begin() as db:
                db.execute(text("BEGIN IMMEDIATE"))
                if db.scalar(select(User.id).limit(1)) is None:
                    code = setup_code or secrets.token_urlsafe(18)
                    setting = db.get(Setting, "setup_code")
                    if setting is None:
                        db.add(Setting(key="setup_code", value=token_hash(code)))
                    else:
                        setting.value = token_hash(code)
                    if setup_code is None:
                        LOGGER.info("PROSPECTX first-use setup code: %s", code)
            stop_worker = Event()
            analysis_worker = Thread(target=worker, args=(sessions, stop_worker), daemon=True)
            analysis_worker.start()
            try:
                yield
            finally:
                stop_worker.set()
                analysis_worker.join()
        finally:
            database.dispose()

    app = FastAPI(title="PROSPECTX AI", lifespan=lifespan, docs_url=None, redoc_url=None, openapi_url=None)
    dummy_hash = password_hash(secrets.token_hex(16))
    attempt_windows = {path: deque() for path in ("/api/auth/setup", "/api/auth/login", EXTENSION_BASE + "pair")}

    @app.middleware("http")
    async def validate_browser_request(request: Request, call_next):
        if request.headers.get("host") not in WEB_HOSTS:
            return JSONResponse({"detail": "Invalid host."}, status_code=400)
        origin = request.headers.get("origin", "")
        extension_path = request.url.path.startswith(EXTENSION_BASE)
        extension_origin = extension_path and ORIGIN_PATTERN.fullmatch(origin)
        if extension_path and origin and not extension_origin:
            return JSONResponse({"detail": "Invalid extension origin."}, status_code=403)
        if request.method not in {"GET", "HEAD", "OPTIONS"}:
            if not (extension_origin if extension_path else origin in WEB_ORIGINS):
                return JSONResponse({"detail": "Invalid origin."}, status_code=403)
        attempts = attempt_windows.get(request.url.path) if request.method == "POST" else None
        if attempts is not None:
            now = time.monotonic()
            while attempts and now - attempts[0] >= 60:
                attempts.popleft()
            if len(attempts) >= 20:
                return JSONResponse({"detail": "Too many attempts. Try again in one minute."},
                                    status_code=429, headers={"Retry-After": "60"})
            attempts.append(now)
        if extension_origin and request.method == "OPTIONS":
            response = Response(status_code=204, headers={
                "Access-Control-Allow-Methods": "GET, POST",
                "Access-Control-Allow-Headers": "Authorization, Content-Type",
            })
        else:
            response = await call_next(request)
        if extension_origin:
            response.headers["Access-Control-Allow-Origin"] = origin
            response.headers["Vary"] = "Origin"
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["X-Frame-Options"] = "DENY"
        if request.url.path.startswith("/api/"):
            response.headers["Cache-Control"] = "no-store"
        return response

    def active_user(request: Request, db):
        token = request.cookies.get(SESSION_COOKIE)
        session = db.get(Session, token_hash(token)) if token else None
        return db.get(User, session.user_id) if session and session.expires_at > time.time() else None

    def begin_session(db, user, response: Response, request: Request):
        now = int(time.time())
        db.execute(delete(Session).where(Session.expires_at <= now))
        previous = request.cookies.get(SESSION_COOKIE)
        if previous:
            db.execute(delete(Session).where(Session.token_hash == token_hash(previous)))
        token = secrets.token_urlsafe(32)
        db.add(Session(token_hash=token_hash(token), user_id=user.id, expires_at=now + SESSION_SECONDS))
        response.set_cookie(SESSION_COOKIE, token, max_age=SESSION_SECONDS, httponly=True, samesite="strict")
        return {"username": user.username, "role": user.role}

    @app.get("/api/health")
    def health(request: Request):
        try:
            with request.app.state.sessions() as db:
                db.execute(text("SELECT name FROM sqlite_master LIMIT 1"))
        except SQLAlchemyError:
            return JSONResponse({"status": "degraded", "database": "unavailable"}, status_code=503)
        return {"status": "ready", "database": "connected"}

    @app.get("/api/auth/status")
    def status(request: Request):
        with request.app.state.sessions() as db:
            user = active_user(request, db)
            return {
                "setup_required": db.scalar(select(User.id).limit(1)) is None,
                "user": {"username": user.username, "role": user.role} if user else None,
            }

    @app.post("/api/auth/setup", status_code=201)
    def setup(payload: Setup, request: Request, response: Response):
        with request.app.state.sessions.begin() as db:
            db.execute(text("BEGIN IMMEDIATE"))
            code = db.get(Setting, "setup_code")
            if code is None or db.scalar(select(User.id).limit(1)) is not None:
                raise HTTPException(409, "Initial setup is complete.")
            if not hmac.compare_digest(code.value, token_hash(payload.code)):
                raise HTTPException(403, "Invalid setup code.")
            user = User(username=payload.username, password_hash=password_hash(payload.password), created_at=int(time.time()))
            db.add(user)
            db.delete(code)
            db.flush()
            return begin_session(db, user, response, request)

    @app.post("/api/auth/login")
    def login(payload: Credentials, request: Request, response: Response):
        with request.app.state.sessions.begin() as db:
            user = db.scalar(select(User).where(User.username == payload.username))
            valid = password_matches(payload.password, user.password_hash if user else dummy_hash)
            if not user or not valid:
                raise HTTPException(401, "Invalid username or password.")
            return begin_session(db, user, response, request)

    @app.post("/api/auth/logout", status_code=204)
    def logout(request: Request, response: Response):
        token = request.cookies.get(SESSION_COOKIE)
        if token:
            with request.app.state.sessions.begin() as db:
                db.execute(delete(Session).where(Session.token_hash == token_hash(token)))
        response.delete_cookie(SESSION_COOKIE)

    app.include_router(prospect_routes(active_user))
    app.include_router(school_routes(active_user))
    app.include_router(contact_routes(active_user))
    app.include_router(extension_routes(active_user))
    app.include_router(intelligence_routes(active_user))
    app.include_router(jobs_routes(active_user))

    @app.get("/api/{path:path}", include_in_schema=False)
    def unknown_api(path: str):
        raise HTTPException(404, "Endpoint not found.")

    dist = ROOT / "frontend" / "dist"
    if dist.is_dir():
        app.mount("/", StaticFiles(directory=dist, html=True), name="dashboard")
    return app


app = create_app()
