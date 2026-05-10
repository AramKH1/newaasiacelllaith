import { createSupabaseServerClient } from "@/lib/supabase/server";
import { UserProfile } from "@/types/auth";

function isActiveNow(startsAt: string | null, endsAt: string | null, isActive: boolean) {
  if (!isActive) return false;
  const now = Date.now();
  const s = startsAt ? new Date(startsAt).getTime() : null;
  const e = endsAt ? new Date(endsAt).getTime() : null;
  if (s && now < s) return false;
  if (e && now > e) return false;
  return true;
}

export async function AnnouncementsTicker({ profile }: { profile: UserProfile }) {
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase
    .from("announcements")
    .select("id,title,is_active,starts_at,ends_at,target_roles,display_on")
    .order("updated_at", { ascending: false })
    .limit(12);

  const items = (data ?? []).filter((a: any) => {
    const roles: string[] = a.target_roles || [];
    const roleMatch = !roles.length || roles.includes(profile.role);
    const displayMatch = a.display_on === "ticker" || a.display_on === "both" || !a.display_on;
    return roleMatch && displayMatch && isActiveNow(a.starts_at, a.ends_at, a.is_active);
  });

  if (!items.length) return null;
  return (
    <div className="card" style={{ marginBottom: 12, padding: 10 }}>
      <strong style={{ marginRight: 8 }}>Ticker:</strong>
      <span className="muted">{items.map((i: any) => i.title).join(" | ")}</span>
    </div>
  );
}

