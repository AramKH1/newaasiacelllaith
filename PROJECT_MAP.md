# PROJECT_MAP — portal-auth-ts

## Overview
Next.js 15 (App Router) portal with Supabase auth, RBAC, knowledge base, shop management, announcements/notifications, and tamper-proof audit logging. Static KB HTML (`/kb.html`) as public shell; this app provides authenticated dashboards and API routes.

## SYSTEM_FLOW
```
Static KB HTML ──auth──> Next.js App (SSR) ──> Supabase Auth ──> profiles table ──> RBAC (get_effective_permissions RPC)
                                    │
                                    ├── Protected Pages (19) ──> Dashboard, Knowledge, Editor, Admin, Shop, etc.
                                    ├── API Routes (26) ──> /api/kb/*, /api/admin/*, /api/auth/*, etc.
                                    └── Realtime ──> RBAC broadcasts, notifications
```

## Architecture Layers
- **Auth**: Supabase SSR cookies + Bearer token support; `@supabase/ssr` cookie refresh in middleware
- **RBAC**: Permission-version bumps → Realtime broadcast → Client-side invalidation
- **Audit**: SHA-256 hash-chained audit log for all sensitive mutations
- **Data**: Server components + TanStack Query for client data fetching

## COMPLETED FEATURES
- ✅ Auth: Login/logout, password-based, cookie sessions, Bearer token support
- ✅ RBAC: Role-based routing, permission checks, realtime sync, projection state
- ✅ Knowledge Base: CRUD articles, translations, publish workflow, search, feedback
- ✅ Admin: User management, teams, audit log with hash-chain verification
- ✅ Announcements & Notifications: CRUD, role-targeted, read tracking
- ✅ Shop Manager: Multi-shop CRUD, status management, log tracking
- ✅ Analytics: Dashboard stats (articles, shops, systems from live DB), search analytics
- ✅ Decision Trees: Real-time subscription-enabled list
- ✅ Bookmarks: Article bookmarking
- ✅ Middleware: CORS for admin API, Supabase cookie refresh
- ✅ Audit: SHA-256 hash-chained audit trail on all mutations
- ✅ Realtime: RBAC broadcast, notification subscriptions
- ✅ Deployment: Vercel + Render config, smoke tests, env sync
- ✅ Type safety: No `any` casts in knowledge pages, apps page
- ✅ Editor: ArticleEditCard pre-populates from existing data
- ✅ Loading states: `loading.tsx` for protected route segments

## ORPHANS & PENDING
| # | Item | Status |
|---|------|--------|
| — | No remaining items | ✅ ALL CLEAR |

## APPLY ORDER (SQL Migrations)
1. supabase-user-management.sql
2. supabase-super-admin-rbac.sql
3. supabase-knowledge-base.sql
4. supabase-rbac-permission-version.sql
5. supabase-rbac-outbox.sql
6. supabase-rbac-projection-state.sql
7. supabase-rbac-projection-derived-v2.sql
8. supabase-audit-hash-chain.sql
9. supabase-audit-log-hardening.sql
10. supabase-search.sql
11. supabase-announcements-notifications.sql
12. supabase-dashboard-metrics.sql
13. supabase-shop-manager-production.sql
14. supabase-enterprise-platform-v1.sql
15. supabase-article-feedback-nullable-article-id.sql
16. supabase-article-feedback-agent-editor.sql
17. supabase-domains-categories-safe.sql
18. supabase-realtime-kb-catalog.sql
19. supabase-realtime-ops-data.sql
20. supabase-rbac-production-hardening.sql
