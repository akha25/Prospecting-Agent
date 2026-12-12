import logging
import time
from threading import Event
from typing import Literal

from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel
from sqlalchemy import select, text

from .intelligence import ReviewInput, analyze_prospect
from .models import AnalysisJob, Prospect


LOGGER = logging.getLogger("uvicorn.error")
TRANSITIONS = {
    "pause": {"queued": "paused"},
    "resume": {"paused": "queued"},
    "cancel": {"queued": "cancelled", "paused": "cancelled"},
    "retry": {"failed": "queued", "cancelled": "queued"},
}


class JobInput(ReviewInput):
    prospect_id: int


class JobAction(BaseModel):
    action: Literal["pause", "resume", "cancel", "retry"]


def summary(job):
    return {name: getattr(job, name) for name in (
        "id", "prospect_id", "state", "attempts", "created_at", "finished_at", "duration_ms", "error",
    )}


def process_next(sessions):
    with sessions.begin() as db:
        # The complete deterministic analysis and job status commit together.
        db.execute(text("BEGIN IMMEDIATE"))
        job = db.scalar(select(AnalysisJob).where(AnalysisJob.state == "queued").order_by(AnalysisJob.id).limit(1))
        if job is None:
            return False
        job.attempts += 1
        start = time.perf_counter()
        try:
            with db.begin_nested():
                record = db.get(Prospect, job.prospect_id)
                analyze_prospect(db, record, ReviewInput.model_validate(job.targets))
                db.flush()
        except Exception:
            LOGGER.exception("Analysis job %s failed", job.id)
            job.state = "failed"
            job.error = "Analysis failed. Check the local service console before retrying."
        else:
            job.state = "completed"
            job.error = None
        job.finished_at = int(time.time())
        job.duration_ms = round((time.perf_counter() - start) * 1000)
        return True


def worker(sessions, stop: Event):
    while not stop.is_set():
        try:
            if process_next(sessions):
                continue
        except Exception:
            LOGGER.exception("Could not process the local analysis queue.")
        stop.wait(1)


def jobs_routes(active_user):
    router = APIRouter(prefix="/api/jobs")

    def authorize(request, db):
        if active_user(request, db) is None:
            raise HTTPException(401, "Sign in to manage analysis jobs.")

    @router.get("")
    def list_jobs(request: Request):
        with request.app.state.sessions() as db:
            authorize(request, db)
            rows = db.execute(
                select(AnalysisJob, Prospect.name).join(Prospect)
                .order_by(AnalysisJob.id.desc()).limit(100)
            )
            return {"items": [{**summary(job), "company": company} for job, company in rows]}

    @router.post("", status_code=201)
    def queue_job(payload: JobInput, request: Request):
        with request.app.state.sessions.begin() as db:
            db.execute(text("BEGIN IMMEDIATE"))
            authorize(request, db)
            if db.get(Prospect, payload.prospect_id) is None:
                raise HTTPException(404, "Prospect not found.")
            targets = payload.model_dump(exclude={"prospect_id"})
            jobs = db.scalars(select(AnalysisJob).where(
                AnalysisJob.prospect_id == payload.prospect_id, AnalysisJob.state.in_(("queued", "paused"))
            ))
            if any(job.targets == targets for job in jobs):
                raise HTTPException(409, "This analysis is already queued or paused.")
            job = AnalysisJob(prospect_id=payload.prospect_id, targets=targets, state="queued",
                              attempts=0, created_at=int(time.time()))
            db.add(job)
            db.flush()
            return summary(job)

    @router.post("/{job_id}/action")
    def change_job(job_id: int, payload: JobAction, request: Request):
        with request.app.state.sessions.begin() as db:
            db.execute(text("BEGIN IMMEDIATE"))
            authorize(request, db)
            job = db.get(AnalysisJob, job_id)
            if job is None:
                raise HTTPException(404, "Job not found.")
            new_state = TRANSITIONS[payload.action].get(job.state)
            if new_state is None:
                raise HTTPException(409, "Job state changed. Refresh and try again.")
            job.state = new_state
            if new_state == "queued":
                job.error = None
                job.finished_at = None
                job.duration_ms = None
            elif new_state == "cancelled":
                job.finished_at = int(time.time())
            return summary(job)

    return router
