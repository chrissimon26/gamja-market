import concurrent.futures
import hashlib
import logging
from datetime import timedelta
from fastapi.testclient import TestClient
from sqlalchemy import text
from app.core.security import hasher

BASE = "/api/v1/auth"
PASSWORD = "farmers market basket"


def data(email="  GamJa+Home@Example.COM ", password=PASSWORD, confirm=PASSWORD):
    return {"email": email, "password": password, "password_confirm": confirm}


def signup(client, **kwargs):
    return client.post(BASE + "/signup", json=data(**kwargs))


def counts(engine):
    with engine.connect() as conn:
        return tuple(conn.execute(text(f"SELECT count(*) FROM market.{table}")).scalar_one() for table in ("users", "sessions", "auth_attempts"))


def test_signup_validation_order_and_no_secret_exposure(client, engine, caplog):
    caplog.set_level(logging.DEBUG)
    payload = data(confirm="a different secret")
    response = client.post(BASE + "/signup", json=payload)
    assert response.status_code == 422
    assert response.json() == {"error": {"code": "PASSWORD_MISMATCH", "message": "비밀번호가 일치하지 않아요.", "fields": {"password_confirm": "비밀번호가 일치하지 않아요."}}}
    assert "set-cookie" not in response.headers and counts(engine) == (0, 0, 0)
    for bad in [None, "", 123]:
        assert signup(client, confirm=bad).json()["error"]["code"] == "VALIDATION_ERROR"
    missing = data(); del missing["password_confirm"]
    assert client.post(BASE + "/signup", json=missing).json()["error"]["code"] == "VALIDATION_ERROR"
    assert signup(client, email="bad", confirm="different").json()["error"]["code"] == "VALIDATION_ERROR"
    created = signup(client)
    assert created.status_code == 201 and created.json()["user"]["email"] == "gamja+home@example.com"
    assert signup(client, confirm="different").json()["error"]["code"] == "PASSWORD_MISMATCH"
    duplicate = signup(client)
    assert duplicate.status_code == 409
    assert PASSWORD not in created.text + response.text + caplog.text
    assert payload["password_confirm"] not in created.text + response.text + caplog.text
    with engine.connect() as conn:
        cols = conn.execute(text("SELECT column_name FROM information_schema.columns WHERE table_schema='market' AND table_name='users'")).scalars().all()
        row = conn.execute(text("SELECT email, password_hash FROM market.users")).one()
        stored = conn.execute(text("SELECT token_hash FROM market.sessions")).scalar_one()
    assert "password_confirm" not in cols
    assert row.password_hash.startswith("$argon2id$v=19$m=19456,t=2,p=1$") and hasher.verify(row.password_hash, PASSWORD)
    token = client.cookies["gamja_session"]
    assert len(token) == 43 and stored == hashlib.sha256(token.encode("ascii")).digest()
    assert token not in caplog.text


def test_login_sessions_and_logout(client, engine):
    assert signup(client).status_code == 201
    original = client.cookies["gamja_session"]
    client.cookies.clear()
    assert client.get(BASE + "/me").status_code == 401
    bad1 = client.post(BASE + "/login", json={"email": "unknown@example.com", "password": PASSWORD})
    bad2 = client.post(BASE + "/login", json={"email": "gamja+home@example.com", "password": PASSWORD + "!"})
    assert bad1.status_code == bad2.status_code == 401 and bad1.json() == bad2.json()
    assert client.post(BASE + "/login", json=data()).status_code == 422
    login = client.post(BASE + "/login", json={"email": "GAMJA+HOME@example.com", "password": PASSWORD})
    assert login.status_code == 200
    second = client.cookies["gamja_session"]
    assert second != original
    assert client.get(BASE + "/me").status_code == 200
    login2 = client.post(BASE + "/login", json={"email": "gamja+home@example.com", "password": PASSWORD})
    assert login2.status_code == 200
    third = client.cookies["gamja_session"]
    for token, status in [(original, 200), (second, 401), (third, 200), ("bad", 401)]:
        client.cookies.set("gamja_session", token, domain="testserver.local", path="/")
        assert client.get(BASE + "/me").status_code == status
    client.cookies.set("gamja_session", third, domain="testserver.local", path="/")
    assert client.post(BASE + "/logout", content=b" ").status_code == 422
    res = client.post(BASE + "/logout")
    assert res.status_code == 204 and res.content == b"" and "Max-Age=0" in res.headers["set-cookie"]
    assert client.post(BASE + "/logout").status_code == 204
    client.cookies.set("gamja_session", original, domain="testserver.local", path="/")
    assert client.get(BASE + "/me").status_code == 200
    with engine.begin() as conn:
        conn.execute(text("UPDATE market.sessions SET created_at=now()-interval '8 days', expires_at=now() WHERE token_hash=:token"), {"token": hashlib.sha256(original.encode()).digest()})
    assert client.get(BASE + "/me").status_code == 401


