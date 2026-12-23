import { requireAuth } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { NotificationsClient } from "@/components/notifications/notifications-client";

export const dynamic = "force-dynamic";

export default async function NotificationsPage() {
  const ctx = await requireAuth();
  const supabase = await createClient();

  const [{ data: notifications }, { data: states }] = await Promise.all([
    supabase
      .from("notifications")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(100),
    supabase
      .from("notification_user_states")
      .select("notification_id, is_read, is_resolved")
      .eq("user_id", ctx.userId),
  ]);

  const stateMap = new Map<string, { is_read: boolean; is_resolved: boolean }>();
  for (const s of states ?? []) {
    stateMap.set(s.notification_id, {
      is_read: s.is_read,
      is_resolved: s.is_resolved,
    });
  }

  return (
    <NotificationsClient
      items={(notifications ?? []).map((n) => ({
        id: n.id,
        title: n.title,
        message: n.message,
        severity: n.severity,
        category: n.category,
        action_url: n.action_url,
        created_at: n.created_at,
        is_read: stateMap.get(n.id)?.is_read ?? false,
        is_resolved: stateMap.get(n.id)?.is_resolved ?? false,
      }))}
    />
  );
}
