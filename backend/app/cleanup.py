"""Run once daily as the runtime role: uv run python -m app.cleanup."""
from sqlalchemy import text
from app.core.config import Settings
from app.db.database import make_engine


def main():
    engine = make_engine(Settings.load().database_url)
    with engine.begin() as connection:
        connection.execute(text("DELETE FROM market.sessions WHERE expires_at <= now()"))
        connection.execute(text("DELETE FROM market.auth_attempts WHERE window_start + interval '900 seconds' <= now()"))
    engine.dispose()


if __name__ == "__main__":
    main()
