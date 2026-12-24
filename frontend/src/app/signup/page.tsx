import type { Metadata } from "next";
import { AuthPageShell } from "@/features/auth/AuthPageShell";
import { SignupForm } from "@/features/auth/SignupForm";

export const metadata: Metadata = { title: "회원가입" };

export default function SignupPage() {
  return (
    <AuthPageShell eyebrow="JOIN GAMJA MARKET" title="회원가입" description="이메일과 비밀번호만 입력하면 바로 시작할 수 있어요.">
      <SignupForm />
    </AuthPageShell>
  );
}
