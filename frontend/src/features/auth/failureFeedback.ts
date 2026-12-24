import { MESSAGES } from "@/features/auth/messages";
import type { FieldErrors } from "@/features/auth/validation";
import type { ApiFailure, HttpFailure } from "@/types/auth";

/** Retry-After가 없거나 형식이 틀린 429에서 쓰는 보수적인 대기 시간. */
export const DEFAULT_RETRY_AFTER_SECONDS = 60;

export type FocusTarget<F extends string> = F | "summary";

export type FailureFeedback<F extends string> = {
  readonly fieldErrors: FieldErrors<F>;
  readonly formError: string | null;
  readonly focus: FocusTarget<F>;
  readonly retryAfterSeconds: number | null;
  readonly emailExists: boolean;
  readonly isNetwork: boolean;
};

const EMPTY: FailureFeedback<never> = {
  fieldErrors: {},
  formError: null,
  focus: "summary",
  retryAfterSeconds: null,
  emailExists: false,
  isNetwork: false,
};

const FORM_MESSAGES: Readonly<Partial<Record<HttpFailure["code"], string>>> = {
  INVALID_JSON: MESSAGES.invalidJson,
  INVALID_CREDENTIALS: MESSAGES.invalidCredentials,
  ORIGIN_FORBIDDEN: MESSAGES.originForbidden,
  UNSUPPORTED_MEDIA_TYPE: MESSAGES.unsupportedMediaType,
};

function formOnly<F extends string>(message: string): FailureFeedback<F> {
  return { ...EMPTY, formError: message };
}

/** 422 VALIDATION_ERROR: 이 폼의 필드 키만 필드에 붙이고 나머지는 폼 상단에 표시한다. */
function validationFeedback<F extends string>(failure: HttpFailure, fieldOrder: readonly F[]): FailureFeedback<F> {
  const known = fieldOrder.filter((field) => typeof failure.fields[field] === "string");
  const hasUnknown = Object.keys(failure.fields).some((key) => !(fieldOrder as readonly string[]).includes(key));
  const fieldErrors = Object.fromEntries(known.map((field) => [field, failure.fields[field]])) as FieldErrors<F>;
  return {
    ...EMPTY,
    fieldErrors,
    formError: known.length === 0 || hasUnknown ? MESSAGES.validation : null,
    focus: known[0] ?? "summary",
  };
}

function httpFeedback<F extends string>(failure: HttpFailure, fieldOrder: readonly F[]): FailureFeedback<F> {
  switch (failure.code) {
    case "PASSWORD_MISMATCH":
      return {
        ...EMPTY,
        fieldErrors: { password_confirm: failure.fields.password_confirm ?? MESSAGES.passwordMismatch } as FieldErrors<F>,
        focus: "password_confirm" as F,
      };
    case "EMAIL_ALREADY_EXISTS":
      return { ...EMPTY, fieldErrors: { email: MESSAGES.emailAlreadyExists } as FieldErrors<F>, focus: "email" as F, emailExists: true };
    case "VALIDATION_ERROR":
      return validationFeedback(failure, fieldOrder);
    case "RATE_LIMITED": {
      const seconds = failure.retryAfterSeconds ?? DEFAULT_RETRY_AFTER_SECONDS;
      return { ...EMPTY, formError: MESSAGES.rateLimited(seconds), retryAfterSeconds: seconds };
    }
    default:
      return formOnly(FORM_MESSAGES[failure.code] ?? MESSAGES.serverError);
  }
}

export function feedbackFromFailure<F extends string>(
  failure: ApiFailure,
  fieldOrder: readonly F[],
  networkMessage: string,
): FailureFeedback<F> {
  if (failure.kind === "network") return { ...formOnly<F>(networkMessage), isNetwork: true };
  return httpFeedback(failure, fieldOrder);
}
