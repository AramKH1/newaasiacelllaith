import { NextRequest, NextResponse } from "next/server";
import { requirePermissionForApi } from "@/lib/auth/require-permission";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createHash } from "crypto";

type AuditRow = {
  id: number;
  chain_seq: number | null;
  created_at: string;
  actor_id: string | null;
  action: string;
  entity_type: string;
  entity_id: string | null;
  old_data: Record<string, unknown> | null;
  new_data: Record<string, unknown> | null;
  metadata: Record<string, unknown> | null;
  ip: string | null;
  user_agent: string | null;
  prev_hash: string | null;
  entry_hash: string | null;
  canonical_preimage?: string | null;
};

function isAuditHashV2(metadata: Record<string, unknown> | null) {
  if (!metadata || typeof metadata !== "object") return false;
  return metadata.audit_hash_v === 2 || metadata.audit_hash_v === "2";
}

export async function GET(request: NextRequest) {
  const auth = await requirePermissionForApi(request, "view_audit_logs", ["admin", "super_admin"]);
  if (!auth.ok) return auth.response;
  const admin = createSupabaseAdminClient();
  const { data, error } = await admin
    .from("audit_logs")
    .select(
      "id,chain_seq,created_at,actor_id,action,entity_type,entity_id,old_data,new_data,metadata,ip,user_agent,prev_hash,entry_hash,canonical_preimage",
    )
    .order("chain_seq", { ascending: true })
    .limit(5000);

  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  const rows = (data ?? []) as AuditRow[];
  let previousHash: string | null = null;
  const mismatches: Array<{ id: number; reason: string }> = [];

  for (const row of rows) {
    const meta = row.metadata;
    let expected: string;
    if (isAuditHashV2(meta) && row.canonical_preimage) {
      expected = createHash("sha256").update(row.canonical_preimage, "utf8").digest("hex");
    } else {
      const canonicalPayload = {
        chain_seq: row.chain_seq,
        created_at: row.created_at,
        actor_id: row.actor_id,
        action: row.action,
        entity_type: row.entity_type,
        entity_id: row.entity_id,
        old_data: row.old_data ?? null,
        new_data: row.new_data ?? null,
        metadata: row.metadata ?? {},
        ip: row.ip,
        user_agent: row.user_agent,
        prev_hash: row.prev_hash,
      };
      expected = createHash("sha256").update(JSON.stringify(canonicalPayload)).digest("hex");
    }
    if ((row.prev_hash || null) !== previousHash) {
      mismatches.push({ id: row.id, reason: "prev_hash mismatch" });
    }
    if ((row.entry_hash || "") !== expected) {
      mismatches.push({ id: row.id, reason: "entry_hash mismatch" });
    }
    previousHash = row.entry_hash || null;
  }

  return NextResponse.json({
    ok: mismatches.length === 0,
    checked: rows.length,
    mismatches,
    latestHash: previousHash,
  });
}
