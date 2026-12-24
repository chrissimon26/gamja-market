# 02. 회원가입·로그인

**상태 — 사람 검토용 초안.** 회원가입 시 이메일·비밀번호·비밀번호 확인을 받는다. 프론트엔드와 백엔드가 각각 두 비밀번호의 일치를 확인하고, 서버가 계정을 만든 뒤 가입 성공 응답에서 바로 로그인한다. 계정과 세션의 소유자는 FastAPI다. Supabase는 운영 PostgreSQL로만 사용하며 Supabase Auth, 이메일 인증, OAuth, 역할 선택, 프로필, 비밀번호 복구는 이번 범위에서 제외한다.

## 1. 기존 화면과 구현 경계

현재 Next.js App Router의 홈과 구매요청 목록은 `getRequests()`, 상세는 `getRequestById()`와 `generateStaticParams()`를 사용한다. 세 페이지와 없는 구매요청의 404는 계속 익명으로 볼 수 있다. 인증 조회를 기다리거나 DB를 호출하는 코드를 해당 페이지의 렌더링 경로에 넣지 않는다. 구매요청 데이터를 API로 바꾸는 시점은 3단계다. [프로젝트 구조](../../AGENT.md) · [커리큘럼](../../curriculum.md) · [1단계 명세](01-project-foundation.md)

| 담당 | 이번 단계에서 구현할 경계 |
|---|---|
| 프론트엔드 | `frontend/src/app/signup`, `app/login`에 페이지를 추가한다. `features/auth`에 폼과 공유 인증 상태, `lib`에 쿠키 기반 API 클라이언트, `types`에 아래 전송 타입을 둔다. 루트 레이아웃은 서버 컴포넌트로 두고 클라이언트 상태 제공자에 자식을 전달한다. 기존 Header 안의 인증 메뉴와 두 폼이 같은 상태를 읽는다. |
| 백엔드 | 현재 없는 `backend/`를 uv 프로젝트로 추가한다. `app/main.py`는 FastAPI와 CORS 설정, `api`는 HTTP/쿠키, `schemas`는 입력·출력, `services`는 가입·인증과 트랜잭션, `repositories`는 SQL, `db`는 연결과 모델, `core`는 설정·해시를 담당한다. SQLAlchemy, psycopg 3, Alembic, argon2-cffi를 사용한다. |
| 통합 | 브라우저가 FastAPI를 직접 호출한다. 브라우저에 전달하는 환경값은 API의 공개 주소뿐이다. 프론트엔드의 계약 테스트는 가짜 HTTP 응답으로, 백엔드 테스트는 실제 PostgreSQL과 HTTP 클라이언트로 각각 실행할 수 있어야 한다. |

## 2. 입력 규칙과 중복의 의미

| 값 | 입력 규칙 |
|---|---|
| 이메일 | 양 끝의 ASCII 공백(U+0020)만 제거한다. 남은 문자는 ASCII여야 한다. 전체 254자 이하, 로컬 부분 1~64자, `@` 하나, 점으로 나눈 도메인 레이블 두 개 이상을 요구한다. 로컬 부분은 영문·숫자 및 RFC 5322의 atext 기호를 허용하며 점은 비지 않은 부분 사이에서만 허용한다. 도메인의 각 레이블은 1~63자의 영문·숫자·하이픈으로 구성하고 양 끝은 영문·숫자여야 한다. 내부 공백, 제어문자, 인용 로컬 부분은 거절한다. |
| 계정 키 | 검증한 주소 전체의 ASCII 대문자를 소문자로 바꾼 값을 저장·조회·응답에 공통 사용한다. 점과 `+태그`는 보존한다. DNS/MX 조회 없이 문법만 확인한다. |
| 비밀번호 | 유니코드 스칼라 값 15~128개. 공백 포함 원문을 UTF-8로 인코딩해 해시한다. trim, 소문자화, 유니코드 정규화, 조용한 잘라내기를 적용하지 않는다. 프론트에서도 UTF-16 코드 유닛 길이로 제한하지 않는다. |
| 비밀번호 확인(가입 전용) | `password_confirm`은 비어 있지 않은 유니코드 문자열이어야 한다. 공백과 대소문자를 포함한 원문을 `password`와 비교한다. |

