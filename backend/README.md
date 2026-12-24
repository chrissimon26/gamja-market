# 감자마켓 인증 API

FastAPI가 계정과 세션을 소유한다. Supabase Auth는 사용하지 않는다. 프론트는 API origin에 `/api/v1/auth`를 붙이고 쿠키를 포함해 요청한다.

## 로컬 시작

1. 저장소 루트에서 `docker compose up -d postgres`와 `docker compose ps`로 PostgreSQL healthy 상태를 확인한다. 기존 `compose.yaml`은 수정하지 않는다.
2. 저장소 루트의 `backend/`로 이동해 예시를 복사하고 `.env`의 개발 DB와 별도 테스트 DB 접속 정보 및 비밀키 자리표시자를 실제 로컬 값으로 바꾼다. 사용자명과 비밀번호의 URL 특수문자는 퍼센트 인코딩한다. `RATE_LIMIT_KEY`는 `python3 -c 'import secrets; print(secrets.token_urlsafe(48))'` 등으로 생성한다.

```sh
cd backend
cp -i .env.example .env
# .env를 편집한 후 현재 셸에 환경변수로 적용한다.
set -a
. ./.env
set +a
uv sync --frozen
uv run alembic upgrade head
uv run uvicorn app.main:app --reload --host localhost --port 8000 --no-proxy-headers
```

앱과 Alembic은 `.env`를 자동으로 읽지 않는다. 위의 `set -a`와 `.` 명령은 신뢰할 수 있는 파일을 현재 셸에서 읽어 변수들을 내보내며, 새 터미널에서도 다시 실행해야 한다. `.env`는 Git에서 제외된다.

`RATE_LIMIT_KEY`는 최소 32 UTF-8 바이트이며 환경별로 고정해 모든 API 인스턴스가 공유한다. 변경하면 현재 창의 제한 카운터가 새 키로 시작한다. `ALLOWED_ORIGINS`는 정확한 프론트 origin의 쉼표 구분 목록이고 와일드카드와 끝의 `/`를 허용하지 않는다. POST에는 이 목록의 `Origin`이 반드시 필요하다. 개발 쿠키는 HTTP에서 `gamja_session`, 운영 쿠키는 `__Host-gamja_session`이다.

## 테스트

테스트는 PostgreSQL을 실제 사용하며 지정된 DB의 `market` 스키마를 만들고 downgrade/upgrade하며 각 테스트에서 인증 테이블을 비운다. **개발 DB나 운영 DB를 절대 사용하지 말고 별도의 빈 폐기 가능한 테스트 DB를 미리 생성한다.**

테스트는 별도 터미널에서 저장소 루트의 `backend/`를 실행 위치로 사용한다. 로컬 시작에서 복사한 같은 `backend/.env`의 `TEST_DATABASE_URL`을 전용 테스트 DB 접속 정보로 설정한 뒤 적용한다. 테스트 전용 비밀키는 아래처럼 해당 pytest 프로세스에만 지정할 수 있다.

```sh
cd backend
# .env의 TEST_DATABASE_URL을 확인하고 현재 셸에 환경변수로 적용한다.
set -a
. ./.env
set +a
uv sync --frozen
RATE_LIMIT_KEY="$(python3 -c 'import secrets; print(secrets.token_urlsafe(48))')" uv run pytest
```

pytest도 `.env` 파일을 자동으로 읽지 않는다. `tests/conftest.py`는 `TEST_DATABASE_URL`을 읽어 테스트 프로세스의 `DATABASE_URL`과 `MIGRATION_DATABASE_URL`을 모두 대체하므로 테스트 연결값을 각각 중복 지정할 필요가 없다. `RATE_LIMIT_KEY`와 `ALLOWED_ORIGINS`가 환경에 없으면 테스트 기본값을 사용한다.

테스트는 동시 회원가입, 세션 생성 실패 시 롤백, 입력 우선순위, 제한, CORS와 세션을 검사한다. 테스트 DB에는 스키마 생성 및 삭제 권한이 필요하다.

## 운영과 배포

