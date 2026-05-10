import { redirect } from "next/navigation";

/** App shell login UI removed — use the KB portal at `/kb.html` (same Supabase account). */
export default async function LoginPage() {
  redirect("/kb.html");
}
