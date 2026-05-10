import { createSupabaseServerClient } from "@/lib/supabase/server";
import { NextResponse } from "next/server";

export async function POST() {
  const supabase = await createSupabaseServerClient();
  await supabase.auth.signOut();
  const response = NextResponse.redirect(
    new URL("/kb.html", process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000"),
  );
  response.cookies.delete("portal-dev-session");
  return response;
}
