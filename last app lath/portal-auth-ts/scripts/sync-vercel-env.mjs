#!/usr/bin/env node
/**
 * Push selected keys from .env.local to the linked Vercel project.
 *
 * From portal-auth-ts/:
 *   node scripts/sync-vercel-env.mjs
 *   node scripts/sync-vercel-env.mjs --site-url https://portal-auth-ts.vercel.app
 *   node scripts/sync-vercel-env.mjs --include-preview   # needs Git linked + branch (see script)
 *
 * Requires: `vercel login` and `vercel link` (creates .vercel/).
 * Default targets: production + development only. Preview often needs a linked Git repo;
 * without it, `vercel env add … preview` fails — use the dashboard for Preview or connect Git.
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, "..");
const ENV_FILE = path.join(ROOT, ".env.local");

const KEYS = [
  "NEXT_PUBLIC_SUPABASE_URL",
  "NEXT_PUBLIC_SUPABASE_ANON_KEY",
  "NEXT_PUBLIC_SITE_URL",
  "SUPABASE_SERVICE_ROLE_KEY",
];

const DEFAULT_ENV_TARGETS = ["production", "development"];

function parseDotEnv(content) {
  const out = {};
  for (const raw of content.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq < 1) continue;
    const key = line.slice(0, eq).trim();
    let val = line.slice(eq + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    out[key] = val;
  }
  return out;
}

function vercelEnvAdd(key, target, value, useSensitive, previewGitBranch) {
  // Vercel does not allow --sensitive for the Development target; it would hang or error.
  const sensitive =
    target === "development" ? false : useSensitive;
  const args = [
    "vercel",
    "env",
    "add",
    key,
    target,
  ];
  if (target === "preview" && previewGitBranch) {
    args.push(previewGitBranch);
  }
  args.push(
    "--value",
    value,
    "--yes",
    "--non-interactive",
    "--force",
    sensitive ? "--sensitive" : "--no-sensitive",
  );
  const r = spawnSync("npx", args, {
    cwd: ROOT,
    // Do not inherit stdin: on Windows the CLI can otherwise wait for input between runs.
    stdio: ["ignore", "inherit", "inherit"],
    env: process.env,
    shell: process.platform === "win32",
  });
  if (r.status !== 0) process.exit(r.status ?? 1);
}

function resolvePreviewGitBranch() {
  const fromEnv = process.env.VERCEL_PREVIEW_GIT_BRANCH?.trim();
  if (fromEnv) return fromEnv;
  try {
    const r = spawnSync(
      "git",
      ["rev-parse", "--abbrev-ref", "HEAD"],
      {
        cwd: ROOT,
        encoding: "utf8",
        shell: process.platform === "win32",
      },
    );
    if (r.status === 0 && r.stdout) return String(r.stdout).trim();
  } catch {
    /* ignore */
  }
  return "";
}

function main() {
  const args = process.argv.slice(2);
  let siteUrlOverride = "";
  const suIdx = args.indexOf("--site-url");
  if (suIdx !== -1 && args[suIdx + 1]) siteUrlOverride = args[suIdx + 1].trim();
  const includePreview = args.includes("--include-preview");
  let previewGitBranch = "";
  if (includePreview) {
    previewGitBranch = resolvePreviewGitBranch();
    if (!previewGitBranch) {
      console.error(
        "Preview requested but no Git branch: set VERCEL_PREVIEW_GIT_BRANCH or run from a git repo.",
      );
      process.exit(1);
    }
  }
  const envTargets = includePreview
    ? [...DEFAULT_ENV_TARGETS, "preview"]
    : [...DEFAULT_ENV_TARGETS];

  if (!fs.existsSync(ENV_FILE)) {
    console.error("Missing .env.local — copy .env.example and fill values first.");
    process.exit(1);
  }

  const vars = parseDotEnv(fs.readFileSync(ENV_FILE, "utf8"));
  const missing = KEYS.filter((k) => !vars[k] || String(vars[k]).trim() === "");
  if (missing.length) {
    console.error("Missing keys in .env.local:", missing.join(", "));
    process.exit(1);
  }

  for (const target of envTargets) {
    for (const key of KEYS) {
      let value = vars[key];
      if (key === "NEXT_PUBLIC_SITE_URL" && siteUrlOverride) {
        value = siteUrlOverride;
      }
      const sensitive =
        key.includes("SERVICE_ROLE") ||
        key.includes("SECRET") ||
        key.includes("PRIVATE");
      console.log(`→ ${key} (${target})`);
      vercelEnvAdd(
        key,
        target,
        value,
        sensitive,
        target === "preview" ? previewGitBranch : "",
      );
    }
  }

  console.log("\nDone. Redeploy with: npx vercel deploy --prod --yes");
}

main();
