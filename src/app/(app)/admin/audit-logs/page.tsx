import { History } from "lucide-react";
import { requireAdmin } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { formatThaiDateTime } from "@/lib/datetime";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { EmptyState, PageHeader } from "@/components/ui/stat-card";

export const dynamic = "force-dynamic";

export default async function AuditLogsPage() {
  await requireAdmin();
  const admin = createAdminClient();

  const { data: logs } = await admin
    .from("audit_logs")
    .select(
      "id, action, entity_type, entity_id, actor_role, created_at, after_data, metadata, profiles(full_name, username)"
    )
    .order("created_at", { ascending: false })
    .limit(150);

  return (
    <div className="space-y-5">
      <PageHeader
        title="ประวัติการใช้งาน (Audit Log)"
        description="บันทึกแบบ Append-only ไม่สามารถแก้ไขหรือลบย้อนหลังได้"
      />

      <Card className="overflow-hidden">
        {!logs || logs.length === 0 ? (
          <div className="p-6">
            <EmptyState
              icon={<History className="h-6 w-6" />}
              title="ยังไม่มีประวัติการใช้งาน"
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600">
                <tr>
                  <th className="px-4 py-3">วันเวลา (พ.ศ.)</th>
                  <th className="px-4 py-3">ผู้ดำเนินการ</th>
                  <th className="px-4 py-3">การกระทำ</th>
                  <th className="px-4 py-3">ตาราง / รายการ</th>
                  <th className="px-4 py-3">รายละเอียด</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {logs.map((log) => {
                  const actor = Array.isArray(log.profiles)
                    ? log.profiles[0]
                    : log.profiles;
                  return (
                    <tr key={log.id} className="hover:bg-slate-50/70">
                      <td className="whitespace-nowrap px-4 py-2.5 text-slate-600">
                        {formatThaiDateTime(log.created_at)}
                      </td>
                      <td className="px-4 py-2.5 font-medium text-slate-800">
                        {actor?.full_name || actor?.username || "ระบบ"}
                      </td>
                      <td className="px-4 py-2.5">
                        <Badge variant="brand">{log.action}</Badge>
                      </td>
                      <td className="px-4 py-2.5 font-mono text-slate-600">
                        {log.entity_type}
                        {log.entity_id ? ` #${log.entity_id.slice(0, 8)}` : ""}
                      </td>
                      <td className="max-w-xs truncate px-4 py-2.5 font-mono text-[11px] text-slate-500">
                        {JSON.stringify(log.after_data || log.metadata || {})}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
