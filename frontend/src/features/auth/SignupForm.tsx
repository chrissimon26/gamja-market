"use client";

import Link from "next/link";
import { signup } from "@/lib/api/auth";
import { AuthField } from "@/features/auth/AuthField";
import { ErrorSummary } from "@/features/auth/ErrorSummary";
import { MESSAGES } from "@/features/auth/messages";
import { SubmitButton } from "@/features/auth/SubmitButton";
import { useAuthForm } from "@/features/auth/useAuthForm";
import { validateSignup, type SignupField } from "@/features/auth/validation";

const FIELD_ORDER: readonly SignupField[] = ["email", "password", "password_confirm"];
const FIELD_IDS: Readonly<Record<SignupField, string>> = {
  email: "signup-email",
  password: "signup-password",
  password_confirm: "signup-password-confirm",
};
const INITIAL_VALUES: Readonly<Record<SignupField, string>> = { email: "", password: "", password_confirm: "" };

export function SignupForm() {
  const form = useAuthForm<SignupField>({
    fieldOrder: FIELD_ORDER,
    initialValues: INITIAL_VALUES,
    validate: validateSignup,
    submit: (values) => signup(values),
    secretFields: ["password", "password_confirm"],
    linkedFields: { password: ["password_confirm"] },
    networkMessage: MESSAGES.networkSignup,
  });
  const loginLink = <Link href="/login" className="auth-inline-link">로그인하기</Link>;

  return (
    <form className="auth-form" onSubmit={form.handleSubmit} noValidate aria-busy={form.isSubmitting}>
      <ErrorSummary
        fieldOrder={FIELD_ORDER}
        fieldIds={FIELD_IDS}
        errors={form.errors}
        formError={form.formError}
        summaryRef={form.summaryRef}
      >
        {form.isNetworkError && loginLink}
      </ErrorSummary>
      <AuthField
        id={FIELD_IDS.email}
        label="이메일"
        type="text"
        autoComplete="email"
        value={form.values.email}
        error={form.errors.email}
        errorAction={form.emailExists ? loginLink : undefined}
        onChange={(value) => form.setValue("email", value)}
        inputRef={form.registerField("email")}
      />
      <AuthField
        id={FIELD_IDS.password}
        label="비밀번호"
        type="password"
        autoComplete="new-password"
        hint="15자 이상 128자 이하로 입력해 주세요. 공백도 그대로 사용돼요."
        value={form.values.password}
        error={form.errors.password}
        onChange={(value) => form.setValue("password", value)}
        inputRef={form.registerField("password")}
      />
      <AuthField
        id={FIELD_IDS.password_confirm}
        label="비밀번호 확인"
        type="password"
        autoComplete="new-password"
        value={form.values.password_confirm}
        error={form.errors.password_confirm}
        onChange={(value) => form.setValue("password_confirm", value)}
        inputRef={form.registerField("password_confirm")}
      />
      <SubmitButton idleLabel="회원가입" busyLabel="가입하는 중…" busyStatus="가입 요청을 보내고 있어요." isSubmitting={form.isSubmitting} retryRemaining={form.retryRemaining} />
      <p className="auth-switch">이미 계정이 있나요? <Link href="/login">로그인</Link></p>
    </form>
  );
}
