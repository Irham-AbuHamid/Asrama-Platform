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
  let path = body.storagePath || "";
  let fileId = body.fileId || null;

  if (fileId) {
    const { data: meta, error } = await supabase
      .from("file_metadata")
      .select("id, storage_path, dormitory_id")
      .eq("id", fileId)
      .single();

    if (error || !meta) {
      return NextResponse.json({ error: "File not found or forbidden" }, { status: 404 });
    }
    path = meta.storage_path;
  }

  if (!path) {
    return NextResponse.json({ error: "Missing fileId or storagePath" }, { status: 400 });
  }

  const { data, error } = await supabase.storage
    .from("asrama-private")
    .createSignedUrl(path, 300);

  if (error || !data) {
    return NextResponse.json(
      { error: error?.message || "Failed to generate signed URL" },
      { status: 500 }
    );
  }

  await writeAuditLog({
    actorId: ctx.userId,
    actorRole: ctx.profile.role,
    action: "file.signed_url.generate",
    entityType: "file_metadata",
    entityId: fileId ?? path,
  });

  return NextResponse.json({ signedUrl: data.signedUrl, expiresInSeconds: 300 });
}
