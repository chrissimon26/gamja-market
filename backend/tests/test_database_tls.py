from pathlib import Path

import pytest

from app.db.database import SUPABASE_CA, connection_options, make_engine


POOLER = "postgresql+psycopg://user@aws-0-ap-northeast-2.pooler.supabase.com:6543/postgres"


def test_supabase_verify_full_uses_bundled_ca(monkeypatch, tmp_path):
    monkeypatch.delenv("PGSSLROOTCERT", raising=False)
    monkeypatch.chdir(tmp_path)
    options = connection_options(POOLER + "?sslmode=verify-full")
    assert Path(options["sslrootcert"]) == SUPABASE_CA
    assert SUPABASE_CA.is_absolute() and SUPABASE_CA.is_file()
    assert SUPABASE_CA.read_bytes().startswith(b"-----BEGIN CERTIFICATE-----")
    assert options["prepare_threshold"] is None
    engine = make_engine(POOLER + "?sslmode=verify-full")
    try:
        _, kwargs = engine.dialect.create_connect_args(engine.url)
        assert kwargs["sslmode"] == "verify-full"
    finally:
        engine.dispose()


@pytest.mark.parametrize("url", [
    "postgresql+psycopg://user@localhost:5433/db",
    "postgresql+psycopg://user@localhost:5433/db?sslmode=verify-full",
    "postgresql+psycopg://user@other.example.com/db?sslmode=verify-full",
    "postgresql+psycopg://user@pooler.supabase.com.evil.example/db?sslmode=verify-full",
    POOLER,
    POOLER + "?sslmode=require",
    POOLER + "?sslmode=verify-full&sslrootcert=%2Fcustom%2Fca.pem",
    POOLER + "?sslmode=verify-full&host=other.example.com",
    POOLER + "?sslmode=verify-full&hostaddr=127.0.0.1",
])
def test_other_connections_and_explicit_url_ca_unchanged(monkeypatch, url):
    monkeypatch.delenv("PGSSLROOTCERT", raising=False)
    assert connection_options(url) == {"prepare_threshold": None}


def test_environment_ca_is_respected(monkeypatch):
    monkeypatch.setenv("PGSSLROOTCERT", "/custom/ca.pem")
    assert connection_options(POOLER + "?sslmode=verify-full") == {"prepare_threshold": None}
