import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { createAdminClient } from "@/lib/supabase/admin";
import { loginSchema } from "@/lib/validations";
import { writeAuditLog, writeSystemEvent } from "@/lib/audit";

const GENERIC_ERROR = "ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง";

export async function POST(request: NextRequest) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "รูปแบบข้อมูลไม่ถูกต้อง" }, { status: 400 });
  }

  const parsed = loginSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "ข้อมูลไม่ครบถ้วน" },
      { status: 400 }
    );
  }

  const identifier = parsed.data.identifier.trim().toLowerCase();
  const password = parsed.data.password;

  const admin = createAdminClient();

  // Resolve username -> email server-side without revealing existence
  let emailToUse = identifier;
  let matchedProfile: {
    id: string;
    email: string | null;
    is_active: boolean;
    role: string;
    must_change_password: boolean;
    failed_login_attempts: number;
    locked_until: string | null;
  } | null = null;

  if (!identifier.includes("@")) {
    const { data: profile } = await admin
      .from("profiles")
      .select(
        "id, email, is_active, role, must_change_password, failed_login_attempts, locked_until"
      )
      .eq("username", identifier)
      .maybeSingle();

    if (profile?.email) {
      emailToUse = profile.email;
      matchedProfile = profile;
    } else {
      const domain = process.env.AUTH_USERNAME_EMAIL_DOMAIN || "asrama.internal";
      emailToUse = `${identifier}@${domain}`;
    }
  } else {
    const { data: profile } = await admin
      .from("profiles")
      .select(
        "id, email, is_active, role, must_change_password, failed_login_attempts, locked_until"
      )
      .eq("email", identifier)
      .maybeSingle();
    if (profile) matchedProfile = profile;
  }

  // Check temporary lockout
  if (
    matchedProfile?.locked_until &&
    new Date(matchedProfile.locked_until).getTime() > Date.now()
  ) {
    return NextResponse.json(
      { error: "บัญชีถูกระงับชั่วคราวเนื่องจากเข้าสู่ระบบผิดพลาดหลายครั้ง กรุณารอสักครู่" },
      { status: 429 }
    );
  }

  if (matchedProfile && !matchedProfile.is_active) {
    return NextResponse.json(
      { error: "บัญชีนี้ถูกปิดการใช้งาน กรุณาติดต่อผู้ดูแลระบบ" },
      { status: 403 }
    );
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!;

  const cookiesToApply: Array<{
    name: string;
    value: string;
    options?: Record<string, unknown>;
  }> = [];

  const supabase = createServerClient(url, publishableKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach((c) => cookiesToApply.push(c));
      },
    },
  });

  const { data: authData, error: authError } =
    await supabase.auth.signInWithPassword({
      email: emailToUse,
      password,
    });

  if (authError || !authData.user) {
    if (matchedProfile) {
      const attempts = (matchedProfile.failed_login_attempts || 0) + 1;
      const shouldLock = attempts >= 5;
      await admin
        .from("profiles")
        .update({
          failed_login_attempts: attempts,
          locked_until: shouldLock
            ? new Date(Date.now() + 15 * 60 * 1000).toISOString()
            : null,
        })
        .eq("id", matchedProfile.id);

      if (shouldLock) {
        await writeSystemEvent({
          eventType: "auth.lockout",
          source: "auth",
          severity: "warning",
          message: `Account temporarily locked after ${attempts} failed attempts`,
          details: { profile_id: matchedProfile.id },
        });
      }
    }

    return NextResponse.json({ error: GENERIC_ERROR }, { status: 401 });
  }

  // Reset failed attempts & record last login
  await admin
    .from("profiles")
    .update({
      failed_login_attempts: 0,
      locked_until: null,
      last_login_at: new Date().toISOString(),
    })
    .eq("id", authData.user.id);

  const { data: finalProfile } = await admin
    .from("profiles")
    .select("role, must_change_password, is_active")
    .eq("id", authData.user.id)
    .single();

  if (!finalProfile?.is_active) {
    await supabase.auth.signOut();
    return NextResponse.json(
      { error: "บัญชีนี้ถูกปิดการใช้งาน กรุณาติดต่อผู้ดูแลระบบ" },
      { status: 403 }
    );
  }

  await writeAuditLog({
    actorId: authData.user.id,
    actorRole: finalProfile.role,
    action: "auth.login",
    entityType: "profiles",
    entityId: authData.user.id,
  });

  const response = NextResponse.json({
    ok: true,
    mustChangePassword: finalProfile.must_change_password,
    role: finalProfile.role,
  });

  cookiesToApply.forEach(({ name, value, options }) => {
    response.cookies.set(name, value, options);
  });

  return response;
}
