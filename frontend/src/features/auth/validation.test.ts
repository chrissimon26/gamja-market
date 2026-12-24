import { describe, expect, it } from "vitest";
import { MESSAGES } from "@/features/auth/messages";
import {
  countScalarValues,
  isValidEmail,
  validateLogin,
  validateNewPassword,
  validatePasswordConfirm,
  validateSignup,
} from "@/features/auth/validation";

const VALID_PASSWORD = "farmers market basket";

describe("이메일 형식", () => {
  it.each([
    "gamja@example.com",
    "  GamJa+Home@Example.COM ",
    "first.last@sub.example.co.kr",
    "a!#$%&'*+/=?^_`{|}~-@example.com",
    `${"a".repeat(64)}@example.com`,
    `a@${"b".repeat(63)}.com`,
    "x@a-b.io",
  ])("%s 는 허용한다", (email) => {
    expect(isValidEmail(email)).toBe(true);
  });

  it.each([
    ["빈 문자열", ""],
    ["@ 없음", "gamja.example.com"],
    ["@ 두 개", "a@b@example.com"],
    ["단일 레이블 도메인", "gamja@localhost"],
    ["로컬 65자", `${"a".repeat(65)}@example.com`],
    ["레이블 64자", `a@${"b".repeat(64)}.com`],
    ["전체 255자", `${"a".repeat(64)}@${"b".repeat(63)}.${"c".repeat(63)}.${"d".repeat(62)}`],
    ["앞 점", ".gamja@example.com"],
    ["연속 점", "gam..ja@example.com"],
    ["끝 점", "gamja.@example.com"],
    ["하이픈으로 시작하는 레이블", "gamja@-example.com"],
    ["하이픈으로 끝나는 레이블", "gamja@example-.com"],
    ["빈 레이블", "gamja@example..com"],
    ["내부 공백", "gam ja@example.com"],
    ["탭(ASCII 공백만 제거)", "\tgamja@example.com"],
    ["제어문자", "gam\u0007ja@example.com"],
    ["인용 로컬 부분", '"gam ja"@example.com'],
    ["비ASCII 로컬", "감자@example.com"],
    ["비ASCII 도메인", "gamja@예시.com"],
    ["전각 공백", "　gamja@example.com"],
  ])("%s 는 거절한다", (_label, email) => {
    expect(isValidEmail(email)).toBe(false);
  });

  it("254자 주소는 허용한다", () => {
    const email = `${"a".repeat(64)}@${"b".repeat(63)}.${"c".repeat(63)}.${"d".repeat(61)}`;
    expect(email).toHaveLength(254);
    expect(isValidEmail(email)).toBe(true);
  });
});

describe("비밀번호 정책", () => {
  it("14자는 거절하고 15자와 128자는 허용하며 129자는 거절한다", () => {
    expect(validateNewPassword("a".repeat(14))).toBe(MESSAGES.passwordLength);
    expect(validateNewPassword("a".repeat(15))).toBeUndefined();
    expect(validateNewPassword("a".repeat(128))).toBeUndefined();
    expect(validateNewPassword("a".repeat(129))).toBe(MESSAGES.passwordLength);
  });

  it("UTF-16 코드 유닛이 아니라 유니코드 스칼라 값으로 센다", () => {
    const emoji = "🥔".repeat(15); // 30 UTF-16 코드 유닛
    expect(countScalarValues(emoji)).toBe(15);
    expect(validateNewPassword(emoji)).toBeUndefined();
    expect(validateNewPassword("🥔".repeat(14))).toBe(MESSAGES.passwordLength);
    expect(validateNewPassword("감".repeat(128))).toBeUndefined();
    expect(validateNewPassword("🥔".repeat(128))).toBeUndefined();
    expect(validateNewPassword("🥔".repeat(129))).toBe(MESSAGES.passwordLength);
  });

  it("공백을 자르지 않고 길이에 포함한다", () => {
    expect(validateNewPassword(`  ${"a".repeat(13)}`)).toBeUndefined();
    expect(validateNewPassword(" ".repeat(15))).toBeUndefined();
  });

  it("짝 없는 서로게이트는 거절한다", () => {
    expect(validateNewPassword(`${"a".repeat(15)}\uD83E`)).toBe(MESSAGES.passwordInvalidCharacter);
  });
});

describe("비밀번호 확인", () => {
  it("비어 있으면 다시 입력하라고 안내한다", () => {
    expect(validatePasswordConfirm(VALID_PASSWORD, "")).toBe(MESSAGES.passwordConfirmRequired);
  });

  it.each([
    ["대소문자 차이", "Farmers market basket"],
    ["앞 공백", ` ${VALID_PASSWORD}`],
    ["끝 공백", `${VALID_PASSWORD} `],
    ["유니코드 정규화 차이", "farmers market basket́"],
  ])("%s 는 불일치다", (_label, confirm) => {
    expect(validatePasswordConfirm(VALID_PASSWORD, confirm)).toBe(MESSAGES.passwordMismatch);
  });

  it("원문이 같으면 통과한다", () => {
    expect(validatePasswordConfirm(VALID_PASSWORD, VALID_PASSWORD)).toBeUndefined();
  });
});

describe("폼 단위 검증", () => {
  it("가입은 세 필드를 각각 검증한다", () => {
    expect(validateSignup({ email: "", password: "", password_confirm: "" })).toEqual({
      email: MESSAGES.emailRequired,
      password: MESSAGES.passwordRequired,
      password_confirm: MESSAGES.passwordConfirmRequired,
    });
    expect(validateSignup({ email: " gamja@example.com ", password: VALID_PASSWORD, password_confirm: VALID_PASSWORD })).toEqual({});
  });

  it("로그인은 이메일 형식과 비밀번호 입력 여부만 확인한다", () => {
    expect(validateLogin({ email: "bad", password: "" })).toEqual({
      email: MESSAGES.emailInvalid,
      password: MESSAGES.passwordRequired,
    });
    expect(validateLogin({ email: "gamja@example.com", password: "short" })).toEqual({});
  });
});
