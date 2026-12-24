"use client";

import { MESSAGES } from "@/features/auth/messages";
import type { FieldErrors } from "@/features/auth/validation";

type ErrorSummaryProps<F extends string> = {
  readonly fieldOrder: readonly F[];
  readonly fieldIds: Readonly<Record<F, string>>;
  readonly errors: FieldErrors<F>;
  readonly formError: string | null;
  readonly summaryRef: React.RefObject<HTMLDivElement | null>;
  readonly children?: React.ReactNode;
};

/** 폼 상단 오류 요약. 항상 렌더해 두어 내용이 바뀌면 보조기기가 읽게 한다. */
export function ErrorSummary<F extends string>({ fieldOrder, fieldIds, errors, formError, summaryRef, children }: ErrorSummaryProps<F>) {
  const fieldMessages = fieldOrder.flatMap((field) => {
    const message = errors[field];
    return message ? [{ field, message }] : [];
  });
  const hasErrors = formError !== null || fieldMessages.length > 0;
  return (
    <div ref={summaryRef} className={hasErrors ? "auth-summary" : "auth-summary-empty"} role="alert" tabIndex={-1}>
      {hasErrors && (
        <>
          <p className="auth-summary-title">{MESSAGES.summaryTitle}</p>
          {formError && <p className="auth-summary-form">{formError} {children}</p>}
          {fieldMessages.length > 0 && (
            <ul>
              {fieldMessages.map(({ field, message }) => (
                <li key={field}><a href={`#${fieldIds[field]}`}>{message}</a></li>
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  );
}
