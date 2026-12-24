import os
import pytest
from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient
from sqlalchemy import text
from app.db.database import make_engine

TEST_URL = os.getenv("TEST_DATABASE_URL")
if TEST_URL:
    os.environ["DATABASE_URL"] = TEST_URL
    os.environ["MIGRATION_DATABASE_URL"] = TEST_URL
os.environ.setdefault("RATE_LIMIT_KEY", "test-key-32-bytes-long-for-tests-only")
os.environ.setdefault("ALLOWED_ORIGINS", "http://localhost:3000")


@pytest.fixture(scope="session")
def engine():
    if not TEST_URL:
        pytest.fail("TEST_DATABASE_URL must point to a dedicated disposable PostgreSQL database")
    config = Config("alembic.ini")
    command.upgrade(config, "head")
    command.downgrade(config, "base")
    command.upgrade(config, "head")
    engine = make_engine(TEST_URL)
    yield engine
    engine.dispose()


@pytest.fixture(autouse=True)
def empty_tables(engine):
    with engine.begin() as connection:
        connection.execute(text("TRUNCATE market.auth_attempts, market.sessions, market.users"))


@pytest.fixture
def client(engine):
    from app.main import create_app
    with TestClient(create_app(engine=engine), client=("127.0.0.1", 12345)) as client:
        client.headers.update({"Origin": "http://localhost:3000"})
        yield client
