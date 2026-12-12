import re
import time
from typing import Literal

from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, ConfigDict, Field, HttpUrl, field_validator, model_validator
from sqlalchemy import select
from sqlalchemy.dialects.sqlite import insert

from .models import Capture, Contact, Prospect


EmailSource = Literal["unspecified", "published", "guessed"]
EMAIL = re.compile(r"[A-Za-z0-9.!#$%&'*+/=?^_\x60{|}~-]{1,64}@[A-Za-z0-9.-]+")
HOST = re.compile(r"(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?")


class ContactInput(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True, extra="forbid")

    name: str = Field(min_length=1, max_length=160)
    role: str = Field(min_length=1, max_length=160)
    source_url: HttpUrl
    profile_url: HttpUrl | None = None
    business_email: str = Field(default="", max_length=254)
    email_source: EmailSource = "unspecified"

    @field_validator("source_url", "profile_url")
    @classmethod
    def reject_url_credentials(cls, value):
        if value and value.username is not None:
            raise ValueError("Remove credentials from the URL.")
        return value

    @field_validator("business_email")
    @classmethod
    def normalize_email(cls, value):
        if not value:
            return value
        local, _, domain = value.rpartition("@")
        domain = domain.lower()
        if (not EMAIL.fullmatch(value) or not HOST.fullmatch(domain) or local.startswith(".")
                or local.endswith(".") or ".." in local):
            raise ValueError("Enter a business email in name@example.com format.")
        return f"{local}@{domain}"

    @model_validator(mode="after")
    def check_email_evidence(self):
        if not self.business_email and self.email_source != "unspecified":
            raise ValueError("Enter the email address before choosing its source.")
        return self

    @property
    def identity_key(self):
        if self.business_email:
            return "email:" + self.business_email.casefold()
        return "person:" + "\x1f".join((self.name.casefold(), self.role.casefold(), str(self.source_url)))


class ContactRecord(ContactInput):
    model_config = ConfigDict(from_attributes=True, extra="ignore")
    id: int
    saved_at: int


def contact_routes(active_user):
    router = APIRouter(prefix="/api/prospects/{prospect_id}/contacts")

    def require_prospect(request, db, prospect_id):
        if active_user(request, db) is None:
            raise HTTPException(401, "Sign in to view prospect contacts.")
        if db.get(Prospect, prospect_id) is None:
            raise HTTPException(404, "Prospect not found.")

    @router.get("")
    def list_contacts(prospect_id: int, request: Request):
        with request.app.state.sessions() as db:
            require_prospect(request, db, prospect_id)
            records = db.scalars(select(Contact).where(Contact.prospect_id == prospect_id).order_by(Contact.id.desc()))
            captures = db.execute(select(Capture.public_email, Capture.source_url).where(
                Capture.prospect_id == prospect_id, Capture.public_email != "",
            ).distinct().order_by(Capture.public_email, Capture.source_url).limit(100))
            return {
                "contacts": [ContactRecord.model_validate(row) for row in records],
                "observed_emails": [{"email": email, "source_url": url} for email, url in captures],
            }

    @router.post("", response_model=ContactRecord, status_code=201)
    def add_contact(prospect_id: int, payload: ContactInput, request: Request):
        with request.app.state.sessions.begin() as db:
            require_prospect(request, db, prospect_id)
            record = db.scalar(insert(Contact).values(
                **payload.model_dump(mode="json"), prospect_id=prospect_id,
                saved_at=int(time.time()), identity_key=payload.identity_key,
            ).on_conflict_do_nothing(index_elements=["prospect_id", "identity_key"]).returning(Contact))
            if record is None:
                raise HTTPException(409, "This contact is already saved for the prospect.")
            return ContactRecord.model_validate(record)

    return router
