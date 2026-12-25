import { requireAuth } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { AppShell } from "@/components/layout/app-shell";

export const dynamic = "force-dynamic";

export default async function AuthenticatedLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const ctx = await requireAuth();
  const supabase = await createClient();

  // Parallelize notification counts (saves 1 DB RTT on every navigation)
  const [{ count: totalNotifs }, { count: readNotifs }] = await Promise.all([
    supabase
      .from("notifications")
      .select("id", { head: true, count: "exact" }),
    supabase
      .from("notification_user_states")
      .select("id", { head: true, count: "exact" })
      .eq("user_id", ctx.userId)
      .eq("is_read", true),
  ]);

  const unread = Math.max(0, (totalNotifs ?? 0) - (readNotifs ?? 0));

  return (
    <AppShell profile={ctx.profile} unreadNotifications={unread}>
      {children}
    </AppShell>
  );
}
