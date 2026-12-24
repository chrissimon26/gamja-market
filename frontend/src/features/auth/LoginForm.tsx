"use client";

import Link from "next/link";
import { login } from "@/lib/api/auth";
import { AuthField } from "@/features/auth/AuthField";
import { ErrorSummary } from "@/features/auth/ErrorSummary";
import { MESSAGES } from "@/features/auth/messages";
import { SubmitButton } from "@/features/auth/SubmitButton";
import { useAuthForm } from "@/features/auth/useAuthForm";
import { validateLogin, type LoginField } from "@/features/auth/validation";

const FIELD_ORDER: readonly LoginField[] = ["email", "password"];
const FIELD_IDS: Readonly<Record<LoginField, string>> = { email: "login-email", password: "login-password" };
const INITIAL_VALUES: Readonly<Record<LoginField, string>> = { email: "", password: "" };

export function LoginForm() {
  const form = useAuthForm<LoginField>({
    fieldOrder: FIELD_ORDER,
    initialValues: INITIAL_VALUES,
    validate: validateLogin,
    submit: (values) => login(values),
    secretFields: ["password"],
    networkMessage: MESSAGES.networkLogin,
  });

  return (
    <form className="auth-form" onSubmit={form.handleSubmit} noValidate aria-busy={form.isSubmitting}>
      <ErrorSummary
        fieldOrder={FIELD_ORDER}
        fieldIds={FIELD_IDS}
        errors={form.errors}
        formError={form.formError}
        summaryRef={form.summaryRef}
      />
      <AuthField
        id={FIELD_IDS.email}
        label="이메일"
        type="text"
        autoComplete="email"
        value={form.values.email}
        error={form.errors.email}
        onChange={(value) => form.setValue("email", value)}
        inputRef={form.registerField("email")}
      />
      <AuthField
        id={FIELD_IDS.password}
        label="비밀번호"
        type="password"
        autoComplete="current-password"
        value={form.values.password}
        error={form.errors.password}
        onChange={(value) => form.setValue("password", value)}
        inputRef={form.registerField("password")}
      />
      <SubmitButton idleLabel="로그인" busyLabel="로그인하는 중…" busyStatus="로그인 요청을 보내고 있어요." isSubmitting={form.isSubmitting} retryRemaining={form.retryRemaining} />
      <p className="auth-switch">아직 계정이 없나요? <Link href="/signup">회원가입</Link></p>
    </form>
  );
}
