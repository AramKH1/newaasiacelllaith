import { requireAuth } from "@/lib/auth/require-auth";
import { ALL_BASIC_PORTAL_ROLES } from "@/types/auth";
import { PageHeader } from "@/components/ui/page-header";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { DecisionTreeLiveList } from "./decision-tree-live-list";

type DecisionTreeRow = {
  id: number;
  slug: string;
  title: string;
  is_active: boolean;
  updated_at: string;
};

export default async function DecisionTreeViewPage() {
  await requireAuth(ALL_BASIC_PORTAL_ROLES);
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase
    .from("decision_trees")
    .select("id,slug,title,is_active,updated_at")
    .eq("is_active", true)
    .order("updated_at", { ascending: false })
    .limit(50);

  return (
    <div>
      <PageHeader title="Decision Tree View" subtitle="Browse guided workflows." />
      <DecisionTreeLiveList initialRows={((data ?? []) as DecisionTreeRow[])} />
    </div>
  );
}
