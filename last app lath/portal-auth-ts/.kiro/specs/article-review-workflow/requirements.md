# Requirements Document

## Introduction

The Article Review Workflow feature implements a structured editorial approval process for the portal knowledge base. When an Editor creates or edits an article, the article enters a review state where Admin/Super Admin users can preview, approve, or request changes. This creates a feedback loop between Editors and reviewers, ensuring content quality before publication. The system leverages existing infrastructure (submit-review endpoint, publish endpoint, review-queue page, notifications table, article_feedback table, and Supabase realtime) while adding the missing "request changes" flow, review notes, and in-portal notifications.

## Glossary

- **Editor**: A user with the `editor` role who creates and edits knowledge base articles
- **Reviewer**: A user with `admin` or `super_admin` role who can approve or request changes on articles
- **Article**: A knowledge base entry stored in the `articles` table with a `status` column
- **Review_Queue**: The list of articles with status `in_review` awaiting Reviewer action
- **Review_Notes**: Textual feedback from a Reviewer explaining requested changes, stored in the `article_feedback` table
- **Portal**: The portal-auth-ts application including both the Next.js SSR pages and the kb.html SPA
- **Notification_System**: The existing `notifications` table and API endpoints used to deliver in-app alerts to users
- **Article_Feedback_Table**: The existing `article_feedback` Supabase table used to store review comments

## Requirements

### Requirement 1: Submit Article for Review

**User Story:** As an Editor, I want to submit my article for review, so that an Admin/Super Admin can evaluate it before publication.

#### Acceptance Criteria

1. WHEN an Editor submits an article for review, THE Portal SHALL set the article status to `in_review`
2. WHILE an article status is `in_review`, THE Portal SHALL prevent the Editor from further editing that article until the Reviewer responds
3. THE Portal SHALL restrict submit-for-review actions to articles owned by the requesting Editor
4. WHEN an article is submitted for review, THE Notification_System SHALL create a notification for all users with `admin` or `super_admin` role indicating a new article awaits review

### Requirement 2: Review Queue Visibility

**User Story:** As a Reviewer, I want to see all articles pending review in a queue, so that I can efficiently manage the approval process.

#### Acceptance Criteria

1. THE Review_Queue SHALL display all articles with status `in_review` to users with `admin` or `super_admin` role
2. THE Review_Queue SHALL display each article's title, summary, author, and submission timestamp
3. WHEN an Editor views the Review_Queue, THE Portal SHALL display only articles created by that Editor
4. WHILE an article has status `in_review`, THE Portal SHALL hide that article from users with the `agent` role in all article listings and search results

### Requirement 3: Article Preview Before Approval

**User Story:** As a Reviewer, I want to preview the full article content before making an approval decision, so that I can assess quality and accuracy.

#### Acceptance Criteria

1. WHEN a Reviewer selects an article from the Review_Queue, THE Portal SHALL display the full article content including title, summary, body markdown, category, and tags
2. THE Portal SHALL render the article preview in the same format as the published article view
3. WHEN a Reviewer previews an article, THE Portal SHALL display action buttons for Approve and Request Changes

### Requirement 4: Approve Article

**User Story:** As a Reviewer, I want to approve an article, so that it becomes published and visible to all portal users.

#### Acceptance Criteria

1. WHEN a Reviewer approves an article, THE Portal SHALL set the article status to `published` and record the `published_at` timestamp
2. THE Portal SHALL restrict the approve action to users with `admin` or `super_admin` role
3. WHEN an article is approved, THE Notification_System SHALL create a notification for the article's Editor indicating the article has been published
4. WHEN an article is approved, THE Portal SHALL make the article visible to all users including those with the `agent` role

### Requirement 5: Request Changes on Article

**User Story:** As a Reviewer, I want to request changes on an article with review notes, so that the Editor knows what to fix before resubmission.

#### Acceptance Criteria

1. WHEN a Reviewer requests changes on an article, THE Portal SHALL set the article status to `draft`
2. WHEN a Reviewer requests changes, THE Portal SHALL require at least one character of review notes explaining the requested changes
3. WHEN a Reviewer requests changes, THE Article_Feedback_Table SHALL store the review notes with the article ID, reviewer user ID, feedback type `review_request`, and a timestamp
4. WHEN changes are requested, THE Notification_System SHALL create a notification for the article's Editor indicating the article has been returned with review notes
5. THE Portal SHALL restrict the request-changes action to users with `admin` or `super_admin` role

### Requirement 6: Editor Views Review Notes and Resubmits

**User Story:** As an Editor, I want to see the review notes left by the Reviewer, so that I can make the requested changes and resubmit.

#### Acceptance Criteria

1. WHEN an Editor opens an article that has been returned with review notes, THE Portal SHALL display the most recent review notes from the Article_Feedback_Table
2. THE Portal SHALL display review notes with the reviewer's name and the timestamp of the feedback
3. WHEN an Editor resubmits a revised article, THE Portal SHALL set the article status to `in_review` and trigger the review notification flow again
4. THE Portal SHALL allow the Editor to view the full history of review notes for a given article

### Requirement 7: Realtime Status Updates

**User Story:** As a portal user, I want to see article status changes in real time, so that I am immediately aware when an article is approved or returned.

#### Acceptance Criteria

1. WHEN an article's status changes in the database, THE Portal SHALL broadcast the change via the existing Supabase realtime subscription on the `articles` table
2. WHEN a realtime status update is received, THE Portal SHALL update the Review_Queue display without requiring a page refresh
3. WHEN a realtime status update is received, THE Portal SHALL update article status badges in the kb.html SPA without requiring a page refresh

### Requirement 8: Audit Trail for Review Actions

**User Story:** As a Super Admin, I want all review actions to be logged, so that I can audit the editorial workflow history.

#### Acceptance Criteria

1. WHEN a Reviewer approves an article, THE Portal SHALL write an audit event with action `article.approve`
2. WHEN a Reviewer requests changes on an article, THE Portal SHALL write an audit event with action `article.request_changes`
3. WHEN an Editor resubmits an article, THE Portal SHALL write an audit event with action `article.resubmit_review`
4. THE Portal SHALL include the actor ID, article ID, previous status, and new status in each audit event
