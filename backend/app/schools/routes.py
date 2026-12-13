from dataclasses import asdict
import csv
import io
from time import time
from tempfile import SpooledTemporaryFile
from typing import Literal
from urllib.parse import urlsplit, urlunsplit

from fastapi import APIRouter, HTTPException, Query, Request
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import StreamingResponse
from openpyxl import Workbook
from openpyxl.cell import WriteOnlyCell
from pydantic import BaseModel, ConfigDict, Field, HttpUrl, ValidationError, field_validator, model_validator
from sqlalchemy import delete, func, or_, select, text
from sqlalchemy.dialects.sqlite import insert

from ..prospects import csv_cell
from ..spreadsheets import XLSX_TYPE
from .extract import extract_contacts
from .fetch import FetchError, fetch_public_page
from .models import School, SchoolContact, SchoolSource


class SchoolImport(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True, extra="forbid")
    school_name: str = Field(min_length=1, max_length=180)
    official_website: HttpUrl
    source_url: HttpUrl
    source_type: Literal["school website", "government directory", "education association", "public directory"]
    country: str = Field(min_length=1, max_length=100)
    state: str = Field(default="", max_length=100)
    city: str = Field(default="", max_length=100)
    address: str = Field(default="", max_length=400)
    school_category: str = Field(default="", max_length=100)
    curriculum: str = Field(default="", max_length=100)
    html: str = Field(min_length=1, max_length=600_000)

    @field_validator("official_website", "source_url")
    @classmethod
    def validate_url(cls, value):
        if value.username is not None or value.password is not None:
            raise ValueError("Use URLs without credentials.")
        return value

    @model_validator(mode="after")
    def same_school(self):
        if (self.source_type == "school website" and
                self.source_url.host.removeprefix("www.") != self.official_website.host.removeprefix("www.")):
            raise ValueError("A school website source must use the school website host.")
        return self


class PublicPage(BaseModel):
    source_url: HttpUrl
    permitted: Literal[True]


SCHOOL_FIELDS = ("school_name", "official_website", "country", "state", "city", "address", "school_category", "curriculum")


def normalized_url(value):
    url = urlsplit(str(value))
    return urlunsplit((url.scheme, url.netloc, url.path, url.query, ""))


