"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/features/auth/AuthProvider";
import { feedbackFromFailure, type FailureFeedback, type FocusTarget } from "@/features/auth/failureFeedback";
import type { FieldErrors } from "@/features/auth/validation";
import type { ApiFailure, ApiResult, AuthUser } from "@/types/auth";

export type AuthFormOptions<F extends string> = {
  readonly fieldOrder: readonly F[];
  readonly initialValues: Readonly<Record<F, string>>;
  readonly validate: (values: Readonly<Record<F, string>>) => FieldErrors<F>;
  readonly submit: (values: Readonly<Record<F, string>>) => Promise<ApiResult<AuthUser>>;
  /** 성공 후 지울 필드(비밀번호·확인값). */
  readonly secretFields: readonly F[];
  /** 필드를 수정하면 함께 지울 서버 오류(예: 비밀번호를 고치면 확인란 불일치). */
  readonly linkedFields?: Readonly<Partial<Record<F, readonly F[]>>>;
  readonly networkMessage: string;
};

type ServerFeedback<F extends string> = Pick<FailureFeedback<F>, "fieldErrors" | "formError" | "emailExists" | "isNetwork">;

function noFeedback<F extends string>(): ServerFeedback<F> {
  return { fieldErrors: {} as FieldErrors<F>, formError: null, emailExists: false, isNetwork: false };
}

function omit<F extends string>(errors: FieldErrors<F>, fields: readonly F[]): FieldErrors<F> {
  return Object.fromEntries(Object.entries(errors).filter(([key]) => !fields.includes(key as F))) as FieldErrors<F>;
}

function useRetryCountdown() {
  const [remaining, setRemaining] = useState(0);
  useEffect(() => {
    if (remaining <= 0) return;
    const timer = window.setTimeout(() => setRemaining((seconds) => seconds - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [remaining]);
  return [remaining, setRemaining] as const;
}

/** 렌더가 끝난 뒤 입력란이나 오류 요약으로 포커스를 옮긴다. */
function useFocusManager<F extends string>() {
  const [request, setRequest] = useState<{ readonly target: FocusTarget<F>; readonly id: number } | null>(null);
  const fieldRefs = useRef<Partial<Record<F, HTMLInputElement | null>>>({});
  const summaryRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (request === null) return;
    const element = request.target === "summary" ? summaryRef.current : fieldRefs.current[request.target];
    element?.focus();
  }, [request]);

  const requestFocus = useCallback(
    (target: FocusTarget<F>) => setRequest((previous) => ({ target, id: (previous?.id ?? 0) + 1 })),
    [],
  );
  const registerField = (field: F) => (element: HTMLInputElement | null) => {
    fieldRefs.current[field] = element;
  };
  return { requestFocus, registerField, summaryRef };
}

/** 유효한 세션을 확인하면(초기 조회 또는 제출 성공) 홈으로 replace한다. */
function useRedirectWhenAuthenticated() {
  const { state } = useAuth();
  const router = useRouter();
  useEffect(() => {
    if (state.status === "authenticated") router.replace("/");
  }, [state.status, router]);
}

export function useAuthForm<F extends string>(options: AuthFormOptions<F>) {
  const { fieldOrder, initialValues, validate, submit, secretFields, linkedFields, networkMessage } = options;
  const { signIn, refresh } = useAuth();
  const [values, setValues] = useState(initialValues);
  const [attempted, setAttempted] = useState(false);
  const [clientErrors, setClientErrors] = useState<FieldErrors<F>>(() => noFeedback<F>().fieldErrors);
  const [server, setServer] = useState<ServerFeedback<F>>(noFeedback<F>);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [retryRemaining, setRetryRemaining] = useRetryCountdown();
  const submittingRef = useRef(false);
  const focus = useFocusManager<F>();
  useRedirectWhenAuthenticated();

  const setValue = (field: F, value: string) => {
    const nextValues = { ...values, [field]: value };
    setValues(nextValues);
    setServer((current) => ({
      ...current,
      fieldErrors: omit(current.fieldErrors, [field, ...(linkedFields?.[field] ?? [])]),
      emailExists: field === "email" ? false : current.emailExists,
    }));
    if (attempted) setClientErrors(validate(nextValues));
  };

  const applyFailure = (failure: ApiFailure) => {
    const feedback = feedbackFromFailure(failure, fieldOrder, networkMessage);
    setServer(feedback);
    if (feedback.retryAfterSeconds !== null) setRetryRemaining(feedback.retryAfterSeconds);
    focus.requestFocus(feedback.focus);
    // 응답을 받지 못한 POST는 재전송하지 않고 상태만 다시 조회한다.
    if (feedback.isNetwork) void refresh();
  };

  const send = async () => {
    submittingRef.current = true;
    setIsSubmitting(true);
    const result = await submit(values);
    submittingRef.current = false;
    setIsSubmitting(false);
    if (!result.ok) return applyFailure(result.error);
    setValues((current) => ({ ...current, ...Object.fromEntries(secretFields.map((field) => [field, ""])) }));
    signIn(result.data);
  };

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submittingRef.current || retryRemaining > 0) return;
    const errors = validate(values);
    setAttempted(true);
    setClientErrors(errors);
    setServer(noFeedback<F>());
    const firstInvalid = fieldOrder.find((field) => errors[field] !== undefined);
    if (firstInvalid !== undefined) return focus.requestFocus(firstInvalid);
    await send();
  };

  return {
    values,
    errors: { ...server.fieldErrors, ...clientErrors } as FieldErrors<F>,
    formError: server.formError,
    emailExists: server.emailExists,
    isNetworkError: server.isNetwork,
    isSubmitting,
    retryRemaining,
    setValue,
    handleSubmit,
    registerField: focus.registerField,
    summaryRef: focus.summaryRef,
  };
}
