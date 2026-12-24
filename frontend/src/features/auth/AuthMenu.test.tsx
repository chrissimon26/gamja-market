import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Header } from "@/components/Header";
import { AuthProvider, useAuth } from "@/features/auth/AuthProvider";
import { LONG_EMAIL, USER_ENVELOPE, errorBody } from "../../../tests/fixtures/auth";
import { deferred, emptyResponse, installApiMock, jsonResponse, networkError } from "../../../tests/helpers/apiMock";

let api: ReturnType<typeof installApiMock>;

beforeEach(() => {
  api = installApiMock();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

const unauthenticated = () => jsonResponse(401, errorBody("UNAUTHENTICATED", "로그인이 필요해요."));
const signedIn = (email: string = USER_ENVELOPE.user.email) => () => jsonResponse(200, { user: { ...USER_ENVELOPE.user, email } });

function renderHeader(children?: React.ReactNode) {
  return render(<AuthProvider><Header />{children}</AuthProvider>);
}

function accountArea() {
  return within(screen.getByRole("group", { name: "계정" }));
}

describe("헤더 인증 영역", () => {
  it("기존 홈·구매요청 링크는 인증 조회를 기다리지 않고 바로 렌더한다", () => {
    api.on("GET", "/me", () => new Promise<Response>(() => undefined));
    renderHeader();
    const nav = within(screen.getByRole("navigation", { name: "주요 메뉴" }));
    expect(nav.getByRole("link", { name: "홈" })).toHaveAttribute("href", "/");
    expect(nav.getByRole("link", { name: "구매요청" })).toHaveAttribute("href", "/requests");
    expect(accountArea().getByText("계정 확인 중")).toBeInTheDocument();
  });

  it("마운트 후 GET /me가 200이면 이메일과 로그아웃을 보여준다", async () => {
    api.on("GET", "/me", signedIn());
    renderHeader();
    expect(await accountArea().findByText("gamja@example.com")).toBeInTheDocument();
    expect(accountArea().getByRole("button", { name: "로그아웃" })).toBeEnabled();
    expect(api.callsTo("GET", "/me")).toHaveLength(1);
  });

  it("401이면 로그인·회원가입 링크를 보여준다", async () => {
    api.on("GET", "/me", unauthenticated);
    renderHeader();
    expect(await accountArea().findByRole("link", { name: "로그인" })).toHaveAttribute("href", "/login");
    expect(accountArea().getByRole("link", { name: "회원가입" })).toHaveAttribute("href", "/signup");
  });

  it.each([
    ["네트워크 단절", () => networkError()],
    ["503", () => jsonResponse(503, errorBody("SERVICE_UNAVAILABLE"))],
    ["500", () => jsonResponse(500, errorBody("INTERNAL_ERROR"))],
  ])("%s 이면 확인 불가 안내와 재시도를 제공한다", async (_label, failure) => {
    api.on("GET", "/me", failure, unauthenticated);
    renderHeader();
    expect(await accountArea().findByText("계정 상태를 확인할 수 없어요")).toBeInTheDocument();
    await userEvent.click(accountArea().getByRole("button", { name: "다시 시도" }));
    expect(await accountArea().findByRole("link", { name: "로그인" })).toBeInTheDocument();
    expect(api.callsTo("GET", "/me")).toHaveLength(2);
  });

  it("긴 이메일은 전체 주소를 title로 두고 말줄임 클래스를 적용한다", async () => {
    api.on("GET", "/me", signedIn(LONG_EMAIL));
    renderHeader();
    const email = await accountArea().findByText(LONG_EMAIL);
    expect(email).toHaveClass("auth-email");
    expect(email).toHaveAttribute("title", LONG_EMAIL);
    expect(accountArea().getByRole("button", { name: "로그아웃" })).toBeInTheDocument();
  });

  it("창 포커스 복귀 시 /me를 다시 호출해 401이면 익명 메뉴로 바꾼다", async () => {
    api.on("GET", "/me", signedIn(), unauthenticated);
    renderHeader();
    await accountArea().findByText("gamja@example.com");
    act(() => {
      window.dispatchEvent(new Event("focus"));
    });
    expect(await accountArea().findByRole("link", { name: "로그인" })).toBeInTheDocument();
    expect(api.callsTo("GET", "/me")).toHaveLength(2);
  });

  it("먼저 시작한 /me 응답이 늦게 도착하면 최신 조회 결과를 덮어쓰지 않는다", async () => {
    const slow = deferred<Response>();
    api.on("GET", "/me", () => slow.promise, unauthenticated);
    renderHeader();
    act(() => {
      window.dispatchEvent(new Event("focus"));
    });
    expect(await accountArea().findByRole("link", { name: "로그인" })).toBeInTheDocument();
    await act(async () => slow.resolve(signedIn()()));
    expect(accountArea().queryByText("gamja@example.com")).not.toBeInTheDocument();
  });
});

describe("로그아웃", () => {
  it("버튼을 잠그고 POST /logout 204 후 익명 메뉴로 바꾼다", async () => {
    const pending = deferred<Response>();
    api.on("GET", "/me", signedIn());
    api.on("POST", "/logout", () => pending.promise);
    renderHeader();
    await userEvent.click(await accountArea().findByRole("button", { name: "로그아웃" }));

    const busy = accountArea().getByRole("button", { name: "로그아웃 중…" });
    expect(busy).toBeDisabled();
    await userEvent.click(busy);
    expect(api.callsTo("POST", "/logout")).toHaveLength(1);

    await act(async () => pending.resolve(emptyResponse(204)));
    expect(await accountArea().findByRole("link", { name: "로그인" })).toBeInTheDocument();
    expect(api.callsTo("POST", "/logout")[0]).toMatchObject({ credentials: "include", body: undefined });
  });

  it("실패하면 로그아웃 완료를 표시하지 않고 재시도와 상태 확인을 제공한다", async () => {
    api.on("GET", "/me", signedIn(), unauthenticated);
    api.on("POST", "/logout", () => jsonResponse(503, errorBody("SERVICE_UNAVAILABLE")), () => emptyResponse(204));
    renderHeader();
    await userEvent.click(await accountArea().findByRole("button", { name: "로그아웃" }));

    expect(await accountArea().findByText("로그아웃하지 못했어요. 다시 시도해 주세요.")).toBeInTheDocument();
    expect(accountArea().getByText("gamja@example.com")).toBeInTheDocument();
    expect(accountArea().queryByRole("link", { name: "로그인" })).not.toBeInTheDocument();

    await userEvent.click(accountArea().getByRole("button", { name: "상태 확인" }));
    expect(await accountArea().findByRole("link", { name: "로그인" })).toBeInTheDocument();
  });

  it("실패 후 다시 시도해 204를 받으면 익명 메뉴로 바꾼다", async () => {
    api.on("GET", "/me", signedIn());
    api.on("POST", "/logout", () => networkError(), () => emptyResponse(204));
    renderHeader();
    await userEvent.click(await accountArea().findByRole("button", { name: "로그아웃" }));
    await userEvent.click(await accountArea().findByRole("button", { name: "로그아웃 다시 시도" }));
    expect(await accountArea().findByRole("link", { name: "회원가입" })).toBeInTheDocument();
    expect(api.callsTo("POST", "/logout")).toHaveLength(2);
  });
});

describe("공유 인증 상태", () => {
  function SignInProbe() {
    const { signIn } = useAuth();
    return <button type="button" onClick={() => signIn({ id: "u-2", email: "new@example.com" })}>probe sign in</button>;
  }

  it("signIn 이전에 시작한 /me 응답은 요청 세대 번호로 무시한다", async () => {
    const slow = deferred<Response>();
    api.on("GET", "/me", () => slow.promise);
    renderHeader(<SignInProbe />);
    await userEvent.click(screen.getByRole("button", { name: "probe sign in" }));
    expect(accountArea().getByText("new@example.com")).toBeInTheDocument();

    await act(async () => slow.resolve(unauthenticated()));
    await waitFor(() => expect(accountArea().getByText("new@example.com")).toBeInTheDocument());
    expect(accountArea().queryByRole("link", { name: "로그인" })).not.toBeInTheDocument();
  });

  it("AuthProvider 밖에서 useAuth를 쓰면 오류를 낸다", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    expect(() => render(<SignInProbe />)).toThrow(/AuthProvider/);
    spy.mockRestore();
  });
});
