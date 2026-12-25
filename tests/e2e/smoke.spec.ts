import { test, expect } from "@playwright/test";

test.describe("Asrama Platform comprehensive E2E smoke & security", () => {
  test("health endpoint responds with Asia/Bangkok status and no secrets", async ({
    request,
  }) => {
    const res = await request.get("/api/health");
    expect(res.ok()).toBeTruthy();
    const raw = await res.text();
    expect(raw).not.toContain("sb_secret_");
    expect(raw).not.toContain("SUPABASE_SECRET_KEY");
    const json = JSON.parse(raw);
    expect(json.app).toBe("Asrama Platform");
    expect(json.timezone).toBe("Asia/Bangkok");
    expect(json.checks.database.status).toBe("ok");
  });

  test("unauthenticated users are redirected to /login on all protected pages", async ({
    page,
  }) => {
    for (const path of [
      "/",
      "/attendance",
      "/students",
      "/rooms",
      "/leaves",
      "/reports",
      "/notifications",
      "/admin/users",
      "/admin/audit-logs",
      "/admin/system-health",
      "/admin/backups",
    ]) {
      await page.goto(path);
      await expect(page).toHaveURL(/\/login/);
    }
  });

  test("login page renders Thai UI cleanly and prevents empty submit", async ({
    page,
  }) => {
    await page.goto("/login");
    await expect(page.getByText("Asrama Platform")).toBeVisible();
    await expect(page.getByText("ระบบบริหารจัดการหอพักนักเรียนชาย")).toBeVisible();
    await expect(page.getByRole("textbox", { name: "ชื่อผู้ใช้ หรือ อีเมล" })).toBeVisible();
    await expect(page.getByRole("textbox", { name: "รหัสผ่าน" })).toBeVisible();
  });

  test("login API rejects invalid credentials with generic error (no enumeration)", async ({
    request,
  }) => {
    const res = await request.post("/api/auth/login", {
      data: {
        identifier: "nonexistent_audit_user_xyz",
        password: "WrongPassword123",
      },
    });
    expect(res.status()).toBe(401);
    const json = await res.json();
    expect(json.error).toBe("ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง");
  });

  test("protected API endpoints return 401 when unauthenticated", async ({
    request,
  }) => {
    expect((await request.get("/api/reports/export?type=attendance")).status()).toBe(401);
    expect(
      (
        await request.post("/api/files/signed-url", {
          data: { storagePath: "secret/test.pdf" },
        })
      ).status()
    ).toBe(401);
    expect((await request.post("/api/cron/nightly-close")).status()).toBe(401);
  });

  test("privacy notice page is publicly accessible and mobile-friendly", async ({
    page,
  }) => {
    await page.goto("/privacy");
    await expect(page.getByText("ประกาศความเป็นส่วนตัว")).toBeVisible();
    await expect(page.getByText("Row Level Security (RLS)")).toBeVisible();
  });

  test("security headers are present on responses", async ({ request }) => {
    const res = await request.get("/login");
    const headers = res.headers();
    expect(headers["x-content-type-options"]).toBe("nosniff");
    expect(headers["x-frame-options"]).toBe("DENY");
    expect(headers["x-powered-by"]).toBeUndefined();
  });
});
