from sqlalchemy import delete, func, select, text
from sqlalchemy.dialects.postgresql import insert
from app.db.models import auth_attempts, sessions, users


def count_attempt(engine, action, ip):
    # Transaction timestamp is stable throughout the UPSERT and retry-after calculation.
    with engine.begin() as connection:
        window = func.to_timestamp(func.floor(func.extract("epoch", func.now()) / 900) * 900)
        stmt = insert(auth_attempts).values(action=action, ip_key=ip, window_start=window, attempts=1)
        stmt = stmt.on_conflict_do_update(index_elements=[auth_attempts.c.action, auth_attempts.c.ip_key, auth_attempts.c.window_start], set_={"attempts": auth_attempts.c.attempts + 1}).returning(auth_attempts.c.attempts, func.ceil(func.extract("epoch", auth_attempts.c.window_start + text("interval '900 seconds'") - func.now())))
        count, retry = connection.execute(stmt).one()
        return count, max(1, int(retry))


def find_user(connection, email):
    return connection.execute(select(users).where(users.c.email == email)).mappings().first()


def delete_session(connection, hashed):
    if hashed is not None:
        connection.execute(delete(sessions).where(sessions.c.token_hash == hashed))


def create_session(connection, hashed, user_id):
    connection.execute(sessions.insert().values(token_hash=hashed, user_id=user_id, expires_at=func.now() + text("interval '7 days'")))


def current_user(connection, hashed):
    if hashed is None:
        return None
    return connection.execute(select(users.c.id, users.c.email).join(sessions, sessions.c.user_id == users.c.id).where(sessions.c.token_hash == hashed, sessions.c.expires_at > func.now())).mappings().first()
