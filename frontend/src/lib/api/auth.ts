import { interpret, isRecord, sendRequest } from "@/lib/api/client";
import type { ApiResult, AuthUser, LoginRequest, SignupRequest } from "@/types/auth";

export const AUTH_BASE_PATH = "/api/v1/auth";

function parseUserEnvelope(body: unknown): AuthUser | undefined {
  if (!isRecord(body) || !isRecord(body.user)) return undefined;
  const { id, email } = body.user;
  if (typeof id !== "string" || typeof email !== "string") return undefined;
  return { id, email };
}

/** POST /signup — 세 필드만 그대로 보낸다. 정규화는 서버가 한다. */
export async function signup(request: SignupRequest): Promise<ApiResult<AuthUser>> {
  const body: SignupRequest = {
    email: request.email,
    password: request.password,
    password_confirm: request.password_confirm,
  };
  return interpret(await sendRequest({ method: "POST", path: `${AUTH_BASE_PATH}/signup`, body }), 201, parseUserEnvelope);
}

/** POST /login — 이메일·비밀번호 두 필드만 보낸다. */
export async function login(request: LoginRequest): Promise<ApiResult<AuthUser>> {
  const body: LoginRequest = { email: request.email, password: request.password };
  return interpret(await sendRequest({ method: "POST", path: `${AUTH_BASE_PATH}/login`, body }), 200, parseUserEnvelope);
}

/** GET /me — 브라우저의 세션 쿠키로 현재 회원을 조회한다. */
export async function fetchCurrentUser(): Promise<ApiResult<AuthUser>> {
  return interpret(await sendRequest({ method: "GET", path: `${AUTH_BASE_PATH}/me` }), 200, parseUserEnvelope);
}

/** POST /logout — 본문 없이 보내고 204 빈 응답을 성공으로 본다. */
export async function logout(): Promise<ApiResult<null>> {
  return interpret(await sendRequest({ method: "POST", path: `${AUTH_BASE_PATH}/logout` }), 204, () => null);
}