def test_validation_origins_content_and_cors(client, engine):
    for origin in [None, "null", "http://localhost:3001", "https://localhost:3000"]:
        headers = {"Origin": origin} if origin else {}
        response = client.post(BASE + "/signup", content=b"{", headers=headers if origin else {"Origin": ""})
        assert response.status_code == 403 and response.json()["error"]["code"] == "ORIGIN_FORBIDDEN"
    assert counts(engine) == (0, 0, 0)
    assert client.post(BASE + "/signup", content=b"{", headers={"Content-Type": "text/plain"}).status_code == 415
    res = client.post(BASE + "/signup", content=b"{", headers={"Content-Type": "application/json"})
    assert res.status_code == 400 and res.json()["error"]["code"] == "INVALID_JSON"
    for payload in [[], {}, {**data(), "extra": 3}]:
        res = client.post(BASE + "/signup", json=payload)
        assert res.status_code == 422 and res.json()["error"]["code"] == "VALIDATION_ERROR"
    res = client.options(BASE + "/signup", headers={"Access-Control-Request-Method": "POST", "Access-Control-Request-Headers": "content-type"})
    assert res.status_code == 200 and res.headers["access-control-allow-credentials"] == "true"
    res = client.post(BASE + "/signup", json=[])
    assert res.headers["access-control-allow-origin"] == "http://localhost:3000"
    assert res.headers["cache-control"] == "no-store" and "Origin" in res.headers["vary"]


def test_rate_limit_and_new_window(client, engine):
    for i in range(30):
        assert client.post(BASE + "/login", json={"email": "missing@example.com", "password": PASSWORD}).status_code == 401
    blocked = client.post(BASE + "/login", json={"email": "missing@example.com", "password": PASSWORD})
    assert blocked.status_code == 429 and int(blocked.headers["retry-after"]) > 0
    assert blocked.headers["access-control-expose-headers"] == "Retry-After"
    with engine.begin() as conn:
        conn.execute(text("UPDATE market.auth_attempts SET window_start = window_start - interval '15 minutes'"))
    assert client.post(BASE + "/login", json={"email": "missing@example.com", "password": PASSWORD}).status_code == 401


def test_concurrent_signup_is_unique(client, engine):
    from app.main import create_app
    def do_signup(_):
        with TestClient(create_app(engine=engine), client=("127.0.0.1", 12345), headers={"Origin": "http://localhost:3000"}) as c:
            return signup(c).status_code
    with concurrent.futures.ThreadPoolExecutor(max_workers=2) as pool:
        results = list(pool.map(do_signup, range(2)))
    assert sorted(results) == [201, 409]
    assert counts(engine)[:2] == (1, 1)


def test_session_insert_failure_rolls_back_user(client, engine, monkeypatch):
    from app.repositories import auth as repo
    def fail(*args):
        raise RuntimeError("simulated session failure")
    monkeypatch.setattr(repo, "create_session", fail)
    response = signup(client)
    assert response.status_code == 500 and "set-cookie" not in response.headers
    assert counts(engine) == (0, 0, 1)


