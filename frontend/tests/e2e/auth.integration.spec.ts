import { expect, test, type Browser, type Page } from "@playwright/test";

/**
 * 02-signup-login.md 8절 "브라우저 통합". 실제 FastAPI와 격리된 테스트 DB가 떠 있을 때만 실행한다.
 *   E2E_REAL_API=1 NEXT_PUBLIC_API_ORIGIN=http://localhost:8000 npm run test:e2e
 * Playwright webServer는 Next.js만 시작하므로 API는 미리 띄워 둔다.
 */
const REAL_API = process.env.E2E_REAL_API === "1";
const API_ORIGIN = process.env.NEXT_PUBLIC_API_ORIGIN ?? "http://localhost:8000";
const APP_ORIGIN = "http://localhost:3000";
const PASSWORD = "farmers market basket";

test.describe("실제 API 브라우저 통합", () => {
  test.skip(!REAL_API, "E2E_REAL_API=1일 때만 실제 API로 실행한다");
  test.describe.configure({ mode: "serial" });

  const email = `gamja.e2e+${Date.now()}@example.com`;
  const account = (page: Page) => page.getByRole("group", { name: "계정" });

  async function fillSignup(page: Page, address: string, confirm: string) {
    await page.goto("/signup");
    await page.getByLabel("이메일").fill(address);
    await page.getByLabel("비밀번호", { exact: true }).fill(PASSWORD);
    await page.getByLabel("비밀번호 확인").fill(confirm);
  }

  test("가입·새로고침·로그아웃·이전 쿠키 401·대소문자 변형 로그인", async ({ page, context, playwright }) => {
    let signupPosts = 0;
    page.on("request", (request) => {
      if (request.method() === "POST" && request.url() === `${API_ORIGIN}/api/v1/auth/signup`) signupPosts += 1;
    });

    await fillSignup(page, email, PASSWORD.toUpperCase());
    await page.getByRole("button", { name: "회원가입" }).click();
    await expect(page.getByLabel("비밀번호 확인")).toHaveAccessibleDescription("비밀번호가 일치하지 않아요.");
    expect(signupPosts).toBe(0);

    await page.getByLabel("비밀번호 확인").fill(PASSWORD);
    const signupResponse = page.waitForResponse((response) => response.url().endsWith("/api/v1/auth/signup"));
    await page.getByRole("button", { name: "회원가입" }).click();
    expect((await signupResponse).status()).toBe(201);
    await expect(page).toHaveURL(`${APP_ORIGIN}/`);
    await expect(account(page).getByText(email)).toBeVisible();

    await page.reload();
    await expect(account(page).getByText(email)).toBeVisible();

    const previousCookies = await context.cookies(API_ORIGIN);
    expect(previousCookies.length).toBeGreaterThan(0);
    await page.goto("/requests/req-001");
    await account(page).getByRole("button", { name: "로그아웃" }).click();
    await expect(account(page).getByRole("link", { name: "로그인" })).toBeVisible();
    await expect(page).toHaveURL(/\/requests\/req-001$/);

    const stale = await playwright.request.newContext({
      extraHTTPHeaders: { Cookie: previousCookies.map(({ name, value }) => `${name}=${value}`).join("; ") },
    });
    expect((await stale.get(`${API_ORIGIN}/api/v1/auth/me`)).status()).toBe(401);
    await stale.dispose();

    await page.goto("/login");
    await page.getByLabel("이메일").fill(`  ${email.toUpperCase()} `);
    await page.getByLabel("비밀번호").fill(PASSWORD);
    await page.getByLabel("비밀번호").press("Enter");
    await expect(page).toHaveURL(`${APP_ORIGIN}/`);
    await expect(account(page).getByText(email)).toBeVisible();
  });

  async function freshPage(browser: Browser) {
    const context = await browser.newContext();
    return { context, page: await context.newPage() };
  }

  test("별도 컨텍스트: 중복 가입 409, 틀린 비밀번호 401", async ({ browser }) => {
    const { context, page } = await freshPage(browser);
    await fillSignup(page, email, PASSWORD);
    await page.getByRole("button", { name: "회원가입" }).click();
    await expect(page.getByLabel("이메일")).toHaveAccessibleDescription("이미 가입된 이메일입니다. 로그인하기");

    await page.goto("/login");
    await page.getByLabel("이메일").fill(email);
    await page.getByLabel("비밀번호").fill(`${PASSWORD}!`);
    await page.getByRole("button", { name: "로그인" }).click();
    // Next.js 경로 안내(__next-route-announcer__)도 role="alert"이므로 본문으로 범위를 좁힌다.
    await expect(page.getByRole("main").getByRole("alert")).toContainText("이메일 또는 비밀번호를 확인해 주세요.");
    await context.close();
  });
});
