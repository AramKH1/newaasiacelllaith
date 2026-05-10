"use client";

import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { useEffect, useMemo, useState } from "react";

type DecisionTreeRow = {
  id: number;
  slug: string;
  title: string;
  is_active: boolean;
  updated_at: string;
};

function sortByUpdatedAt(rows: DecisionTreeRow[]) {
  return [...rows].sort((a, b) => {
    const aMs = new Date(a.updated_at).getTime();
    const bMs = new Date(b.updated_at).getTime();
    return bMs - aMs;
  });
}

export function DecisionTreeLiveList({ initialRows }: { initialRows: DecisionTreeRow[] }) {
  const [rows, setRows] = useState<DecisionTreeRow[]>(sortByUpdatedAt(initialRows));

  useEffect(() => {
    const supabase = createSupabaseBrowserClient();

    const refresh = async () => {
      const { data } = await supabase
        .from("decision_trees")
        .select("id,slug,title,is_active,updated_at")
        .eq("is_active", true)
        .order("updated_at", { ascending: false })
        .limit(50);

      setRows(sortByUpdatedAt((data as DecisionTreeRow[] | null) ?? []));
    };

    const channel = supabase
      .channel("decision_trees_live")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "decision_trees" },
        () => {
          void refresh();
        },
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, []);

  const content = useMemo(() => {
    if (!rows.length) {
      return <div className="card muted">No decision trees found.</div>;
    }

    return rows.map((tree) => (
      <div key={tree.id} className="card">
        <strong>{tree.title}</strong>
        <p className="muted">{tree.slug}</p>
      </div>
    ));
  }, [rows]);

  return <div style={{ display: "grid", gap: 10 }}>{content}</div>;
}

