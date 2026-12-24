/** 02-signup-login.md 3절의 전송 타입. 필드 이름은 HTTP 계약 그대로 유지한다. */

export type SignupRequest = {
  readonly email: string;
  readonly password: string;
  readonly password_confirm: string;
};

export type LoginRequest = {
  readonly email: string;
  readonly password: string;
};

export type AuthUser = {
  readonly id: string;
  readonly email: string;
};

export type UserEnvelope = {
  readonly user: AuthUser;
};

export type ApiErrorCode =
  | "INVALID_JSON"
  | "INVALID_CREDENTIALS"
  | "UNAUTHENTICATED"
  | "ORIGIN_FORBIDDEN"
  | "EMAIL_ALREADY_EXISTS"
  | "UNSUPPORTED_MEDIA_TYPE"
  | "VALIDATION_ERROR"
  | "PASSWORD_MISMATCH"
  | "RATE_LIMITED"
  | "SERVICE_UNAVAILABLE"
  | "INTERNAL_ERROR";

export type ApiErrorBody = {
  readonly error: {
    readonly code: string;
    readonly message: string;
    readonly fields: Readonly<Record<string, string>>;
  };
};

/** 응답을 받지 못한 경우(네트워크 단절, CORS 거부 등). */
export type NetworkFailure = { readonly kind: "network" };

/** 서버가 응답했지만 성공 계약을 만족하지 않은 경우. */
export type HttpFailure = {
  readonly kind: "http";
  readonly status: number;
  /** 알 수 없는 본문이면 "UNKNOWN". */
  readonly code: ApiErrorCode | "UNKNOWN";
  readonly fields: Readonly<Record<string, string>>;
  /** 429의 Retry-After(양의 정수 초). 없거나 형식이 틀리면 null. */
  readonly retryAfterSeconds: number | null;
};

export type ApiFailure = NetworkFailure | HttpFailure;

export type ApiResult<T> =
  | { readonly ok: true; readonly data: T }
  | { readonly ok: false; readonly error: ApiFailure };
