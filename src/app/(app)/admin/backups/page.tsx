import { DatabaseBackup, ShieldCheck } from "lucide-react";
import { requireAdmin } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { formatThaiDateTime } from "@/lib/datetime";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/stat-card";
import { BackupTrigger } from "@/components/admin/backup-trigger";

export const dynamic = "force-dynamic";

export default async function BackupsPage() {
  await requireAdmin();
  const admin = createAdminClient();

  const { data: runs } = await admin
    .from("backup_runs")
    .select("*")
    .order("started_at", { ascending: false })
    .limit(30);

  return (
    <div className="space-y-6">
      <PageHeader
        title="สำรองและกู้คืนข้อมูล"
        description="ประวัติการตรวจสอบความครบถ้วนของข้อมูล (Metadata Snapshot & SHA-256 Checksum)"
        actions={<BackupTrigger />}
      />

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-emerald-600" />
            คำแนะนำการสำรองข้อมูล (Free Tier & Recovery)
          </CardTitle>
          <CardDescription>
            ใช้ร่วมกับ Supabase Automated Backup หรือคำสั่ง pg_dump ภายนอกเพื่อเก็บสำเนา Offsite
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-2 text-sm text-slate-600">
          <p>• แนะนำให้สำรองฐานข้อมูลเต็มรูปแบบ (Full Dump) อย่างน้อยสัปดาห์ละ 1 ครั้ง และก่อนการอัปเดตโครงสร้างฐานข้อมูล</p>
          <p>• ห้ามทดลอง Restore ทับฐานข้อมูล Production โดยตรง ให้ทดสอบบน Staging Project ก่อนเสมอ</p>
          <p>• ดูคู่มือขั้นตอนเต็มได้ที่ไฟล์ <code>docs/BACKUP_AND_RECOVERY.md</code></p>
        </CardContent>
      </Card>

      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
              <tr>
                <th className="px-4 py-3">วันเวลา</th>
                <th className="px-4 py-3">ประเภท</th>
                <th className="px-4 py-3">สถานะ</th>
                <th className="px-4 py-3">Checksum (SHA-256)</th>
                <th className="px-4 py-3">หมายเหตุ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {!runs || runs.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-slate-500">
                    <DatabaseBackup className="mx-auto mb-2 h-6 w-6 text-slate-300" />
                    ยังไม่มีประวัติการสำรองข้อมูล
                  </td>
                </tr>
              ) : (
                runs.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-50/70">
                    <td className="whitespace-nowrap px-4 py-3 text-xs text-slate-600">
                      {formatThaiDateTime(r.started_at)}
                    </td>
                    <td className="px-4 py-3 text-xs font-medium text-slate-800">
                      {r.backup_type}
                    </td>
                    <td className="px-4 py-3">
                      <Badge
                        variant={
                          r.status === "verified" || r.status === "success"
                            ? "success"
                            : r.status === "failed"
                            ? "danger"
                            : "info"
                        }
                      >
                        {r.status}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 font-mono text-[11px] text-slate-500">
                      {r.checksum_sha256 ? `${r.checksum_sha256.slice(0, 20)}...` : "-"}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">
                      {r.notes || "-"}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
