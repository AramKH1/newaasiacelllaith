# Technical Design: Realtime Shared Platform

## Overview

Add a thin realtime subscription layer (`RealtimeSyncProvider`) that listens to Supabase Postgres Changes on six shared tables and invalidates the corresponding `@tanstack/react-query` caches. This triggers automatic background refetches for any active query observers, keeping every connected user's UI fresh without rewriting existing server components, data-fetching logic, or role-based access controls.

The approach is surgical: one new client component, one layout insertion point, one SQL migration. No existing component is rewritten; the provider simply sits alongside `AuthRealtimeSync` and handles a different concern (data freshness vs. RBAC propagation).

## Architecture

### Component Hierarchy (Protected Layout)

```
ProtectedLayout (server component)
└── QueryProvider
    ├── AuthRealtimeSync          ← existing (RBAC channels)
    ├── RealtimeSyncProvider      ← NEW (data change channels)
    └── AppShell
        └── {children}            ← all protected pages
```

`RealtimeSyncProvider` is a sibling of `AuthRealtimeSync`, both rendered inside `QueryProvider` so they can access `useQueryClient()`. It renders no visible UI — it returns `null` (or `children` if wrapped, but here it's a self-closing sibling).

### Data Flow

```
┌─────────────────────────────────────────────────────────────────────┐
│  Any User (Browser A)                                               │
│  performs mutation (create/update/delete article, announcement, etc) │
└──────────────────────────────────┬──────────────────────────────────┘
                                   │
                                   ▼
┌──────────────────────────────────────────────────────────────────────┐
│  Supabase Postgres                                                   │
│  Row change committed → WAL → supabase_realtime publication          │
└──────────────────────────────────┬───────────────────────────────────┘
                                   │
                                   ▼
┌──────────────────────────────────────────────────────────────────────┐
│  Supabase Realtime Server                                            │
│  Detects change on published table → broadcasts postgres_changes     │
│  event to all subscribed clients on matching channel                 │
└──────────────────────────────────┬───────────────────────────────────┘
                                   │  (WebSocket push)
                                   ▼
┌──────────────────────────────────────────────────────────────────────┐
│  RealtimeSyncProvider (Browser B, C, D…)                             │
│  1. Receives postgres_changes event                                  │
│  2. Identifies affected table from event.table                       │
│  3. Debounces (200ms window per table)                               │
│  4. Calls queryClient.invalidateQueries({ queryKey: [...patterns] }) │
└──────────────────────────────────┬───────────────────────────────────┘
                                   │
                                   ▼
┌──────────────────────────────────────────────────────────────────────┐
│  @tanstack/react-query                                               │
│  Marks matching queries as stale → active observers trigger refetch  │
└──────────────────────────────────┬───────────────────────────────────┘
                                   │
                                   ▼
┌──────────────────────────────────────────────────────────────────────┐
│  UI Components (Knowledge Base, Dashboard, Announcements, etc.)      │
│  Re-render with fresh server data — no page reload required          │
└──────────────────────────────────────────────────────────────────────┘
```

## New Components

### RealtimeSyncProvider

| Attribute | Value |
|-----------|-------|
| Path | `src/components/realtime/realtime-sync-provider.tsx` |
| Directive | `"use client"` |
| Props | None (self-contained) |
| Hooks used | `useQueryClient` from `@tanstack/react-query`, `useEffect`, `useRef`, `useCallback` |
| Supabase client | `createSupabaseBrowserClient()` from `@/lib/supabase/client` |
| Channel name | `"platform-data-sync"` (avoids collision with RBAC channels `rbac:user:{id}` / `rbac:staff`) |
| Renders | `null` — no visible DOM output |

#### Behavior

1. **Mount**: Creates a single Supabase Realtime channel (`platform-data-sync`) and subscribes to `postgres_changes` for all six tables with `event: "*"` (INSERT, UPDATE, DELETE) and `schema: "public"`.
2. **Event received**: Looks up the `event.table` in the invalidation map, schedules a debounced `invalidateQueries` call (200ms window per table).
3. **Debounce flush**: Calls `queryClient.invalidateQueries()` for each query key pattern mapped to the affected table.
4. **Reconnect**: On channel status `SUBSCRIBED` after a prior error/timeout, invalidates ALL managed keys to guarantee freshness.
5. **Unmount**: Calls `supabase.removeChannel(channel)` to clean up the subscription.

#### Pseudocode

```typescript
"use client";

import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useCallback } from "react";

const CHANNEL_NAME = "platform-data-sync";
const DEBOUNCE_MS = 200;

const TABLE_INVALIDATION_MAP: Record<string, string[][]> = {
  articles:      [["articles"], ["knowledge"]],
  announcements: [["announcements"]],
  shops:         [["shops"]],
  apps:          [["apps"]],
  categories:    [["categories"], ["knowledge"]],
  domains:       [["domains"], ["knowledge"]],
};

const ALL_MANAGED_KEYS = Object.values(TABLE_INVALIDATION_MAP).flat();

export function RealtimeSyncProvider() {
  const queryClient = useQueryClient();
  const debounceTimers = useRef<Map<string, number>>(new Map());
  const hadErrorRef = useRef(false);

  const invalidateForTable = useCallback((table: string) => {
    const patterns = TABLE_INVALIDATION_MAP[table];
    if (!patterns) return;
    patterns.forEach((key) => {
      queryClient.invalidateQueries({ queryKey: key });
    });
  }, [queryClient]);

  const invalidateAll = useCallback(() => {
    ALL_MANAGED_KEYS.forEach((key) => {
      queryClient.invalidateQueries({ queryKey: key });
    });
  }, [queryClient]);

  useEffect(() => {
    const supabase = createSupabaseBrowserClient();
    const channel = supabase.channel(CHANNEL_NAME);

    // Subscribe to all six tables
    Object.keys(TABLE_INVALIDATION_MAP).forEach((table) => {
      channel.on(
        "postgres_changes",
        { event: "*", schema: "public", table },
        () => {
          // Debounce per table
          const existing = debounceTimers.current.get(table);
          if (existing != null) window.clearTimeout(existing);
          debounceTimers.current.set(
            table,
            window.setTimeout(() => {
              debounceTimers.current.delete(table);
              invalidateForTable(table);
            }, DEBOUNCE_MS) as unknown as number
          );
        }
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
```

## Modified Files

### `src/app/(protected)/layout.tsx`

**Change**: Add `RealtimeSyncProvider` as a sibling to `AuthRealtimeSync` inside `QueryProvider`.

```diff
 import { AuthRealtimeSync } from "@/components/auth/auth-realtime-sync";
+import { RealtimeSyncProvider } from "@/components/realtime/realtime-sync-provider";
 import { AppShell } from "@/components/layout/app-shell";
 import { requireAuth } from "@/lib/auth/require-auth";
 import { QueryProvider } from "@/providers/query-provider";
 import { ReactNode } from "react";
 import { isRealtimeStaffRole } from "@/lib/auth/realtime-staff-roles";

 export default async function ProtectedLayout({ children }: { children: ReactNode }) {
   const { profile } = await requireAuth();
   const isStaff = isRealtimeStaffRole(profile.role);

   return (
     <QueryProvider>
       <AuthRealtimeSync userId={profile.id} isStaff={isStaff} />
+      <RealtimeSyncProvider />
       <AppShell profile={profile}>{children}</AppShell>
     </QueryProvider>
   );
 }
```

**Impact**: One import, one JSX element. No props required. No changes to `AuthRealtimeSync`, `AppShell`, or `QueryProvider`.

## Cache Invalidation Map

| Table | Event Types | Invalidated Query Key Patterns | Rationale |
|-------|-------------|-------------------------------|-----------|
| `articles` | INSERT, UPDATE, DELETE | `["articles"]`, `["knowledge"]` | Article lists + KB composite queries |
| `announcements` | INSERT, UPDATE, DELETE | `["announcements"]` | Announcement list/detail queries |
| `shops` | INSERT, UPDATE, DELETE | `["shops"]` | Shop directory + dashboard stats |
| `apps` | INSERT, UPDATE, DELETE | `["apps"]` | App registry + dashboard stats |
| `categories` | INSERT, UPDATE, DELETE | `["categories"]`, `["knowledge"]` | Category filters + KB composite queries |
| `domains` | INSERT, UPDATE, DELETE | `["domains"]`, `["knowledge"]` | Domain filters + KB composite queries |

**Key matching strategy**: `queryClient.invalidateQueries({ queryKey: ["articles"] })` invalidates any query whose key _starts with_ `["articles"]`, e.g. `["articles", "list", { status: "published" }]` or `["articles", "detail", "abc-123"]`. This is react-query's default partial-match behavior.

## SQL Migration

### File: `scripts/enable-realtime-tables.sql`

```sql
-- Enable Supabase Realtime for shared platform tables
-- Idempotent: safe to run multiple times (uses IF NOT EXISTS pattern via DO block)

DO $$
DECLARE
  _tables text[] := ARRAY['articles', 'announcements', 'shops', 'apps', 'categories', 'domains'];
  _t text;
BEGIN
  FOREACH _t IN ARRAY _tables LOOP
    -- Check if table is already in the publication
    IF NOT EXISTS (
      SELECT 1
      FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime'
        AND schemaname = 'public'
        AND tablename = _t
    ) THEN
      EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', _t);
    END IF;
  END LOOP;
END;
$$;
```

**Execution**: Run via Supabase SQL Editor or the existing `scripts/apply-supabase-sql-remote.mjs` utility.

**Idempotency**: The `IF NOT EXISTS` check against `pg_publication_tables` ensures re-running the script is a no-op for already-published tables.

## Debouncing Strategy

- **Window**: 200ms per table (configurable via `DEBOUNCE_MS` constant).
- **Mechanism**: Each incoming event for a table resets that table's debounce timer. When the timer fires, a single `invalidateQueries` call is made for all key patterns mapped to that table.
- **Rationale**: Bulk operations (e.g., importing 50 articles) generate rapid-fire events. Without debouncing, react-query would trigger 50 refetches. With 200ms debounce, the burst collapses into 1–2 invalidation calls.
- **Per-table isolation**: A burst on `articles` does not delay invalidation of an unrelated `announcements` event.

## Error Handling

| Scenario | Behavior |
|----------|----------|
| Channel enters `CHANNEL_ERROR` / `TIMED_OUT` / `CLOSED` | Set `hadErrorRef = true`. Supabase client handles automatic reconnection (built-in exponential backoff, up to 10 retries). |
| Channel reconnects (`SUBSCRIBED` after error) | Invalidate ALL managed query keys to guarantee freshness for any events missed during downtime. |
| `createSupabaseBrowserClient()` throws | Effect catches implicitly (component renders `null`). Protected layout continues rendering. |
| Provider never throws | Returns `null` unconditionally. Children of the layout render regardless of subscription state. |
| Browser tab goes offline | WebSocket disconnects → channel error path above. On reconnect, full invalidation ensures consistency. |

## Coexistence with AuthRealtimeSync

| Concern | AuthRealtimeSync | RealtimeSyncProvider |
|---------|-----------------|---------------------|
| Purpose | RBAC permission propagation | Data freshness for shared tables |
| Channel names | `rbac:user:{userId}`, `rbac:staff` | `platform-data-sync` |
| Event type | Broadcast (custom events) | `postgres_changes` (database events) |
| Invalidation targets | `authQueryKeys.*`, `router.refresh()` | Table-specific data query keys |
| Interaction | None — completely independent | None — completely independent |

No naming collisions. No shared state. Each provider manages its own channel lifecycle.

## Testing Strategy

### Manual Verification

1. Open the portal in two browser tabs (or two different browsers) logged in as different users.
2. In Tab A, create/edit/delete an article.
3. Verify Tab B's Knowledge Base list updates within ~5 seconds without manual refresh.
4. Repeat for announcements, shops, apps, categories, and domains.
5. Verify dashboard stats update when underlying data changes.

### Regression Checks

- Confirm `AuthRealtimeSync` RBAC banner still appears when permission version changes.
- Confirm role changes still propagate correctly (no interference from new channel).
- Confirm no console errors related to duplicate channel names.

### Edge Cases

- Kill network briefly (DevTools offline mode) → restore → verify full invalidation fires on reconnect.
- Rapid-fire 10+ mutations in <1 second → verify only 1–2 refetches occur (debounce working).
- Log out → verify channel is cleaned up (no lingering subscriptions in Supabase dashboard).

### Automated (Future)

- Unit test: mock Supabase channel, emit events, assert `invalidateQueries` called with correct keys.
- Integration test: Playwright multi-tab scenario with real Supabase instance.
