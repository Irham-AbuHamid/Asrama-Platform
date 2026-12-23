"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Bell, Check, CheckCheck, ExternalLink } from "lucide-react";
import { markNotificationRead } from "@/app/actions/admin";
import { formatThaiDateTime } from "@/lib/datetime";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { EmptyState, PageHeader } from "@/components/ui/stat-card";

interface NotifItem {
  id: string;
  title: string;
  message: string;
  severity: string;
  category: string;
  action_url: string | null;
  created_at: string;
  is_read: boolean;
  is_resolved: boolean;
}

export function NotificationsClient({ items }: { items: NotifItem[] }) {
  const router = useRouter();
  const [busyId, setBusyId] = React.useState<string | null>(null);

  async function handleAction(id: string, resolve: boolean) {
    setBusyId(id);
    await markNotificationRead(id, resolve);
    setBusyId(null);
    router.refresh();
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="การแจ้งเตือน"
        description="การแจ้งเตือนภายในระบบเกี่ยวกับการเช็คชื่อ การลา และสถานะการทำงาน"
      />

      {items.length === 0 ? (
        <EmptyState
          icon={<Bell className="h-6 w-6" />}
          title="ไม่มีการแจ้งเตือน"
          description="ระบบจะแสดงแจ้งเตือนเมื่อมีเหตุการณ์สำคัญ เช่น การปิดรอบเช็คชื่ออัตโนมัติ"
        />
      ) : (
        <div className="space-y-3">
          {items.map((n) => (
            <div
              key={n.id}
              className={cn(
                "flex flex-col gap-3 rounded-xl border bg-white p-4 shadow-xs sm:flex-row sm:items-start sm:justify-between",
                n.is_read ? "border-slate-200 opacity-85" : "border-blue-200 ring-1 ring-blue-100"
              )}
            >
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge
                    variant={
                      n.severity === "critical" || n.severity === "error"
                        ? "danger"
                        : n.severity === "warning"
                        ? "warning"
                        : "info"
                    }
                  >
                    {n.severity.toUpperCase()}
                  </Badge>
                  <p className="text-sm font-semibold text-slate-900">{n.title}</p>
                  {n.is_resolved && <Badge variant="success">ดำเนินการแล้ว</Badge>}
                </div>
                <p className="text-sm text-slate-600">{n.message}</p>
                <p className="text-xs text-slate-400">
                  {formatThaiDateTime(n.created_at)}
                </p>
              </div>
              <div className="flex shrink-0 flex-wrap items-center gap-2">
                {n.action_url && (
                  <Link href={n.action_url}>
                    <Button variant="outline" size="sm">
                      <ExternalLink className="h-3.5 w-3.5" />
                      เปิดดู
                    </Button>
                  </Link>
                )}
                {!n.is_read && (
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={busyId === n.id}
                    onClick={() => handleAction(n.id, false)}
                  >
                    <Check className="h-3.5 w-3.5" />
                    อ่านแล้ว
                  </Button>
                )}
                {!n.is_resolved && (
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={busyId === n.id}
                    onClick={() => handleAction(n.id, true)}
                  >
                    <CheckCheck className="h-3.5 w-3.5" />
                    ปิดรายการ
                  </Button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
