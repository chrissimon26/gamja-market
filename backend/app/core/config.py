import os
from dataclasses import dataclass
from urllib.parse import urlsplit, parse_qs


def validate_database_url(url: str, production: bool) -> str:
    parsed = urlsplit(url)
    if parsed.scheme != "postgresql+psycopg" or not parsed.hostname or not parsed.path.strip("/"):
        raise ValueError("A postgresql+psycopg database URL is required")
    if production and parse_qs(parsed.query).get("sslmode") != ["verify-full"]:
        raise ValueError("Production database connections require sslmode=verify-full")
    return url


@dataclass(frozen=True)
class Settings:
    env: str
    origins: tuple[str, ...]
    database_url: str
    rate_limit_key: bytes

    @classmethod
    def load(cls):
        env = os.getenv("APP_ENV", "development")
        if env not in {"development", "production"}:
            raise ValueError("APP_ENV must be development or production")
        origins = tuple(item.strip() for item in os.getenv("ALLOWED_ORIGINS", "http://localhost:3000").split(","))
        for origin in origins:
            parsed = urlsplit(origin)
            if (not origin or "*" in origin or parsed.scheme not in {"http", "https"}
                    or not parsed.hostname or parsed.username or parsed.password
                    or parsed.path or parsed.query or parsed.fragment or origin.endswith("/")):
                raise ValueError("ALLOWED_ORIGINS must contain exact origins")
            if env == "production" and parsed.scheme != "https":
                raise ValueError("Production origins must use HTTPS")
        key = os.environ.get("RATE_LIMIT_KEY", "").encode("utf-8")
        if len(key) < 32:
            raise ValueError("RATE_LIMIT_KEY must be at least 32 UTF-8 bytes")
        return cls(env, origins, validate_database_url(os.environ.get("DATABASE_URL", ""), env == "production"), key)

    @property
    def secure(self):
        return self.env == "production"

    @property
    def cookie_name(self):
        return "__Host-gamja_session" if self.secure else "gamja_session"
