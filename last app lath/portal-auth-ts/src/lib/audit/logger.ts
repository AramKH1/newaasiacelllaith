import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createHash } from "crypto";

type AuditInput = {
  actorId: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  oldData?: Record<string, unknown> | null;
  newData?: Record<string, unknown> | null;
  metadata?: Record<string, unknown>;
  ip?: string | null;
  userAgent?: string | null;
};

export function auditRequestHints(request?: Request) {
  if (!request) return { ip: null as string | null, userAgent: null as string | null };
  const forwarded = request.headers.get("x-forwarded-for");
  const ip = forwarded ? forwarded.split(",")[0]?.trim() || null : request.headers.get("x-real-ip");
  return { ip, userAgent: request.headers.get("user-agent") || null };
}

function extractIp(request?: Request) {
  return auditRequestHints(request).ip;
}

function extractUa(request?: Request) {
  return auditRequestHints(request).userAgent;
}

export async function writeAuditEvent(input: AuditInput, request?: Request) {
  const admin = createSupabaseAdminClient();
  const createdAt = new Date().toISOString();

  const { data: prevRow } = await admin
    .from("audit_logs")
    .select("id,entry_hash,chain_seq")
    .order("chain_seq", { ascending: false })
    .limit(1)
    .maybeSingle();

  const prevHash = prevRow?.entry_hash || null;
  const nextSeq = (prevRow?.chain_seq || 0) + 1;
  const canonicalPayload = {
    chain_seq: nextSeq,
    created_at: createdAt,
    actor_id: input.actorId,
    action: input.action,
    entity_type: input.entityType,
    entity_id: input.entityId ?? null,
    old_data: input.oldData ?? null,
    new_data: input.newData ?? null,
    metadata: input.metadata ?? {},
    ip: input.ip ?? extractIp(request),
    user_agent: input.userAgent ?? extractUa(request),
    prev_hash: prevHash,
  };

  const entryHash = createHash("sha256").update(JSON.stringify(canonicalPayload)).digest("hex");
  const payload = {
    ...canonicalPayload,
    entry_hash: entryHash,
  };
  await admin.from("audit_logs").insert(payload);
}
