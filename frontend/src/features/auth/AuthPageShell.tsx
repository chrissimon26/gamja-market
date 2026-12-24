type AuthPageShellProps = {
  readonly eyebrow: string;
  readonly title: string;
  readonly description: string;
  readonly children: React.ReactNode;
};

/** 가입·로그인 페이지 공통 틀. 서버 컴포넌트로 두고 폼만 클라이언트에서 동작한다. */
export function AuthPageShell({ eyebrow, title, description, children }: AuthPageShellProps) {
  return (
    <section className="section auth-page">
      <div className="auth-card">
        <span className="eyebrow section-eyebrow">{eyebrow}</span>
        <h1>{title}</h1>
        <p className="auth-description">{description}</p>
        {children}
      </div>
    </section>
  );
}
