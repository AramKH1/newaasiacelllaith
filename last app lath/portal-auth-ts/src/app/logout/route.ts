import { getSiteUrl } from "@/lib/site-url";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { NextResponse } from "next/server";

export async function POST() {
  const supabase = await createSupabaseServerClient();
  await supabase.auth.signOut();
  const response = NextResponse.redirect(
    new URL("/kb.html", getSiteUrl()),
  );
  response.cookies.delete("portal-dev-session");
  return response;
}