def test_secure_cookie_and_forbidden_cors(engine):
    from app.core.config import Settings
    from app.main import create_app
    settings = Settings("production", ("https://app.example.com",), "postgresql+psycopg://unused/unused?sslmode=verify-full", b"a" * 32)
    with TestClient(create_app(settings=settings, engine=engine), base_url="https://api.example.com", client=("127.0.0.1", 42), headers={"Origin": "https://app.example.com"}) as c:
        result = signup(c)
        assert result.status_code == 201
        cookie = result.headers["set-cookie"]
        assert cookie.startswith("__Host-gamja_session=") and "Secure" in cookie and "HttpOnly" in cookie
        assert "SameSite=lax" in cookie and "Path=/" in cookie and "Domain=" not in cookie and "Max-Age=604800" in cookie
        result = c.post(BASE + "/logout")
        assert result.status_code == 204 and "Secure" in result.headers["set-cookie"] and "Max-Age=0" in result.headers["set-cookie"]
        forbidden = c.post(BASE + "/signup", json=data(), headers={"Origin": "https://evil.example.com"})
        assert forbidden.status_code == 403 and "access-control-allow-origin" not in forbidden.headers and "access-control-allow-credentials" not in forbidden.headers
        preflight = c.options(BASE + "/signup", headers={"Access-Control-Request-Method": "POST"})
        assert preflight.headers["cache-control"] == "no-store"


def test_existing_session_rollback_and_signup_replacement(client, engine, monkeypatch):
    from app.repositories import auth as repo
    assert signup(client).status_code == 201
    old = client.cookies["gamja_session"]
    original_create = repo.create_session
    def fail(*args):
        raise RuntimeError("failure")
    monkeypatch.setattr(repo, "create_session", fail)
    assert signup(client, email="new@example.com").status_code == 500
    assert client.get(BASE + "/me").status_code == 200
    assert counts(engine)[:2] == (1, 1)
    monkeypatch.setattr(repo, "create_session", original_create)
    assert signup(client, email="new@example.com").status_code == 201
    assert client.cookies["gamja_session"] != old
    client.cookies.set("gamja_session", old, domain="testserver.local", path="/")
    assert client.get(BASE + "/me").status_code == 401


def test_database_outage_response(client, monkeypatch):
    from sqlalchemy.exc import OperationalError
    from app.services import auth
    def fail(*args):
        raise OperationalError("secret SQL", {}, Exception("secret connection string"))
    monkeypatch.setattr(auth, "me", fail)
    response = client.get(BASE + "/me")
    assert response.status_code == 503 and response.json()["error"]["code"] == "SERVICE_UNAVAILABLE"
    assert "secret" not in response.text and "set-cookie" not in response.headers


def test_signup_rate_limit_preserves_existing_session(client, engine):
    first = signup(client)
    assert first.status_code == 201
    token = client.cookies["gamja_session"]
    for _ in range(29):
        response = signup(client)
        assert response.status_code == 409 and "set-cookie" not in response.headers
    blocked = signup(client)
    assert blocked.status_code == 429 and int(blocked.headers["retry-after"]) > 0
    assert "set-cookie" not in blocked.headers and client.cookies["gamja_session"] == token
    assert client.get(BASE + "/me").status_code == 200
    assert counts(engine) == (1, 1, 1)


def test_cleanup_only_expired_rows(client, engine, monkeypatch):
    from app import cleanup
    assert signup(client).status_code == 201
    with engine.begin() as conn:
        conn.execute(text("INSERT INTO market.auth_attempts (action, ip_key, window_start, attempts) VALUES ('login', decode(repeat('01',32),'hex'), now() - interval '16 minutes', 1)"))
    monkeypatch.setattr(cleanup, "make_engine", lambda url: engine)
    cleanup.main()
    assert counts(engine) == (1, 1, 1)
    with engine.begin() as conn:
        conn.execute(text("UPDATE market.sessions SET created_at=now()-interval '8 days', expires_at=now()"))
    cleanup.main()
    assert counts(engine) == (1, 0, 1)
