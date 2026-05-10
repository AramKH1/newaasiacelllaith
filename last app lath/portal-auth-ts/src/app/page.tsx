import { getUserProfile } from "@/lib/auth/get-user-profile";
import { roleHome } from "@/lib/auth/role-routing";
import { redirect } from "next/navigation";

export default async function HomePage() {
  const profile = await getUserProfile();
  if (!profile) redirect("/kb.html");
  redirect(roleHome(profile.role));
}
