import "server-only";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import type { AuthContext, Profile } from "@/types/database";

export async function getAuthContext(): Promise<AuthContext | null> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return null;

  const { data: profile } = await supabase
    .from("profiles")
    .select("id, username, email, full_name, phone, role, is_active, must_change_password, last_login_at, created_at")
    .eq("id", user.id)
    .single();

  if (!profile || !profile.is_active) return null;

  const { data: assignments } = await supabase
    .from("dormitory_user_assignments")
    .select("dormitory_id")
    .eq("user_id", user.id)
    .eq("is_active", true);

  return {
    userId: user.id,
    profile: profile as Profile,
    assignedDormitoryIds: (assignments ?? []).map((a) => a.dormitory_id),
    isAdmin: profile.role === "admin",
  };
}

export async function requireAuth(options?: {
  allowPasswordChange?: boolean;
}): Promise<AuthContext> {
  const ctx = await getAuthContext();
  if (!ctx) {
    redirect("/login");
  }
  if (ctx.profile.must_change_password && !options?.allowPasswordChange) {
    redirect("/change-password");
  }
  return ctx;
}

export async function requireAdmin(): Promise<AuthContext> {
  const ctx = await requireAuth();
  if (!ctx.isAdmin) {
    redirect("/?error=forbidden");
  }
  return ctx;
}
