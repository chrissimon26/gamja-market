import { expect, test, type Page, type Request } from "@playwright/test";

/**
 * 백엔드 없이 브라우저에서 인증 UI를 검증한다. API 호출은 page.route로 가로채
 * 02-signup-login.md 3절 계약대로 응답한다. 실제 API 통합은 auth.integration.spec.ts.
 */
const API_ORIGIN = process.env.NEXT_PUBLIC_API_ORIGIN ?? "http://localhost:8000";
const APP_ORIGIN = "http://localhost:3000";
const AUTH_ROUTE = `${API_ORIGIN}/api/v1/auth/**`;
const PASSWORD = "farmers market basket";
const LONG_EMAIL = `${"very.long.potato.lover".repeat(2)}+market-alerts@${"sub-domain-".repeat(4)}example.com`;

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": APP_ORIGIN,
  "Access-Control-Allow-Credentials": "true",
  "Access-Control-Allow-Methods": "GET, POST",
  "Access-Control-Allow-Headers": "Content-Type",
  "Access-Control-Expose-Headers": "Retry-After",
  "Cache-Control": "no-store",
  Vary: "Origin",
};

type MockOptions = { readonly initialEmail?: string | null };

async function mockAuthApi(page: Page, { initialEmail = null }: MockOptions = {}) {
  const state = { email: initialEmail };
  const posts: { path: string; body: unknown }[] = [];
  const json = (status: number, body: unknown) => ({
    status,
    headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const userBody = (email: string) => ({ user: { id: "3125903f-4600-4da9-bbae-d2e91237ce51", email } });
  const unauthenticated = json(401, { error: { code: "UNAUTHENTICATED", message: "로그인이 필요해요.", fields: {} } });

  await page.route(AUTH_ROUTE, async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname.replace("/api/v1/auth", "");
    if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers: CORS_HEADERS });
    if (request.method() === "GET" && path === "/me") {
      return route.fulfill(state.email ? json(200, userBody(state.email)) : unauthenticated);
    }
    const body = request.postData() ? JSON.parse(request.postData() ?? "") : null;
    posts.push({ path, body });
    if (path === "/logout") {
      state.email = null;
      return route.fulfill({ status: 204, headers: CORS_HEADERS });
    }
    if (path === "/signup" || path === "/login") {
      state.email = String(body.email).trim().toLowerCase();
      return route.fulfill(json(path === "/signup" ? 201 : 200, userBody(state.email)));
    }
    return route.fulfill(json(404, { error: { code: "NOT_FOUND", message: "", fields: {} } }));
  });
  return { posts, state };
}

async function expectNoHorizontalScroll(page: Page) {
  const { viewport, content } = await page.evaluate(() => ({
    viewport: document.documentElement.clientWidth,
    content: document.documentElement.scrollWidth,
  }));
  expect(content).toBeLessThanOrEqual(viewport);
}

const account = (page: Page) => page.getByRole("group", { name: "계정" });

test("API가 중단돼도 공개 화면과 404를 볼 수 있고 인증 영역만 안내를 보여준다", async ({ page }) => {
  await page.route(AUTH_ROUTE, (route) => route.abort("connectionrefused"));
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/");
  await expect(account(page).getByText("계정 상태를 확인할 수 없어요")).toBeVisible();
  await expect(account(page).getByRole("button", { name: "다시 시도" })).toBeVisible();
  await expectNoHorizontalScroll(page);

  await page.getByRole("link", { name: "구매요청 전체 보기" }).click();
  await expect(page).toHaveURL(/\/requests$/);
  await page.getByRole("link", { name: /맥북 에어 M3/ }).click();
  await expect(page.getByRole("heading", { name: "맥북 에어 M3" })).toBeVisible();

  await page.goto("/requests/not-found");
  await expect(page.getByRole("heading", { name: "페이지를 찾을 수 없어요" })).toBeVisible();
});

