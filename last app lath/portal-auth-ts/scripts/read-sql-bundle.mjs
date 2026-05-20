import fs from "node:fs";
import path from "node:path";

const sqlDir = path.resolve(process.cwd(), "supabase", "sql");
const order = fs.readFileSync(path.join(sqlDir, "APPLY-ORDER.txt"), "utf8");
const files = [...order.matchAll(/^\d+\.\s+(supabase-[^\s]+\.sql)/gm)].map((m) => m[1]);

for (const name of files) {
  const p = path.join(sqlDir, name);
  if (!fs.existsSync(p)) {
    console.error("MISSING", name);
    continue;
  }
  const sql = fs.readFileSync(p, "utf8");
  console.log(JSON.stringify({ name, migration: name.replace(/^supabase-/, "").replace(/\.sql$/, "").replace(/-/g, "_"), bytes: sql.length, sql }));
}
