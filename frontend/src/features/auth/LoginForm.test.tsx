import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LoginForm } from "@/features/auth/LoginForm";
import { LOGIN_REQUEST, USER_ENVELOPE, VALIDATION_ERROR_BODY, errorBody } from "../../../tests/fixtures/auth";
import { installApiMock, jsonResponse, networkError } from "../../../tests/helpers/apiMock";
import { accountArea, errorSummary, renderWithAuth } from "../../../tests/helpers/renderAuth";

const router = vi.hoisted(() => ({ replace: vi.fn(), push: vi.fn(), refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));

let api: ReturnType<typeof installApiMock>;
const unauthenticated = () => jsonResponse(401, errorBody("UNAUTHENTICATED"));

beforeEach(() => {
  api = installApiMock();
  api.on("GET", "/me", unauthenticated);
  router.replace.mockReset();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

const emailInput = () => screen.getByLabelText("이메일");
const passwordInput = () => screen.getByLabelText("비밀번호");
const submitButton = () => screen.getByRole("button", { name: "로그인" });

async function renderForm() {
  const user = userEvent.setup();
  renderWithAuth(<LoginForm />);
  await accountArea().findByRole("link", { name: "회원가입" });
  return user;
}

async function fillValid(user: ReturnType<typeof userEvent.setup>) {
  await user.type(emailInput(), LOGIN_REQUEST.email);
  await user.type(passwordInput(), LOGIN_REQUEST.password);
}

describe("로그인 폼", () => {
  it("두 입력란에 라벨과 자동완성을 연결하고 확인란은 없다", async () => {
    await renderForm();
    expect(emailInput()).toHaveAttribute("autocomplete", "email");
    expect(passwordInput()).toHaveAttribute("autocomplete", "current-password");
    expect(screen.queryByLabelText("비밀번호 확인")).not.toBeInTheDocument();
    screen.getAllByRole("link", { name: "회원가입" }).forEach((link) => expect(link).toHaveAttribute("href", "/signup"));
  });

  it("Enter로 제출하면 두 필드만 보내고 헤더를 갱신한 뒤 홈으로 replace한다", async () => {
    api.on("POST", "/login", () => jsonResponse(200, USER_ENVELOPE));
    const user = await renderForm();
    await fillValid(user);
    await user.keyboard("{Enter}");

    expect(await accountArea().findByText("gamja@example.com")).toBeInTheDocument();
    const [call] = api.callsTo("POST", "/login");
    expect(call.credentials).toBe("include");
    expect(JSON.parse(call.body ?? "")).toEqual(LOGIN_REQUEST);
    expect(passwordInput()).toHaveValue("");
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/"));
  });

  it("입력이 비어 있으면 요청하지 않고 첫 오류 필드로 포커스한다", async () => {
    const user = await renderForm();
    await user.click(submitButton());
    expect(emailInput()).toHaveFocus();
    expect(emailInput()).toHaveAccessibleDescription("이메일을 입력해 주세요.");
    expect(passwordInput()).toHaveAccessibleDescription("비밀번호를 입력해 주세요.");
    expect(api.callsTo("POST", "/login")).toHaveLength(0);
  });

  it("401 로그인 실패는 폼에 표시하고 /me의 401처럼 익명 전환을 다시 하지 않는다", async () => {
    api.on("POST", "/login", () => jsonResponse(401, errorBody("INVALID_CREDENTIALS", "이메일 또는 비밀번호를 확인해 주세요.")));
    const user = await renderForm();
    await fillValid(user);
    await user.click(submitButton());

    expect(await errorSummary().findByText("이메일 또는 비밀번호를 확인해 주세요.")).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveFocus();
    expect(emailInput()).toHaveValue(LOGIN_REQUEST.email);
    expect(api.callsTo("GET", "/me")).toHaveLength(1);
    expect(router.replace).not.toHaveBeenCalled();
  });

  it("422 VALIDATION_ERROR는 필드에 표시한다", async () => {
    api.on("POST", "/login", () => jsonResponse(422, VALIDATION_ERROR_BODY));
    const user = await renderForm();
    await fillValid(user);
    await user.click(submitButton());

    await waitFor(() => expect(emailInput()).toHaveFocus());
    expect(emailInput()).toHaveAccessibleDescription("이메일 형식을 확인해 주세요.");
  });

  it("429는 Retry-After가 없으면 기본 대기 시간 동안 재제출을 막는다", async () => {
    api.on("POST", "/login", () => jsonResponse(429, errorBody("RATE_LIMITED")));
    const user = await renderForm();
    await fillValid(user);
    await user.click(submitButton());

    expect(await screen.findByRole("button", { name: "60초 후 다시 시도할 수 있어요" })).toBeDisabled();
    await user.type(passwordInput(), "{Enter}");
    expect(api.callsTo("POST", "/login")).toHaveLength(1);
  });

  it("네트워크 단절 시 재전송하지 않고 상태를 다시 조회한다", async () => {
    api.on("POST", "/login", () => networkError());
    const user = await renderForm();
    await fillValid(user);
    await user.click(submitButton());

    expect(await errorSummary().findByText(/서버 응답을 받지 못했어요/)).toBeInTheDocument();
    await waitFor(() => expect(api.callsTo("GET", "/me")).toHaveLength(2));
    expect(api.callsTo("POST", "/login")).toHaveLength(1);
  });
});
