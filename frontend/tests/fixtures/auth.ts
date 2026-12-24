/** 02-signup-login.md 3절 JSON 예시. 계약이 바뀌면 문서와 함께 수정한다. */
export const SIGNUP_REQUEST = {
  email: "  GamJa@Example.COM ",
  password: "farmers market basket",
  password_confirm: "farmers market basket",
} as const;

export const LOGIN_REQUEST = { email: "  GamJa@Example.COM ", password: "farmers market basket" } as const;

export const USER_ENVELOPE = {
  user: { id: "3125903f-4600-4da9-bbae-d2e91237ce51", email: "gamja@example.com" },
} as const;

export const VALIDATION_ERROR_BODY = {
  error: { code: "VALIDATION_ERROR", message: "입력값을 확인해 주세요.", fields: { email: "이메일 형식을 확인해 주세요." } },
} as const;

export const PASSWORD_MISMATCH_BODY = {
  error: {
    code: "PASSWORD_MISMATCH",
    message: "비밀번호가 일치하지 않아요.",
    fields: { password_confirm: "비밀번호가 일치하지 않아요." },
  },
} as const;

export function errorBody(code: string, message = "오류", fields: Record<string, string> = {}) {
  return { error: { code, message, fields } };
}

export const LONG_EMAIL = `${"very.long.potato.lover".repeat(2)}+market-alerts@${"sub-domain-".repeat(4)}example.com`;
