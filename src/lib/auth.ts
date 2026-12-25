import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import type { AuthContext, Profile } from "@/types/database";

/**
 * Per-request memoized auth context.
 * Eliminates duplicate getUser() + profile + assignment round-trips
 * between layout.tsx and page.tsx within the same server render.
 * Preserves full server-side authentication & authorization checks.
 */
export const getAuthContext = cache(async (): Promise<AuthContext | null> => {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return null;

  // Fetch profile and dormitory assignments in parallel (saves 1 DB RTT)
  const [{ data: profile }, { data: assignments }] = await Promise.all([
    supabase
      .from("profiles")
      .select(
        "id, username, email, full_name, phone, role, is_active, must_change_password, last_login_at, created_at"
      )
      .eq("id", user.id)
      .single(),
    supabase
      .from("dormitory_user_assignments")
      .select("dormitory_id")
      .eq("user_id", user.id)
      .eq("is_active", true),
  ]);

  if (!profile || !profile.is_active) return null;

  return {
    userId: user.id,
    profile: profile as Profile,
    assignedDormitoryIds: (assignments ?? []).map((a) => a.dormitory_id),
    isAdmin: profile.role === "admin",
  };
});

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
