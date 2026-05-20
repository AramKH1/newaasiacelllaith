/**
 * Applies supabase/sql/*.sql via Supabase Management API.
 * Requires: SUPABASE_ACCESS_TOKEN env (from https://supabase.com/dashboard/account/tokens)
 * Usage: SUPABASE_ACCESS_TOKEN=... node scripts/apply-supabase-sql-remote.mjs
 */
import fs from "node:fs";
import path from "node:path";

const PROJECT_REF = "hyshshedpfuyblfteynz";
const token = process.env.SUPABASE_ACCESS_TOKEN?.trim();
if (!token) {
  console.error("Set SUPABASE_ACCESS_TOKEN");
  process.exit(1);
}

const sqlDir = path.resolve(process.cwd(), "supabase", "sql");
const order = [
  "supabase-rbac-permission-version.sql",
  "supabase-rbac-production-hardening.sql",
  "supabase-audit-hash-chain.sql",
  "supabase-audit-log-hardening.sql",
  "supabase-rbac-outbox.sql",
  "supabase-rbac-projection-state.sql",
  "supabase-rbac-projection-derived-v2.sql",
  "supabase-enterprise-platform-v1.sql",
  "supabase-announcements-notifications.sql",
  "supabase-dashboard-metrics.sql",
  "supabase-shop-manager-production.sql",
  "supabase-article-feedback-agent-editor.sql",
  "supabase-domains-categories-safe.sql",
  "supabase-realtime-kb-catalog.sql",
  "supabase-realtime-ops-data.sql",
];

const patchesDir = path.resolve(process.cwd(), "supabase", "sql-patches");
const patches = fs.existsSync(patchesDir)
  ? fs.readdirSync(patchesDir).filter((f) => f.endsWith(".sql")).sort()
  : [];

async function runSql(query, name) {
  const res = await fetch(`https://api.supabase.com/v1/projects/${PROJECT_REF}/database/query`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ query }),
  });
  const text = await res.text();
  if (!res.ok) {
    throw new Error(`${name}: ${res.status} ${text.slice(0, 500)}`);
  }
  return text;
}

async function main() {
  const skip = new Set([
    "supabase-user-management.sql",
    "supabase-knowledge-base.sql",
    "supabase-super-admin-rbac.sql",
    "supabase-search.sql",
    "supabase-article-feedback-nullable-article-id.sql",
    "portal-legacy-bridge.sql",
  ]);

  for (const file of order) {
    if (skip.has(file)) {
      console.log(`SKIP ${file} (already applied / bridge)`);
      continue;
    }
    const p = path.join(sqlDir, file);
    if (!fs.existsSync(p)) {
      console.warn(`MISSING ${file}`);
      continue;
    }
    const sql = fs.readFileSync(p, "utf8");
    process.stdout.write(`APPLY ${file} (${sql.length} bytes)... `);
    try {
      await runSql(sql, file);
      console.log("OK");
    } catch (e) {
      console.log("FAIL");
      console.error(e.message);
    }
  }

  for (const file of patches) {
    const p = path.join(patchesDir, file);
    const sql = fs.readFileSync(p, "utf8");
    process.stdout.write(`PATCH ${file}... `);
    try {
      await runSql(sql, file);
      console.log("OK");
    } catch (e) {
      console.log("FAIL");
      console.error(e.message);
    }
  }
}

main();
