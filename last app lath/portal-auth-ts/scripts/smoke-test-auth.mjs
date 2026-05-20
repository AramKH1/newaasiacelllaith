/**
 * Authenticated smoke test — credentials via env only (never commit):
 *   SMOKE_EMAIL=... SMOKE_PASSWORD=... node scripts/smoke-test-auth.mjs
 */
import { createClient } from "@supabase/supabase-js";

const CLOUD_DEFAULT = "https://portal-auth-ts.vercel.app";
const base = (process.argv[2] || process.env.SMOKE_BASE_URL || CLOUD_DEFAULT).replace(/\/$/, "");
const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || "https://hyshshedpfuyblfteynz.supabase.co";
const supabaseAnon =
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imh5c2hzaGVkcGZ1eWJsZnRleW56Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3Nzc4MjUyMzIsImV4cCI6MjA5MzQwMTIzMn0.T4iA_7mUdAK-3EPPY9-96OJ5figrkrsl-BHDyBCyZsw";
const email = process.env.SMOKE_EMAIL?.trim();
const password = process.env.SMOKE_PASSWORD;

if (!email || !password) {
  console.error("[smoke-auth] Set SMOKE_EMAIL and SMOKE_PASSWORD environment variables.");
  process.exit(1);
}

/** @type {Map<string, string>} */
const jar = new Map();
/** @type {string | null} */
let bearerToken = null;

function absorbCookies(res) {
  const list = typeof res.headers.getSetCookie === "function" ? res.headers.getSetCookie() : [];
  if (list.length === 0) {
    const single = res.headers.get("set-cookie");
    if (single) list.push(single);
  }
  for (const raw of list) {
    const part = raw.split(";")[0];
    const eq = part.indexOf("=");
    if (eq > 0) {
      const name = part.slice(0, eq).trim();
      let value = part.slice(eq + 1).trim();
      try {
        value = decodeURIComponent(value);
      } catch {
        /** keep */
      }
      jar.set(name, value);
    }
  }
}

function cookieHeader() {
  return [...jar.entries()].map(([k, v]) => `${k}=${v}`).join("; ");
}

async function request(method, path, { json, expectStatuses } = {}) {
  const headers = { Cookie: cookieHeader() };
  if (bearerToken) headers.Authorization = `Bearer ${bearerToken}`;
  let body;
  if (json !== undefined) {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(json);
  }
  const res = await fetch(`${base}${path}`, {
    method,
    headers,
    body,
    redirect: "manual",
  });
  absorbCookies(res);
  const text = await res.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }
  const ok = expectStatuses ? expectStatuses.includes(res.status) : res.ok;
  return { ok, status: res.status, data, location: res.headers.get("location") };
}

const apiChecks = [
  { method: "GET", path: "/api/auth/authorization", expect: [200, 503] },
  { method: "GET", path: "/api/auth/rbac-heartbeat", expect: [200] },
  { method: "GET", path: "/api/kb/search?q=test&pageSize=5", expect: [200, 503] },
  { method: "GET", path: "/api/kb/articles?pageSize=5", expect: [200, 403, 503] },
  { method: "GET", path: "/api/announcements?limit=5", expect: [200, 403, 503] },
  { method: "GET", path: "/api/notifications", expect: [200, 403, 503] },
  { method: "GET", path: "/api/admin/users", expect: [200, 403, 503] },
  { method: "GET", path: "/api/shop-manager/shop", expect: [200, 403, 503] },
];

async function main() {
  console.log(`[smoke-auth] Base: ${base}`);
  console.log(`[smoke-auth] User: ${email}\n`);

  let failed = 0;

  const loginRes = await fetch(`${base}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ email, password }),
    redirect: "manual",
  });
  absorbCookies(loginRes);

  const loginOk = loginRes.status === 303 && jar.size > 0 && /\/admin|\/dashboard|\/shop-manager/.test(loginRes.headers.get("location") || "");
  if (!loginOk) failed++;
  console.log(
    `${loginOk ? "OK" : "FAIL"}  Login POST /auth/login → ${loginRes.status} (cookies: ${jar.size})`,
  );
  if (loginRes.headers.get("location")) {
    console.log(`       redirect: ${loginRes.headers.get("location")}`);
  }
  if (!loginOk) {
    console.error("\n[smoke-auth] Login failed — check email/password or profile.role in Supabase.");
    process.exit(1);
  }

  const sb = createClient(supabaseUrl, supabaseAnon);
  const { data: sess, error: sessErr } = await sb.auth.signInWithPassword({ email, password });
  if (sessErr || !sess.session?.access_token) {
    console.error("[smoke-auth] Supabase sign-in failed:", sessErr?.message || "no session");
    process.exit(1);
  }
  bearerToken = sess.session.access_token;

  console.log("\n── Session / profile ──");
  const authz = await request("GET", "/api/auth/authorization", { expectStatuses: [200, 503] });
  if (!authz.ok) failed++;
  const role = authz.data?.profile?.role ?? authz.data?.profile?.app_role ?? "?";
  const perms = authz.data?.effective?.permissions;
  const permCount = Array.isArray(perms) ? perms.length : typeof perms === "object" && perms ? Object.keys(perms).length : 0;
  console.log(
    `${authz.ok ? "OK" : "FAIL"}  GET /api/auth/authorization → ${authz.status}  role=${role}  perms≈${permCount}`,
  );
  if (authz.data?.error) console.log(`       error: ${authz.data.error}`);

  console.log("\n── Authenticated APIs ──");
  for (const { method, path, expect } of apiChecks.slice(1)) {
    const r = await request(method, path, { expectStatuses: expect });
    if (!r.ok) failed++;
    console.log(`${r.ok ? "OK" : "FAIL"}  ${r.status}  ${method} ${path}`);
    if (!r.ok && r.data?.error) console.log(`       ${r.data.error}`);
  }

  console.log("\n── Protected pages ──");
  for (const path of ["/dashboard", "/admin", "/editor", "/kb.html"]) {
    const res = await fetch(`${base}${path}`, {
      headers: { Cookie: cookieHeader() },
      redirect: "manual",
    });
    absorbCookies(res);
    const ok = res.status === 200;
    if (!ok && path !== "/kb.html") failed++;
    console.log(`${ok ? "OK" : "FAIL"}  ${res.status}  GET ${path}`);
  }

  console.log(`\n[smoke-auth] ${failed === 0 ? "Authenticated checks passed." : `${failed} check(s) failed.`}`);
  process.exit(failed === 0 ? 0 : 1);
}

main().catch((e) => {
  console.error("[smoke-auth] Fatal:", e.message);
  process.exit(1);
});
