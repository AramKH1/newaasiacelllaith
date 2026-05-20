# Requirements Document

## Introduction

This feature transforms the portal-auth-ts application into a realtime shared platform where all data changes made by any user are instantly visible to all other connected users. The Knowledge Base becomes a shared resource visible to all authenticated users, and all CRUD operations across the platform propagate in real-time via Supabase Realtime Postgres Changes (database webhooks). The implementation uses surgical changes: a thin realtime subscription layer that invalidates existing @tanstack/react-query caches, triggering automatic refetches without rewriting existing server components or data-fetching logic.

## Glossary

- **Realtime_Sync_Provider**: A client-side React component that subscribes to Supabase Realtime channels for database table changes and invalidates the appropriate react-query caches when mutations are detected.
- **Shared_Knowledge_Base**: The articles table and its related data (categories, domains, translations) treated as a globally shared resource visible to all authenticated users regardless of role.
- **Platform_Channel**: A Supabase Realtime channel subscribed to Postgres Changes on shared tables (articles, announcements, shops, apps, categories, domains).
- **Cache_Invalidation**: The process of marking react-query cache entries as stale so that active observers automatically refetch fresh data from the server.
- **Postgres_Changes**: Supabase Realtime feature that streams INSERT, UPDATE, and DELETE events from specified database tables to subscribed clients.
- **Connected_User**: Any authenticated user with an active browser session subscribed to the Platform_Channel.
- **Optimistic_Freshness**: The UX pattern where data appears current because cache invalidation triggers immediate background refetches upon receiving realtime events.

## Requirements

### Requirement 1: Realtime Database Change Subscription

**User Story:** As a connected user, I want to automatically receive notifications of database changes made by other users, so that my view stays current without manual refresh.

#### Acceptance Criteria

1. WHEN the Realtime_Sync_Provider component mounts within an authenticated session, THE Realtime_Sync_Provider SHALL subscribe to Postgres_Changes (INSERT, UPDATE, and DELETE events) on the articles table.
2. WHEN the Realtime_Sync_Provider component mounts within an authenticated session, THE Realtime_Sync_Provider SHALL subscribe to Postgres_Changes (INSERT, UPDATE, and DELETE events) on the announcements table.
3. WHEN the Realtime_Sync_Provider component mounts within an authenticated session, THE Realtime_Sync_Provider SHALL subscribe to Postgres_Changes (INSERT, UPDATE, and DELETE events) on the shops table.
4. WHEN the Realtime_Sync_Provider component mounts within an authenticated session, THE Realtime_Sync_Provider SHALL subscribe to Postgres_Changes (INSERT, UPDATE, and DELETE events) on the apps table.
5. WHEN the Realtime_Sync_Provider component mounts within an authenticated session, THE Realtime_Sync_Provider SHALL subscribe to Postgres_Changes (INSERT, UPDATE, and DELETE events) on the categories table.
6. WHEN the Realtime_Sync_Provider component mounts within an authenticated session, THE Realtime_Sync_Provider SHALL subscribe to Postgres_Changes (INSERT, UPDATE, and DELETE events) on the domains table.
7. WHEN the Realtime_Sync_Provider receives an INSERT, UPDATE, or DELETE event from any subscribed table, THE Realtime_Sync_Provider SHALL invalidate all react-query cache keys prefixed with the affected table name (e.g., ["articles", ...] for the articles table) within 500ms of event receipt.
8. IF the Realtime channel connection enters CHANNEL_ERROR, TIMED_OUT, or CLOSED status, THEN THE Realtime_Sync_Provider SHALL attempt reconnection using the Supabase client's built-in retry mechanism with a maximum of 10 retry attempts.
9. WHEN the Realtime_Sync_Provider component unmounts or the authenticated session ends, THE Realtime_Sync_Provider SHALL remove all active Supabase Realtime channel subscriptions and release associated resources.
10. WHEN the Realtime channel subscription status transitions to SUBSCRIBED, THE Realtime_Sync_Provider SHALL consider the channel healthy and ready to receive events.

### Requirement 2: Shared Knowledge Base Visibility

**User Story:** As any authenticated user, I want to see the same Knowledge Base content as all other users, so that the team operates from a single source of truth.

#### Acceptance Criteria

1. THE Shared_Knowledge_Base SHALL display articles to all Connected_Users from the same shared articles table without per-user filtering of content; roles that hold at least one of the permissions edit_article, review_article, publish_article, or delete_article SHALL see articles in all statuses (draft, in_review, published), while roles lacking all of those permissions SHALL see only articles with status "published".
2. WHEN an editor creates or updates an article, THE Shared_Knowledge_Base SHALL propagate the change via the Supabase Realtime channel so that all Connected_Users whose current view includes the affected article's status receive the updated content within 5 seconds of the database commit under normal network conditions.
3. WHEN an article's status changes (e.g., draft to in_review, in_review to published, or published to draft), THE Shared_Knowledge_Base SHALL add the article to the visible list for all Connected_Users whose role-based permissions include that new status, and remove it from the visible list for all Connected_Users whose role-based permissions do not include the new status.
4. WHEN a category or domain is added, renamed, or deactivated, THE Shared_Knowledge_Base SHALL update the filter options for all Connected_Users within 5 seconds of the database commit via the Supabase Realtime channel; deactivated categories or domains SHALL be removed from filter options and SHALL NOT hide previously displayed articles that belong to them.
5. IF the Supabase Realtime connection is lost for a Connected_User, THEN THE Shared_Knowledge_Base SHALL re-fetch the current article list from the server upon reconnection so that the user's view is consistent with the latest shared state.

