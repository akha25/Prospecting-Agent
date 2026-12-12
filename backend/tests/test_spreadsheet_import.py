from io import BytesIO

from fastapi.testclient import TestClient
from openpyxl import Workbook

from backend.app.main import create_app
from backend.app.spreadsheets import XLSX_TYPE
from backend.tests.test_foundation import BASE, CREDENTIALS, ORIGIN


def workbook_bytes():
    workbook = Workbook()
    ignored = workbook.active
    ignored.sheet_state = "hidden"
    ignored.append(["Not the prospect sheet"])
    sheet = workbook.create_sheet("Companies")
    sheet.append([" company ", "URL", "Industry", None, "Location"])
    sheet.append(["Alpha", "www.alpha.example", "Software", None, "Pune"])
    sheet.append(["Same company", "https://alpha.example/about", "Services"])
    sheet.append(["Bad website", "localhost"])
    sheet.append(["Formula company", '=CONCAT("alpha", ".example")'])
    sheet.append([])
    sheet.append(["Beta", "beta.example", "Manufacturing"])
    other = workbook.create_sheet("Other companies")
    other.append(["name", "website"])
    other.append(["Ignored", "ignored.example"])
    buffer = BytesIO()
    workbook.save(buffer)
    workbook.close()
    return buffer.getvalue()


def test_excel_preview_import_dedup_and_persistence(tmp_path):
    headers = {**ORIGIN, "content-type": XLSX_TYPE}
    workbook = workbook_bytes()
    with TestClient(create_app(tmp_path, "bootstrap"), base_url=BASE) as client:
        assert client.post("/api/prospects/import", content=workbook, headers=headers).status_code == 401
        client.post("/api/auth/setup", json={**CREDENTIALS, "code": "bootstrap"}, headers=ORIGIN).raise_for_status()
        preview = client.post("/api/prospects/import?preview=true", content=workbook, headers=headers)
        preview.raise_for_status()
        report = preview.json()
        assert (report["rows"], report["duplicates"], report["invalid"], report["added"]) == (5, 1, 2, 0)
        assert [issue["line"] for issue in report["errors"]] == [4, 5]
        assert [item["name"] for item in report["sample"]] == ["Alpha", "Same company", "Beta"]
        assert client.get("/api/prospects").json()["total"] == 0

        response = client.post("/api/prospects/import", content=workbook, headers=headers)
        response.raise_for_status()
        assert response.json()["added"] == 2
        assert client.post("/api/prospects/import", content=workbook, headers=headers).json()["duplicates"] == 3
        assert client.post("/api/prospects/import", content=b"broken archive", headers=headers).status_code == 422
        assert "Pune" in client.get("/api/prospects/export").text

    with TestClient(create_app(tmp_path), base_url=BASE) as client:
        client.post("/api/auth/login", json=CREDENTIALS, headers=ORIGIN).raise_for_status()
        assert [item["domain"] for item in client.get("/api/prospects").json()["items"]] == [
            "beta.example", "alpha.example",
        ]


def test_oversized_excel_dimension_is_rejected(tmp_path):
    book = Workbook()
    book.active.append(["name", "website"])
    book.active.cell(row=50_002, column=1, value="Outside supported row count")
    archive = BytesIO()
    book.save(archive)
    book.close()
    with TestClient(create_app(tmp_path, "bootstrap"), base_url=BASE) as client:
        client.post("/api/auth/setup", json={**CREDENTIALS, "code": "bootstrap"}, headers=ORIGIN).raise_for_status()
        result = client.post("/api/prospects/import", content=archive.getvalue(),
                             headers={**ORIGIN, "content-type": XLSX_TYPE})
        assert result.status_code == 413
        assert client.get("/api/prospects").json()["total"] == 0
