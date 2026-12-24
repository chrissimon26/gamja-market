import json
import re
from fastapi import APIRouter, Request
from fastapi.responses import JSONResponse, Response
from starlette.concurrency import run_in_threadpool
from app.core.security import ip_key
from app.repositories.auth import count_attempt
from app.schemas.auth import validate
from app.services import auth

router = APIRouter(prefix="/api/v1/auth")
JSON_TYPE = re.compile(r'^application/json(?:\s*;\s*charset\s*=\s*(?:utf-8|"utf-8"))?\s*$', re.IGNORECASE)


def error(status, code, message, fields=None, headers=None):
    return JSONResponse(status_code=status, content={"error": {"code": code, "message": message, "fields": fields or {}}}, headers=headers)


def validation_error(fields=None):
    return error(422, "VALIDATION_ERROR", "입력값을 확인해 주세요.", fields)


def set_session(response, settings, token):
    response.set_cookie(settings.cookie_name, token, max_age=604800, path="/", secure=settings.secure, httponly=True, samesite="lax")


def old_token(request):
    return request.cookies.get(request.app.state.settings.cookie_name)


def reject_constant(_):
    raise ValueError("Not valid JSON")


async def authenticate(request, signup):
    if not JSON_TYPE.fullmatch(request.headers.get("content-type", "")):
        return error(415, "UNSUPPORTED_MEDIA_TYPE", "JSON 형식으로 요청해 주세요.")
    try:
        payload = json.loads((await request.body()).decode("utf-8"), parse_constant=reject_constant)
    except (ValueError, UnicodeDecodeError, RecursionError):
        return error(400, "INVALID_JSON", "JSON 형식을 확인해 주세요.")
    data, fields = validate(payload, signup)
    if fields is not None:
        return validation_error(fields)
    if signup and data["password"] != data["password_confirm"]:
        message = "비밀번호가 일치하지 않아요."
        return error(422, "PASSWORD_MISMATCH", message, {"password_confirm": message})
    return await run_in_threadpool(process_validated, request, data, signup)


def process_validated(request, data, signup):
    settings, engine = request.app.state.settings, request.app.state.engine
    action = "signup" if signup else "login"
    peer = request.client.host if request.client else "127.0.0.1"
    count, retry = count_attempt(engine, action, ip_key(peer, settings.rate_limit_key))
    if count > 30:
        return error(429, "RATE_LIMITED", "요청이 너무 많아요. 잠시 후 다시 시도해 주세요.", headers={"Retry-After": str(retry)})
    if signup:
        try:
            user, token = auth.signup(engine, data["email"], data["password"], old_token(request))
        except auth.DuplicateEmail:
            return error(409, "EMAIL_ALREADY_EXISTS", "이미 가입된 이메일입니다.", {"email": "이미 가입된 이메일입니다."})
    else:
        result = auth.login(engine, data["email"], data["password"], old_token(request))
        if result is None:
            return error(401, "INVALID_CREDENTIALS", "이메일 또는 비밀번호를 확인해 주세요.")
        user, token = result
    response = JSONResponse(status_code=201 if signup else 200, content={"user": user})
    set_session(response, settings, token)
    return response


@router.post("/signup")
async def signup(request: Request):
    return await authenticate(request, True)


@router.post("/login")
async def login(request: Request):
    return await authenticate(request, False)


@router.get("/me")
def me(request: Request):
    user = auth.me(request.app.state.engine, old_token(request))
    if user is None:
        return error(401, "UNAUTHENTICATED", "로그인이 필요해요.")
    return {"user": user}


@router.post("/logout")
async def logout(request: Request):
    if await request.body():
        return validation_error()
    settings = request.app.state.settings
    auth.logout(request.app.state.engine, old_token(request))
    response = Response(status_code=204)
    response.delete_cookie(settings.cookie_name, path="/", secure=settings.secure, httponly=True, samesite="lax")
    return response
