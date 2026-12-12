import csv
import io
import re
import time
from tempfile import SpooledTemporaryFile
from urllib.parse import urlsplit, urlunsplit

from fastapi import APIRouter, HTTPException, Query, Request
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field, ValidationError, field_validator, model_validator
from sqlalchemy import func, or_, select
from sqlalchemy.dialects.sqlite import insert

from .models import Prospect
from .spreadsheets import MAX_COLUMNS, MAX_ROWS, XLSX_TYPE, open_prospect_workbook


MAX_UPLOAD_BYTES = 16 * 1024 * 1024
CSV_FIELDS = ("name", "website", "industry", "location", "description")
DOMAIN = re.compile(r"(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?")


class ProspectInput(BaseModel):
    name: str = Field(min_length=1, max_length=200)
    website: str = Field(min_length=1, max_length=2048)
    industry: str = Field(default="", max_length=100)
    location: str = Field(default="", max_length=180)
    description: str = Field(default="", max_length=2000)

    @field_validator("*", mode="before")
    @classmethod
    def trim_fields(cls, value):
        return value.strip() if isinstance(value, str) else value

    @model_validator(mode="after")
    def normalize_website(self):
        value = self.website
        if "://" not in value:
            value = "https://" + value
        try:
            parts = urlsplit(value)
            host = (parts.hostname or "").rstrip(".").encode("idna").decode("ascii")
            port = parts.port
        except (UnicodeError, ValueError) as error:
            raise ValueError("Enter a valid company website.") from error
        if (parts.scheme not in {"http", "https"} or parts.username is not None
                or not DOMAIN.fullmatch(host) or not any(c.isalpha() for c in host.rsplit(".", 1)[1])):
            raise ValueError("Enter a valid company website.")
        official_port = {"http": 80, "https": 443}[parts.scheme]
        authority = f"{host}:{port}" if port is not None and port != official_port else host
        self.website = urlunsplit((parts.scheme, authority, parts.path or "/", "", ""))
        return self

    @property
    def normalized_domain(self):
        return urlsplit(self.website).hostname.removeprefix("www.")


class ProspectRecord(ProspectInput):
    id: int
    domain: str
    created_at: int

    model_config = {"from_attributes": True}


def save_prospect(db, payload: ProspectInput):
    statement = insert(Prospect).values(
        **payload.model_dump(), domain=payload.normalized_domain, created_at=int(time.time())
    ).on_conflict_do_nothing(index_elements=["domain"]).returning(Prospect.id)
    return db.scalar(statement)


def import_headers(values, label):
    aliases = {"company": "name", "company_name": "name", "url": "website", "domain": "website"}
    names = [str(value or "").strip().lower() for value in values]
    names = [aliases.get(name, name) for name in names]
    defined = [name for name in names if name]
    if not {"name", "website"} <= set(defined) or len(set(defined)) != len(defined):
        raise HTTPException(422, f"{label} requires distinct name and website columns.")
    return names


def import_rows(rows, session_factory, preview):
    report = {"rows": 0, "valid": 0, "added": 0, "duplicates": 0, "invalid": 0, "errors": [], "sample": []}
    domains = set()
    with session_factory.begin() as db:
        for line, row in rows:
            report["rows"] += 1
            try:
                if None in row:
                    raise ValueError("Unexpected extra columns.")
                payload = ProspectInput.model_validate({field: row.get(field) or "" for field in CSV_FIELDS})
            except (ValidationError, ValueError):
                report["invalid"] += 1
                if len(report["errors"]) < 10:
                    report["errors"].append({"line": line, "message": "Check company fields and use plain text instead of formulas."})
                continue
            report["valid"] += 1
            domain = payload.normalized_domain
            if preview:
                duplicate = domain in domains or db.scalar(select(Prospect.id).where(Prospect.domain == domain)) is not None
                domains.add(domain)
                if len(report["sample"]) < 10:
                    report["sample"].append({**payload.model_dump(), "duplicate": duplicate})
            else:
                duplicate = save_prospect(db, payload) is None
                report["added"] += not duplicate
            report["duplicates"] += duplicate
    return report


def parse_csv(file, session_factory, preview):
    try:
        with io.TextIOWrapper(file, encoding="utf-8-sig", newline="") as source:
            reader = csv.DictReader(source, strict=True)
            reader.fieldnames = import_headers(reader.fieldnames or [], "CSV")
            return import_rows(((reader.line_num, row) for row in reader), session_factory, preview)
    except (UnicodeError, csv.Error) as error:
        raise HTTPException(422, "Upload a well-formed UTF-8 CSV.") from error


