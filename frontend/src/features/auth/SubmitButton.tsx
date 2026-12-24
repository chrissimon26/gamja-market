"use client";

type SubmitButtonProps = {
  readonly idleLabel: string;
  readonly busyLabel: string;
  /** 진행 상태를 live region으로 읽어 줄 문구. */
  readonly busyStatus: string;
  readonly isSubmitting: boolean;
  readonly retryRemaining: number;
};

export function SubmitButton({ idleLabel, busyLabel, busyStatus, isSubmitting, retryRemaining }: SubmitButtonProps) {
  const locked = retryRemaining > 0;
  const label = isSubmitting ? busyLabel : locked ? `${retryRemaining}초 후 다시 시도할 수 있어요` : idleLabel;
  return (
    <>
      <button type="submit" className="button button-dark auth-submit" disabled={isSubmitting || locked}>
        {label}
      </button>
      <p className="visually-hidden" role="status" aria-live="polite">{isSubmitting ? busyStatus : ""}</p>
    </>
  );
}
