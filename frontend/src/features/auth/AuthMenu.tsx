"use client";

import Link from "next/link";
import { useState } from "react";
import { useAuth } from "@/features/auth/AuthProvider";
import { MESSAGES } from "@/features/auth/messages";
import type { AuthUser } from "@/types/auth";

function SignedInMenu({ user }: Readonly<{ user: AuthUser }>) {
  const { logout, refresh } = useAuth();
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);

  const handleLogout = async () => {
    if (pending) return;
    setPending(true);
    setFailed(false);
    const result = await logout();
    setPending(false);
    setFailed(!result.ok);
  };

  return (
    <>
      <span className="auth-email" title={user.email}>{user.email}</span>
      <button type="button" className="auth-button" onClick={handleLogout} disabled={pending} aria-busy={pending}>
        {pending ? "로그아웃 중…" : failed ? "로그아웃 다시 시도" : "로그아웃"}
      </button>
      {failed && (
        <>
          <span className="auth-message">{MESSAGES.logoutFailed}</span>
          <button type="button" className="auth-button auth-button-quiet" onClick={() => void refresh()} disabled={pending}>
            상태 확인
          </button>
        </>
      )}
    </>
  );
}

function AnonymousMenu() {
  return (
    <>
      <Link href="/login" className="auth-link">로그인</Link>
      <Link href="/signup" className="auth-link auth-link-primary">회원가입</Link>
    </>
  );
}

function UnavailableMenu() {
  const { refresh } = useAuth();
  return (
    <>
      <span className="auth-message">{MESSAGES.authUnavailable}</span>
      <button type="button" className="auth-button" onClick={() => void refresh()}>다시 시도</button>
    </>
  );
}

/** 헤더의 인증 영역. 본문 렌더링을 막지 않고 이 영역만 확인 중으로 둔다. */
export function AuthMenu() {
  const { state } = useAuth();
  return (
    <div className="auth-menu" role="group" aria-label="계정">
      <div className="auth-menu-inner" aria-live="polite" aria-busy={state.status === "loading"}>
        {state.status === "loading" && <span className="auth-message">{MESSAGES.authChecking}</span>}
        {state.status === "anonymous" && <AnonymousMenu />}
        {state.status === "authenticated" && <SignedInMenu user={state.user} />}
        {state.status === "error" && <UnavailableMenu />}
      </div>
    </div>
  );
}
