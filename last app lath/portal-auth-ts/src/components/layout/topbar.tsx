import { UserProfile } from "@/types/auth";
import Link from "next/link";
import { createSupabaseServerClient } from "@/lib/supabase/server";

type Props = {
  profile: UserProfile;
};

export async function Topbar({ profile }: Props) {
  const supabase = await createSupabaseServerClient();
  const { count } = await supabase
    .from("notifications")
    .select("id", { head: true, count: "exact" })
    .eq("profile_id", profile.id)
    .eq("is_read", false);

  return (
    <header className="topbar">
      <div>
        <div className="muted">Signed in as</div>
        <strong>{profile.full_name || profile.email}</strong>
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
        <Link href="/notifications" className="roleBadge">
          Notifications {count ? `(${count})` : ""}
        </Link>
        <span className="roleBadge">{profile.role}</span>
        <form action="/logout" method="post">
          <button type="submit">Logout</button>
        </form>
      </div>
    </header>
  );
}