### Requirement 3: Cache Invalidation Strategy

**User Story:** As a developer, I want a predictable cache invalidation strategy tied to realtime events, so that the UI stays fresh without unnecessary full-page reloads.

#### Acceptance Criteria

1. WHEN a Postgres_Changes event (INSERT, UPDATE, or DELETE) is received for the articles table, THE Realtime_Sync_Provider SHALL call queryClient.invalidateQueries for all react-query cache keys that include "articles" or "knowledge" in their key path within 500 milliseconds of event receipt.
2. WHEN a Postgres_Changes event (INSERT, UPDATE, or DELETE) is received for the announcements table, THE Realtime_Sync_Provider SHALL call queryClient.invalidateQueries for all react-query cache keys that include "announcements" in their key path within 500 milliseconds of event receipt.
3. WHEN a Postgres_Changes event (INSERT, UPDATE, or DELETE) is received for the shops table, THE Realtime_Sync_Provider SHALL call queryClient.invalidateQueries for all react-query cache keys that include "shops" in their key path within 500 milliseconds of event receipt.
4. WHEN a Postgres_Changes event (INSERT, UPDATE, or DELETE) is received for the apps table, THE Realtime_Sync_Provider SHALL call queryClient.invalidateQueries for all react-query cache keys that include "apps" in their key path within 500 milliseconds of event receipt.
5. WHEN a Postgres_Changes event (INSERT, UPDATE, or DELETE) is received for the categories or domains table, THE Realtime_Sync_Provider SHALL call queryClient.invalidateQueries for all react-query cache keys that include "categories", "domains", or "knowledge" in their key path within 500 milliseconds of event receipt.
6. THE Realtime_Sync_Provider SHALL NOT call router.refresh() in response to Postgres_Changes events for the articles, announcements, shops, apps, categories, or domains tables; Cache_Invalidation alone SHALL drive UI updates for these tables.
7. IF the Supabase Realtime channel enters a CHANNEL_ERROR, TIMED_OUT, or CLOSED state, THEN THE Realtime_Sync_Provider SHALL attempt to resubscribe to the channel within 5 seconds and SHALL invalidate all managed cache keys upon successful reconnection.
8. WHEN multiple Postgres_Changes events for the same table are received within 200 milliseconds, THE Realtime_Sync_Provider SHALL batch them into a single invalidation call per affected key pattern to avoid redundant refetches.

### Requirement 4: Realtime Provider Integration

**User Story:** As a developer, I want the realtime sync to integrate cleanly into the existing protected layout, so that all protected pages benefit from realtime updates with minimal code changes.

#### Acceptance Criteria

1. THE Realtime_Sync_Provider SHALL be rendered as a sibling of the AuthRealtimeSync component within the QueryProvider in the protected layout, mounted exactly once for all protected routes.
2. THE Realtime_Sync_Provider SHALL reuse the existing createSupabaseBrowserClient utility for its Supabase connection.
3. THE Realtime_Sync_Provider SHALL use channel names that do not match the RBAC channel naming patterns (rbac:user:{userId} and rbac:staff), and SHALL NOT subscribe to, publish on, or remove any channels owned by AuthRealtimeSync.
4. WHEN the Realtime_Sync_Provider component unmounts, THE Realtime_Sync_Provider SHALL remove all Postgres_Changes channel subscriptions it created via the Supabase client's removeChannel method, leaving zero active subscriptions from this provider.
5. IF the Realtime_Sync_Provider fails to establish a channel subscription, THEN THE Realtime_Sync_Provider SHALL render its children without blocking and SHALL NOT throw an error that prevents the protected layout from rendering.

### Requirement 5: Knowledge Base Client-Side Data Fetching

**User Story:** As a user browsing the Knowledge Base, I want articles to update in real-time without page refresh, so that I always see the latest content.

#### Acceptance Criteria

