import { createClient } from "@supabase/supabase-js";
import { getBearerFromRequest } from "@/lib/auth/resolve-api-auth";
import { getSupabasePublicEnv } from "./public-config";
import { createSupabaseServerClient } from "./server";

/**
 * Supabase client running as the end-user (`auth.uid()`), either from Bearer (static portal) or cookies (Next).
 */
export async function createRequestScopedSupabase(request?: Request) {
  const bearer = getBearerFromRequest(request);
  const { url, anon } = getSupabasePublicEnv();
  if (bearer && url && anon) {
    return createClient(url, anon, {
      global: { headers: { Authorization: `Bearer ${bearer}` } },
    });
  }
  return createSupabaseServerClient();
}
