from io import BytesIO

from fastapi.testclient import TestClient
from openpyxl import load_workbook

from backend.app.main import create_app
from backend.app.schools.extract import extract_contacts
from backend.tests.test_foundation import BASE, CREDENTIALS, ORIGIN


SAMPLE = """
<div hidden><p>info@hidden.example</p></div>
<script>let address = 'office@script.example'</script>
<a href="mailto:admissions%40school.example?subject=Hello">Admissions</a>
<p>admissions@school.example</p>
<p>teacher.name@school.example</p>
<a href="tel:+441234567890">School office</a>
<p>Principal: Anita Sharma</p>
<script type="application/ld+json">
{"@graph":[{"@type":"School","email":"info@school.example",
"telephone":"+44 1234 567890","employee":{"@type":"Person","name":"Ayesha Rao","jobTitle":"Admissions Officer"}}]}
</script>
"""
PAYLOAD = {
    "school_name": "Fixture School",
    "official_website": "https://school.example",
    "source_url": "https://school.example/contact#office",
    "source_type": "school website",
    "country": "India",
    "city": "Varanasi",
    "html": SAMPLE,
}


def test_extraction_is_conservative_and_deduplicates():
    findings = extract_contacts(SAMPLE)
    assert {(f.kind, f.value, f.category) for f in findings} == {
        ("email", "admissions@school.example", "Admissions"),
        ("email", "info@school.example", "General enquiry"),
        ("phone", "+441234567890", "Institutional phone candidate"),
        ("name", "Anita Sharma", "Principal"),
        ("name", "Ayesha Rao", "Admissions Officer"),
    }


def test_import_preview_requires_auth_and_keeps_evidence_after_restart(tmp_path):
    with TestClient(create_app(tmp_path, "bootstrap"), base_url=BASE) as client:
        assert client.get("/api/schools/export.csv").status_code == 401
        assert client.post("/api/schools/import", headers=ORIGIN, json=PAYLOAD).status_code == 401
        client.post("/api/auth/setup", json={**CREDENTIALS, "code": "bootstrap"}, headers=ORIGIN).raise_for_status()
        invalid = client.post("/api/schools/import", headers=ORIGIN,
                              json={**PAYLOAD, "source_url": "https://unrelated.example/contact"})
        assert invalid.status_code == 422
        preview = client.post("/api/schools/import", headers=ORIGIN, json=PAYLOAD)
        assert preview.json()["saved"] is False
        assert len(preview.json()["contacts"]) == 5
        assert client.get("/api/schools").json()["total"] == 0
        saved = client.post("/api/schools/import?preview=false", headers=ORIGIN, json=PAYLOAD)
        saved.raise_for_status()
        school_id = saved.json()["school_id"]
        second = client.post("/api/schools/import?preview=false", headers=ORIGIN,
                             json={**PAYLOAD, "source_url": "https://school.example/contact"})
        assert second.json()["school_id"] == school_id
        assert client.get("/api/schools?country=india&q=varanasi").json()["total"] == 1
    with TestClient(create_app(tmp_path), base_url=BASE) as client:
        client.post("/api/auth/login", json=CREDENTIALS, headers=ORIGIN).raise_for_status()
        record = client.get(f"/api/schools/{school_id}").json()
        assert len(record["sources"]) == 1
        assert record["sources"][0]["url"] == "https://school.example/contact"
        assert len(record["contacts"]) == 5
        exported = client.get("/api/schools/export.csv")
        assert exported.status_code == 200
        assert "Unverified" in exported.text and "mailbox exists" not in exported.text
        assert "https://school.example/contact" in exported.text
        assert "teacher.name@" not in exported.text
        excel = client.get("/api/schools/export.xlsx")
        excel.raise_for_status()
        book = load_workbook(BytesIO(excel.content), read_only=True)
        try:
            values = list(book.active.values)
            assert len(values) == 6
            assert all(row[0] == "Fixture School" and row[-1] == "Unverified" for row in values[1:])
        finally:
            book.close()
