import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import type { UserRole } from "@/types/database";

export async function writeAuditLog(params: {
  actorId: string | null;
  actorRole?: UserRole | null;
  dormitoryId?: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  requestId?: string | null;
  beforeData?: Record<string, unknown> | null;
  afterData?: Record<string, unknown> | null;
  metadata?: Record<string, unknown>;
}) {
  try {
    const admin = createAdminClient();
    await admin.from("audit_logs").insert({
      actor_id: params.actorId,
      actor_role: params.actorRole ?? null,
      dormitory_id: params.dormitoryId ?? null,
      action: params.action,
      entity_type: params.entityType,
      entity_id: params.entityId ?? null,
      request_id: params.requestId ?? null,
      before_data: params.beforeData ?? null,
      after_data: params.afterData ?? null,
      metadata: params.metadata ?? {},
    });
  } catch (err) {
    console.error("[audit_log] failed to write:", err);
  }
}

export async function writeSystemEvent(params: {
  eventType: string;
  source?: string;
  severity?: "info" | "warning" | "error" | "critical";
  message: string;
  details?: Record<string, unknown>;
}) {
  try {
    const admin = createAdminClient();
    await admin.from("system_events").insert({
      event_type: params.eventType,
      source: params.source ?? "app",
      severity: params.severity ?? "info",
      message: params.message,
      details: params.details ?? {},
    });
  } catch (err) {
    console.error("[system_events] failed to write:", err);
  }
}
