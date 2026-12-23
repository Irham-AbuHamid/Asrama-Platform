import { requireAdmin } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { UsersClient } from "@/components/admin/users-client";

export const dynamic = "force-dynamic";

export default async function AdminUsersPage() {
  await requireAdmin();
  const admin = createAdminClient();

  const [{ data: profiles }, { data: dormitories }, { data: assignments }] =
    await Promise.all([
      admin
        .from("profiles")
        .select(
          "id, username, email, full_name, phone, role, is_active, must_change_password, last_login_at, created_at"
        )
        .order("created_at", { ascending: false }),
      admin.from("dormitories").select("id, code, name").order("code"),
      admin
        .from("dormitory_user_assignments")
        .select("user_id, dormitory_id")
        .eq("is_active", true),
    ]);

  const assignMap: Record<string, string[]> = {};
  for (const a of assignments ?? []) {
    if (!assignMap[a.user_id]) assignMap[a.user_id] = [];
    assignMap[a.user_id].push(a.dormitory_id);
  }

  return (
    <UsersClient
      users={profiles ?? []}
      dormitories={dormitories ?? []}
      assignmentsByUser={assignMap}
    />
  );
}
