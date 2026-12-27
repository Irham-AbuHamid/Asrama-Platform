import { test, expect } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";

const credFile = path.resolve(".test-accounts.local.json");
const hasCreds = fs.existsSync(credFile);

interface CredData {
  dormAId: string;
  dormBId: string;
  accounts: Array<{
    username: string;
    role: string;
    mustChangePassword: boolean;
    password: string;
  }>;
}

const creds: CredData | null = hasCreds
  ? JSON.parse(fs.readFileSync(credFile, "utf8"))
  : null;

test.describe("UAT Authenticated RBAC & Core Workflows", () => {
  test.skip(!creds, "Requires .test-accounts.local.json");

  test("Admin logs in via username, visits all modules, exports Excel, and logs out", async ({
    page,
  }) => {
    const admin = creds!.accounts.find((a) => a.username === "uat_admin")!;
    await page.goto("/login");
    await page.getByRole("textbox", { name: "ชื่อผู้ใช้ หรือ อีเมล" }).fill(admin.username);
    await page.getByRole("textbox", { name: "รหัสผ่าน" }).fill(admin.password);
    await page.getByRole("button", { name: "เข้าสู่ระบบ" }).click();

    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByRole("heading", { name: /สวัสดี/ })).toBeVisible();

    for (const route of [
      "/attendance",
      "/leaves",
      "/students",
      "/rooms",
      "/reports",
      "/notifications",
      "/admin/users",
      "/admin/audit-logs",
      "/admin/system-health",
      "/admin/backups",
    ]) {
      await page.goto(route);
      await expect(page).toHaveURL(new RegExp(route.replace(/\//g, "\\/")));
      await expect(page.locator("body")).not.toContainText("NEXT_HTTP_ERROR_FALLBACK");
    }

    // Export Excel (authenticated)
    const expRes = await page.request.get("/api/reports/export?type=attendance");
    expect(expRes.status()).toBe(200);
    expect(expRes.headers()["content-type"]).toContain(
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    );

    // Export Students Excel
    const stuRes = await page.request.get("/api/reports/export?type=students");
    expect(stuRes.status()).toBe(200);

    // Logout
    await page.goto("/");
    await page.getByRole("button", { name: "ออกจากระบบ" }).first().click();
    await expect(page).toHaveURL(/\/login/);
  });

  test("Teacher A logs in, cannot access Admin routes or Dorm B export (RBAC)", async ({
    page,
  }) => {
    const teacherA = creds!.accounts.find((a) => a.username === "uat_teacher_a")!;
    await page.goto("/login");
    await page.getByRole("textbox", { name: "ชื่อผู้ใช้ หรือ อีเมล" }).fill(teacherA.username);
    await page.getByRole("textbox", { name: "รหัสผ่าน" }).fill(teacherA.password);
    await page.getByRole("button", { name: "เข้าสู่ระบบ" }).click();

    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByText("ครูผู้ดูแลหอพัก").first()).toBeVisible({ timeout: 10000 });

    // Verify Admin routes are forbidden (redirected)
    for (const adminRoute of ["/admin/users", "/admin/audit-logs", "/admin/backups"]) {
      await page.goto(adminRoute);
      await expect(page).toHaveURL(/error=forbidden/);
    }

    // Verify cross-dorm Excel export is rejected with 403
    const crossRes = await page.request.get(
      `/api/reports/export?type=attendance&dormitoryId=${creds!.dormBId}`,
      { timeout: 15000 }
    );
    expect(crossRes.status()).toBe(403);

    // Allowed own-dorm export succeeds
    const ownRes = await page.request.get(
      `/api/reports/export?type=attendance&dormitoryId=${creds!.dormAId}`,
      { timeout: 15000 }
    );
    expect(ownRes.status()).toBe(200);
  });

  test("Teacher B with must_change_password is forced to /change-password", async ({
    page,
  }) => {
    const teacherB = creds!.accounts.find((a) => a.username === "uat_teacher_b")!;
    await page.goto("/login");
    await page.getByRole("textbox", { name: "ชื่อผู้ใช้ หรือ อีเมล" }).fill(teacherB.username);
    await page.getByRole("textbox", { name: "รหัสผ่าน" }).fill(teacherB.password);
    await page.getByRole("button", { name: "เข้าสู่ระบบ" }).click();

    await expect(page).toHaveURL(/\/change-password/);
    await expect(page.getByText("เปลี่ยนรหัสผ่าน").first()).toBeVisible();
  });
});
