import type { Metadata } from "next";
import { AuthPageShell } from "@/features/auth/AuthPageShell";
import { LoginForm } from "@/features/auth/LoginForm";

export const metadata: Metadata = { title: "로그인" };

export default function LoginPage() {
  return (
    <AuthPageShell eyebrow="WELCOME BACK" title="로그인" description="가입한 이메일과 비밀번호를 입력해 주세요.">
      <LoginForm />
    </AuthPageShell>
  );
}
