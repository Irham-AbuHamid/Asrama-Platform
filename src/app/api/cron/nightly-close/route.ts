import { NextResponse, type NextRequest } from "next/server";
import crypto from "crypto";
import { createAdminClient } from "@/lib/supabase/admin";
import { getBangkokDateISO } from "@/lib/datetime";

export const dynamic = "force-dynamic";

function isAuthorizedCron(authHeader: string | null, secret: string | undefined): boolean {
  if (!secret || !authHeader || !authHeader.startsWith("Bearer ")) {
    return false;
  }
  const provided = authHeader.slice(7);
  const a = Buffer.from(provided, "utf8");
  const b = Buffer.from(secret, "utf8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export async function POST(request: NextRequest) {
  return handleCron(request);
}

export async function GET(request: NextRequest) {
  return handleCron(request);
}

async function handleCron(request: NextRequest) {
  const cronSecret = process.env.CRON_SECRET;
  const authHeader = request.headers.get("authorization");

  if (!isAuthorizedCron(authHeader, cronSecret)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const rawDate = request.nextUrl.searchParams.get("date");
  if (rawDate && !/^\d{4}-\d{2}-\d{2}$/.test(rawDate)) {
    return NextResponse.json({ error: "Invalid date format (YYYY-MM-DD)" }, { status: 400 });
  }
  const targetDate = rawDate || getBangkokDateISO();

  const admin = createAdminClient();
  const { data, error } = await admin.rpc("auto_mark_absent_for_date", {
    p_attendance_date: targetDate,
  });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const summary = data as {
    marked_absent?: number;
    marked_leave?: number;
    sessions_processed?: number;
  };
  if ((summary.marked_absent ?? 0) > 0) {
    await admin.from("notifications").insert({
      title: `ปิดรอบเช็คชื่อกลางคืนอัตโนมัติ (${targetDate})`,
      message: `ระบบบันทึกขาดอัตโนมัติ ${summary.marked_absent} คน และบันทึกตามใบลา ${summary.marked_leave ?? 0} คน`,
      severity: "warning",
      category: "attendance",
      target_role: "admin",
      action_url: `/attendance?date=${targetDate}`,
    });
  }

  return NextResponse.json({ ok: true, result: data });
}
