import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getBangkokDateISO } from "@/lib/datetime";

export const dynamic = "force-dynamic";

export async function GET() {
  const startedAt = Date.now();
  let dbStatus: "ok" | "degraded" | "error" = "ok";
  let latencyMs = 0;

  try {
    const admin = createAdminClient();
    const { error } = await admin
      .from("dormitories")
      .select("id", { head: true, count: "exact" });
    latencyMs = Date.now() - startedAt;
    if (error) {
      dbStatus = "degraded";
    }
  } catch {
    latencyMs = Date.now() - startedAt;
    dbStatus = "error";
  }

  return NextResponse.json(
    {
      status: dbStatus === "ok" ? "healthy" : dbStatus,
      app: "Asrama Platform",
      timezone: "Asia/Bangkok",
      bangkokDate: getBangkokDateISO(),
      checks: {
        database: { status: dbStatus, latencyMs },
      },
      timestamp: new Date().toISOString(),
    },
    { status: dbStatus === "error" ? 503 : 200 }
  );
}