프론트엔드는 가입 폼을 제출할 때마다 현재 입력값을 검증한다. 이메일과 비밀번호가 유효하고 두 비밀번호가 정확히 일치하면 세 값을 가입 API로 보낸다. 서버도 모든 가입 요청에서 같은 순서와 비교 규칙을 적용한다.

예를 들어 `"  GamJa+Home@Example.COM "`의 응답 이메일은 `gamja+home@example.com`이다. 같은 결과를 내는 주소로 다시 가입하면 409, `gamja@example.com`으로 가입하면 별도 계정이다.

## 3. HTTP 계약

기본 경로는 `/api/v1/auth`다. 아래 표의 경로를 여기에 붙인다. 리디렉션 없이 응답하며 성공·오류 모두 `Cache-Control: no-store`를 설정한다. JSON 응답은 `application/json`, 204는 본문이 없다. 브라우저는 모든 호출에 `credentials: "include"`를 사용한다.

| 메서드·경로 | 요청 | 성공 응답 | 예상 업무 오류 |
|---|---|---|---|
| POST `/signup` | SignupRequest JSON | 201 UserEnvelope, 새 세션 쿠키 | 중복 409, 검증 또는 비밀번호 확인 불일치 422, 횟수 제한 429 |
| POST `/login` | LoginRequest JSON | 200 UserEnvelope, 새 세션 쿠키 | 인증 실패 401, 검증 422, 횟수 제한 429 |
| GET `/me` | 본문 없음, 브라우저의 세션 쿠키 | 200 UserEnvelope | 세션 없음·형식 오류·만료·폐기 모두 401 |
| POST `/logout` | 본문 없음, 브라우저의 세션 쿠키 | 204, 삭제 쿠키. 세션이 이미 없거나 만료되어도 동일 | 빈 본문 위반 422 |

**SignupRequest**는 아래 세 문자열이 모두 필수다.

```json
{"email":"  GamJa@Example.COM ","password":"farmers market basket","password_confirm":"farmers market basket"}
```

**LoginRequest**는 아래 두 문자열만 받는다.

```json
{"email":"  GamJa@Example.COM ","password":"farmers market basket"}
```

**UserEnvelope** 예시. 세 성공 경로 모두 필수 필드는 아래 두 개의 문자열을 가진 `user`다. `id`는 UUID, `email`은 정규화한 계정 키다.

```json
{"user":{"id":"3125903f-4600-4da9-bbae-d2e91237ce51","email":"gamja@example.com"}}
```

**오류 응답** 예시. 모든 애플리케이션 오류에서 `error.code`, 한국어 `error.message`, `error.fields` 객체를 보낸다. 프론트는 코드와 필드 키로 분기한다. 필드별 첫 메시지를 문자열로 보내고 필드와 무관하면 빈 객체를 보낸다. 프레임워크의 기본 검증 응답도 이 형식으로 변환하며 입력 원문을 반사하지 않는다.

```json
{"error":{"code":"VALIDATION_ERROR","message":"입력값을 확인해 주세요.","fields":{"email":"이메일 형식을 확인해 주세요."}}}
```

**가입 비밀번호 불일치 응답** (HTTP 422)

```json
{"error":{"code":"PASSWORD_MISMATCH","message":"비밀번호가 일치하지 않아요.","fields":{"password_confirm":"비밀번호가 일치하지 않아요."}}}
```

**가입·로그인 검증 순서**는 다음과 같다. 앞 단계가 실패하면 거기서 응답한다.

