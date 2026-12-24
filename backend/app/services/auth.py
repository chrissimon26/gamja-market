import uuid
from sqlalchemy.exc import IntegrityError
from app.core.security import DUMMY_HASH, hash_password, new_token, token_hash, verify_password
from app.db.models import users
from app.repositories import auth as repo


class DuplicateEmail(Exception):
    pass


def signup(engine, email, password, old_token):
    hashed_password = hash_password(password)
    user_id, token = uuid.uuid4(), new_token()
    try:
        with engine.begin() as connection:
            connection.execute(users.insert().values(id=user_id, email=email, password_hash=hashed_password))
            repo.delete_session(connection, token_hash(old_token))
            repo.create_session(connection, token_hash(token), user_id)
    except IntegrityError as exc:
        if getattr(getattr(exc.orig, "diag", None), "constraint_name", None) == "uq_users_email":
            raise DuplicateEmail from None
        raise
    return {"id": str(user_id), "email": email}, token


def login(engine, email, password, old_token):
    with engine.connect() as connection:
        user = repo.find_user(connection, email)
    valid = verify_password(user["password_hash"] if user else DUMMY_HASH, password)
    if not user or not valid:
        return None
    token = new_token()
    with engine.begin() as connection:
        repo.delete_session(connection, token_hash(old_token))
        repo.create_session(connection, token_hash(token), user["id"])
    return {"id": str(user["id"]), "email": user["email"]}, token


def logout(engine, token):
    with engine.begin() as connection:
        repo.delete_session(connection, token_hash(token))


def me(engine, token):
    with engine.connect() as connection:
        user = repo.current_user(connection, token_hash(token))
        return {"id": str(user["id"]), "email": user["email"]} if user else None
