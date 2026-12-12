from sqlalchemy import JSON, ForeignKey, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from .database import Base


class User(Base):
    __tablename__ = "users"
    id: Mapped[int] = mapped_column(primary_key=True)
    username: Mapped[str] = mapped_column(unique=True)
    password_hash: Mapped[str]
    role: Mapped[str] = mapped_column(default="owner")
    created_at: Mapped[int]


class Session(Base):
    __tablename__ = "sessions"
    token_hash: Mapped[str] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    expires_at: Mapped[int] = mapped_column(index=True)


class Setting(Base):
    __tablename__ = "system_settings"
    key: Mapped[str] = mapped_column(primary_key=True)
    value: Mapped[str]


class Prospect(Base):
    __tablename__ = "prospects"
    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str]
    domain: Mapped[str] = mapped_column(unique=True)
    website: Mapped[str]
    industry: Mapped[str]
    location: Mapped[str]
    description: Mapped[str]
    created_at: Mapped[int]

class PairingCode(Base):
    __tablename__ = "extension_pairing_codes"
    code_hash: Mapped[str] = mapped_column(primary_key=True)
    origin: Mapped[str] = mapped_column(unique=True)
    expires_at: Mapped[int]


class ExtensionDevice(Base):
    __tablename__ = "extension_devices"
    token_hash: Mapped[str] = mapped_column(primary_key=True)
    origin: Mapped[str] = mapped_column(unique=True)
    expires_at: Mapped[int]


class Capture(Base):
    __tablename__ = "research_sources"
    id: Mapped[str] = mapped_column(primary_key=True)
    prospect_id: Mapped[int] = mapped_column(ForeignKey("prospects.id", ondelete="CASCADE"), index=True)
    device_origin: Mapped[str]
    source_url: Mapped[str]
    page_title: Mapped[str]
    description: Mapped[str]
    public_email: Mapped[str]
    captured_at: Mapped[str]


class ProspectNote(Base):
    __tablename__ = "prospect_notes"
    id: Mapped[int] = mapped_column(primary_key=True)
    prospect_id: Mapped[int] = mapped_column(ForeignKey("prospects.id", ondelete="CASCADE"), index=True)
    body: Mapped[str]
    created_at: Mapped[int]

class ProspectReview(Base):
    __tablename__ = "prospect_reviews"
    prospect_id: Mapped[int] = mapped_column(ForeignKey("prospects.id", ondelete="CASCADE"), primary_key=True)
    stage: Mapped[str] = mapped_column(default="New", index=True)
    score: Mapped[int | None]
    report: Mapped[dict | None] = mapped_column(JSON)
    draft: Mapped[str] = mapped_column(default="")
    updated_at: Mapped[int]

class AnalysisJob(Base):
    __tablename__ = "job_queue"
    id: Mapped[int] = mapped_column(primary_key=True)
    prospect_id: Mapped[int] = mapped_column(ForeignKey("prospects.id", ondelete="CASCADE"), index=True)
    targets: Mapped[dict] = mapped_column(JSON)
    state: Mapped[str] = mapped_column(index=True)
    attempts: Mapped[int]
    created_at: Mapped[int]
    finished_at: Mapped[int | None]
    duration_ms: Mapped[int | None]
    error: Mapped[str | None]

class Contact(Base):
    __tablename__ = "contacts"
    __table_args__ = (UniqueConstraint("prospect_id", "identity_key"),)
    id: Mapped[int] = mapped_column(primary_key=True)
    prospect_id: Mapped[int] = mapped_column(ForeignKey("prospects.id", ondelete="CASCADE"))
    name: Mapped[str]
    role: Mapped[str]
    source_url: Mapped[str]
    profile_url: Mapped[str | None]
    business_email: Mapped[str]
    email_source: Mapped[str]
    identity_key: Mapped[str]
    saved_at: Mapped[int]