/**
 * Builds two export folders at repo root:
 *   release/portal-source/  — full TypeScript source (development / GitHub / Vercel)
 *   release/portal-deploy/  — pre-built standalone server (Render / fast deploy)
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const appRoot = path.resolve(__dirname, "..");
const repoRoot = path.resolve(appRoot, "..", "..");
const releaseRoot = path.join(repoRoot, "release");

const SOURCE_OUT = path.join(releaseRoot, "portal-source");
const DEPLOY_OUT = path.join(releaseRoot, "portal-deploy");

const SKIP_DIRS = new Set([
  "node_modules",
  ".next",
  ".vercel",
  ".git",
  "release",
  "agent-transcripts",
  "terminals",
]);

const SKIP_FILES = new Set([
  ".env",
  ".env.local",
  "cookie.txt",
  "cookie2.txt",
  "tsconfig.tsbuildinfo",
]);

const SKIP_ROOT_SQL = /^supabase-.*\.sql$/i;

function rmDir(dir) {
  if (fs.existsSync(dir)) fs.rmSync(dir, { recursive: true, force: true });
}

function copyTree(src, dest, { filter } = {}) {
  const st = fs.statSync(src);
  if (st.isDirectory()) {
    if (SKIP_DIRS.has(path.basename(src))) return;
    fs.mkdirSync(dest, { recursive: true });
    for (const name of fs.readdirSync(src)) {
      const s = path.join(src, name);
      const d = path.join(dest, name);
      if (filter && !filter(s, d)) continue;
      copyTree(s, d, { filter });
    }
    return;
  }
  const base = path.basename(src);
  if (SKIP_FILES.has(base)) return;
  if (SKIP_ROOT_SQL.test(base) && path.dirname(src) === appRoot) return;
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.copyFileSync(src, dest);
}

function writeDeployRenderYaml() {
  const yaml = `# Pre-built standalone — upload release/portal-deploy to Render (root = this folder)
# Dashboard → Environment: SUPABASE_SERVICE_ROLE_KEY (secret), optional PORTAL_HTML_ORIGIN

services:
  - type: web
    name: portal-auth-ts
    runtime: node
    region: frankfurt
    plan: free
    buildCommand: echo "Pre-built bundle — no compile step"
    startCommand: node server.js
    healthCheckPath: /
    envVars:
      - key: NODE_VERSION
        value: "20.18.0"
      - key: HOSTNAME
        value: "0.0.0.0"
      - key: NEXT_PUBLIC_SUPABASE_URL
        value: https://hyshshedpfuyblfteynz.supabase.co
      - key: NEXT_PUBLIC_SUPABASE_ANON_KEY
        value: eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imh5c2hzaGVkcGZ1eWJsZnRleW56Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3Nzc4MjUyMzIsImV4cCI6MjA5MzQwMTIzMn0.T4iA_7mUdAK-3EPPY9-96OJ5figrkrsl-BHDyBCyZsw
      - key: SUPABASE_SERVICE_ROLE_KEY
        sync: false
`;
  fs.writeFileSync(path.join(DEPLOY_OUT, "render.yaml"), yaml, "utf8");
}

function writeSourceRenderYaml() {
  const yaml = `services:
  - type: web
    name: portal-auth-ts
    runtime: node
    region: frankfurt
    plan: free
    buildCommand: npm ci && NEXT_PUBLIC_SITE_URL="$RENDER_EXTERNAL_URL" npm run build
    startCommand: npm run start
    healthCheckPath: /
    envVars:
      - key: NODE_VERSION
        value: "20.18.0"
      - key: NEXT_PUBLIC_SUPABASE_URL
        value: https://hyshshedpfuyblfteynz.supabase.co
      - key: NEXT_PUBLIC_SUPABASE_ANON_KEY
        value: eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imh5c2hzaGVkcGZ1eWJsZnRleW56Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3Nzc4MjUyMzIsImV4cCI6MjA5MzQwMTIzMn0.T4iA_7mUdAK-3EPPY9-96OJ5figrkrsl-BHDyBCyZsw
      - key: SUPABASE_SERVICE_ROLE_KEY
        sync: false
`;
  fs.writeFileSync(path.join(SOURCE_OUT, "render.yaml"), yaml, "utf8");
}

function assembleStandalone() {
  const standaloneDir = path.join(appRoot, ".next", "standalone");
  if (!fs.existsSync(standaloneDir)) {
    throw new Error("Missing .next/standalone — run npm run build first");
  }
  rmDir(DEPLOY_OUT);
  copyTree(standaloneDir, DEPLOY_OUT);
  const publicSrc = path.join(appRoot, "public");
  const publicDest = path.join(DEPLOY_OUT, "public");
  if (fs.existsSync(publicSrc)) copyTree(publicSrc, publicDest);
  const staticSrc = path.join(appRoot, ".next", "static");
  const staticDest = path.join(DEPLOY_OUT, ".next", "static");
  if (fs.existsSync(staticSrc)) copyTree(staticSrc, staticDest);
  fs.copyFileSync(
    path.join(appRoot, ".env.example"),
    path.join(DEPLOY_OUT, ".env.example")
  );
  writeDeployRenderYaml();
  const readme = `بوابة portal-auth-ts — حزمة جاهزة للنشر (Pre-built)
================================================

هذه الحزمة مبنية مسبقاً (Next.js standalone). لا تحتاج npm run build على السيرفر.

تشغيل محلي:
  1. انسخ .env.example إلى .env واملأ SUPABASE_SERVICE_ROLE_KEY
  2. npm install --omit=dev   (اختياري — node_modules مضمنة في الحزمة)
  3. set PORT=3000 && node server.js
  4. افتح http://localhost:3000/kb.html

Render:
  - ارفع محتويات هذا المجلد كـ Root Directory للخدمة
  - استخدم render.yaml المرفق (startCommand: node server.js)
  - أضف SUPABASE_SERVICE_ROLE_KEY في Environment

Vercel:
  - يُفضّل استخدام release/portal-source (يبني على منصة Vercel)
`;
  fs.writeFileSync(path.join(DEPLOY_OUT, "README-DEPLOY.txt"), readme, "utf8");
}

function buildSourcePackage() {
  rmDir(SOURCE_OUT);
  fs.mkdirSync(SOURCE_OUT, { recursive: true });
  const includeTop = [
    "src",
    "public",
    "scripts",
    "supabase",
    "package.json",
    "package-lock.json",
    "tsconfig.json",
    "next.config.ts",
    "next-env.d.ts",
    "vercel.json",
    ".env.example",
    ".gitignore",
  ];
  for (const name of includeTop) {
    const s = path.join(appRoot, name);
    if (!fs.existsSync(s)) continue;
    copyTree(s, path.join(SOURCE_OUT, name));
  }
  writeSourceRenderYaml();
  const readme = `بوابة portal-auth-ts — سورس كود للتطوير
=====================================

تطوير محلي:
  npm ci
  cp .env.example .env   (Windows: copy .env.example .env)
  npm run dev
  → http://localhost:3000/kb.html

نشر Vercel / GitHub:
  ارفع هذا المجلد كجذر المستودع (أو root directory = .)

نشر Render (يبني على السيرفر):
  استخدم render.yaml — buildCommand: npm ci && npm run build

قاعدة البيانات:
  نفّذ ملفات supabase/sql/ حسب APPLY-ORDER.txt
  ثم supabase/sql-patches/ عند الحاجة
`;
  fs.writeFileSync(path.join(SOURCE_OUT, "README-SOURCE.txt"), readme, "utf8");
}

function zipFolder(folderPath, zipPath) {
  if (process.platform === "win32") {
    const r = spawnSync(
      "powershell",
      [
        "-NoProfile",
        "-Command",
        `Compress-Archive -Path '${folderPath.replace(/'/g, "''")}\\*' -DestinationPath '${zipPath.replace(/'/g, "''")}' -Force`,
      ],
      { stdio: "inherit" }
    );
    if (r.status !== 0) throw new Error(`zip failed: ${zipPath}`);
    return;
  }
  spawnSync("zip", ["-r", zipPath, "."], { cwd: folderPath, stdio: "inherit" });
}

console.log("[release] Building production bundle…");
const build = spawnSync("npm", ["run", "build"], {
  cwd: appRoot,
  stdio: "inherit",
  shell: true,
});
if (build.status !== 0) process.exit(build.status ?? 1);

console.log("[release] Packaging source…");
buildSourcePackage();

console.log("[release] Packaging deploy (standalone)…");
assembleStandalone();

fs.mkdirSync(releaseRoot, { recursive: true });
const sourceZip = path.join(releaseRoot, "portal-source.zip");
const deployZip = path.join(releaseRoot, "portal-deploy.zip");
console.log("[release] Creating ZIP archives…");
zipFolder(SOURCE_OUT, sourceZip);
zipFolder(DEPLOY_OUT, deployZip);

console.log("\n[release] Done:");
console.log("  Source folder:", SOURCE_OUT);
console.log("  Deploy folder:", DEPLOY_OUT);
console.log("  Source ZIP:   ", sourceZip);
console.log("  Deploy ZIP:   ", deployZip);
