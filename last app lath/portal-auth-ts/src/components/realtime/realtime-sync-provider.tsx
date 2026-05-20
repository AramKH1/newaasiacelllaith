"use client";

import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useCallback } from "react";

const CHANNEL_NAME = "platform-data-sync";
const DEBOUNCE_MS = 200;

const TABLE_INVALIDATION_MAP: Record<string, string[][]> = {
  articles: [["articles"], ["knowledge"]],
  article_translations: [["articles"], ["knowledge"]],
  announcements: [["announcements"]],
  shops: [["shops"]],
  apps: [["apps"]],
  categories: [["categories"], ["knowledge"]],
  domains: [["domains"], ["knowledge"]],
};

const ALL_MANAGED_KEYS = Object.values(TABLE_INVALIDATION_MAP).flat();

export function RealtimeSyncProvider() {
  const queryClient = useQueryClient();
  const debounceTimers = useRef<Map<string, number>>(new Map());
  const hadErrorRef = useRef(false);

  const invalidateForTable = useCallback(
    (table: string) => {
      const patterns = TABLE_INVALIDATION_MAP[table];
      if (!patterns) return;
      patterns.forEach((key) => {
        queryClient.invalidateQueries({ queryKey: key });
      });
    },
    [queryClient],
  );

  const invalidateAll = useCallback(() => {
    ALL_MANAGED_KEYS.forEach((key) => {
      queryClient.invalidateQueries({ queryKey: key });
    });
  }, [queryClient]);

  useEffect(() => {
    const supabase = createSupabaseBrowserClient();
    const channel = supabase.channel(CHANNEL_NAME);

    Object.keys(TABLE_INVALIDATION_MAP).forEach((table) => {
      channel.on(
        "postgres_changes",
        { event: "*", schema: "public", table },
        () => {
          const existing = debounceTimers.current.get(table);
          if (existing != null) window.clearTimeout(existing);
          debounceTimers.current.set(
            table,
            window.setTimeout(() => {
              debounceTimers.current.delete(table);
              invalidateForTable(table);
            }, DEBOUNCE_MS) as unknown as number,
          );
        },
      );
    });

    channel.subscribe((status) => {
      if (status === "SUBSCRIBED" && hadErrorRef.current) {
        hadErrorRef.current = false;
        invalidateAll();
      }
      if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") {
        hadErrorRef.current = true;
      }
    });

    return () => {
      debounceTimers.current.forEach((t) => window.clearTimeout(t));
      debounceTimers.current.clear();
      supabase.removeChannel(channel);
    };
  }, [invalidateForTable, invalidateAll]);

  return null;
}
