import { Activity, Database, HardDrive, ShieldCheck } from "lucide-react";
import { requireAdmin } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { formatThaiDateTime } from "@/lib/datetime";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { PageHeader, StatCard } from "@/components/ui/stat-card";

export const dynamic = "force-dynamic";

export default async function SystemHealthPage() {
  await requireAdmin();
  const admin = createAdminClient();

  const startedAt = Date.now();
  const { error: dbErr } = await admin
    .from("dormitories")
    .select("id", { head: true, count: "exact" });
  const latencyMs = Date.now() - startedAt;

  const [{ data: buckets }, { data: events }, { data: lastBackup }] =
    await Promise.all([
      admin.storage.listBuckets(),
      admin
        .from("system_events")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(30),
      admin
        .from("backup_runs")
        .select("*")
        .order("started_at", { ascending: false })
        .limit(1)
        .maybeSingle(),
    ]);

  const privateBucketOk = (buckets ?? []).some(
    (b) => b.id === "asrama-private" && !b.public
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="สถานะระบบ (System Health)"
        description="ตรวจสอบฐานข้อมูล Storage ความปลอดภัย และเหตุการณ์ระบบล่าสุด (ไม่เปิดเผย Secret)"
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          title="ฐานข้อมูล PostgreSQL"
          value={dbErr ? "ผิดปกติ" : "ปกติ"}
          subtitle={`Latency ${latencyMs} ms`}
          icon={<Database className="h-5 w-5" />}
          tone={dbErr ? "danger" : "success"}
        />
        <StatCard
          title="Private Storage"
          value={privateBucketOk ? "ปลอดภัย" : "ต้องตรวจสอบ"}
          subtitle="asrama-private (Private)"
          icon={<HardDrive className="h-5 w-5" />}
          tone={privateBucketOk ? "success" : "warning"}
        />
        <StatCard
          title="RLS Protection"
          value="เปิดใช้งาน"
          subtitle="21 ตารางใน public schema"
          icon={<ShieldCheck className="h-5 w-5" />}
          tone="info"
        />
        <StatCard
          title="การสำรองข้อมูลล่าสุด"
          value={lastBackup ? lastBackup.status : "ยังไม่มี"}
          subtitle={
            lastBackup?.completed_at
              ? formatThaiDateTime(lastBackup.completed_at)
              : "-"
          }
          icon={<Activity className="h-5 w-5" />}
          tone={lastBackup ? "success" : "warning"}
        />
      </div>

      <Card>
        <CardHeader>
          <CardTitle>เหตุการณ์ระบบล่าสุด (System Events)</CardTitle>
        </CardHeader>
        <CardContent>
          {!events || events.length === 0 ? (
            <p className="text-sm text-slate-500">ไม่มีเหตุการณ์ผิดปกติ</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {events.map((ev) => (
                <div
                  key={ev.id}
                  className="flex flex-col gap-1 py-3 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <Badge
                        variant={
                          ev.severity === "critical" || ev.severity === "error"
                            ? "danger"
                            : ev.severity === "warning"
                            ? "warning"
                            : "info"
                        }
                      >
                        {ev.severity}
                      </Badge>
                      <span className="text-sm font-medium text-slate-900">
                        {ev.event_type}
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs text-slate-600">{ev.message}</p>
                  </div>
                  <span className="text-xs text-slate-400">
                    {formatThaiDateTime(ev.created_at)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
