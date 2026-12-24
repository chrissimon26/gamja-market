import { act, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SignupForm } from "@/features/auth/SignupForm";
import { PASSWORD_MISMATCH_BODY, SIGNUP_REQUEST, USER_ENVELOPE, VALIDATION_ERROR_BODY, errorBody } from "../../../tests/fixtures/auth";
import { deferred, installApiMock, jsonResponse, networkError } from "../../../tests/helpers/apiMock";
import { accountArea, errorSummary, renderWithAuth } from "../../../tests/helpers/renderAuth";

const router = vi.hoisted(() => ({ replace: vi.fn(), push: vi.fn(), refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));

const PASSWORD = SIGNUP_REQUEST.password;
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
const confirmInput = () => screen.getByLabelText("비밀번호 확인");
const submitButton = () => screen.getByRole("button", { name: "회원가입" });

async function renderForm() {
  const user = userEvent.setup();
  renderWithAuth(<SignupForm />);
  await accountArea().findByRole("link", { name: "로그인" });
  return user;
}

async function fill(user: ReturnType<typeof userEvent.setup>, values: { email?: string; password?: string; confirm?: string }) {
  if (values.email !== undefined) await user.type(emailInput(), values.email);
  if (values.password !== undefined) await user.type(passwordInput(), values.password);
  if (values.confirm !== undefined) await user.type(confirmInput(), values.confirm);
}

describe("가입 폼 접근성", () => {
  it("세 입력란에 라벨과 자동완성 속성을 연결하고 로그인 링크를 제공한다", async () => {
    await renderForm();
    expect(emailInput()).toHaveAttribute("autocomplete", "email");
    expect(passwordInput()).toHaveAttribute("autocomplete", "new-password");
    expect(passwordInput()).toHaveAttribute("type", "password");
    expect(confirmInput()).toHaveAttribute("autocomplete", "new-password");
    expect(confirmInput()).toHaveAttribute("type", "password");
    expect(passwordInput()).not.toHaveAttribute("maxlength");
    const loginLinks = screen.getAllByRole("link", { name: "로그인" });
    expect(loginLinks).toHaveLength(2);
    loginLinks.forEach((link) => expect(link).toHaveAttribute("href", "/login"));
  });
});

describe("가입 전 비밀번호 확인", () => {
  it("확인란이 비면 안내를 표시하고 가입 요청을 보내지 않는다", async () => {
    const user = await renderForm();
    await fill(user, { email: "gamja@example.com", password: PASSWORD });
    await user.click(submitButton());

    expect(confirmInput()).toHaveAccessibleDescription("비밀번호를 한 번 더 입력해 주세요.");
    expect(confirmInput()).toHaveAttribute("aria-invalid", "true");
    expect(confirmInput()).toHaveFocus();
    expect(errorSummary().getByRole("link", { name: "비밀번호를 한 번 더 입력해 주세요." })).toHaveAttribute("href", "#signup-password-confirm");
    expect(api.callsTo("POST", "/signup")).toHaveLength(0);
  });

  it.each([
    ["대소문자 차이", "Farmers market basket"],
    ["끝 공백 차이", `${PASSWORD} `],
    ["앞 공백 차이", ` ${PASSWORD}`],
  ])("%s 이면 불일치 안내를 표시하고 요청 0회다", async (_label, confirm) => {
    const user = await renderForm();
    await fill(user, { email: "gamja@example.com", password: PASSWORD, confirm });
    await user.click(submitButton());

    expect(confirmInput()).toHaveAccessibleDescription("비밀번호가 일치하지 않아요.");
    expect(api.callsTo("POST", "/signup")).toHaveLength(0);
  });

  it("일치한 뒤 첫 비밀번호를 고치면 불일치로 막고, 확인값을 고쳐 다시 제출하면 1회 요청한다", async () => {
    api.on("POST", "/signup", () => jsonResponse(201, USER_ENVELOPE));
    const user = await renderForm();
    await fill(user, { email: SIGNUP_REQUEST.email, password: PASSWORD, confirm: PASSWORD });
    await user.type(passwordInput(), "!");
    await user.click(submitButton());

    expect(confirmInput()).toHaveAccessibleDescription("비밀번호가 일치하지 않아요.");
    expect(api.callsTo("POST", "/signup")).toHaveLength(0);

    await user.type(confirmInput(), "!");
    expect(confirmInput()).not.toHaveAttribute("aria-invalid");
    await user.click(submitButton());

    await waitFor(() => expect(api.callsTo("POST", "/signup")).toHaveLength(1));
    expect(JSON.parse(api.callsTo("POST", "/signup")[0].body ?? "")).toEqual({
      email: SIGNUP_REQUEST.email,
      password: `${PASSWORD}!`,
      password_confirm: `${PASSWORD}!`,
    });
  });

  it("오류 후 값을 수정하면 현재 입력값으로 다시 검증한다", async () => {
    const user = await renderForm();
    await fill(user, { email: "bad", password: PASSWORD, confirm: "x" });
    await user.click(submitButton());
    expect(emailInput()).toHaveFocus();
    expect(emailInput()).toHaveAccessibleDescription("이메일 형식을 확인해 주세요.");

    await user.type(emailInput(), "@example.com");
    expect(emailInput()).not.toHaveAttribute("aria-invalid");
    expect(confirmInput()).toHaveAccessibleDescription("비밀번호가 일치하지 않아요.");
  });
});

describe("가입 제출", () => {
  it("성공하면 세 필드를 원문 그대로 보내고 헤더 상태를 갱신한 뒤 비밀번호를 지우고 홈으로 replace한다", async () => {
    api.on("POST", "/signup", () => jsonResponse(201, USER_ENVELOPE));
    const user = await renderForm();
    await fill(user, { email: SIGNUP_REQUEST.email, password: PASSWORD, confirm: PASSWORD });
    await user.keyboard("{Enter}");

    expect(await accountArea().findByText("gamja@example.com")).toBeInTheDocument();
    const [call] = api.callsTo("POST", "/signup");
    expect(call.credentials).toBe("include");
    expect(JSON.parse(call.body ?? "")).toEqual(SIGNUP_REQUEST);
    expect(passwordInput()).toHaveValue("");
    expect(confirmInput()).toHaveValue("");
    expect(emailInput()).toHaveValue(SIGNUP_REQUEST.email);
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/"));
  });

  it("제출 중에는 두 번 제출할 수 없고 진행 상태를 읽어 준다", async () => {
    const pending = deferred<Response>();
    api.on("POST", "/signup", () => pending.promise);
    const user = await renderForm();
    await fill(user, { email: "gamja@example.com", password: PASSWORD, confirm: PASSWORD });
    await user.click(submitButton());

    const busy = screen.getByRole("button", { name: "가입하는 중…" });
    expect(busy).toBeDisabled();
    expect(screen.getByRole("status")).toHaveTextContent("가입 요청을 보내고 있어요.");
    await user.click(busy);
    await user.type(confirmInput(), "{Enter}");
    expect(api.callsTo("POST", "/signup")).toHaveLength(1);

    await act(async () => pending.resolve(jsonResponse(201, USER_ENVELOPE)));
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/"));
  });

  it("서버 PASSWORD_MISMATCH는 확인란에 메시지를 표시하고 포커스를 옮긴다", async () => {
    api.on("POST", "/signup", () => jsonResponse(422, PASSWORD_MISMATCH_BODY));
    const user = await renderForm();
    await fill(user, { email: "gamja@example.com", password: PASSWORD, confirm: PASSWORD });
    await user.click(submitButton());

    await waitFor(() => expect(confirmInput()).toHaveFocus());
    expect(confirmInput()).toHaveAccessibleDescription("비밀번호가 일치하지 않아요.");
    expect(emailInput()).toHaveValue("gamja@example.com");
    expect(router.replace).not.toHaveBeenCalled();

    // 확인란을 수정하면 서버 오류를 지우고 현재 입력값으로 다시 검증한다.
    await user.type(confirmInput(), "x{Backspace}");
    expect(confirmInput()).not.toHaveAttribute("aria-invalid");
  });

  it("409는 이메일 옆에 안내와 로그인 링크를 표시하고 이메일을 유지한다", async () => {
    api.on("POST", "/signup", () => jsonResponse(409, errorBody("EMAIL_ALREADY_EXISTS", "이미 가입된 이메일입니다.")));
    const user = await renderForm();
    await fill(user, { email: "gamja@example.com", password: PASSWORD, confirm: PASSWORD });
    await user.click(submitButton());

    await waitFor(() => expect(emailInput()).toHaveFocus());
    expect(emailInput()).toHaveAccessibleDescription("이미 가입된 이메일입니다. 로그인하기");
    expect(screen.getByRole("link", { name: "로그인하기" })).toHaveAttribute("href", "/login");
    expect(emailInput()).toHaveValue("gamja@example.com");
  });

  it("422 VALIDATION_ERROR의 필드 오류는 해당 필드에 표시한다", async () => {
    api.on("POST", "/signup", () => jsonResponse(422, VALIDATION_ERROR_BODY));
    const user = await renderForm();
    await fill(user, { email: "gamja@example.com", password: PASSWORD, confirm: PASSWORD });
    await user.click(submitButton());

    await waitFor(() => expect(emailInput()).toHaveFocus());
    expect(emailInput()).toHaveAccessibleDescription("이메일 형식을 확인해 주세요.");
  });

  it("필드와 무관한 422 VALIDATION_ERROR는 폼 상단에 표시한다", async () => {
    api.on("POST", "/signup", () => jsonResponse(422, errorBody("VALIDATION_ERROR", "입력값을 확인해 주세요.", { extra: "추가 키" })));
    const user = await renderForm();
    await fill(user, { email: "gamja@example.com", password: PASSWORD, confirm: PASSWORD });
    await user.click(submitButton());

    await waitFor(() => expect(screen.getByRole("alert")).toHaveFocus());
    expect(errorSummary().getByText(/입력값을 확인해 주세요\./)).toBeInTheDocument();
  });

  it("429는 Retry-After 동안 재제출을 막고 이후 다시 허용한다", async () => {
    api.on("POST", "/signup", () => jsonResponse(429, errorBody("RATE_LIMITED"), { "Retry-After": "1" }));
    const user = await renderForm();
    await fill(user, { email: "gamja@example.com", password: PASSWORD, confirm: PASSWORD });
    await user.click(submitButton());

    expect(await screen.findByRole("button", { name: "1초 후 다시 시도할 수 있어요" })).toBeDisabled();
    expect(errorSummary().getByText(/1초 후에 다시 시도해 주세요/)).toBeInTheDocument();
    await user.type(confirmInput(), "{Enter}");
    expect(api.callsTo("POST", "/signup")).toHaveLength(1);
    expect(await screen.findByRole("button", { name: "회원가입" }, { timeout: 2500 })).toBeEnabled();
  });

  it.each([
    [400, "INVALID_JSON", "요청을 처리하지 못했어요. 입력값을 확인하고 다시 시도해 주세요."],
    [403, "ORIGIN_FORBIDDEN", "허용되지 않은 주소에서 보낸 요청이에요. 감자마켓 주소로 접속했는지 확인해 주세요."],
    [415, "UNSUPPORTED_MEDIA_TYPE", "요청 형식이 올바르지 않아요. 페이지를 새로고침한 뒤 다시 시도해 주세요."],
    [503, "SERVICE_UNAVAILABLE", "일시적인 문제로 요청을 처리하지 못했어요. 잠시 후 다시 시도해 주세요."],
    [500, "INTERNAL_ERROR", "일시적인 문제로 요청을 처리하지 못했어요. 잠시 후 다시 시도해 주세요."],
  ])("%i %s 는 폼 상단 안내와 수동 재시도를 제공한다", async (status, code, message) => {
    api.on("POST", "/signup", () => jsonResponse(status, errorBody(code)));
    const user = await renderForm();
    await fill(user, { email: "gamja@example.com", password: PASSWORD, confirm: PASSWORD });
    await user.click(submitButton());

    expect(await errorSummary().findByText(message)).toBeInTheDocument();
    expect(submitButton()).toBeEnabled();
    expect(api.callsTo("POST", "/signup")).toHaveLength(1);
  });

  it("네트워크 단절 시 POST를 재전송하지 않고 /me를 다시 조회하며 로그인 경로를 안내한다", async () => {
    api.on("POST", "/signup", () => networkError());
    const user = await renderForm();
    await fill(user, { email: "gamja@example.com", password: PASSWORD, confirm: PASSWORD });
    await user.click(submitButton());

    expect(await errorSummary().findByRole("link", { name: "로그인하기" })).toHaveAttribute("href", "/login");
    await waitFor(() => expect(api.callsTo("GET", "/me")).toHaveLength(2));
    expect(api.callsTo("POST", "/signup")).toHaveLength(1);
  });

  it("응답을 못 받았지만 실제로 가입됐다면 재조회 200으로 홈에 replace한다", async () => {
    api.reset("GET", "/me", unauthenticated, () => jsonResponse(200, USER_ENVELOPE));
    api.on("POST", "/signup", () => networkError());
    const user = await renderForm();
    await fill(user, { email: "gamja@example.com", password: PASSWORD, confirm: PASSWORD });
    await user.click(submitButton());

    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/"));
    expect(api.callsTo("POST", "/signup")).toHaveLength(1);
  });

  it("유효한 세션이 있으면 가입 화면에서 홈으로 replace한다", async () => {
    api.reset("GET", "/me", () => jsonResponse(200, USER_ENVELOPE));
    renderWithAuth(<SignupForm />);
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/"));
  });
});