1. Origin(403), Content-Type(415), JSON 구문(400) 순으로 검사한다.
2. 요청별 필수 키와 문자열 타입을 확인하고 추가 키를 거절한다. 이메일 형식, 비밀번호 정책, 가입 확인값의 빈 문자열 여부와 유니코드 유효성을 검사한다. 이 단계의 오류는 모두 422 `VALIDATION_ERROR`다.
3. 가입은 `password`와 `password_confirm`을 변환 없이 비교한다. 두 문자열이 다르면 위 422 `PASSWORD_MISMATCH`를 반환한다. 유효한 이메일이 이미 등록되어 있어도 이 오류가 우선한다.
4. 입력 검증을 통과하면 시도 횟수 제한을 적용한다(429). 이후 가입은 비밀번호 해시와 회원·세션 생성을 진행하고 이메일 충돌 시 409, 로그인은 자격 증명 확인에 실패하면 401을 반환한다.

| 상태 | code | 적용 및 UI 처리 |
|---|---|---|
| 400 | INVALID_JSON | 가입·로그인 요청의 JSON 구문 오류. 재입력 안내 |
| 401 | INVALID_CREDENTIALS | 로그인 시 미등록·비밀번호 불일치 모두 “이메일 또는 비밀번호를 확인해 주세요.” |
| 401 | UNAUTHENTICATED | 현재 회원 조회 시 익명 상태로 전환 |
| 403 | ORIGIN_FORBIDDEN | 모든 POST의 Origin 거부. 상태 변경 없이 접속 주소 확인 안내 |
| 409 | EMAIL_ALREADY_EXISTS | 가입 시 “이미 가입된 이메일입니다.” 이메일 필드 옆에 로그인 링크 표시 |
| 415 | UNSUPPORTED_MEDIA_TYPE | 가입·로그인은 application/json만 수락(UTF-8 charset 매개변수 허용) |
| 422 | VALIDATION_ERROR | 유효한 JSON의 스키마·필드 규칙 위반. fields 키는 해당 요청의 필수 필드 이름만 허용하고 객체 형태·추가 키·로그아웃 본문 위반은 폼 상단에 표시 |
| 422 | PASSWORD_MISMATCH | 가입 시 두 비밀번호가 서로 다름. password_confirm 필드에 안내 후 포커스 |
| 429 | RATE_LIMITED | 가입·로그인에 Retry-After 헤더(양의 정수 초). 남은 시간 후 제출 가능 |
| 503 / 500 | SERVICE_UNAVAILABLE / INTERNAL_ERROR | DB 연결 장애 / 예상 밖 서버 오류. 공통 메시지와 수동 재시도 제공 |

오류는 쿠키를 발급하거나 지우지 않는다. 가입·로그인 중 기존 세션이 있어도 위 계약대로 처리한다. 성공하면 해당 브라우저가 제시한 이전 세션을 같은 트랜잭션에서 폐기하고 새 토큰을 발급한다. 다른 기기의 세션은 유효하다. 요청 재전송으로 새 계정이 두 개 생길 수 없다. 가입 응답을 받지 못했다면 UI에서 현재 회원 조회 후 로그인 경로도 안내한다.

## 4. 세션과 브라우저 보안

