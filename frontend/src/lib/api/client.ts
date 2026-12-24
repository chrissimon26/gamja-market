import type { ApiErrorCode, ApiResult, HttpFailure } from "@/types/auth";

/** 6절 개발 기본값. 운영·프리뷰는 빌드 시 NEXT_PUBLIC_API_ORIGIN으로 지정한다. */
export const DEFAULT_API_ORIGIN = "http://localhost:8000";

const KNOWN_ERROR_CODES: ReadonlySet<string> = new Set<ApiErrorCode>([
  "INVALID_JSON",
  "INVALID_CREDENTIALS",
  "UNAUTHENTICATED",
  "ORIGIN_FORBIDDEN",
  "EMAIL_ALREADY_EXISTS",
  "UNSUPPORTED_MEDIA_TYPE",
  "VALIDATION_ERROR",
  "PASSWORD_MISMATCH",
  "RATE_LIMITED",
  "SERVICE_UNAVAILABLE",
  "INTERNAL_ERROR",
]);

export function resolveApiOrigin(value: string | undefined): string {
  const trimmed = value?.trim() ?? "";
  return (trimmed === "" ? DEFAULT_API_ORIGIN : trimmed).replace(/\/+$/, "");
}

export function getApiOrigin(): string {
  // 빌드 시 인라인되도록 정적 참조를 유지한다.
  return resolveApiOrigin(process.env.NEXT_PUBLIC_API_ORIGIN);
}

export type JsonRequest = {
  readonly method: "GET" | "POST";
  readonly path: string;
  /** 생략하면 본문과 Content-Type 없이 보낸다. */
  readonly body?: unknown;
};

/**
 * 쿠키 기반 API 호출. 모든 호출에 credentials: "include"를 쓰고
 * 네트워크 실패는 예외 대신 null로 돌려준다. 자동 재전송은 하지 않는다.
 */
export async function sendRequest({ method, path, body }: JsonRequest): Promise<Response | null> {
  const init: RequestInit = {
    method,
    credentials: "include",
    cache: "no-store",
    redirect: "error",
    ...(body === undefined
      ? {}
      : { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
  };
  try {
    return await fetch(`${getApiOrigin()}${path}`, init);
  } catch {
    return null;
  }
}

export function parseRetryAfter(value: string | null): number | null {
  if (value === null || !/^\d+$/.test(value.trim())) return null;
  const seconds = Number.parseInt(value.trim(), 10);
  return seconds > 0 ? seconds : null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function toStringFields(value: unknown): Readonly<Record<string, string>> {
  if (!isRecord(value)) return {};
  return Object.fromEntries(
    Object.entries(value).filter((entry): entry is [string, string] => typeof entry[1] === "string"),
  );
}

async function readJson(response: Response): Promise<unknown> {
  try {
    return await response.json();
  } catch {
    return null;
  }
}

export async function toHttpFailure(response: Response): Promise<HttpFailure> {
  const body = await readJson(response);
  const error = isRecord(body) && isRecord(body.error) ? body.error : null;
  const code = error !== null && typeof error.code === "string" && KNOWN_ERROR_CODES.has(error.code)
    ? (error.code as ApiErrorCode)
    : "UNKNOWN";
  return {
    kind: "http",
    status: response.status,
    code,
    fields: toStringFields(error?.fields),
    retryAfterSeconds: parseRetryAfter(response.headers.get("Retry-After")),
  };
}

/** 기대한 상태 코드면 parse 결과를, 아니면 오류 본문을 해석해 돌려준다. */
export async function interpret<T>(
  response: Response | null,
  expectedStatus: number,
  /** 계약을 만족하지 않으면 undefined를 돌려준다. */
  parse: (body: unknown) => T | undefined,
): Promise<ApiResult<T>> {
  if (response === null) return { ok: false, error: { kind: "network" } };
  if (response.status !== expectedStatus) return { ok: false, error: await toHttpFailure(response) };
  const data = parse(expectedStatus === 204 ? null : await readJson(response));
  if (data === undefined) {
    return {
      ok: false,
      error: { kind: "http", status: response.status, code: "UNKNOWN", fields: {}, retryAfterSeconds: null },
    };
  }
  return { ok: true, data };
}

export { isRecord };
