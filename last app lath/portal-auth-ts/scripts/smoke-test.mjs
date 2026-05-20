/**
 * Smoke test: pages + API routes (no auth — expects 200/307/401/403, never 500).
 * Usage: node scripts/smoke-test.mjs [baseUrl]
 */
const base = (process.argv[2] || process.env.SMOKE_BASE_URL || "http://127.0.0.1:3000").replace(/\/$/, "");

const pages = [
  "/",
  "/kb.html",
  "/login",
  "/unauthorized",
  "/dashboard",
  "/knowledge",
  "/search",
  "/editor",
  "/editor/review-queue",
  "/users",
  "/admin",
  "/admin/audit",
  "/announcements",
  "/notifications",
  "/bookmarks",
  "/settings",
  "/apps",
  "/analytics",
  "/analytics/search",
  "/shop-manager",
  "/shop-manager-login",
  "/decision-trees",
];

const apis = [
  { method: "GET", path: "/api/auth/authorization" },
  { method: "GET", path: "/api/auth/rbac-heartbeat" },
  { method: "GET", path: "/api/kb/search?q=test" },
  { method: "GET", path: "/api/kb/articles" },
  { method: "GET", path: "/api/kb/review-queue" },
  { method: "GET", path: "/api/kb/article-feedback" },
  { method: "GET", path: "/api/announcements" },
  { method: "GET", path: "/api/notifications" },
  { method: "GET", path: "/api/admin/users" },
  { method: "GET", path: "/api/admin/teams" },
  { method: "GET", path: "/api/admin/audit" },
  { method: "GET", path: "/api/admin/rbac-sync-health" },
  { method: "GET", path: "/api/shop-manager/shop" },
  { method: "OPTIONS", path: "/api/admin/users" },
];

const okPageStatuses = new Set([200, 307, 308]);
const okApiStatuses = new Set([200, 204, 401, 403, 405, 503]);

async function fetchStatus(method, url) {
  const res = await fetch(url, {
    method,
    redirect: "manual",
    headers: method === "OPTIONS" ? { Origin: "http://localhost:5500" } : {},
  });
  return { status: res.status, location: res.headers.get("location") };
}

async function main() {
  console.log(`[smoke] Base URL: ${base}\n`);
  let failed = 0;

  console.log("── Pages ──");
  for (const path of pages) {
    const url = `${base}${path}`;
    try {
      const { status, location } = await fetchStatus("GET", url);
      const ok = okPageStatuses.has(status);
      const tag = ok ? "OK" : "FAIL";
      if (!ok) failed++;
      const extra = location ? ` → ${location}` : "";
      console.log(`  ${tag}  ${status}  GET ${path}${extra}`);
    } catch (e) {
      failed++;
      console.log(`  FAIL  ERR   GET ${path}  ${e.message}`);
    }
  }

  console.log("\n── API routes ──");
  for (const { method, path } of apis) {
    const url = `${base}${path}`;
    try {
      const { status } = await fetchStatus(method, url);
      const ok = okApiStatuses.has(status);
      const tag = ok ? "OK" : "FAIL";
      if (!ok) failed++;
      console.log(`  ${tag}  ${status}  ${method} ${path}`);
    } catch (e) {
      failed++;
      console.log(`  FAIL  ERR   ${method} ${path}  ${e.message}`);
    }
  }

  console.log("\n── Static KB sanity ──");
  try {
    const res = await fetch(`${base}/kb.html`);
    const html = await res.text();
    const checks = [
      ["HTTP 200", res.status === 200],
      ["DOCTYPE", html.includes("<!DOCTYPE html>")],
      ["Laith title", html.includes("Laith")],
      ["No legacy canonical", !html.includes("01-laith-kb-portal")],
      ["Supabase config block", html.includes("SUPABASE") || html.includes("supabase")],
    ];
    for (const [name, pass] of checks) {
      if (!pass) failed++;
      console.log(`  ${pass ? "OK" : "FAIL"}  ${name}`);
    }
  } catch (e) {
    failed++;
    console.log(`  FAIL  kb.html  ${e.message}`);
  }

  console.log(`\n[smoke] ${failed === 0 ? "All checks passed." : `${failed} check(s) failed.`}`);
  process.exit(failed === 0 ? 0 : 1);
}

main();