def parse_xlsx(file, session_factory, preview):
    with open_prospect_workbook(file) as cells:
        first_row = next(cells, ())
        if len(first_row) > MAX_COLUMNS and first_row[MAX_COLUMNS].value is not None:
            raise HTTPException(413, "The first visible worksheet exceeds 100 columns.")
        headers = import_headers((cell.value for cell in first_row[:MAX_COLUMNS]), "The first worksheet")
        fields = [(index, name) for index, name in enumerate(headers) if name in CSV_FIELDS]

        def company_rows():
            for line, row in enumerate(cells, start=2):
                if line > MAX_ROWS + 1 or row[MAX_COLUMNS].value is not None:
                    raise HTTPException(413, "The first visible worksheet exceeds 50,000 rows or 100 columns.")
                if not any(cell.value is not None for cell in row):
                    continue
                values = {}
                for index, name in fields:
                    cell = row[index]
                    if cell.data_type == "f":
                        values[None] = "Formula"
                    elif cell.value is not None:
                        values[name] = str(cell.value)
                yield line, values

        return import_rows(company_rows(), session_factory, preview)

def csv_cell(value):
    value = str(value)
    return "'" + value if value.lstrip().startswith(("=", "+", "-", "@")) else value


def prospect_routes(active_user):
    router = APIRouter(prefix="/api/prospects")

    def require_user(request, db):
        if active_user(request, db) is None:
            raise HTTPException(401, "Sign in to access prospects.")

    @router.get("")
    def list_prospects(
        request: Request,
        q: str = Query(default="", max_length=200),
        offset: int = Query(default=0, ge=0),
        limit: int = Query(default=25, ge=1, le=100),
    ):
        term = q.strip()
        filters = or_(*(column.icontains(term, autoescape=True) for column in (
            Prospect.name, Prospect.domain, Prospect.industry, Prospect.location
        ))) if term else None
        records = select(Prospect)
        count = select(func.count(Prospect.id))
        if filters is not None:
            records, count = records.where(filters), count.where(filters)
        with request.app.state.sessions() as db:
            require_user(request, db)
            rows = db.scalars(records.order_by(Prospect.id.desc()).offset(offset).limit(limit))
            return {"total": db.scalar(count), "items": [ProspectRecord.model_validate(row) for row in rows]}

    @router.post("", status_code=201, response_model=ProspectRecord)
    def create_prospect(payload: ProspectInput, request: Request):
        with request.app.state.sessions.begin() as db:
            require_user(request, db)
            prospect_id = save_prospect(db, payload)
            if prospect_id is None:
                raise HTTPException(409, "A prospect already uses this domain.")
            return ProspectRecord.model_validate(db.get(Prospect, prospect_id))

    @router.post("/import")
    async def import_prospects(request: Request, preview: bool = False):
        sessions = request.app.state.sessions
        def authorize():
            with sessions() as db:
                require_user(request, db)
        await run_in_threadpool(authorize)
        media_type = request.headers.get("content-type", "").split(";")[0].strip().lower()
        parser = {"text/csv": parse_csv, XLSX_TYPE: parse_xlsx}.get(media_type)
        if parser is None:
            raise HTTPException(415, "Upload a UTF-8 CSV or an Excel .xlsx workbook.")
        with SpooledTemporaryFile(max_size=1024 * 1024, mode="w+b") as file:
            size = 0
            async for chunk in request.stream():
                size += len(chunk)
                if size > MAX_UPLOAD_BYTES:
                    raise HTTPException(413, "The file exceeds the 16 MB import limit.")
                await run_in_threadpool(file.write, chunk)
            file.seek(0)
            return await run_in_threadpool(parser, file, sessions, preview)

    @router.get("/export")
    def export_prospects(request: Request):
        sessions = request.app.state.sessions
        with sessions() as db:
            require_user(request, db)

        def rows():
            output = io.StringIO(newline="")
            writer = csv.writer(output)
            writer.writerow(CSV_FIELDS)
            yield output.getvalue()
            with sessions() as db:
                result = db.scalars(select(Prospect).order_by(Prospect.id).execution_options(yield_per=200))
                for row in result:
                    output.seek(0)
                    output.truncate()
                    writer.writerow(csv_cell(getattr(row, field)) for field in CSV_FIELDS)
                    yield output.getvalue()

        return StreamingResponse(rows(), media_type="text/csv", headers={
            "Content-Disposition": 'attachment; filename="prospects.csv"'
        })

    return router
