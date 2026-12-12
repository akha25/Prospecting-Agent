import re
import secrets
import time
from datetime import datetime
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, Field
from sqlalchemy import delete, select, text
from sqlalchemy.dialects.sqlite import insert

from .auth import token_hash
from .intelligence import ReviewInput, analyze_prospect, review_dict
from .models import Capture, ExtensionDevice, PairingCode, Prospect, ProspectNote, ProspectReview
from .prospects import ProspectInput, ProspectRecord, save_prospect


ORIGIN_PATTERN = re.compile(r"chrome-extension://[a-p]{32}")
EXTENSION_BASE = "/api/extension/"
PAIR_SECONDS = 300
TOKEN_SECONDS = 3600


class PairRequest(BaseModel):
    extension_id: str = Field(pattern=r"^[a-p]{32}$")


class PairCode(BaseModel):
    code: str = Field(min_length=20, max_length=64)


class CaptureInput(ProspectInput):
    idempotency_key: UUID
    captured_at: datetime
    public_email: str = Field(default="", max_length=254, pattern=r"^$|^[^\s@]+@[^\s@]+\.[^\s@]+$")


class CaptureBatch(BaseModel):
    items: Annotated[list[CaptureInput], Field(min_length=1, max_length=20)]


class ResearchInput(ReviewInput):
    prospect_id: int


class NoteInput(BaseModel):
    prospect_id: int
    text: str = Field(min_length=1, max_length=4000)


def save_capture(db, device, payload):
    key = str(payload.idempotency_key)
    existing = db.get(Capture, key)
    if existing:
        if existing.device_origin != device.origin:
            raise HTTPException(409, "Capture already belongs to another extension.")
        return existing.prospect_id

    prospect = ProspectInput.model_validate(payload.model_dump())
    prospect_id = save_prospect(db, prospect)
    if prospect_id is None:
        prospect_id = db.scalar(select(Prospect.id).where(Prospect.domain == prospect.normalized_domain))
    db.add(Capture(
        id=key, prospect_id=prospect_id, device_origin=device.origin, source_url=payload.website,
        page_title=payload.name, description=payload.description, public_email=payload.public_email,
        captured_at=payload.captured_at.isoformat(),
    ))
    db.flush()
    return prospect_id


def extension_routes(active_user):
    router = APIRouter()

    def authorized_device(request, db):
        header = request.headers.get("authorization", "")
        scheme, _, secret = header.partition(" ")
        device = db.get(ExtensionDevice, token_hash(secret)) if scheme.lower() == "bearer" and secret else None
        origin = request.headers.get("origin")
        if device is None or device.expires_at <= int(time.time()) or (origin and origin != device.origin):
            raise HTTPException(401, "Pair the extension from your local dashboard.")
        return device

    @router.post("/api/settings/extension/pairing", status_code=201)
    def create_pairing(payload: PairRequest, request: Request):
        origin = "chrome-extension://" + payload.extension_id
        now = int(time.time())
        code = secrets.token_urlsafe(24)
        with request.app.state.sessions.begin() as db:
            if active_user(request, db) is None:
                raise HTTPException(401, "Sign in to create a pairing code.")
            db.execute(delete(PairingCode).where((PairingCode.origin == origin) | (PairingCode.expires_at <= now)))
            db.add(PairingCode(code_hash=token_hash(code), origin=origin, expires_at=now + PAIR_SECONDS))
        return {"code": code, "expires_in": PAIR_SECONDS}

    @router.post(EXTENSION_BASE + "pair")
    def pair(payload: PairCode, request: Request):
        origin = request.headers.get("origin", "")
        now = int(time.time())
        token = secrets.token_urlsafe(32)
        with request.app.state.sessions.begin() as db:
            db.execute(text("BEGIN IMMEDIATE"))
            code = db.get(PairingCode, token_hash(payload.code))
            if code is None or code.origin != origin or code.expires_at <= now:
                raise HTTPException(403, "The pairing code is invalid or expired.")
            db.delete(code)
            db.execute(delete(ExtensionDevice).where((ExtensionDevice.origin == origin) | (ExtensionDevice.expires_at <= now)))
            db.add(ExtensionDevice(token_hash=token_hash(token), origin=origin, expires_at=now + TOKEN_SECONDS))
        return {"access_token": token, "expires_in": TOKEN_SECONDS}

    @router.get(EXTENSION_BASE + "status")
    def status(request: Request):
        with request.app.state.sessions() as db:
            device = authorized_device(request, db)
            return {"paired": True, "expires_at": device.expires_at}

    @router.post(EXTENSION_BASE + "capture")
    def capture(payload: CaptureInput, request: Request):
        with request.app.state.sessions.begin() as db:
            db.execute(text("BEGIN IMMEDIATE"))
            device = authorized_device(request, db)
            return {"id": save_capture(db, device, payload)}

    @router.post(EXTENSION_BASE + "sync")
    def sync(payload: CaptureBatch, request: Request):
        with request.app.state.sessions.begin() as db:
            db.execute(text("BEGIN IMMEDIATE"))
            device = authorized_device(request, db)
            return {"items": [{"key": str(item.idempotency_key), "id": save_capture(db, device, item)} for item in payload.items]}

    @router.get(EXTENSION_BASE + "prospects/{prospect_id}")
    def prospect(prospect_id: int, request: Request):
        with request.app.state.sessions() as db:
            authorized_device(request, db)
            record = db.get(Prospect, prospect_id)
            if record is None:
                raise HTTPException(404, "Prospect not found.")
            captures = db.scalars(select(Capture).where(Capture.prospect_id == prospect_id).order_by(Capture.captured_at.desc()).limit(20))
            notes = db.scalars(select(ProspectNote).where(ProspectNote.prospect_id == prospect_id).order_by(ProspectNote.id.desc()).limit(20))
            return {
                "prospect": ProspectRecord.model_validate(record), "review": review_dict(db.get(ProspectReview, prospect_id)),
                "sources": [{"url": capture.source_url, "captured_at": capture.captured_at} for capture in captures],
                "notes": [{"text": note.body, "created_at": note.created_at} for note in notes],
            }

    @router.post(EXTENSION_BASE + "research")
    def research(payload: ResearchInput, request: Request):
        with request.app.state.sessions.begin() as db:
            db.execute(text("BEGIN IMMEDIATE"))
            authorized_device(request, db)
            record = db.get(Prospect, payload.prospect_id)
            if record is None:
                raise HTTPException(404, "Prospect not found.")
            return review_dict(analyze_prospect(db, record, payload))

    @router.post(EXTENSION_BASE + "notes", status_code=201)
    def notes(payload: NoteInput, request: Request):
        note = payload.text.strip()
        if not note:
            raise HTTPException(422, "Enter a note.")
        with request.app.state.sessions.begin() as db:
            authorized_device(request, db)
            if db.get(Prospect, payload.prospect_id) is None:
                raise HTTPException(404, "Prospect not found.")
            result = db.scalar(insert(ProspectNote).values(
                prospect_id=payload.prospect_id, body=note, created_at=int(time.time())
            ).returning(ProspectNote.id))
            return {"id": result}

    return router
