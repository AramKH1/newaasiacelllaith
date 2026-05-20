# Requirements Document

## Introduction

Remove all localStorage and sessionStorage usage from `kb.html` (the standalone SPA served from `public/`). All persistent data must be stored in Supabase (cloud-only). Authentication tokens must use first-party cookies (immune to browser Tracking Prevention). UI language preference uses a cookie. No client-side caching of data — every read fetches fresh from Supabase REST API or Next.js API routes.

## Glossary

- **KB_SPA**: The standalone single-page application served from `public/kb.html` that provides the Asiacell Knowledge Base Portal interface
- **Cookie_Store**: First-party `document.cookie` storage used for auth tokens and UI language preference
- **Supabase_API**: The Supabase REST API (PostgREST) accessed via `https://<project>.supabase.co/rest/v1/` with appropriate auth headers
- **API_Routes**: Next.js App Router API routes under `/api/` that proxy authenticated requests to Supabase
- **Auth_Token**: The Supabase JWT access token used to authenticate API requests
- **Refresh_Token**: The Supabase refresh token used to obtain new access tokens
- **Tracking_Prevention**: Browser features (Safari ITP, Firefox ETP, Edge Tracking Prevention) that restrict third-party storage and may clear localStorage/sessionStorage

## Requirements

### Requirement 1: Cookie-Based Auth Token Storage

**User Story:** As a portal user, I want my authentication tokens stored in first-party cookies, so that browser Tracking Prevention does not break my session.

#### Acceptance Criteria

1. WHEN a user signs in successfully, THE KB_SPA SHALL store the Auth_Token in a first-party cookie named `laith_portal_auth_token` with `SameSite=Strict`, `Secure`, and `Path=/`
2. WHEN a user signs in successfully, THE KB_SPA SHALL store the Refresh_Token in a first-party cookie named `laith_portal_refresh_token` with `SameSite=Strict`, `Secure`, and `Path=/`
3. WHEN a user signs in successfully, THE KB_SPA SHALL store the user ID in a first-party cookie named `laith_portal_user_id` with `SameSite=Strict`, `Secure`, and `Path=/`
4. WHEN a user signs in successfully, THE KB_SPA SHALL store the user email in a first-party cookie named `laith_portal_user_email` with `SameSite=Strict`, `Secure`, and `Path=/`
5. WHEN the KB_SPA needs to read an auth token, THE KB_SPA SHALL read from `document.cookie` instead of `localStorage`
6. WHEN a user logs out, THE KB_SPA SHALL delete all auth-related cookies by setting their expiry to a past date
7. WHEN a token refresh succeeds, THE KB_SPA SHALL update the auth token and refresh token cookies with the new values
8. THE KB_SPA SHALL set cookie expiry to 7 days for auth tokens and 30 days for refresh tokens

### Requirement 2: Cookie-Based Session Metadata

**User Story:** As a portal user, I want my display name, scope, and login timestamp persisted across page reloads, so that the UI shows my identity without re-fetching the profile on every load.

#### Acceptance Criteria

1. WHEN RBAC hydration completes, THE KB_SPA SHALL store the user display name in a cookie named `laith_portal_name` with `SameSite=Strict` and `Secure`
2. WHEN RBAC hydration completes, THE KB_SPA SHALL store the user scope in a cookie named `laith_portal_scope` with `SameSite=Strict` and `Secure`
3. WHEN RBAC hydration completes, THE KB_SPA SHALL store the login timestamp in a cookie named `laith_portal_login_ts` with `SameSite=Strict` and `Secure`
4. WHEN a user logs out, THE KB_SPA SHALL delete the name, scope, and login timestamp cookies

### Requirement 3: Cookie-Based UI Language Preference

**User Story:** As a portal user, I want my language preference remembered across sessions, so that the interface loads in my chosen language.

#### Acceptance Criteria

1. WHEN a user switches the UI language, THE KB_SPA SHALL store the language code in a cookie named `laithUiLang` with `SameSite=Strict`, `Secure`, and a 365-day expiry
2. WHEN the KB_SPA initializes, THE KB_SPA SHALL read the language preference from the `laithUiLang` cookie
3. IF the `laithUiLang` cookie is absent, THEN THE KB_SPA SHALL default to `en`