1. THE Shared_Knowledge_Base page SHALL fetch article data using react-query hooks (client-side) instead of server-only fetches, enabling automatic refetch on cache invalidation, and SHALL return a maximum of 60 articles per query ordered by most recently updated first.
2. THE Shared_Knowledge_Base page SHALL preserve existing filter functionality (search by title/code/summary, status dropdown, language selector with en/ar/ku options, category filter, and domain filter) and SHALL apply filters as query parameters that trigger a new react-query fetch within 300 milliseconds of filter change.
3. IF the user's role is "agent" or "shop_manager", THEN THE Shared_Knowledge_Base page SHALL restrict the article query to only articles with status "published", regardless of any status filter selection.
4. WHEN the Realtime_Sync_Provider receives a Supabase realtime event on the "articles" or "article_translations" tables (INSERT, UPDATE, or DELETE), THE Shared_Knowledge_Base page SHALL invalidate the react-query article cache and re-render the updated article list without requiring user interaction or page navigation.
5. WHILE the react-query article fetch is in the initial loading state (no cached data available), THE Shared_Knowledge_Base page SHALL display a visible loading indicator. WHEN the fetch completes successfully with zero results, THE Shared_Knowledge_Base page SHALL display a "No articles found" empty state message.
6. IF the client-side article fetch fails due to a network error or server error response, THEN THE Shared_Knowledge_Base page SHALL display an error indication to the user and SHALL retain any previously cached article data visible on screen until a successful refetch occurs.
7. WHEN the browser tab regains focus, THE Shared_Knowledge_Base page SHALL automatically refetch article data if the cached data is older than 30 seconds (the configured staleTime).

### Requirement 6: Dashboard Realtime Updates

**User Story:** As a user viewing the dashboard, I want stats and latest articles to update in real-time, so that the dashboard reflects the current state of the platform.

#### Acceptance Criteria

1. THE Dashboard page SHALL fetch dashboard stats (article count, shop count, system count) and the 4 most-recently-updated articles using @tanstack/react-query hooks on the client side, with a staleTime no greater than 30 seconds.
2. WHEN the Realtime_Sync_Provider receives a Supabase Realtime event indicating a change to articles, shops, or apps data, THE Dashboard page SHALL invalidate the corresponding react-query cache keys, triggering an automatic refetch and re-render within 5 seconds without requiring user interaction.
3. IF a react-query fetch for dashboard stats or latest articles fails, THEN THE Dashboard page SHALL retain the last successfully fetched data on screen and retry the fetch according to the QueryClient default retry policy.
4. THE Dashboard page SHALL preserve the existing layout structure: a PageHeader, a StatGrid displaying article/shop/system counts, a welcome card, and a grid of ArticleCard components.

### Requirement 7: Announcements Realtime Updates

**User Story:** As a user, I want to see new announcements appear in real-time, so that I never miss important communications.

#### Acceptance Criteria

1. WHEN a new announcement is created, an existing announcement is updated, or an announcement is deleted, THE announcements page SHALL reflect the change for all Connected_Users within 5 seconds of the Postgres_Changes event being received by the Realtime_Sync_Provider, without requiring a page refresh.
2. THE announcements page SHALL fetch announcements data using a react-query hook whose query key includes the string "announcements", enabling automatic refetch when the Realtime_Sync_Provider invalidates matching cache keys.
3. THE announcements page SHALL display a loading indicator during the initial data fetch and SHALL display an error message indicating the failure reason IF the announcements fetch request fails.
4. WHEN the react-query cache for announcements is invalidated by the Realtime_Sync_Provider, THE announcements page SHALL refetch and re-render the announcements list without user interaction while preserving the user's current scroll position.

### Requirement 8: Supabase Realtime Configuration

**User Story:** As a platform operator, I want Supabase Realtime to be properly configured for the required tables, so that Postgres Changes events are delivered to clients.

#### Acceptance Criteria

1. THE Supabase project SHALL have the articles table included in the supabase_realtime publication such that INSERT, UPDATE, and DELETE events on public.articles are broadcast to subscribed clients.
2. THE Supabase project SHALL have the announcements table included in the supabase_realtime publication such that INSERT, UPDATE, and DELETE events on public.announcements are broadcast to subscribed clients.
3. THE Supabase project SHALL have the shops table included in the supabase_realtime publication such that INSERT, UPDATE, and DELETE events on public.shops are broadcast to subscribed clients.
4. THE Supabase project SHALL have the apps table included in the supabase_realtime publication such that INSERT, UPDATE, and DELETE events on public.apps are broadcast to subscribed clients.
5. THE Supabase project SHALL have the categories table included in the supabase_realtime publication such that INSERT, UPDATE, and DELETE events on public.categories are broadcast to subscribed clients.
6. THE Supabase project SHALL have the domains table included in the supabase_realtime publication such that INSERT, UPDATE, and DELETE events on public.domains are broadcast to subscribed clients.
7. THE Supabase project SHALL provide a single SQL migration script that adds all six required tables (articles, announcements, shops, apps, categories, domains) to the supabase_realtime publication using idempotent statements that succeed without error whether or not a table is already a member of the publication.
8. IF the SQL migration script is executed more than once against the same database, THEN THE Supabase project SHALL complete without error and leave the publication membership unchanged from the first successful execution.
9. WHEN a client subscribes to Postgres Changes on any of the six configured tables, THE Supabase project SHALL deliver change events within 5 seconds of the underlying row modification under normal operating conditions.
