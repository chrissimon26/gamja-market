"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { fetchCurrentUser, logout as logoutRequest } from "@/lib/api/auth";
import type { ApiResult, AuthUser } from "@/types/auth";

export type AuthState =
  | { readonly status: "loading" }
  | { readonly status: "anonymous" }
  | { readonly status: "authenticated"; readonly user: AuthUser }
  | { readonly status: "error" };

export type AuthContextValue = {
  readonly state: AuthState;
  /** GET /me를 다시 호출한다. 앞서 시작한 조회의 결과는 버린다. */
  readonly refresh: () => Promise<void>;
  /** 가입·로그인 성공 응답의 user로 상태를 갱신한다. 진행 중인 조회는 버린다. */
  readonly signIn: (user: AuthUser) => void;
  /** POST /logout. 204면 익명으로 전환하고 실패하면 상태를 그대로 둔다. */
  readonly logout: () => Promise<ApiResult<null>>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

const LOADING: AuthState = { status: "loading" };
const ANONYMOUS: AuthState = { status: "anonymous" };
const ERROR: AuthState = { status: "error" };

function stateFromMe(result: Awaited<ReturnType<typeof fetchCurrentUser>>): AuthState {
  if (result.ok) return { status: "authenticated", user: result.data };
  return result.error.kind === "http" && result.error.status === 401 ? ANONYMOUS : ERROR;
}

export function AuthProvider({ children }: Readonly<{ children: React.ReactNode }>) {
  const [state, setState] = useState<AuthState>(LOADING);
  // 요청 세대 번호: 조회나 상태 변경이 시작될 때마다 증가해 뒤늦은 /me 응답을 무시한다.
  const generation = useRef(0);

  const nextGeneration = useCallback(() => {
    generation.current += 1;
    return generation.current;
  }, []);

  const refresh = useCallback(async () => {
    const started = nextGeneration();
    const result = await fetchCurrentUser();
    if (started === generation.current) setState(stateFromMe(result));
  }, [nextGeneration]);

  const signIn = useCallback((user: AuthUser) => {
    nextGeneration();
    setState({ status: "authenticated", user });
  }, [nextGeneration]);

  const logout = useCallback(async () => {
    const result = await logoutRequest();
    if (result.ok) {
      nextGeneration();
      setState(ANONYMOUS);
    }
    return result;
  }, [nextGeneration]);

  useEffect(() => {
    const onFocus = () => void refresh();
    // 마운트 직후 첫 조회는 외부(API) 상태와의 동기화다.
    void refresh();
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [refresh]);

  const value = useMemo<AuthContextValue>(() => ({ state, refresh, signIn, logout }), [state, refresh, signIn, logout]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const value = useContext(AuthContext);
  if (value === null) throw new Error("useAuth는 AuthProvider 안에서만 사용할 수 있어요.");
  return value;
}
