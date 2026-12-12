import os
from pathlib import Path

from sqlalchemy import create_engine, event
from sqlalchemy.engine import URL
from sqlalchemy.orm import DeclarativeBase, sessionmaker


ROOT = Path(__file__).resolve().parents[2]
DATABASE_NAME = 'prospectx.sqlite3'


class Base(DeclarativeBase):
    pass


def data_directory():
    return Path(os.environ.get("PROSPECTX_DATA_DIR", ROOT / "data"))


def open_database(directory: Path | None = None):
    directory = directory or data_directory()
    directory.mkdir(parents=True, exist_ok=True)
    engine = create_engine(URL.create("sqlite", database=str(directory / DATABASE_NAME)))

    @event.listens_for(engine, "connect")
    def configure(connection, _):
        connection.execute("PRAGMA foreign_keys=ON")
        connection.execute("PRAGMA busy_timeout=5000")
        connection.execute("PRAGMA journal_mode=WAL")

    return engine, sessionmaker(engine)