### Requirement 4: Cloud-Only Articles (No Local Cache)

**User Story:** As a portal user, I want articles fetched fresh from Supabase every time, so that I always see the latest published content.

#### Acceptance Criteria

1. WHEN the KB_SPA loads the article list, THE KB_SPA SHALL fetch articles from the Supabase_API `articles` table (or the existing `/api/kb/articles` route) without reading from any local cache
2. WHEN the KB_SPA displays an article, THE KB_SPA SHALL fetch the article content from Supabase_API without reading from any local cache
3. THE KB_SPA SHALL NOT write article data to localStorage, sessionStorage, or any client-side persistent store
4. WHEN the network request fails, THE KB_SPA SHALL display an error message indicating articles could not be loaded

### Requirement 5: Cloud-Only Bookmarks

**User Story:** As a portal user, I want my bookmarks stored in Supabase, so that they sync across devices and are not lost when browser storage is cleared.

#### Acceptance Criteria

1. WHEN the KB_SPA loads, THE KB_SPA SHALL fetch the user bookmarks from the Supabase `bookmarks` table filtered by the current user ID
2. WHEN a user bookmarks an article, THE KB_SPA SHALL insert a row into the Supabase `bookmarks` table with the user ID and article ID
3. WHEN a user removes a bookmark, THE KB_SPA SHALL delete the corresponding row from the Supabase `bookmarks` table
4. WHEN a user clears all bookmarks, THE KB_SPA SHALL delete all rows from the Supabase `bookmarks` table for the current user ID
5. THE KB_SPA SHALL NOT read or write bookmark data to localStorage or sessionStorage
6. IF the bookmarks API request fails, THEN THE KB_SPA SHALL display an error toast and retain the previous in-memory bookmark state

### Requirement 6: Cloud-Only Domain/Category Map

**User Story:** As a portal admin, I want domain and category data stored in Supabase, so that changes are visible to all users immediately.

#### Acceptance Criteria

1. WHEN the KB_SPA loads, THE KB_SPA SHALL fetch the domain/category hierarchy from the Supabase `domains` and `categories` tables
2. WHEN an admin modifies domains or categories, THE KB_SPA SHALL write changes to the Supabase `domains` and `categories` tables via API_Routes
3. THE KB_SPA SHALL NOT read or write domain/category data to localStorage or sessionStorage
4. IF the domains API request fails, THEN THE KB_SPA SHALL use a hardcoded fallback domain/category map and display a warning

### Requirement 7: Cloud-Only Shops Data

**User Story:** As a portal user, I want shop data stored in Supabase, so that shop information is consistent across all users.

#### Acceptance Criteria

1. WHEN the KB_SPA loads the shops view, THE KB_SPA SHALL fetch shop data from the Supabase `shops` table
2. WHEN an admin modifies shop data, THE KB_SPA SHALL write changes to the Supabase `shops` table via the existing `/api/shop-manager/shop` route
3. THE KB_SPA SHALL NOT read or write shop data to localStorage or sessionStorage
4. IF the shops API request fails, THEN THE KB_SPA SHALL display an error message and disable shop editing

### Requirement 8: Cloud-Only Shop Admin PINs

**User Story:** As a shop admin, I want my PIN stored securely in Supabase, so that it cannot be read from browser developer tools.

#### Acceptance Criteria

1. WHEN a shop admin logs in, THE KB_SPA SHALL verify the PIN against the Supabase `shops` table (or a dedicated `shop_admin_pins` column) via an API_Route
2. WHEN an admin changes a shop PIN, THE KB_SPA SHALL update the PIN in Supabase via an API_Route
3. THE KB_SPA SHALL NOT store PINs in localStorage, sessionStorage, or cookies
4. THE KB_SPA SHALL NOT expose PIN values in client-side JavaScript variables after verification completes

### Requirement 9: Cloud-Only Shop Status Log

**User Story:** As a shop admin, I want status change logs stored in Supabase, so that the audit trail is permanent and shared.

#### Acceptance Criteria

1. WHEN a shop admin changes a shop status, THE KB_SPA SHALL insert a log entry into the Supabase `shop_status_logs` table
2. WHEN the KB_SPA displays the shop status history, THE KB_SPA SHALL fetch log entries from the Supabase `shop_status_logs` table filtered by shop ID
3. THE KB_SPA SHALL NOT read or write shop status logs to localStorage or sessionStorage
4. IF the status log API request fails, THEN THE KB_SPA SHALL display an error toast and prevent the status change from appearing committed