- 서버가 암호학적 난수 32바이트를 생성해 패딩 없는 base64url로 쿠키에 담는다. DB에는 그 ASCII 토큰의 SHA-256 다이제스트만 저장한다. 요청마다 쿠키 형식과 DB 세션을 확인하고 DB 시각이 만료 시각과 같거나 늦으면 거부한다. 수명은 발급 시점부터 7일 고정이며 조회로 연장하지 않는다.
- 운영 발급 예시는 `Set-Cookie: __Host-gamja_session=<token>; Path=/; Max-Age=604800; HttpOnly; Secure; SameSite=Lax`다. Domain을 생략하여 API 호스트 전용으로 둔다. 로컬 HTTP에서는 이름을 `gamja_session`으로 바꾸고 Secure를 생략한다. 로그아웃은 제시된 다이제스트의 행 삭제를 커밋한 뒤 같은 이름·경로·속성에 빈 값과 `Max-Age=0`을 붙인다. 만료 행은 주기적으로 정리하며 정리 여부가 인증 결과에 영향을 주지 않는다.
- 개발 주소는 프론트 `http://localhost:3000`, API `http://localhost:8000`으로 통일한다. 운영은 HTTPS의 동일 사이트 내 서로 다른 호스트(예: `app.example.com`, `api.example.com`)를 계약 전제로 한다. 프리뷰도 동일 사이트 조합을 별도 구성한다. 무관한 기본 배포 도메인을 섞으면 Lax 쿠키가 전달되지 않을 수 있다.
- CORS는 허용된 프론트 Origin과 정확히 일치할 때만 해당 Origin과 `Access-Control-Allow-Credentials: true`, `Vary: Origin`을 반환한다. 메서드 GET/POST, 요청 헤더 Content-Type, 노출 헤더 Retry-After를 명시한다. OPTIONS 사전 요청은 세션 없이 CORS 계층에서 처리하고 허용 Origin의 실제 오류 응답에도 CORS 헤더를 붙인다. [FastAPI CORS 문서](https://fastapi.tiangolo.com/tutorial/cors/)
- CSRF 방어를 위해 서버는 세 POST 모두에서 **본문 처리 전에** Origin을 동일한 목록과 정확히 비교한다. 누락, `null`, 다른 스킴·호스트·포트는 403이다. 쿠키 없는 로그인과 빈 본문 로그아웃에도 적용한다. GET에는 상태 변경이 없다. 테스트 클라이언트도 POST에 허용 Origin을 명시한다.
- 비밀번호는 매번 새로운 salt로 Argon2id(m=19456 KiB, t=2, p=1) PHC 문자열에 저장한다. 미등록 로그인도 더미 해시를 검증하고 같은 오류를 보낸다. 가입 확인값은 요청 검증 시에만 사용하고 DB 열·별도 해시로 저장하지 않으며 성공·오류 응답에 입력값을 포함하지 않는다. 요청 본문, Cookie/Set-Cookie, 두 비밀번호 입력값·해시·원문 토큰·DB 접속 문자열을 로그나 분석 이벤트에 기록하지 않는다. 브라우저 저장소에는 자격 증명을 쓰지 않는다. [OWASP 비밀번호 저장 지침](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html)
- 가입과 로그인은 각각 IP당 15분에 30회까지 허용한다. Origin·입력 검증 후 해시 계산 전에 공유 DB에서 시간창별 시도 수를 원자적으로 증가시킨다. 31번째부터 429와 창 종료까지의 초를 올림해 보낸다. 성공·실패 모두 집계한다. IP는 신뢰하는 배포 프록시가 보장하는 클라이언트 주소 또는 직접 연결 주소에서 얻는다. 임의 전달 헤더를 신뢰하지 않는다.

## 5. PostgreSQL 모델과 트랜잭션

앱 전용 비공개 스키마 `market`를 사용한다. 아래 열은 모두 NOT NULL이다. 시각은 PostgreSQL의 `timestamptz`, 시각 계산 기준은 DB의 현재 시각이다.

| 테이블 | 열·제약 | 용도 |
|---|---|---|
| market.users | id UUID PK(앱에서 UUIDv4 생성), email VARCHAR(254) COLLATE "C" UNIQUE 제약 `uq_users_email`, password_hash TEXT, created_at 기본 now() | 정규화 이메일만 저장. email = lower(btrim(email)) CHECK. 서비스의 입력 검증과 별도로 DB가 유일성을 보장한다. |
| market.sessions | token_hash BYTEA PK(32바이트 CHECK), user_id UUID FK → users.id ON DELETE CASCADE, created_at 기본 now(), expires_at > created_at CHECK | user_id, expires_at에 각각 인덱스. 발급과 조회·삭제를 모든 인스턴스가 공유한다. |
| market.auth_attempts | action TEXT(signup/login), ip_key BYTEA, window_start timestamptz, attempts INTEGER 양수. PK(action, ip_key, window_start) | ip_key는 서버 비밀키 HMAC-SHA256으로 정규 IP 주소를 가명화한 값. UTC epoch 기준 900초 경계에서 새 창 시작. window_start 인덱스로 이전 창 정리. |

1. 횟수 집계는 독립된 짧은 트랜잭션에서 UPSERT로 증가·커밋한다. 이후 인증 실패로 롤백해도 시도 수는 유지된다.
2. 가입은 해시 계산 후 한 트랜잭션에서 회원 INSERT, 기존 쿠키 세션 삭제, 새 세션 INSERT 순으로 수행한다. 동시 가입에서 `uq_users_email` 충돌만 롤백하고 409로 변환한다. 세션 저장 실패도 회원 INSERT까지 롤백한다. 쿠키와 성공 응답은 커밋 뒤 보낸다.
3. 로그인은 정규화 키로 조회·검증한 뒤 기존 쿠키에 해당하는 세션 폐기와 새 세션 생성을 원자적으로 커밋한다. 로그아웃은 해당 브라우저의 세션만 삭제한다. 정리 작업은 하루 한 번 만료 세션과 끝난 집계 창을 삭제한다.
4. 첫 Alembic 리비전이 스키마 → users → sessions 및 auth_attempts → 인덱스를 만든다. 마이그레이션 역할이 소유하고 실행 역할에는 스키마 USAGE와 필요한 DML만 부여한다. Supabase Data API 노출 스키마에서 market을 제외하고 PUBLIC·anon·authenticated에는 접근 권한을 주지 않는다. 로컬에서도 같은 리비전을 사용한다.
5. 릴리스마다 전용 연결로 `alembic upgrade head`를 한 번 수행한 후 앱을 기동한다. 앱 요청·콜드 스타트에서 DDL을 실행하지 않는다. 역방향 리비전은 종속 인덱스/테이블부터 제거한다. 실제 회원 데이터가 있는 운영에서는 백업·복구점을 확보하고 앱 롤백 시 테이블을 보존한다.

## 6. 실행 구성

| 변수·대상 | 개발 | 운영 |
|---|---|---|
| NEXT_PUBLIC_API_ORIGIN · 프론트 빌드 | http://localhost:8000 | HTTPS API origin만 공개. 클라이언트가 기본 경로를 덧붙임 |
| APP_ENV · API | development | production. HTTPS origin 및 Secure 쿠키 필수 |
| ALLOWED_ORIGINS · API | http://localhost:3000 | 쉼표 구분 정확한 프론트 origin 목록. 와일드카드 금지 |
| DATABASE_URL · API | postgresql+psycopg://USER:PASSWORD@localhost:5433/gamja_market | Supabase 서버리스 트랜잭션 풀러 주소, TLS 인증서 검증. SQLAlchemy NullPool과 psycopg 자동 prepare 비활성화 |
| MIGRATION_DATABASE_URL · Alembic | 같은 로컬 DB의 DDL 가능 연결 | 마이그레이션 역할의 direct 연결 또는 IPv4 환경에서 session pooler. TLS 인증서 검증 |
| RATE_LIMIT_KEY · API | 로컬 전용 난수 비밀 | 모든 API 인스턴스가 공유하는 환경별 32바이트 이상 난수 비밀 |

현재 루트의 사용자 소유 `compose.yaml`은 `postgres:16-alpine`, 서비스 `postgres`, 호스트 5433 → 컨테이너 5432, DB `gamja_market`과 영속 볼륨을 정의한다. 로컬 접속 값은 해당 파일에서 읽고 특수문자가 있는 URL 구성 요소는 인코딩한다. 비밀값은 로컬 미추적 환경 파일과 배포 secret에 주입한다. 운영 Vercel 프론트·FastAPI 배포의 함수 인스턴스는 상태를 PostgreSQL에서 공유한다. 런타임과 마이그레이션 연결은 Supabase 프로젝트가 제공하는 주소와 CA를 사용한다. [Supabase 연결 가이드](https://supabase.com/docs/guides/database/connecting-to-postgres)

구현 후 로컬 실행 순서는 다음과 같다.

1. 저장소 루트에서 `docker compose up -d postgres` 후 `docker compose ps`로 healthy를 확인한다.
2. 서버 환경을 주입하고 `backend/`에서 `uv sync --frozen`, `uv run alembic upgrade head`, `uv run uvicorn app.main:app --reload --host localhost --port 8000`을 실행한다. uv 잠금 파일은 백엔드 구현 산출물이다.
3. 별도 터미널의 `frontend/`에서 프론트 환경을 주입한 뒤 `npm ci`, `npm run dev`로 3000 포트에 접속한다. 운영·프리뷰마다 공개 API 주소를 빌드 시 설정한다.

## 7. 화면과 상태 전이

| 상황 | 화면 및 전이 |
|---|---|
| 최초 진입·새로고침 | 본문과 기존 내비게이션을 즉시 렌더한다. 인증 영역만 확인 중으로 두고 마운트 후 GET /me를 호출한다. 200이면 회원 이메일과 로그아웃, 401이면 로그인·회원가입 링크를 표시한다. 네트워크·5xx면 “계정 상태를 확인할 수 없어요”와 재시도를 인증 영역에 표시한다. |
| /signup · /login | 회원가입은 이메일·비밀번호·비밀번호 확인을, 로그인은 이메일·비밀번호를 입력받는다. 각 입력란에 라벨을 연결한다. 이메일은 email, 가입의 두 비밀번호 입력란은 new-password, 로그인 비밀번호는 current-password 자동완성을 사용한다. 두 폼 모두 Enter 제출, 오류 요약과 첫 오류 필드 포커스를 지원한다. 두 화면 간 이동 링크를 제공한다. 유효 세션을 확인하면 홈으로 replace한다. |
| 가입 전 확인 | 확인란이 비면 “비밀번호를 한 번 더 입력해 주세요.”, 두 값이 다르면 “비밀번호가 일치하지 않아요.”를 확인란 아래에 표시하고 가입 요청을 막는다. 값을 수정하면 현재 입력값으로 다시 검증한다. |
| 제출 중·성공 | 두 번 제출하지 못하게 하고 진행 상태를 읽어 준다. 201/200의 user로 공유 상태를 갱신하고 비밀번호와 가입 시 입력한 확인값을 지운 뒤 홈으로 replace한다. 뒤늦은 초기 /me 응답은 요청 세대 번호로 무시한다. |
| 제출 실패 | 422 PASSWORD_MISMATCH는 확인란에 메시지를 표시하고 그곳으로 포커스를 옮긴다. 422 VALIDATION_ERROR는 필드 또는 폼, 409는 이메일, 401 로그인 실패는 폼에 표시한다. 이메일 입력값을 유지한다. 429는 Retry-After까지 재제출을 막는다. 네트워크 단절 시 POST를 자동 재전송하지 않고 상태를 다시 조회한다. |
| 로그아웃 | 버튼을 잠그고 POST /logout을 보낸다. 204면 익명 메뉴로 바꾸고 현재 공개 경로를 유지한다. 실패하면 로그아웃 완료를 표시하지 않고 상태 조회·재시도를 제공한다. |
| 만료·다른 탭 | 창 포커스 복귀 시 /me를 다시 호출해 401이면 익명 메뉴로 갱신한다. 같은 탭의 성공한 상태 변경보다 먼저 시작한 조회는 폐기한다. 로그인 실패 401은 /me의 401과 구분한다. |

360px에서 기존 홈·구매요청 링크와 새 인증 동작을 키보드와 터치로 사용할 수 있도록 헤더 줄바꿈과 긴 이메일 말줄임을 적용한다. 상태 메시지는 live region, 필드 오류는 해당 입력의 설명으로 연결한다. 브라우저 JS는 쿠키를 읽지 않고 API 성공 응답으로 상태를 갱신한다.

## 8. 병렬 개발과 인수 검증

사람이 2~7절의 입력 규칙, 응답 예시, 쿠키·배포 전제, 헤더 동작을 검토·승인하면 두 팀이 병렬로 착수한다. 3절의 JSON을 공통 fixture의 기준으로 삼는다. 인터페이스 변경 시 이 문서와 양쪽 계약 테스트의 기대값을 함께 수정한다.

| 단계 | 검증 방법과 합격 조건 |
|---|---|
| 프론트 단독 | Vitest·Testing Library에서 fetch를 대체해 네 경로, 메서드, credentials, 본문, 204 빈 응답 처리와 3절 오류별 UI를 검증한다. 지연된 /me, 중복 제출, 새로고침, 로그아웃 실패, 장기 이메일과 모바일 헤더를 포함한다. 기존 lint, typecheck, test, build를 통과한다. |
| 가입 폼 | 유효한 이메일·비밀번호로 확인란 누락, 대소문자나 공백 차이, 일치 후 첫 비밀번호 수정 시 각각 오류 표시와 가입 요청 0회를 검증한다. 확인값을 고쳐 다시 제출하면 두 비밀번호가 일치하는 SignupRequest가 1회 발생해야 한다. 서버의 PASSWORD_MISMATCH 응답을 모의해 확인란의 오류 메시지와 포커스를 확인한다. |
| 백엔드 단독 | `uv run pytest`에서 별도 테스트 PostgreSQL에 첫 리비전을 적용한다. 테스트용 빈 DB에서 downgrade 후 upgrade를 검증한다. 두 독립 연결의 동시 가입은 201·409 각각 하나, 회원·신규 세션 각 1행이다. 강제로 세션 INSERT에 실패하면 회원도 0행이다. |
| API 직접 호출 | 폼을 거치지 않고 가입 API에 서로 다른 두 문자열을 보내 422 PASSWORD_MISMATCH와 3절의 오류 본문, Set-Cookie 없음, 회원·세션·횟수 집계 무변경을 확인한다. 중복 이메일과 불일치가 겹쳐도 같은 결과다. 확인값 누락·null·빈 문자열·잘못된 타입 또는 유효하지 않은 이메일과 불일치가 겹치면 422 VALIDATION_ERROR다. 입력값이 성공·오류 응답과 캡처한 로그에 노출되지 않고 확인값 저장 열이 없는지 확인한다. 로그인은 두 필드로 성공하고 확인값을 추가하면 422 VALIDATION_ERROR다. |
| 규칙·보안 | 대소문자·앞뒤 공백·+태그·점, 비ASCII 이메일, 비밀번호 14/15/128/129자와 다중 바이트 문자를 검증한다. DB에는 검증 가능한 Argon2id와 세션 다이제스트만 남아야 한다. 미등록·불일치 응답 일치, 세션 교체·만료 경계·타 기기 유지·반복 로그아웃, 31번째 429 및 창 초기화를 확인한다. |
| 브라우저 통합 | 실제 API와 격리된 테스트 DB를 시작한 뒤 `frontend/`에서 `npm run test:e2e`를 실행한다. Playwright의 기존 webServer는 Next.js만 시작한다. 고유 이메일로 가입 폼 제출 시 불일치 안내 및 가입 요청 0회 → 확인값 수정 후 가입 201 → 즉시 헤더 표시 → 새로고침 유지 → 상세에서 로그아웃 → 이전 쿠키로 /me 401 → 대소문자 변형 이메일로 로그인 순으로 확인한다. 별도 브라우저 컨텍스트에서 중복 가입 409, 틀린 비밀번호 401도 확인한다. |
| 배포·회귀 | 허용 Origin의 OPTIONS와 실제 credential 요청, 429 헤더 노출, 미허용·누락 Origin의 POST 403 및 DB 무변경을 검사한다. HTTPS 환경에서 발급·삭제 쿠키 속성과 새로고침을 확인한다. API 중단 상태에서도 기존 홈 → 목록 → req-001 상세, 없는 id의 404, 360px 가로 스크롤 검사가 통과해야 한다. |

**검토 후 확정할 운영값**은 실제 앱·API 도메인, 환경별 DB 접속 주소·역할, 신뢰할 프록시 설정 및 만료 데이터 정리 스케줄의 실행 주체다. 예시 주소와 비밀값 자리표시자는 배포 시 대체한다. 로컬 API 경로, 응답 타입, 인증 상태 전이는 이 값들과 독립적이다.
