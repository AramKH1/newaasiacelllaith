import { createBrowserClient } from "@supabase/ssr";
import { getSupabasePublicEnv } from "@/lib/supabase/public-config";

export function createSupabaseBrowserClient() {
  const { url, anon } = getSupabasePublicEnv();
  return createBrowserClient(url, anon);
}
