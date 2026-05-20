import type { NextConfig } from "next";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  SUPABASE_ANON_KEY_DEFAULT,
  SUPABASE_URL_DEFAULT,
} from "./src/lib/supabase/public-config";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const nextConfig: NextConfig = {
  // Standalone bundle for release/portal-deploy (Render: node server.js)
  output: "standalone",
  // Monorepo: parent folder has another package-lock — pin tracing to this app (Vercel + local)
  outputFileTracingRoot: path.join(__dirname),
  // Ensures NEXT_PUBLIC_* are never empty during webpack/Edge inlining when dashboard/.env is missing.
  env: {
    NEXT_PUBLIC_SUPABASE_URL:
      process.env.NEXT_PUBLIC_SUPABASE_URL || SUPABASE_URL_DEFAULT,
    NEXT_PUBLIC_SUPABASE_ANON_KEY:
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || SUPABASE_ANON_KEY_DEFAULT,
  },
};

export default nextConfig;
