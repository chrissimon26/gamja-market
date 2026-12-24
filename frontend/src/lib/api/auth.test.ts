import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fetchCurrentUser, login, logout, signup } from "@/lib/api/auth";
import { DEFAULT_API_ORIGIN, parseRetryAfter, resolveApiOrigin } from "@/lib/api/client";
import {
  LOGIN_REQUEST,
  PASSWORD_MISMATCH_BODY,
  SIGNUP_REQUEST,
  USER_ENVELOPE,
  VALIDATION_ERROR_BODY,
  errorBody,
} from "../../../tests/fixtures/auth";
import { API_ORIGIN, emptyResponse, installApiMock, jsonResponse, networkError } from "../../../tests/helpers/apiMock";

let api: ReturnType<typeof installApiMock>;

beforeEach(() => {
  api = installApiMock();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("인증 API 요청 계약", () => {
  it("가입은 POST /signup에 세 필드 원문을 JSON으로 보내고 쿠키를 포함한다", async () => {
    api.on("POST", "/signup", () => jsonResponse(201, USER_ENVELOPE));
    const result = await signup({ ...SIGNUP_REQUEST });

    expect(result).toEqual({ ok: true, data: USER_ENVELOPE.user });
    const [call] = api.calls;
    expect(call.url).toBe(`${API_ORIGIN}/api/v1/auth/signup`);
    expect(call.method).toBe("POST");
    expect(call.credentials).toBe("include");
    expect(call.contentType).toBe("application/json");
    expect(JSON.parse(call.body ?? "")).toEqual(SIGNUP_REQUEST);
    expect(Object.keys(JSON.parse(call.body ?? ""))).toEqual(["email", "password", "password_confirm"]);
  });

  it("가입 요청 객체에 추가 속성이 있어도 세 필드만 보낸다", async () => {
    api.on("POST", "/signup", () => jsonResponse(201, USER_ENVELOPE));
    await signup({ ...SIGNUP_REQUEST, extra: "x" } as typeof SIGNUP_REQUEST);
    expect(JSON.parse(api.calls[0].body ?? "")).toEqual(SIGNUP_REQUEST);
  });

  it("로그인은 POST /login에 두 필드만 보낸다", async () => {
    api.on("POST", "/login", () => jsonResponse(200, USER_ENVELOPE));
    const result = await login({ ...LOGIN_REQUEST, password_confirm: "x" } as typeof LOGIN_REQUEST);

    expect(result).toEqual({ ok: true, data: USER_ENVELOPE.user });
    const [call] = api.calls;
    expect(call.url).toBe(`${API_ORIGIN}/api/v1/auth/login`);
    expect(call.credentials).toBe("include");
    expect(call.contentType).toBe("application/json");
    expect(JSON.parse(call.body ?? "")).toEqual(LOGIN_REQUEST);
  });

  it("현재 회원 조회는 본문 없는 GET /me다", async () => {
    api.on("GET", "/me", () => jsonResponse(200, USER_ENVELOPE));
    const result = await fetchCurrentUser();

    expect(result).toEqual({ ok: true, data: USER_ENVELOPE.user });
    expect(api.calls[0]).toMatchObject({ method: "GET", credentials: "include", body: undefined, contentType: null });
  });

  it("로그아웃은 본문 없는 POST /logout이고 204 빈 응답을 성공으로 처리한다", async () => {
    api.on("POST", "/logout", () => emptyResponse(204));
    const result = await logout();

    expect(result).toEqual({ ok: true, data: null });
    expect(api.calls[0]).toMatchObject({
      url: `${API_ORIGIN}/api/v1/auth/logout`,
      method: "POST",
      credentials: "include",
      body: undefined,
      contentType: null,
    });
  });
});

describe("인증 API 응답 해석", () => {
  it("PASSWORD_MISMATCH 오류 본문을 코드와 필드로 해석한다", async () => {
    api.on("POST", "/signup", () => jsonResponse(422, PASSWORD_MISMATCH_BODY));
    const result = await signup({ ...SIGNUP_REQUEST, password_confirm: "Farmers market basket" });
    expect(result).toEqual({
      ok: false,
      error: {
        kind: "http",
        status: 422,
        code: "PASSWORD_MISMATCH",
        fields: { password_confirm: "비밀번호가 일치하지 않아요." },
        retryAfterSeconds: null,
      },
    });
  });

  it("VALIDATION_ERROR의 필드를 문자열 값만 유지한다", async () => {
    const body = { error: { ...VALIDATION_ERROR_BODY.error, fields: { email: "형식", password: 3 } } };
    api.on("POST", "/login", () => jsonResponse(422, body));
    const result = await login({ ...LOGIN_REQUEST });
    expect(result.ok === false && result.error.kind === "http" && result.error.fields).toEqual({ email: "형식" });
  });

  it("429의 Retry-After를 초 단위로 읽는다", async () => {
    api.on("POST", "/login", () => jsonResponse(429, errorBody("RATE_LIMITED"), { "Retry-After": "42" }));
    const result = await login({ ...LOGIN_REQUEST });
    expect(result.ok === false && result.error.kind === "http" && result.error.retryAfterSeconds).toBe(42);
  });

  it("JSON이 아닌 오류 응답은 UNKNOWN 코드로 처리한다", async () => {
    api.on("GET", "/me", () => new Response("<html>bad gateway</html>", { status: 502 }));
    const result = await fetchCurrentUser();
    expect(result).toMatchObject({ ok: false, error: { kind: "http", status: 502, code: "UNKNOWN", fields: {} } });
  });

  it("알 수 없는 오류 코드는 UNKNOWN으로 처리한다", async () => {
    api.on("GET", "/me", () => jsonResponse(500, errorBody("SOMETHING_NEW")));
    const result = await fetchCurrentUser();
    expect(result).toMatchObject({ ok: false, error: { code: "UNKNOWN", status: 500 } });
  });

  it("성공 상태라도 UserEnvelope 형식이 아니면 실패로 처리한다", async () => {
    api.on("GET", "/me", () => jsonResponse(200, { user: { id: 1 } }));
    const result = await fetchCurrentUser();
    expect(result).toMatchObject({ ok: false, error: { kind: "http", code: "UNKNOWN" } });
  });

  it("예상과 다른 성공 상태(가입 200)는 실패로 처리한다", async () => {
    api.on("POST", "/signup", () => jsonResponse(200, USER_ENVELOPE));
    const result = await signup({ ...SIGNUP_REQUEST });
    expect(result.ok).toBe(false);
  });

  it("fetch가 거부되면 네트워크 실패를 돌려주고 재전송하지 않는다", async () => {
    api.on("POST", "/signup", () => networkError());
    const result = await signup({ ...SIGNUP_REQUEST });
    expect(result).toEqual({ ok: false, error: { kind: "network" } });
    expect(api.fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe("API 설정", () => {
  it("공개 API origin의 끝 슬래시를 제거하고 비어 있으면 개발 기본값을 쓴다", () => {
    expect(resolveApiOrigin("https://api.example.com/")).toBe("https://api.example.com");
    expect(resolveApiOrigin("  ")).toBe(DEFAULT_API_ORIGIN);
    expect(resolveApiOrigin(undefined)).toBe("http://localhost:8000");
  });

  it("Retry-After는 양의 정수 초만 허용한다", () => {
    expect(parseRetryAfter("30")).toBe(30);
    expect(parseRetryAfter("0")).toBeNull();
    expect(parseRetryAfter("-1")).toBeNull();
    expect(parseRetryAfter("1.5")).toBeNull();
    expect(parseRetryAfter("Wed, 21 Oct 2026 07:28:00 GMT")).toBeNull();
    expect(parseRetryAfter(null)).toBeNull();
  });
});
