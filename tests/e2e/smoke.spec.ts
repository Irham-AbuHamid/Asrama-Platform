import { test, expect } from "@playwright/test";

test.describe("Asrama Platform smoke & auth guard", () => {
  test("health endpoint responds with Asia/Bangkok status", async ({ request }) => {
    const res = await request.get("/api/health");
    expect(res.ok()).toBeTruthy();
    const json = await res.json();
    expect(json.app).toBe("Asrama Platform");
    expect(json.timezone).toBe("Asia/Bangkok");
  });

  test("unauthenticated user is redirected from dashboard to /login", async ({ page }) => {
    await page.goto("/");
    await expect(page).toHaveURL(/\/login/);
    await expect(page.getByText("Asrama Platform")).toBeVisible();
    await expect(page.getByText("ระบบบริหารจัดการหอพักนักเรียนชาย")).toBeVisible();
  });

  test("unauthenticated API export returns 401", async ({ request }) => {
    const res = await request.get("/api/reports/export?type=attendance");
    expect(res.status()).toBe(401);
  });

  test("cron endpoint rejects missing Bearer token", async ({ request }) => {
    const res = await request.post("/api/cron/nightly-close");
    expect(res.status()).toBe(401);
  });

  test("privacy notice page is accessible publicly", async ({ page }) => {
    await page.goto("/privacy");
    await expect(page.getByText("ประกาศความเป็นส่วนตัว")).toBeVisible();
  });
});
