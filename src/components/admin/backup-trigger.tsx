"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { DatabaseBackup, Loader2 } from "lucide-react";
import { runBackupMetadataSnapshot } from "@/app/actions/admin";
import { Button } from "@/components/ui/button";

export function BackupTrigger() {
  const router = useRouter();
  const [loading, setLoading] = React.useState(false);
  const [msg, setMsg] = React.useState<string | null>(null);

  async function handleRun() {
    setLoading(true);
    setMsg(null);
    const res = await runBackupMetadataSnapshot();
    setLoading(false);
    setMsg(res.ok ? "บันทึก Snapshot สำเร็จ" : res.error || "เกิดข้อผิดพลาด");
    router.refresh();
  }

  return (
    <div className="flex items-center gap-2">
      {msg && <span className="text-xs text-emerald-700">{msg}</span>}
      <Button variant="primary" size="sm" disabled={loading} onClick={handleRun}>
        {loading ? (
          <Loader2 className="h-4 w-4 animate-spin" />
        ) : (
          <DatabaseBackup className="h-4 w-4" />
        )}
        บันทึก Metadata Snapshot
      </Button>
    </div>
  );
}
