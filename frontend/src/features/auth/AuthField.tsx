"use client";

type AuthFieldProps = {
  readonly id: string;
  readonly label: string;
  readonly type: "text" | "password";
  readonly autoComplete: "email" | "new-password" | "current-password";
  readonly value: string;
  readonly error: string | undefined;
  readonly hint?: string;
  readonly onChange: (value: string) => void;
  readonly inputRef: (element: HTMLInputElement | null) => void;
  /** 오류 문구 뒤에 붙일 보조 요소(예: 이미 가입된 이메일의 로그인 링크). */
  readonly errorAction?: React.ReactNode;
};

export function AuthField({ id, label, type, autoComplete, value, error, hint, onChange, inputRef, errorAction }: AuthFieldProps) {
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  const describedBy = [hint ? hintId : null, error ? errorId : null].filter(Boolean).join(" ") || undefined;
  const isEmail = autoComplete === "email";
  return (
    <div className="auth-field">
      <label htmlFor={id}>{label}</label>
      <input
        ref={inputRef}
        id={id}
        name={id}
        type={type}
        autoComplete={autoComplete}
        inputMode={isEmail ? "email" : undefined}
        autoCapitalize={isEmail ? "none" : undefined}
        spellCheck={isEmail ? false : undefined}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy}
      />
      {hint && <p id={hintId} className="auth-hint">{hint}</p>}
      {error && (
        <p id={errorId} className="auth-field-error">
          {error}{errorAction && <> {errorAction}</>}
        </p>
      )}
    </div>
  );
}
