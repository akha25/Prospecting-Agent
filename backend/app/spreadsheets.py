from contextlib import contextmanager
from zipfile import BadZipFile, ZipFile
from xml.etree.ElementTree import ParseError

from fastapi import HTTPException
from openpyxl import load_workbook
from openpyxl.utils.exceptions import InvalidFileException


XLSX_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
MAX_EXPANDED_BYTES = 64 * 1024 * 1024
MAX_ARCHIVE_ENTRIES = 512
MAX_ROWS = 50_000
MAX_COLUMNS = 100


def check_archive(file):
    with ZipFile(file) as archive:
        entries = archive.infolist()
        if (len(entries) > MAX_ARCHIVE_ENTRIES
                or sum(entry.file_size for entry in entries) > MAX_EXPANDED_BYTES):
            raise HTTPException(413, "The Excel workbook exceeds the expanded file limit.")
        if len({entry.filename for entry in entries}) != len(entries):
            raise ValueError("Duplicate workbook parts.")
        if any(entry.flag_bits & 1 for entry in entries):
            raise ValueError("Encrypted workbook.")
    file.seek(0)


@contextmanager
def open_prospect_workbook(file):
    try:
        check_archive(file)
        workbook = load_workbook(file, read_only=True, data_only=False, keep_links=False)
        try:
            sheet = next((item for item in workbook.worksheets if item.sheet_state == "visible"), None)
            if sheet is None:
                raise HTTPException(422, "The workbook needs a visible worksheet.")
            if (sheet.max_column or 0) > MAX_COLUMNS or (sheet.max_row or 0) > MAX_ROWS + 1:
                raise HTTPException(413, "The first visible worksheet exceeds 50,000 rows or 100 columns.")
            sheet.reset_dimensions()
            yield sheet.iter_rows(max_col=MAX_COLUMNS + 1)
        finally:
            workbook.close()
    except (BadZipFile, InvalidFileException, ParseError, KeyError, ValueError,
            OSError, NotImplementedError, IndexError, TypeError) as error:
        raise HTTPException(422, "Upload a readable, unencrypted .xlsx workbook.") from error
