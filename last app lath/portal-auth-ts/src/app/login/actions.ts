"use server";

import { createSupabaseServerClient } from "@/lib/supabase/server";
import { roleHome } from "@/lib/auth/role-routing";
import { redirect } from "next/navigation";

export async function loginAction(formData: FormData) {
  const email = String(formData.get("email") || "").trim();
  const password = String(formData.get("password") || "");

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) redirect("/kb.html");

  const user = data.user;
  if (!user) redirect("/kb.html");

  const { data: profile } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .single();

  if (!profile) redirect("/kb.html");
  redirect(roleHome(profile.role));
}