### Requirement 10: Cloud-Only Article Votes/Likes

**User Story:** As a portal user, I want my article feedback stored in Supabase, so that vote counts are accurate and shared across all users.

#### Acceptance Criteria

1. WHEN a user likes or dislikes an article, THE KB_SPA SHALL insert or update a row in the Supabase `article_feedback` table with the user ID, article ID, and feedback type
2. WHEN the KB_SPA displays article feedback counts, THE KB_SPA SHALL fetch aggregated counts from the Supabase `article_feedback` table
3. WHEN the KB_SPA checks if a user already voted, THE KB_SPA SHALL query the Supabase `article_feedback` table for the user ID and article ID combination
4. THE KB_SPA SHALL NOT read or write vote data to localStorage or sessionStorage
5. IF the feedback API request fails, THEN THE KB_SPA SHALL display an error toast and revert the UI vote state

### Requirement 11: Cloud-Only Audit Log

**User Story:** As a portal admin, I want audit logs stored in Supabase, so that the audit trail is permanent, queryable, and not limited to a single browser.

#### Acceptance Criteria

1. WHEN an auditable action occurs, THE KB_SPA SHALL insert a log entry into the Supabase `audit_logs` table via an API_Route
2. THE KB_SPA SHALL include timestamp, action type, entity, entity ID, detail, and user role in each audit log entry
3. THE KB_SPA SHALL NOT read or write audit log data to localStorage or sessionStorage
4. IF the audit log API request fails, THEN THE KB_SPA SHALL silently retry once and log a console warning on final failure

### Requirement 12: Cloud-Only Dashboard Search Stats

**User Story:** As a portal admin, I want search statistics stored in Supabase, so that analytics are accurate across all users and sessions.

#### Acceptance Criteria

1. WHEN a user performs a search, THE KB_SPA SHALL insert a search event into the Supabase `search_logs` table via the existing `/api/kb/search` route or a dedicated stats endpoint
2. WHEN the dashboard displays search statistics, THE KB_SPA SHALL fetch aggregated stats from the Supabase `search_logs` table
3. THE KB_SPA SHALL NOT read or write search statistics to localStorage or sessionStorage
4. IF the search stats API request fails, THEN THE KB_SPA SHALL display zeroed stats with a "data unavailable" indicator

### Requirement 13: Complete localStorage/sessionStorage Removal

**User Story:** As a developer, I want zero localStorage or sessionStorage calls in kb.html, so that the app is fully immune to Tracking Prevention and storage quota issues.

#### Acceptance Criteria

1. THE KB_SPA SHALL NOT contain any calls to `localStorage.setItem`, `localStorage.getItem`, or `localStorage.removeItem`
2. THE KB_SPA SHALL NOT contain any calls to `sessionStorage.setItem`, `sessionStorage.getItem`, or `sessionStorage.removeItem`
3. THE KB_SPA SHALL NOT contain the cookie-based localStorage polyfill/fallback code (the `_lsBlocked` detection and `cookieStore` shim)
4. THE KB_SPA SHALL remove all legacy storage key cleanup code (the `purgeLegacyPortalStorage` function and related key removal loops)
5. WHEN the KB_SPA initializes, THE KB_SPA SHALL function correctly with localStorage and sessionStorage completely disabled in the browser

### Requirement 14: Cookie Utility Functions

**User Story:** As a developer, I want a clean cookie read/write utility in kb.html, so that all cookie operations are consistent and secure.

#### Acceptance Criteria

1. THE KB_SPA SHALL provide a `setCookie(name, value, days, options)` utility function that sets cookies with `SameSite=Strict`, `Secure`, and `Path=/` by default
2. THE KB_SPA SHALL provide a `getCookie(name)` utility function that reads a cookie value by name
3. THE KB_SPA SHALL provide a `deleteCookie(name)` utility function that removes a cookie by setting its expiry to a past date
4. WHEN running on `localhost` (HTTP), THE KB_SPA SHALL omit the `Secure` flag from cookies to allow local development
