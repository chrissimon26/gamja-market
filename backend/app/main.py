from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy.exc import OperationalError
from starlette.exceptions import HTTPException
from app.api.auth import error, router, validation_error
from app.core.config import Settings
from app.db.database import make_engine


def create_app(settings=None, engine=None):
    settings = settings or Settings.load()
    app = FastAPI(redirect_slashes=False)
    app.state.settings = settings
    app.state.engine = engine or make_engine(settings.database_url)
    app.include_router(router)

    @app.middleware("http")
    async def security_and_errors(request: Request, call_next):
        try:
            if request.method == "POST" and request.headers.get("origin") not in settings.origins:
                response = error(403, "ORIGIN_FORBIDDEN", "허용되지 않은 접속 주소입니다.")
            else:
                response = await call_next(request)
        except OperationalError:
            response = error(503, "SERVICE_UNAVAILABLE", "서비스에 연결할 수 없어요. 다시 시도해 주세요.")
        except Exception:
            response = error(500, "INTERNAL_ERROR", "문제가 발생했어요. 다시 시도해 주세요.")
        response.headers["Cache-Control"] = "no-store"
        return response

    @app.exception_handler(RequestValidationError)
    async def handle_validation(request, exc):
        return validation_error()

    @app.exception_handler(HTTPException)
    async def handle_http(request, exc):
        return error(exc.status_code, "NOT_FOUND" if exc.status_code == 404 else "HTTP_ERROR", "요청을 처리할 수 없어요.")

    app.add_middleware(CORSMiddleware, allow_origins=list(settings.origins), allow_credentials=True,
                       allow_methods=["GET", "POST"], allow_headers=["Content-Type"], expose_headers=["Retry-After"])
    @app.middleware("http")
    async def no_store_preflight(request: Request, call_next):
        response = await call_next(request)
        response.headers["Cache-Control"] = "no-store"
        if request.headers.get("origin") not in settings.origins:
            for header in ("access-control-allow-origin", "access-control-allow-credentials"):
                if header in response.headers:
                    del response.headers[header]
        return response

    return app


app = create_app()
