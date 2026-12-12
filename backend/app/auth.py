import hashlib
import hmac
import secrets

from pydantic import BaseModel, Field, field_validator


SESSION_COOKIE = "prospectx_session"
SESSION_SECONDS = 12 * 60 * 60


class Credentials(BaseModel):
    username: str = Field(min_length=3, max_length=64, pattern=r"^[a-zA-Z0-9_.-]+$")
    password: str = Field(min_length=12, max_length=256)

    @field_validator("username")
    @classmethod
    def normalize_username(cls, value: str) -> str:
        return value.lower()


class Setup(Credentials):
    code: str = Field(min_length=1, max_length=64)


def token_hash(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def password_hash(password: str, salt: bytes | None = None) -> str:
    salt = salt or secrets.token_bytes(16)
    digest = hashlib.scrypt(password.encode(), salt=salt, n=2**15, r=8, p=1, maxmem=64 * 1024**2)
    return f"{salt.hex()}:{digest.hex()}"


def password_matches(password: str, stored: str) -> bool:
    return hmac.compare_digest(password_hash(password, bytes.fromhex(stored.split(":")[0])), stored)
