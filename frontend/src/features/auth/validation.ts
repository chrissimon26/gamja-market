import { MESSAGES } from "@/features/auth/messages";

export const PASSWORD_MIN_LENGTH = 15;
export const PASSWORD_MAX_LENGTH = 128;
const EMAIL_MAX_LENGTH = 254;
const LOCAL_MAX_LENGTH = 64;

// RFC 5322 atext: 영문·숫자와 !#$%&'*+/=?^_`{|}~-
const ATEXT_ATOM = /^[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+$/;
const DOMAIN_LABEL = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?$/;
const LONE_SURROGATE = /\p{Surrogate}/u;

export type SignupField = "email" | "password" | "password_confirm";
export type LoginField = "email" | "password";
export type FieldErrors<F extends string> = Readonly<Partial<Record<F, string>>>;

/** 양 끝의 ASCII 공백(U+0020)만 제거한다. 탭·줄바꿈·전각 공백은 남겨 거절되게 한다. */
export function trimAsciiSpaces(value: string): string {
  return value.replace(/^ +| +$/g, "");
}

function isValidLocalPart(local: string): boolean {
  if (local.length < 1 || local.length > LOCAL_MAX_LENGTH) return false;
  return local.split(".").every((atom) => ATEXT_ATOM.test(atom));
}

function isValidDomain(domain: string): boolean {
  const labels = domain.split(".");
  return labels.length >= 2 && labels.every((label) => DOMAIN_LABEL.test(label));
}

export function isValidEmail(raw: string): boolean {
  const email = trimAsciiSpaces(raw);
  if (email.length > EMAIL_MAX_LENGTH || !/^[\x21-\x7e]+$/.test(email)) return false;
  const parts = email.split("@");
  if (parts.length !== 2) return false;
  const [local, domain] = parts;
  return isValidLocalPart(local) && isValidDomain(domain);
}

/** 유니코드 스칼라 값 개수. UTF-16 코드 유닛 길이가 아니다. */
export function countScalarValues(value: string): number {
  return Array.from(value).length;
}

export function validateEmail(raw: string): string | undefined {
  if (trimAsciiSpaces(raw) === "") return MESSAGES.emailRequired;
  return isValidEmail(raw) ? undefined : MESSAGES.emailInvalid;
}

export function validateNewPassword(password: string): string | undefined {
  if (password === "") return MESSAGES.passwordRequired;
  if (LONE_SURROGATE.test(password)) return MESSAGES.passwordInvalidCharacter;
  const length = countScalarValues(password);
  return length < PASSWORD_MIN_LENGTH || length > PASSWORD_MAX_LENGTH ? MESSAGES.passwordLength : undefined;
}

/** 공백·대소문자를 포함한 원문 그대로 비교한다. */
export function validatePasswordConfirm(password: string, confirm: string): string | undefined {
  if (confirm === "") return MESSAGES.passwordConfirmRequired;
  return confirm === password ? undefined : MESSAGES.passwordMismatch;
}

function compact<F extends string>(entries: ReadonlyArray<readonly [F, string | undefined]>): FieldErrors<F> {
  return Object.fromEntries(entries.filter(([, message]) => message !== undefined)) as FieldErrors<F>;
}

export function validateSignup(values: Readonly<Record<SignupField, string>>): FieldErrors<SignupField> {
  return compact<SignupField>([
    ["email", validateEmail(values.email)],
    ["password", validateNewPassword(values.password)],
    ["password_confirm", validatePasswordConfirm(values.password, values.password_confirm)],
  ]);
}

/** 로그인은 형식만 확인하고 비밀번호 정책 판정은 서버에 맡긴다. */
export function validateLogin(values: Readonly<Record<LoginField, string>>): FieldErrors<LoginField> {
  return compact<LoginField>([
    ["email", validateEmail(values.email)],
    ["password", values.password === "" ? MESSAGES.passwordRequired : undefined],
  ]);
}