test("가입: 불일치면 요청 0회 → 수정 후 201 → 헤더 표시 → 새로고침 유지 → 상세에서 로그아웃", async ({ page }) => {
  const api = await mockAuthApi(page);
  const signupRequests: Request[] = [];
  page.on("request", (request) => {
    if (request.url().endsWith("/api/v1/auth/signup") && request.method() === "POST") signupRequests.push(request);
  });

  await page.goto("/signup");
  await expect(account(page).getByRole("link", { name: "회원가입" })).toBeVisible();
  await page.getByLabel("이메일").fill("  GamJa+Home@Example.COM ");
  await page.getByLabel("비밀번호", { exact: true }).fill(PASSWORD);
  await page.getByLabel("비밀번호 확인").fill(`${PASSWORD} `);
  await page.getByLabel("비밀번호 확인").press("Enter");

  await expect(page.getByLabel("비밀번호 확인")).toBeFocused();
  await expect(page.getByLabel("비밀번호 확인")).toHaveAccessibleDescription("비밀번호가 일치하지 않아요.");
  expect(signupRequests).toHaveLength(0);

  await page.getByLabel("비밀번호 확인").fill(PASSWORD);
  await page.getByRole("button", { name: "회원가입" }).click();
  await expect(page).toHaveURL(`${APP_ORIGIN}/`);
  await expect(account(page).getByText("gamja+home@example.com")).toBeVisible();
  expect(signupRequests).toHaveLength(1);
  expect(signupRequests[0].postDataJSON()).toEqual({
    email: "  GamJa+Home@Example.COM ",
    password: PASSWORD,
    password_confirm: PASSWORD,
  });

  await page.reload();
  await expect(account(page).getByText("gamja+home@example.com")).toBeVisible();

  await page.goto("/requests/req-001");
  await account(page).getByRole("button", { name: "로그아웃" }).click();
  await expect(account(page).getByRole("link", { name: "로그인" })).toBeVisible();
  await expect(page).toHaveURL(/\/requests\/req-001$/);
  expect(api.posts.map(({ path }) => path)).toEqual(["/signup", "/logout"]);
});

test("로그인: 두 필드로 제출하고 홈으로 이동한다", async ({ page }) => {
  const api = await mockAuthApi(page);
  await page.goto("/login");
  await page.getByLabel("이메일").fill("GAMJA@example.com");
  await page.getByLabel("비밀번호").fill(PASSWORD);
  await page.getByLabel("비밀번호").press("Enter");
  await expect(page).toHaveURL(`${APP_ORIGIN}/`);
  await expect(account(page).getByText("gamja@example.com")).toBeVisible();
  expect(api.posts).toEqual([{ path: "/login", body: { email: "GAMJA@example.com", password: PASSWORD } }]);
});

test("로그인 상태로 /login에 오면 홈으로 replace한다", async ({ page }) => {
  await mockAuthApi(page, { initialEmail: "gamja@example.com" });
  await page.goto("/login");
  await expect(page).toHaveURL(`${APP_ORIGIN}/`);
});

test("360px에서 긴 이메일은 말줄임되고 헤더 링크와 로그아웃을 터치로 쓸 수 있다", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 360, height: 800 }, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  await mockAuthApi(page, { initialEmail: LONG_EMAIL });
  for (const path of ["/", "/requests", "/requests/req-001", "/signup"]) {
    await page.goto(path);
    await expect(account(page).getByText(LONG_EMAIL)).toBeVisible();
    await expectNoHorizontalScroll(page);
  }
  const email = account(page).getByText(LONG_EMAIL);
  const truncated = await email.evaluate((element) => element.scrollWidth > element.clientWidth);
  expect(truncated).toBe(true);
  await expect(email).toHaveAttribute("title", LONG_EMAIL);

  const nav = page.getByRole("navigation", { name: "주요 메뉴" });
  await nav.getByRole("link", { name: "구매요청" }).tap();
  await expect(page).toHaveURL(/\/requests$/);
  await account(page).getByRole("button", { name: "로그아웃" }).tap();
  await expect(account(page).getByRole("link", { name: "회원가입" })).toBeVisible();
  await expectNoHorizontalScroll(page);
  await context.close();
});

test("키보드만으로 로그인 폼을 제출할 수 있다", async ({ page }) => {
  await mockAuthApi(page);
  await page.goto("/login");
  await page.getByLabel("이메일").focus();
  await page.keyboard.type("gamja@example.com");
  await page.keyboard.press("Tab");
  await expect(page.getByLabel("비밀번호")).toBeFocused();
  await page.keyboard.type(PASSWORD);
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(`${APP_ORIGIN}/`);
});
