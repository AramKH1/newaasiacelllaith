/**
 * Public Supabase config (URL + anon key) with build-time fallbacks.
 * Ensures createClient never sees empty strings when Vercel root / Edge / .env
 * is misconfigured. Override via NEXT_PUBLIC_* in .env or the dashboard.
 */
export const SUPABASE_URL_DEFAULT = "https://hyshshedpfuyblfteynz.supabase.co";

export const SUPABASE_ANON_KEY_DEFAULT =
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imh5c2hzaGVkcGZ1eWJsZnRleW56Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3Nzc4MjUyMzIsImV4cCI6MjA5MzQwMTIzMn0.T4iA_7mUdAK-3EPPY9-96OJ5figrkrsl-BHDyBCyZsw";

export function getSupabasePublicEnv(): { url: string; anon: string } {
  const url = (process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() || SUPABASE_URL_DEFAULT) as string;
  const anon = (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim() || SUPABASE_ANON_KEY_DEFAULT) as string;
  return { url, anon };
}
