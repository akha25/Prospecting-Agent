from sqlalchemy import ForeignKey, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from ..database import Base


class School(Base):
    __tablename__ = "schools"
    id: Mapped[int] = mapped_column(primary_key=True)
    school_name: Mapped[str]
    official_website: Mapped[str] = mapped_column(unique=True)
    country: Mapped[str] = mapped_column(index=True)
    state: Mapped[str]
    city: Mapped[str]
    address: Mapped[str]
    school_category: Mapped[str]
    curriculum: Mapped[str]
    created_at: Mapped[int]
    updated_at: Mapped[int]


class SchoolSource(Base):
    __tablename__ = "school_sources"
    __table_args__ = (UniqueConstraint("school_id", "source_url"),)
    id: Mapped[int] = mapped_column(primary_key=True)
    school_id: Mapped[int] = mapped_column(ForeignKey("schools.id", ondelete="CASCADE"))
    source_url: Mapped[str]
    source_type: Mapped[str]
    extracted_at: Mapped[int]


class SchoolContact(Base):
    __tablename__ = "school_contacts"
    id: Mapped[int] = mapped_column(primary_key=True)
    source_id: Mapped[int] = mapped_column(ForeignKey("school_sources.id", ondelete="CASCADE"), index=True)
    kind: Mapped[str]
    value: Mapped[str]
    category: Mapped[str]
    evidence: Mapped[str]
