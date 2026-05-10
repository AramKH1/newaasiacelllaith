import fs from "node:fs";
import path from "node:path";

const appRoot = process.cwd();
const repoRoot = path.resolve(appRoot, "..", "..");
const canonicalKb = path.resolve(appRoot, "public", "kb.html");
const thisScript = path.resolve(appRoot, "scripts", "enforce-canonical-kb.mjs");

const IGNORE_DIRS = new Set([
  ".git",
  ".next",
  "node_modules",
  ".vercel",
  ".cursor",
  "agent-transcripts",
  "terminals",
]);

const FORBIDDEN_PATTERNS = [
  { name: "currentRole = 'agent'", re: /currentRole\s*=\s*['"]agent['"]/ },
  { name: "window.currentRole = 'agent'", re: /window\.currentRole\s*=\s*['"]agent['"]/ },
  { name: "localStorage role key", re: /laith_portal_role/ },
  { name: "legacy access profile key", re: /laith_access_profile_v1/ },
  { name: "legacy ACCESS_KEY", re: /\bACCESS_KEY\b/ },
  {
    name: "role fallback to agent",
    re: /normalize[A-Za-z]*Role[\s\S]{0,160}['"]agent['"]/,
  },
];

function walk(dir, acc) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (IGNORE_DIRS.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walk(full, acc);
    } else if (entry.isFile()) {
      acc.push(full);
    }
  }
}

function rel(file) {
  return path.relative(repoRoot, file).replaceAll("\\", "/");
}

function isTextCandidate(file) {
  return /\.(html|js|mjs|cjs|ts|tsx|json|md|txt|yml|yaml)$/i.test(file);
}

const files = [];
walk(repoRoot, files);

const htmlFiles = files.filter((f) => /\.html$/i.test(f));
const nonCanonicalHtml = htmlFiles.filter((f) => path.resolve(f) !== canonicalKb);
const snapshotHtml = nonCanonicalHtml.filter((f) => {
  const p = rel(f);
  return (
    p.startsWith("last app lath/") ||
    p.startsWith("github-upload-") ||
    /old/i.test(path.basename(p))
  );
});

const violations = [];

for (const file of files) {
  if (path.resolve(file) === thisScript) continue;
  if (!isTextCandidate(file)) continue;
  const raw = fs.readFileSync(file, "utf8");
  const isCanonical = path.resolve(file) === canonicalKb;
  for (const rule of FORBIDDEN_PATTERNS) {
    if (!rule.re.test(raw)) continue;
    if (isCanonical) continue;
    violations.push(`${rel(file)} :: ${rule.name}`);
  }
}

if (snapshotHtml.length > 0) {
  for (const file of snapshotHtml) {
    violations.push(`${rel(file)} :: legacy snapshot html present`);
  }
}

if (violations.length > 0) {
  console.error("\n[auth-guard] CRITICAL deployment guard failed.");
  console.error("[auth-guard] Production must use ONLY public/kb.html.\n");
  for (const v of violations) {
    console.error(` - ${v}`);
  }
  console.error(
    "\n[auth-guard] Remove/relocate legacy snapshots and forbidden fallback patterns before building."
  );
  process.exit(1);
}

console.log("[auth-guard] OK: canonical kb entrypoint and auth pattern checks passed.");