- `APP_ENV=production`, HTTPS `ALLOWED_ORIGINS`, 32바이트 이상 무작위 `RATE_LIMIT_KEY`를 지정한다. 프론트와 API는 SameSite=Lax 쿠키가 전달되는 HTTPS 동일 사이트의 서로 다른 호스트를 사용한다. 프론트 빌드에는 `NEXT_PUBLIC_API_ORIGIN`만 공개한다.
- `DATABASE_URL`은 Supabase 트랜잭션 풀러의 런타임 역할 연결을 사용한다. `MIGRATION_DATABASE_URL`은 DDL 소유 역할의 direct 연결 또는 IPv4 session pooler 연결을 사용한다. 운영 URL에는 `sslmode=verify-full`이 필수다. 런타임 엔진은 `NullPool`, psycopg `prepare_threshold=None`을 사용한다.
- `*.pooler.supabase.com` 연결에서 `sslmode=verify-full`이고 별도의 CA 지정이 없으면 `app/db/certs/prod-ca-2021.crt`를 모듈 위치 기준의 절대 경로로 사용한다. 이 공개 인증서는 Supabase Root 2021 CA이며 만료일은 2031-04-26이다. URL의 `sslrootcert`나 libpq `PGSSLROOTCERT`가 명시되어 있으면 이를 우선하고, 다른 DB와 로컬 연결에는 자동 설정을 적용하지 않는다. Direct DB 연결이나 다른 공급자에는 해당 환경에 적합한 CA를 명시한다.
- Vercel Python 함수에 `app/db/certs/prod-ca-2021.crt`가 포함되도록 backend 전체를 빌드 입력에 포함하고 제외 규칙으로 인증서를 제거하지 않는다. Vercel Services를 사용할 때는 프로젝트 Root Directory가 저장소 루트를 가리켜야 루트의 Services 설정이 적용된다. 빌드 결과의 backend 함수 `.vc-config.json`에서 `filePathMap`에 해당 인증서가 있는지 확인한 뒤 배포한다. 기존 운영 `DATABASE_URL`이 풀러와 `sslmode=verify-full`을 사용하고 별도 CA를 지정하지 않았다면 URL을 수정할 필요가 없다. 인증서 교체 시에는 Supabase 대시보드에서 새 CA를 받아 배포 파일과 지문을 확인한다.
- 각 릴리스에서 전용 마이그레이션 연결로 `uv run alembic upgrade head`를 한 번 완료한 후 앱을 시작한다. 앱 기동이나 요청에서 DDL을 수행하지 않는다. 운영 데이터가 있을 때 downgrade 전에 백업·복구점을 확보하고, 앱 롤백에는 테이블을 보존한다.
- 마이그레이션 역할이 `market` 스키마와 테이블을 소유해야 한다. 별도 런타임 역할에 필요한 권한만 부여한다. 아래 `app_runtime`은 실제 역할명으로 교체한다.

```sql
GRANT USAGE ON SCHEMA market TO app_runtime;
GRANT SELECT, INSERT ON market.users TO app_runtime;
GRANT SELECT, INSERT, DELETE ON market.sessions TO app_runtime;
GRANT SELECT, INSERT, UPDATE, DELETE ON market.auth_attempts TO app_runtime;
```

마이그레이션은 PUBLIC 및 존재하는 Supabase `anon`, `authenticated`의 접근 권한을 회수한다. Supabase Data API 노출 스키마 목록에 `market`을 추가하지 말고 역할 멤버십과 기본 권한을 배포 환경에서 확인한다.

- IP는 ASGI 서버가 제공한 연결 주소만 사용한다. 직접 연결에서는 위처럼 `--no-proxy-headers`를 사용한다. 프록시 뒤에서는 프록시가 클라이언트 주소를 검증하고 덮어쓰도록 구성한 뒤, Uvicorn의 `--proxy-headers --forwarded-allow-ips`에 **신뢰하는 프록시 주소만** 지정한다. 임의 전달 헤더를 신뢰하지 않는다.
- 별도 스케줄러에서 하루 한 번 동일한 런타임 환경으로 `uv run python -m app.cleanup`을 실행해 만료 세션과 끝난 제한 창을 삭제한다. 정리 누락은 만료 판정에 영향을 주지 않는다. 실제 도메인, DB 역할, 프록시 신뢰 범위 및 정리 스케줄 실행 주체는 배포 환경에서 정한다.
