import re
import time
from typing import Annotated, Literal

from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, Field
from sqlalchemy import func, select

from .models import Capture, Contact, Prospect, ProspectNote, ProspectReview
from .prospects import ProspectRecord


Stage = Literal["New", "Researched", "Qualified", "Contact Identified", "Outreach Drafted",
                "Contacted", "Responded", "Meeting Booked", "Converted", "Disqualified"]
STAGES = list(Stage.__args__)
INDUSTRIES = {
    "Software": ("software", "saas", "cloud platform", "developer tools"),
    "Manufacturing": ("manufacturing", "industrial equipment", "factory"),
    "Healthcare": ("healthcare", "medical devices", "patient care"),
    "Financial services": ("banking", "fintech", "financial services", "insurance"),
    "Retail": ("retail", "ecommerce", "e-commerce"),
}
SIGNALS = {"Hiring": ("we are hiring", "open positions", "join our team"),
           "Expansion": ("new location", "new office", "expanded operations"),
           "Partnership": ("strategic partnership", "announced a partnership")}


class ReviewInput(BaseModel):
    keywords: list[Annotated[str, Field(max_length=500)]] = Field(default_factory=list, max_length=20)
    industry: str = Field(default="", max_length=100)
    target_role: str = Field(default="", max_length=160)


class ReviewEdit(BaseModel):
    stage: Stage
    draft: str = Field(default="", max_length=4000)


def contains_phrase(text: str, phrase: str) -> bool:
    return bool(phrase and re.search(r"(?<!\w)" + re.escape(phrase), text, flags=re.IGNORECASE))


def analyze_prospect(db, record: Prospect, targets: ReviewInput):
    sources = list(db.scalars(select(Capture).where(Capture.prospect_id == record.id)
                              .order_by(Capture.captured_at.desc()).limit(30)))
    corpus = " ".join([record.name, record.domain, record.description, record.industry,
                       *(f"{item.page_title} {item.description}" for item in sources)])
    keywords = sorted({word.strip().casefold()[:100] for word in targets.keywords if word.strip()})
    matched = [word for word in keywords if contains_phrase(corpus, word)]
    inferred = next((name for name, phrases in INDUSTRIES.items() if any(contains_phrase(corpus, word) for word in phrases)), "")
    industry = record.industry or inferred
    signals = []
    for source in sources:
        for label, phrases in SIGNALS.items():
            cue = next((phrase for phrase in phrases if contains_phrase(source.description, phrase)), None)
            if cue:
                signals.append({"type": label, "cue": cue, "url": source.source_url, "captured_at": source.captured_at,
                                "verification": "Unverified public page text"})
    target_role = targets.target_role.strip()
    decision_makers = []
    if target_role:
        contacts = db.scalars(select(Contact).where(Contact.prospect_id == record.id).order_by(Contact.id))
        for contact in contacts:
            if contains_phrase(contact.role, target_role):
                decision_makers.append({"name": contact.name, "role": contact.role, "source_url": contact.source_url})
                if len(decision_makers) == 10:
                    break
    breakdown = {
        "ICP keywords": round(30 * len(matched) / len(keywords)) if keywords else 0,
        "Industry relevance": 20 if targets.industry.strip() and targets.industry.strip().casefold() == industry.casefold() else 0,
        "Company size": 0,
        "Decision-maker relevance": 15 if decision_makers else 0,
        "Buying signals": 0,
        "Data quality": sum(2 for value in (record.name, record.website, industry, record.location, record.description or any(s.description for s in sources)) if value),
    }
    score = sum(breakdown.values())
    priority = "High" if score >= 80 else "Medium" if score >= 60 else "Low" if score >= 40 else "Unqualified"
    evidence = [
        {"description": source.description, "url": source.source_url, "captured_at": source.captured_at,
         "verification": "Public page metadata, pending review"}
        for source in sources if source.description
    ]
    review = db.get(ProspectReview, record.id)
    if review is None:
        review = ProspectReview(prospect_id=record.id, stage="Researched", draft="")
        db.add(review)
    elif review.stage == "New":
        review.stage = "Researched"
    review.score = score
    review.report = {
        "priority": priority, "breakdown": breakdown, "matched_keywords": matched, "signals": signals,
        "evidence": evidence, "industry": industry, "matched_decision_makers": decision_makers,
        "industry_source": "Entered by user" if record.industry else "Inferred from keywords" if inferred else "Unknown",
    }
    review.updated_at = int(time.time())
    return review


def review_dict(review):
    if review is None:
        return {"stage": "New", "draft": "", "score": None, "report": None}
    return {"stage": review.stage, "draft": review.draft, "score": review.score, "report": review.report}


def intelligence_routes(active_user):
    router = APIRouter()

    def authorized(request, db):
        if active_user(request, db) is None:
            raise HTTPException(401, "Sign in to open this workspace.")

    def find(db, prospect_id):
        record = db.get(Prospect, prospect_id)
        if record is None:
            raise HTTPException(404, "Prospect not found.")
        return record

    @router.get("/api/workspace/prospects/{prospect_id}")
    def profile(prospect_id: int, request: Request):
        with request.app.state.sessions() as db:
            authorized(request, db)
            record = find(db, prospect_id)
            notes = db.scalars(select(ProspectNote).where(ProspectNote.prospect_id == prospect_id).order_by(ProspectNote.id.desc()).limit(50))
            return {
                "prospect": ProspectRecord.model_validate(record), "review": review_dict(db.get(ProspectReview, prospect_id)),
                "notes": [{"text": note.body, "created_at": note.created_at} for note in notes],
            }

    @router.post("/api/workspace/prospects/{prospect_id}/analyze")
    def analyze(prospect_id: int, payload: ReviewInput, request: Request):
        with request.app.state.sessions.begin() as db:
            authorized(request, db)
            return review_dict(analyze_prospect(db, find(db, prospect_id), payload))

    @router.put("/api/workspace/prospects/{prospect_id}/review")
    def edit(prospect_id: int, payload: ReviewEdit, request: Request):
        with request.app.state.sessions.begin() as db:
            authorized(request, db)
            find(db, prospect_id)
            review = db.get(ProspectReview, prospect_id)
            if review is None:
                review = ProspectReview(prospect_id=prospect_id)
                db.add(review)
            review.stage = payload.stage
            review.draft = payload.draft
            review.updated_at = int(time.time())
            return review_dict(review)

    @router.get("/api/workspace/analytics")
    def analytics(request: Request):
        with request.app.state.sessions() as db:
            authorized(request, db)
            total = db.scalar(select(func.count(Prospect.id)))
            stages = dict(db.execute(select(ProspectReview.stage, func.count()).group_by(ProspectReview.stage)).all())
            stages["New"] = total - sum(count for stage, count in stages.items() if stage != "New")
            return {
                "prospects": total, "average_score": db.scalar(select(func.avg(ProspectReview.score))),
                "outreach_drafts": db.scalar(select(func.count()).select_from(ProspectReview).where(ProspectReview.draft != "")),
                "stages": [{"stage": stage, "count": stages.get(stage, 0)} for stage in STAGES],
            }

    return router
