# Requirements Document

## Introduction

Redesign the Article Detail page (`/knowledge/[id]`) to provide a polished, structured reading experience and add inline editing capabilities for authorized users (editors and admins). The current page renders article content as raw pre-formatted markdown with minimal styling. The redesign introduces structured content sections (summary, alerts, price tables, agent steps, navigation breadcrumb) with proper visual hierarchy, and an Edit mode that allows modifying article fields directly from the view page without navigating to the Editor Workspace.

## Glossary

- **Article_View_Page**: The page at `/knowledge/[id]` that displays a single article's content to all authenticated portal users.
- **Article**: A knowledge base entry stored in the `articles` table containing title, summary, body_markdown, status, version, translations, and metadata.
- **Editor_User**: A user with role `editor`, `admin`, or `super_admin` who has permission to modify article content.
- **View_Mode**: The default read-only display state of the Article_View_Page showing structured content sections.
- **Edit_Mode**: An interactive state of the Article_View_Page where Editor_Users can modify article fields inline.
- **Content_Section**: A visually distinct block within the article view (e.g., Summary, Price Table, Agent Steps, Alert Box).
- **Language_Selector**: A control allowing users to switch between available translations (English, Arabic, Kurdish).
- **Body_Markdown**: The main content field of an article stored as markdown text.

## Requirements

### Requirement 1: Structured Article Layout

**User Story:** As a portal user, I want the article detail page to display content in clearly separated sections, so that I can quickly scan and understand the article structure.

#### Acceptance Criteria

1. WHEN an article is loaded, THE Article_View_Page SHALL render the article title as an h2 heading, with the article code and version displayed as smaller muted text below the title.
2. WHEN an article has a non-empty summary field, THE Article_View_Page SHALL display the summary in a dedicated card section with a visible section heading. IF the article summary field is empty or null, THEN THE Article_View_Page SHALL omit the summary card section entirely.
3. WHEN an article has non-empty body_markdown content, THE Article_View_Page SHALL render the body content in a pre-formatted block with white-space set to pre-wrap, a line-height of at least 1.5, and word-wrapping enabled to prevent horizontal overflow. IF the article body_markdown field is empty or null, THEN THE Article_View_Page SHALL omit the body content block entirely.
4. THE Article_View_Page SHALL display the article status as a badge with a distinct background color per status value: one color for "draft", a different color for "in_review", and a third color for "published", positioned adjacent to the article metadata.
5. WHEN an article has an updated_at timestamp, THE Article_View_Page SHALL display the last-updated date formatted as a locale-appropriate date string (e.g., "Jan 15, 2025") within the metadata area.

### Requirement 2: Language Selection

**User Story:** As a portal user, I want to switch between available article translations without a full page reload feeling jarring, so that I can read content in my preferred language.

#### Acceptance Criteria

1. THE Article_View_Page SHALL display a language selector with options for English, Arabic, and Kurdish.
2. WHEN a user selects a different language, THE Article_View_Page SHALL reload with the selected translation applied to title, summary, and body_markdown fields.
3. WHEN no translation exists for the selected language, THE Article_View_Page SHALL fall back to the default English content.

### Requirement 3: Edit Button Visibility

**User Story:** As an editor or admin, I want to see an Edit button on the article view page, so that I can quickly enter edit mode without navigating away.

#### Acceptance Criteria

1. WHEN an Editor_User views the Article_View_Page, THE Article_View_Page SHALL display an Edit button in the page header area.
2. WHEN a non-editor user (agent, shop_manager, employee, etc.) views the Article_View_Page, THE Article_View_Page SHALL NOT display the Edit button.
3. THE Article_View_Page SHALL determine edit permission using the existing `canAccessEditor` role-helper function.

### Requirement 4: Edit Mode Toggle

**User Story:** As an editor, I want to toggle between view mode and edit mode on the same page, so that I can make changes without losing context of the article layout.

#### Acceptance Criteria

1. WHEN an Editor_User clicks the Edit button, THE Article_View_Page SHALL transition from View_Mode to Edit_Mode without a page reload.
2. WHILE in Edit_Mode, THE Article_View_Page SHALL display a Cancel button that returns to View_Mode and discards all unsaved modifications to the form fields.
3. WHILE in Edit_Mode, THE Article_View_Page SHALL display a Save button that submits changes to the server and, upon successful response, transitions back to View_Mode displaying the updated content.
4. WHILE in Edit_Mode, THE Article_View_Page SHALL replace read-only content sections with editable form fields for title, summary, and body_markdown, each pre-populated with the article's current values.
5. IF the save request fails, THEN THE Article_View_Page SHALL remain in Edit_Mode with the user's in-progress edits preserved and display an error message indicating the save was unsuccessful.
6. IF the current user does not have the Editor_User role, THEN THE Article_View_Page SHALL NOT display the Edit button.

