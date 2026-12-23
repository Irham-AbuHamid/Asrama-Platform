import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getAuthContext } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  const ctx = await getAuthContext();
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: { fileId?: string; storagePath?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const supabase = await createClient();
  const fileId = body.fileId?.trim() || null;
  const rawPath = body.storagePath?.trim() || "";

  if (!fileId && !rawPath) {
    return NextResponse.json({ error: "Missing fileId or storagePath" }, { status: 400 });
  }

  if (rawPath && (rawPath.includes("..") || rawPath.startsWith("/"))) {
    return NextResponse.json({ error: "Invalid storage path" }, { status: 400 });
  }

  // ALWAYS verify against file_metadata under RLS (prevents arbitrary path enumeration/access)
  const metaQuery = supabase
    .from("file_metadata")
    .select("id, storage_path, dormitory_id, uploaded_by");

  const { data: meta, error: metaErr } = fileId
    ? await metaQuery.eq("id", fileId).single()
    : await metaQuery.eq("storage_path", rawPath).single();

  if (metaErr || !meta) {
    return NextResponse.json({ error: "File not found or forbidden" }, { status: 404 });
  }

  if (
    !ctx.isAdmin &&
    meta.uploaded_by !== ctx.userId &&
    (!meta.dormitory_id || !ctx.assignedDormitoryIds.includes(meta.dormitory_id))
  ) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { data, error } = await supabase.storage
    .from("asrama-private")
    .createSignedUrl(meta.storage_path, 300);

  if (error || !data) {
    return NextResponse.json(
      { error: error?.message || "Failed to generate signed URL" },
      { status: 500 }
    );
  }

  await writeAuditLog({
    actorId: ctx.userId,
    actorRole: ctx.profile.role,
    dormitoryId: meta.dormitory_id,
    action: "file.signed_url.generate",
    entityType: "file_metadata",
    entityId: meta.id,
  });

  return NextResponse.json({ signedUrl: data.signedUrl, expiresInSeconds: 300 });
}