def school_routes(active_user):
    router = APIRouter(prefix="/api/schools")

    def authorize(request, db):
        if active_user(request, db) is None:
            raise HTTPException(401, "Sign in to access school records.")

    def rows(db, country="", query=""):
        statement = select(School)
        if country:
            statement = statement.where(School.country.icontains(country, autoescape=True))
        if query:
            statement = statement.where(or_(*(field.icontains(query, autoescape=True) for field in
                (School.school_name, School.city, School.curriculum, School.school_category))))
        return statement.order_by(School.updated_at.desc(), School.id.desc())

    @router.get("")
    def list_schools(request: Request, country: str = Query(default="", max_length=100),
                     q: str = Query(default="", max_length=180), offset: int = Query(default=0, ge=0)):
        with request.app.state.sessions() as db:
            authorize(request, db)
            statement = rows(db, country.strip(), q.strip())
            total = db.scalar(select(func.count()).select_from(statement.order_by(None).subquery()))
            items = [{**{field: getattr(school, field) for field in SCHOOL_FIELDS}, "id": school.id}
                     for school in db.scalars(statement.offset(offset).limit(30))]
            return {"items": items, "total": total}

    @router.get("/{school_id:int}")
    def get_school(school_id: int, request: Request):
        with request.app.state.sessions() as db:
            authorize(request, db)
            school = db.get(School, school_id)
            if school is None:
                raise HTTPException(404, "School not found.")
            sources = list(db.scalars(select(SchoolSource).where(SchoolSource.school_id == school_id)
                                     .order_by(SchoolSource.extracted_at.desc(), SchoolSource.id.desc()).limit(25)))
            contacts = list(db.scalars(select(SchoolContact).where(SchoolContact.source_id.in_([s.id for s in sources]))
                                      .order_by(SchoolContact.source_id, SchoolContact.id)))
            return {
                "school": {field: getattr(school, field) for field in SCHOOL_FIELDS},
                "sources": [{"id": s.id, "url": s.source_url, "type": s.source_type,
                             "extracted_at": s.extracted_at} for s in sources],
                "contacts": [{"source_id": c.source_id, "kind": c.kind, "value": c.value,
                              "category": c.category, "evidence": c.evidence} for c in contacts],
            }

    @router.post("/fetch")
    def fetch_source(payload: PublicPage, request: Request):
        with request.app.state.sessions() as db:
            authorize(request, db)
        try:
            return {"html": fetch_public_page(normalized_url(payload.source_url))}
        except FetchError as error:
            raise HTTPException(422, str(error)) from error

    @router.post("/import")
    async def import_school(request: Request, preview: bool = True):
        def access():
            with request.app.state.sessions() as db:
                authorize(request, db)
        await run_in_threadpool(access)
        body = bytearray()
        async for chunk in request.stream():
            if len(body) + len(chunk) > 1_500_000:
                raise HTTPException(413, "The supplied page exceeds the request limit.")
            body.extend(chunk)
        try:
            payload = SchoolImport.model_validate_json(bytes(body))
        except ValidationError as error:
            raise HTTPException(422, "Check the school name, country, source, URLs, and HTML size.") from error

        def extract_and_save():
            findings = [asdict(item) for item in extract_contacts(payload.html)]
            result = {"contacts": findings, "school_id": None, "saved": False}
            if preview:
                return result
            with request.app.state.sessions.begin() as db:
                db.execute(text("BEGIN IMMEDIATE"))
                authorize(request, db)
                now = int(time())
                fields = {field: getattr(payload, field) for field in SCHOOL_FIELDS}
                fields["official_website"] = normalized_url(payload.official_website)
                statement = insert(School).values(**fields, created_at=now, updated_at=now)
                school_id = db.scalar(statement.on_conflict_do_update(
                    index_elements=[School.official_website],
                    set_={"updated_at": now, **{k: v for k, v in fields.items() if v and k != "official_website"}},
                ).returning(School.id))
                source = insert(SchoolSource).values(school_id=school_id, source_url=normalized_url(payload.source_url),
                                                   source_type=payload.source_type, extracted_at=now)
                source_id = db.scalar(source.on_conflict_do_update(
                    index_elements=[SchoolSource.school_id, SchoolSource.source_url],
                    set_={"source_type": payload.source_type, "extracted_at": now},
                ).returning(SchoolSource.id))
                db.execute(delete(SchoolContact).where(SchoolContact.source_id == source_id))
                db.add_all(SchoolContact(source_id=source_id, **finding) for finding in findings)
                return {**result, "school_id": school_id, "saved": True}

        return await run_in_threadpool(extract_and_save)

    def export_rows(sessions):
        yield (*SCHOOL_FIELDS, "source_url", "source_type", "extracted_at_unix", "kind", "value",
               "category", "evidence", "verification_status")
        with sessions() as db:
            data = db.execute(select(School, SchoolSource, SchoolContact).join(
                SchoolSource, School.id == SchoolSource.school_id
            ).outerjoin(SchoolContact, SchoolSource.id == SchoolContact.source_id
            ).order_by(School.id, SchoolSource.id, SchoolContact.id).execution_options(yield_per=200))
            for school, source, contact in data:
                row = [getattr(school, field) for field in SCHOOL_FIELDS] + [source.source_url, source.source_type, source.extracted_at]
                row.extend([contact.kind, contact.value, contact.category, contact.evidence, "Unverified"] if contact else [""] * 5)
                yield row

    @router.get("/export.csv")
    def export_csv(request: Request):
        sessions = request.app.state.sessions
        with sessions() as db:
            authorize(request, db)

        def chunks():
            output = io.StringIO(newline="")
            writer = csv.writer(output)
            for row in export_rows(sessions):
                output.seek(0)
                output.truncate()
                writer.writerow(csv_cell(value) for value in row)
                yield output.getvalue()

        return StreamingResponse(chunks(), media_type="text/csv",
                                 headers={"Content-Disposition": 'attachment; filename="school-contacts.csv"'})

    @router.get("/export.xlsx")
    def export_workbook(request: Request):
        sessions = request.app.state.sessions
        with sessions() as db:
            authorize(request, db)

        def chunks():
            with SpooledTemporaryFile(max_size=1024 * 1024, mode="w+b") as file:
                workbook = Workbook(write_only=True)
                sheet = workbook.create_sheet("School contacts")
                for row in export_rows(sessions):
                    cells = []
                    for value in row:
                        cell = WriteOnlyCell(sheet, value=value)
                        if isinstance(value, str):
                            cell.data_type = "s"
                        cells.append(cell)
                    sheet.append(cells)
                workbook.save(file)
                file.seek(0)
                while chunk := file.read(64 * 1024):
                    yield chunk

        return StreamingResponse(chunks(), media_type=XLSX_TYPE,
                                 headers={"Content-Disposition": 'attachment; filename="school-contacts.xlsx"'})

    return router