### Requirement 5: Article Editing Form

**User Story:** As an editor, I want to modify article title, summary, body content, and translation fields, so that I can keep knowledge base articles up to date.

#### Acceptance Criteria

1. WHILE in Edit_Mode, THE Article_View_Page SHALL display an editable text input for the article title pre-filled with the current value, accepting a maximum of 255 characters.
2. WHILE in Edit_Mode, THE Article_View_Page SHALL display an editable text input for the article summary pre-filled with the current value, accepting a maximum of 500 characters.
3. WHILE in Edit_Mode, THE Article_View_Page SHALL display an editable textarea for body_markdown pre-filled with the current value, accepting a maximum of 50,000 characters.
4. WHILE in Edit_Mode, THE Article_View_Page SHALL display translation fields (translation title, translation summary, translation body_markdown) for the currently selected language, pre-filled with the existing translation values for that language if a translation record exists, or empty if no translation exists for the selected language.
5. WHILE in Edit_Mode, THE Article_View_Page SHALL allow changing the target translation language via a language selector containing exactly the options en, ar, and ku.
6. WHEN the editor selects a different language in the language selector, THE Article_View_Page SHALL update the translation fields to display the existing translation values for the newly selected language within 300 milliseconds, without discarding unsaved changes to the article title, summary, or body_markdown fields.
7. IF the editor submits the edit form with the title field empty, THEN THE Article_View_Page SHALL prevent submission and display a validation error indicating that the title is required.
8. IF the editor submits the edit form and the server returns an error response, THEN THE Article_View_Page SHALL display an error message indicating the save failed and SHALL retain all field values so the editor can retry without re-entering data.

### Requirement 6: Save Article Changes

**User Story:** As an editor, I want my changes to be saved via the existing API and receive confirmation, so that I know my edits were persisted.

#### Acceptance Criteria

1. WHEN an Editor_User clicks Save, THE Article_View_Page SHALL send a PATCH request to `/api/kb/articles/[id]` with only the fields that were modified (from the set: title, summary, body_markdown, category_id, domain_id, tags).
2. WHEN the PATCH request succeeds, THE Article_View_Page SHALL display a success notification for at least 3 seconds and return to View_Mode showing the updated content from the API response.
3. IF the PATCH request fails, THEN THE Article_View_Page SHALL display the error message returned by the API, preserve all unsaved edits in the form fields, and remain in Edit_Mode.
4. WHILE the save request is in progress, THE Article_View_Page SHALL disable the Save button and display a visible loading indicator until the response is received or a timeout of 30 seconds is reached.
5. IF the save request does not receive a response within 30 seconds, THEN THE Article_View_Page SHALL treat the request as failed, display an error notification indicating a timeout, preserve all unsaved edits, and remain in Edit_Mode.
6. IF the Editor_User clicks Save with no fields modified, THEN THE Article_View_Page SHALL not send a PATCH request and SHALL indicate that no changes were made.

### Requirement 7: Visual Design Consistency

**User Story:** As a portal user, I want the redesigned article page to match the existing dark-theme portal aesthetic, so that the experience feels cohesive.

#### Acceptance Criteria

1. THE Article_View_Page SHALL use the existing `.card` CSS class for content section containers.
2. THE Article_View_Page SHALL use the existing `.muted` CSS class for secondary text and metadata.
3. THE Article_View_Page SHALL use the existing `.roleBadge` CSS class for the article status indicator.
4. THE Article_View_Page SHALL use the existing color palette (backgrounds: #111723, #111827; borders: #263041, #2c3440; text: #f1f5f9, #94a3b8; accent: #1d4ed8, #93c5fd).
5. THE Article_View_Page SHALL maintain responsive behavior on viewports narrower than 1080px.

### Requirement 8: Back Navigation

**User Story:** As a portal user, I want a clear way to return to the knowledge home page from the article detail view, so that I can continue browsing other articles.

#### Acceptance Criteria

1. THE Article_View_Page SHALL display a back link that navigates to `/knowledge`.
2. THE Article_View_Page SHALL position the back link in a consistent location visible without scrolling on standard viewport sizes.
