# User Workflows

The canonical description of what Aplio does, end to end, for each of its four personas. Every user-facing flow has an entry here: where it starts, what happens on the happy path, every failure and edge branch, and where the user lands. It is the spec to check an implementation against — when the code and this document disagree, one of them is a bug, and the entry says which behaviour was intended.

**Scope boundary.** Workflows say _what happens_. Authorization — _who may_ do a thing, and which guard enforces it — lives in **[`docs/PERMISSIONS.md`](PERMISSIONS.md)**, the single source for the capability matrix and the route/action/state tables. Entries here name the denial's user-visible shape, never restate the rule behind it.

**Keep this current.** Any PR that changes a user-facing flow updates the affected entry in the same PR. Copy is quoted verbatim from source so drift is greppable: if a toast string here does not appear in the codebase, one of the two moved without the other.

## How to read an entry

Every workflow has a stable ID — `<persona>-<number>` — and keeps it forever. Entries are **appended, never renumbered**, because reviews and issues cite these IDs. A retired workflow keeps its heading with a `Retired` note rather than freeing the number.

Each entry has the same four parts:

- **Trigger** — the surface and control that starts it.
- **Happy path** — the steps, naming the routes, server actions and data functions involved, ending in the feedback the user gets.
- **Failure / edge** — one bullet per branch: cause → what the user sees → where they stay.
- **End state** — the record state afterwards, and what is now visible or possible.

Behaviour shared by many workflows is stated once under [Cross-cutting behaviours](#cross-cutting-behaviours) and referenced by ID (`XC-1`) rather than repeated.

## Table of contents

**[Cross-cutting behaviours](#cross-cutting-behaviours)** — [XC-1](#xc-1-sign-in-gate-and-the-redirectto-round-trip) · [XC-2](#xc-2-name-gate) · [XC-3](#xc-3-profile-completeness) · [XC-4](#xc-4-denial-shape) · [XC-5](#xc-5-errors-and-feedback) · [XC-6](#xc-6-rate-limiting) · [XC-7](#xc-7-deactivated-account) · [XC-8](#xc-8-applicant-facing-status-grouping) · [XC-9](#xc-9-applicant-email) · [XC-10](#xc-10-manager-digests) · [XC-11](#xc-11-activity-panel) · [XC-12](#xc-12-preview-gate)

**[Anonymous (AN)](#anonymous-an)** — [AN-1](#an-1-browse-positions) · [AN-2](#an-2-view-a-position) · [AN-3](#an-3-start-applying-from-a-position) · [AN-4](#an-4-sign-in-with-sgauth) · [AN-5](#an-5-request-a-new-code-retired) · [AN-6](#an-6-set-your-name-on-first-sign-in) · [AN-7](#an-7-read-the-legal-pages) · [AN-8](#an-8-dev-bypass-sign-in) · [AN-9](#an-9-nominate-a-senate-candidate)

**[Applicant (AP)](#applicant-ap)** — [AP-1](#ap-1-see-your-dashboard) · [AP-2](#ap-2-answer-profile-questions) · [AP-3](#ap-3-change-your-name) · [AP-4](#ap-4-return-to-an-interrupted-flow) · [AP-5](#ap-5-start-an-application) · [AP-6](#ap-6-answer-application-questions) · [AP-7](#ap-7-customize-or-revert-profile-answers) · [AP-8](#ap-8-upload-or-remove-a-file-answer) · [AP-9](#ap-9-submit-an-application) · [AP-10](#ap-10-track-your-applications) · [AP-11](#ap-11-view-one-of-your-applications) · [AP-12](#ap-12-preview-or-download-your-own-file-answer) · [AP-13](#ap-13-withdraw-an-application) · [AP-14](#ap-14-edit-and-resubmit-a-withdrawn-application) · [AP-15](#ap-15-delete-a-draft) · [AP-16](#ap-16-sign-out) · [AP-17](#ap-17-see-which-positions-youve-already-applied-to)

**[Position manager (PM)](#position-manager-pm)** — [PM-1](#pm-1-see-your-dashboard) · [PM-2](#pm-2-see-the-positions-you-manage) · [PM-3](#pm-3-create-a-position) · [PM-4](#pm-4-edit-position-details) · [PM-5](#pm-5-manage-position-questions) · [PM-6](#pm-6-add-a-manager) · [PM-7](#pm-7-remove-a-manager) · [PM-8](#pm-8-work-the-application-queue) · [PM-9](#pm-9-open-an-application-for-review) · [PM-10](#pm-10-preview-or-download-an-applicants-file-answer) · [PM-11](#pm-11-move-one-application-through-the-status-path) · [PM-12](#pm-12-move-several-applications-at-once) · [PM-13](#pm-13-reorder-position-questions) · [PM-14](#pm-14-override-a-status-undo-or-review-its-history)

**[Admin (AD)](#admin-ad)** — [AD-1](#ad-1-see-every-position) · [AD-2](#ad-2-edit-an-archived-position) · [AD-3](#ad-3-delete-a-position) · [AD-4](#ad-4-create-a-global-question) · [AD-5](#ad-5-edit-a-global-question) · [AD-6](#ad-6-delete-a-global-question) · [AD-7](#ad-7-create-a-user) · [AD-8](#ad-8-grant-or-revoke-admin) · [AD-9](#ad-9-deactivate-a-user) · [AD-10](#ad-10-find-a-user) · [AD-11](#ad-11-reorder-global-questions) · [AD-12](#ad-12-look-up-an-email) · [AD-13](#ad-13-force-withdraw-an-application) · [AD-14](#ad-14-run-a-senate-election)

---

## Cross-cutting behaviours

### XC-1 Sign-in gate and the `redirectTo` round-trip

`getCurrentUser()` (`lib/auth/server.ts`) resolves the caller or redirects. An anonymous caller goes to SGAuth's sign-in with the absolute URL of the path they asked for (or `/login/bypass?redirectTo=…` where bypass is allowed); the path comes from the `x-current-path` header that `proxy.ts` sets on every matched request, and is built by `withRedirectTo`. `sanitizeRedirectTo` accepts only a single-leading-slash in-app path, rejects `..` traversal and any `/login*` self-reference, and strips Next's internal `_rsc` / `_next*` params; anything else falls back to `/`. After sign-in, SGAuth returns the user to that destination.

When `isBypassAllowed()` is true (local `npm run dev`, or a preview with `ALLOW_DEV_BYPASS=1`; never production) the base is `/login/bypass` instead of SGAuth.

### XC-2 Name gate

A user with no `name` cannot use the app: `requireName(user)` redirects to `/login?redirectTo=<current path>`, where `/login` renders the name form instead of the email step. It is applied by `app/(main)/(auth)/layout.tsx` for everything under that group, and called directly by the pages that sit outside it — `/` , `/positions`, `/positions/[id]`, `/positions/[id]/nominate`, `/profile`. Public pages guard with `if (user) await requireName(user)` so anonymous visitors are unaffected.

### XC-3 Profile completeness

Profile completeness is surfaced **in place, never as a redirect** — no layout or page redirects an incomplete profile to `/profile`; `app/(main)/(auth)/layout.tsx` does `getCurrentUser()` + `requireName()` only. Completeness itself is computed by `prisma/data/profile.ts` and surfaced on three fronts:

- **Dashboard banner** — `ProfileCompletenessBanner`, mounted only by `UserDashboard`: "Complete your profile" · "You have N required question(s) left to answer." (singular at 1) · **Complete profile** → `/profile`. Renders `null` once complete. Managers and admins get `ManagerDashboard`/`AdminDashboard`, so they never see it ([AP-1](#ap-1-see-your-dashboard)).
- **Apply-page card** — `/positions/[id]/apply` blocks _starting_ a new application while a required global question is unanswered: "Complete your profile first" with **Go to Profile** → `/profile?redirectTo=/positions/[id]/apply`. This is the only hard block, and it applies to **everyone including managers and admins**. An application that already exists bypasses it entirely — the stepper owns its own missing-required flow ([AP-6](#ap-6-answer-application-questions), [AP-7](#ap-7-customize-or-revert-profile-answers)).
- **Return bar** — `/profile` renders `ProfileReturnBar` only when it arrives with a sanitized `redirectTo`; the apply-page card is the only surface that produces one ([AP-4](#ap-4-return-to-an-interrupted-flow)).

Zero non-deleted required global questions ⇒ complete by definition (`requiredCount === 0`; the apply page's `profileData.length === 0`), and none of this is a denial ([XC-4](#xc-4-denial-shape)) — every route stays reachable with an empty profile.

### XC-4 Denial shape

- **Pages** call `notFound()` — an authenticated-but-not-permitted page renders exactly the same 404 as a missing one, so nothing leaks existence. Rendered by `app/(main)/not-found.tsx` → `NotFoundFallback`.
- **Server actions** throw. A denial is never user-facing copy, so it surfaces as the generic toast from the caller's `catch`, never as its thrown message.
- **Resource-state bounces are `redirect()`, not denial** — e.g. the apply page sending a caller to `/positions` when the position is soft-deleted or still a draft.

### XC-5 Errors and feedback

One global error boundary — `app/global-error.tsx` for the root shell plus a single `app/(main)/error.tsx`, both rendering `ErrorFallback` with a **Try again** button. There is no per-page `error.tsx`.

Every action gives a `sonner` toast: a success toast, the returned `{ error }` verbatim for an expected failure, and a generic **"Something went wrong. Please try again."** (a few older call sites use the shorter **"Something went wrong"**) when the action throws during an interaction. Expected errors are toasts and never reach the boundary.

### XC-6 Rate limiting

`proxy.ts` applies `applyRateLimit` outside development: 60 requests/min for `/` and `/login`, 20/min for `/api/*`, 120/min for everything else, bucketed per client IP per worker instance. Prefetch requests are excluded from the matcher so speculative `Link` prefetches don't burn budget. On exhaustion a document navigation gets a 307 to `/429` ("Too many requests" · "You've made a lot of requests in a short time. Wait about a minute, then try again."); anything else gets a JSON `{ error: 'Too many requests' }` with `Retry-After`. `/429` is excluded from the matcher so it stays reachable. The limiter fails open if it throws.

`submitNomination` ([AN-9](#an-9-nominate-a-senate-candidate)) adds its own limits, per worker instance: 60 attempts per client IP per 10 minutes and 20 per email (per user when signed in) per hour.

### XC-7 Deactivated account

A live session whose `User` row has been soft-deleted resolves as `deactivated`, not anonymous. `getCurrentUser()` redirects it to `/login/deactivated` — "Account deactivated", the signed-in email, a sign-out link to SGAuth ([AP-16](#ap-16-sign-out)) and a link to `/positions`. SGAuth still signs the person in; the block is Aplio's ([AN-4](#an-4-sign-in-with-sgauth)).

### XC-8 Applicant-facing status grouping

`applied`, `reached_out`, `interview_scheduled` and `reviewing` are one group for the applicant: for the entire time an application sits anywhere in that group, every applicant-facing surface shows only **Applied** — `PUBLIC_APPLICATION_STATUS` (`lib/constants.ts`) collapses the three in-review statuses to `applied`; `draft`, `accepted`, `rejected` and `withdrawn` map to themselves. This is enforced in the data layer, not at render — every applicant-scoped query in `prisma/data/applications.ts` (`getMyApplications`, `getMyApplication`, `getApplicationForApply`, the dashboard widget and activity-feed queries) returns the public value, and the applicant-facing payload types (`MyApplicationListItem`, `MyApplicationDetail`, `MyPositionApplication`, `DraftApplication`) type `status` as `PublicApplicationStatus`, so the internal value can't reach an applicant's RSC payload even by mistake. The same surfaces hide in-group timestamps: the applicant list item carries `lastSavedAt` (the draft's own `updatedAt`, null once submitted) instead of `updatedAt`, and every applicant query orders on `submittedAt` (nulls first, so a draft's null value sorts it to the front rather than reordering it) — a label that never moves while a visible "last updated" kept changing would leak exactly what the grouping hides. The activity panel's "Your applications" group ([XC-11](#xc-11-activity-panel)) is the one applicant surface that orders on something else: `getPublicStatusSince` (`lib/utils.ts`) derives when the current **public** status began from `ApplicationStatusEvent`, so the group's timestamp only moves on a visible label change, never on an in-group move, and falls back to `submittedAt` for a row with no matching event. Reviewer surfaces are unaffected — [PM-9](#pm-9-open-an-application-for-review)'s "Other Applications" section, for one, always shows the precise status. Withdraw eligibility is also unaffected — the whole group stays withdrawable ([AP-13](#ap-13-withdraw-an-application)).

### XC-9 Applicant email

Three applicant-facing email _events_, over two rendered templates, all through `lib/email/application-emails.ts` — the only place that swallows a send failure, since the write it follows has already committed.

- **Submission receipt** (`application_received`) — sent immediately from `submitApplication`, on first submission **and** on a `withdrawn → applied` resubmission ([AP-9](#ap-9-submit-an-application), [AP-14](#ap-14-edit-and-resubmit-a-withdrawn-application)).
- **Decision, single** (`application_accepted` / `application_rejected`) — from `updateApplicationStatus`, which covers the header's quick actions, the override Select, and the success toast's Undo action alike ([PM-11](#pm-11-move-one-application-through-the-status-graph), [PM-14](#pm-14-override-a-status-undo-or-review-its-history)). The delay is **self-managed, not Resend's** — the `EmailLog` row logs `scheduled` immediately (no provider id yet, since Resend hasn't been told anything), then the server waits `DECISION_EMAIL_DELAY_SECONDS` (10) seconds in-process before ever contacting Resend. Any further status change to that application inside the window — a second override, a move-back, or the toast's Undo — is a pure DB flip of the row to `cancelled`, with no provider round-trip to race. Once the wait elapses, the row is re-checked: only a still-`scheduled` row is actually sent (upgrading it to `sent` with the provider id); a `cancelled` row is left alone. A decision re-applied after a cancel starts a fresh wait.
- **Both decisions render the identical, neutral `applicationDecisionEmail`** (`lib/email/templates.ts`) — subject names the position, never the outcome ("Update on your application for {Position}"), and the body only says an update happened and links to the applicant's own application; nothing in the rendered mail ever reveals accept vs. reject. `application_accepted` and `application_rejected` stay distinct **only** in the `EmailLog.template` column that `dispatchDecisionEmail`/`dispatchBulkDecisionEmails` write, which is why the admin email log ([AD-12](#ad-12-look-up-an-email)) and the per-application **Email history** ([PM-9](#pm-9-open-an-application-for-review)) both surface the template label instead of relying on the (now-identical) subject to tell them apart.
- **Decision, bulk** (`updateApplicationStatuses`) — the same self-managed delay+undo as the single path, just one shared wait for the whole batch: every eligible row logs `scheduled` immediately, the wait elapses once, then only the rows still `scheduled` go out together through Resend's batch endpoint (chunked at `RESEND_BATCH_MAX_EMAILS` (100) with permissive validation so one bad address can't sink the rest), upgrading to `sent` with their own provider id. Bulk eligibility isn't forward-only, so a bulk move can land on a row that still holds a pending single-decision send; `dispatchBulkDecisionEmails` cancels it first, same as the single path — always a DB flip, never a provider call. Undo reverts **each** application to **its own individual** prior status rather than one shared target, since a batch can mix forward, backward, and final-decision rows — `updateApplicationStatuses` returns each updated row's prior status for the client to call `updateApplicationStatus` per row. Available to every reviewer who can bulk-change status at all — there is no email-specific permission gate, so a manager's bulk accept/reject emails exactly as an admin's does ([PM-12](#pm-12-move-several-applications-at-once)).
- **One decision email ever, per application.** Once a decision email for an application has reached `sent` or later (`sent` / `delivered` / `bounced` / `complained` / `suppressed` — anything past `scheduled`), no later status change — single or bulk, any number of flips back and forth (accept → reviewing → reject → reviewing → accept, …) — schedules or sends another. The status write itself still succeeds; only the email is suppressed. This is permanent and independent of the 10-second window above.
- **No email at all** on any in-group move (`reached_out` / `interview_scheduled` / `reviewing`) or on withdrawal, including an admin's [force withdraw](#ad-13-force-withdraw-an-application) — only a decision or a submission ever emails the applicant. `forceWithdrawApplication` has no `after()` dispatch at all, not even a suppressed one, so `EmailLog` gains no row for it, unlike the one-decision-per-application suppression above which still writes a `cancelled` row.

### XC-10 Manager digests

Two cron-triggered emails on independent cadences that never gate each other, neither backed by a stored "last sent" column.

- **Daily** (`manager_daily_digest`) — `GET /api/cron/manager-daily-digest`, Vercel Cron at `0 12 * * *` UTC (08:00 ET). Windowed **since each manager's own last digest** (any status, success or failure — a failed run isn't retried), falling back to `DAILY_DIGEST_LOOKBACK_MS` (24h) for a manager's first-ever digest. This is deliberately gap-safe rather than calendar-day-bounded: a missed or delayed cron fire never drops an application, and in steady daily operation the window is always ~24h anyway. A manager with at least one new application on any managed position gets one email covering every such position, grouped, each linking to that position's filtered queue (`/manage/applications?positionId=<id>`) and naming the exact since-instant (not a calendar day, since the window can span more after a gap); a manager with nothing new in their window gets nothing.
- **Weekly** (`manager_weekly_digest`) — `GET /api/cron/manager-weekly-digest`, Vercel Cron at `0 13 * * 1` UTC, Mondays, gated per org calendar week (an `EmailLog` row already existing this week is a no-op). A reminder, not a recap: it has no time window on its own, and reports **every application still short of a terminal status** (not `accepted`/`rejected`/`withdrawn`/`draft`) across the manager's positions, however long it's been sitting there — a status count box per unresolved status (`/manage/applications?status=<value>`), plus the manager's currently-open positions as context. Sent only when that total is greater than zero; a manager with nothing outstanding gets nothing, regardless of how much happened that week.
- **A manager who manages several positions always gets one email per cadence, never one per position.**
- **Machine-authenticated, no principal.** Both routes reject any request whose `Authorization` header isn't `Bearer ${CRON_SECRET}` before touching the database (`lib/cron.ts`) — see `PERMISSIONS.md` → "Route access".
- **Swallowed per recipient, like [XC-9](#xc-9-applicant-email) but for a different reason.** `lib/email/manager-digests.ts` catches each manager's send individually — Vercel Cron never retries a 200, so a thrown failure would only abandon every manager after the first bad address, not protect a mutation (there isn't one behind a digest). The `EmailLog` row, `failed` included, is the record; a failed digest is not retried within its period.
- **Not a general job runner.** Each route computes and sends exactly the one digest its path names (`CLAUDE.md`'s allowlist).
- **A failed send never fails the mutation.** The status write (or the submission) has already committed by the time the email is attempted; the send is a side effect dispatched in `after()`, and a provider failure is logged to `EmailLog` as `failed` and surfaced nowhere — not to the reviewer, not to the applicant.
- **No opt-out, no preferences, no per-position copy.**

### XC-11 Activity panel

A `Sheet` reachable from every authenticated page, not just the dashboard — top-right of the sidebar's `h-14` header bar on desktop, and immediately left of the hamburger menu on mobile, so the control lands in the same visual position at both breakpoints. Hidden entirely for anonymous visitors. Opens from the right (`side="right"`), so it never reads as the same surface as `MobileNav`'s `side="left"` menu drawer.

- **Composition** — everyone always gets **their own** non-draft applications on published positions, with public status only ([XC-8](#xc-8-applicant-facing-status-grouping)) — this covers a manager or admin who has also applied. Managers and admins additionally get a reviewer group: managed positions only for a manager, every published position for an admin, scoped the same way as [PM-8](#pm-8-work-the-application-queue)'s queue (`buildApplicationScopeWhere`). A manager whose only position was just deleted still counts as having a reviewer group for this — `isManager` alone would say otherwise, since it only counts non-deleted positions — so `getActivityGroups` also unlocks it from a non-empty deletion row. The reviewer group also carries position status rows for positions in that same scope: "\<title\> was opened" / "\<title\> was reopened" / "\<title\> was closed", sourced from `PositionStatusEvent` rows with `to: 'open'` or `to: 'closed'` (`getRecentPositionStatusEvents`), plus a derived "\<title\> closed" row for an `open` position whose `closesAt` has passed with no status change — nothing runs on a schedule to write an event for that, so it's read straight off `closesAt` (`getRecentPositionDeadlineCloses`); a manually-closed position never also gets this derived row, since its stored status is no longer `open`. A position deleted while `open` or `closed` (not `draft`) also gets a row, "\<title\> was deleted", read straight off `deletedAt` (`getRecentPositionDeletions`, `buildDeletedPositionWhere`). Once a row has appeared it survives the position's own later deletion: the opened/closed/deadline-close queries scope by `buildPositionHistoryWhere`, which — unlike `buildReviewablePositionWhere` — never excludes `deletedAt` (a deadline that only lapses after deletion still produces nothing). **Rows link to their destination:** "Your application for X is \<Status\>" → `/applications/[id]`; "\<Name\> applied for X" → `/manage/applications/[id]`; position opened/reopened/closed and deadline-close rows → `/positions/[id]` while the position exists. Every row for a deleted position, including its "was deleted" row, renders as plain unlinked text. Unlike applications, none of these position rows get a **self-filter** — the admin who opened, closed or deleted a position still sees it under "All positions". Both groups render when either has items.
- **Self-filter** — a row in the reviewer group for the viewer's own **application** is dropped; it already appears in "Your applications", and without the filter a manager or admin who applied to a position they review would see their own application twice. Position status rows (opens, closes and deletions) are never self-filtered.
- **Cap, per group** — each group shows the newest `ACTIVITY_MAX_ITEMS` (50) rows. "Your applications" orders on public-status-change timestamp (see [XC-8](#xc-8-applicant-facing-status-grouping)). The reviewer group merges applications and position status rows by timestamp (a deadline close's timestamp is its `closesAt`; a deletion's is its `deletedAt`) before applying the cap. The application self-filter runs before the merge, so the reviewer group can show fewer items when some of the newest rows are the viewer's own applications.
- **Group headings** — only for a viewer with a reviewer group at all. "Your applications" first, then "Positions you manage" (manager) or "All positions" (admin); a group with no items is omitted. A plain applicant (no reviewer group) sees one flat list with no heading at all.
- **Empty** — only when every visible group is empty: "No recent activity" plus a scope-specific description ("Updates to your applications will show up here." / "…and new applications to the positions you manage will show up here." / "…and new applications across all positions will show up here.").
- **Freshness** — the panel lives in the shared layout, so Next keeps it across client-side navigations. It refreshes on a hard load, `router.refresh()`, or any server action whose `revalidatePath`/`revalidateTag` covers the layout — not on a plain link navigation. There is no unread state, badge, or mark-as-read, so this cannot tell a manager that something changed without them opening it and reading it.

### XC-12 Preview gate

On a non-production deployment (`VERCEL_ENV=preview`, which includes apply-dev), `proxy.ts` sends every browser request to `/preview-gate` until the visitor enters `APLIO_PREVIEW_GATE_PASSWORD`. A correct password (`unlockPreviewGate`, compared in constant time, 10 attempts per 15 minutes per client) sets a signed, HttpOnly `__Host-aplio.preview-gate` cookie for 7 days, then returns the visitor to the path they asked for. Rotating the password invalidates every cookie. The Resend webhook and the two digest crons are exempt, since each checks its own secret. Prefetches are gated too. A preview with no password refuses every gated request (503) unless `APLIO_PREVIEW_GATE=off`. Production and local dev never show the gate.

- **Failure / edge** — wrong password → **"That password isn't right."**; too many attempts → **"Too many attempts. Try again in a few minutes."** Both re-render the gate with the destination kept.

---

## Anonymous (AN)

Anyone not signed in. The only routes they can use are `/positions`, `/positions/[id]` (published positions only), `/positions/[id]/nominate` (published Senate positions only), `/login`, `/privacy` and `/terms`; the sidebar shows Positions and a **Sign in** button.

### AN-1 Browse positions

- **Trigger** — the logo, the Positions nav item, or a direct visit to `/positions`.
- **Happy path** — `getOpenPositions()` and `getRecentlyClosedPositions()` run in parallel. The page renders a **Search** toolbar (title-only, `?q=` URL state, shareable) and an **Open Positions** section (always rendered, including positions the viewer manages — nothing is filtered out), ordered by closing date soonest first, then positions with no closing date (by `opensAt`, most recently opened first), then title, and a **Recently Closed** section (omitted when empty; positions closed within `RECENTLY_CLOSED_WINDOW_DAYS` = 7). Every viewer — anonymous, applicant, manager or admin — sees the identical browse list; the manage workbench lives at its own route ([PM-2](#pm-2-see-the-positions-you-manage)). A signed-in viewer's own applications also mark the relevant cards ([AP-17](#ap-17-see-which-positions-youve-already-applied-to)). Each `PositionCard` links to the detail page.
- **Filtering** — client-side, title-only substring match, no debounce. Sections with no matches collapse; a query that matches nothing shows a single `EmptyState` with a **Clear search** action. The toolbar and section group headers unmount with their section when filtering removes all content.
- **Failure / edge**
  - No open positions → `EmptyState` "No open positions" · "Check back later for open positions."; the page still renders. No toolbar when the combined position list is empty.
  - Draft positions never appear — `PUBLISHED_POSITION_WHERE` excludes them.
  - Slow fetch → `positions/loading.tsx` (includes a toolbar skeleton).
- **End state** — read-only. Nothing is written.

### AN-2 View a position

- **Trigger** — a position card on `/positions`, or a direct link to `/positions/[id]`.
- **Happy path** — `getPositionDetail(id)`, then `getOptionalManagerAccess(position.managers)` — which never forces auth, so an anonymous visitor and a signed-in non-manager get identical output. Renders the title, availability badge, a **Copy link** button beside them (copies an absolute `getBaseUrl()`-derived link and toasts **"Link copied"**), the application window date, markdown description, the list of application question labels, and the primary CTA ([AN-3](#an-3-start-applying-from-a-position)). The back link is viewer-dependent: "&larr; Back to Manage Positions" → `/manage/positions` when the viewer can manage this position, otherwise "&larr; Back to positions" → `/positions`.
- **Failure / edge**
  - Position missing or soft-deleted → `notFound()`.
  - Position is a `draft` and the viewer cannot manage it → `notFound()`, identical to missing ([XC-4](#xc-4-denial-shape)).
  - Position is a `draft` (viewed by one of its managers) → no Copy link button; a copied link would 404 for anyone else.
  - Clipboard write blocked or denied → a dialog opens with the link in a pre-selected read-only field to copy by hand; no toast alongside it.
  - No description → "No description yet."
  - Window not open yet → the date under the title reads **Opens <date>**; already closed → **Closed <date>**. No Apply button in either case.
  - A `draft` visible to its managers shows its planned window in future tense — **Opens <date>** or **Closes <date>**, never "Closed" — since a draft's dates are a plan, not a deadline. Once that date has passed, the line reads **Was scheduled to open <date>** or **Was scheduled to close <date>** in the warning treatment instead, and the draft callout below gains a line naming the missed date.
- **End state** — read-only.

### AN-3 Start applying from a position

- **Trigger** — the **Apply** button on `/positions/[id]`, shown only while the position is accepting applications.
- **Happy path** — anonymous visitors first see `NU_EMAIL_REQUIREMENT`: "Applying needs an SGA account with your Northeastern email address (@northeastern.edu)." Then they get two buttons. **Sign in to apply** goes to `/login?redirectTo=/positions/[id]/apply`, which sends them on to SGAuth. **Create an account** goes straight to SGAuth's `/sign-up` (`sgauthSignUpUrl`), and SGAuth's northeastern.edu self-sign-up returns them to the apply page once they've verified. After sign-in ([AN-4](#an-4-sign-in-with-sgauth)) the user lands on the apply page ([AP-5](#ap-5-start-an-application)). An address SGAuth already knows links to the existing Aplio row, never a second one.
- **Failure / edge**
  - The position card's **Apply** opens this detail page for anonymous visitors, so the requirement is always shown before the redirect.
  - Already signed in → the button links straight to `/positions/[id]/apply`; the label is **Apply now**.
  - Position not accepting → no button at all; the close/open date is shown instead.
- **End state** — no record written; the user is one sign-in away from a draft.

### AN-4 Sign in with SGAuth

- **Trigger** — **Sign in** in the sidebar, any redirect from [XC-1](#xc-1-sign-in-gate-and-the-redirectto-round-trip), or `/login`.
- **Happy path** — `/login` redirects to SGAuth's sign-in (`sgauthLoginUrl`, built on the SDK's `loginUrl`) with the absolute return URL. SGAuth owns the whole sign-in: password or first-time set-password email, verification, and its own rate limits. Back on Aplio, `getServerSession()` validates the SGAuth cookie and `resolveSgauthUser` maps it to the Aplio `User` row: by `sgauthUserId`, else an unlinked row with the same address (case-insensitive) is linked once, else a new row is created from SGAuth's email and name.
- **Failure / edge**
  - A deactivated Aplio row → `/login/deactivated` ([XC-7](#xc-7-deactivated-account)). SGAuth signs the person in; deactivation is Aplio-only.
  - An address already linked to a different SGAuth user → not taken over; the request throws to the global boundary.
  - SGAuth unreachable → the SDK serves a cached session for up to its stale window, otherwise treats the caller as signed out.
  - Where bypass is allowed (local dev, opted-in previews), `/login` shows **Sign in with SGA** and the bypass link instead of redirecting ([AN-8](#an-8-dev-bypass-sign-in)).
- **End state** — an SGAuth session and a linked Aplio row. The first request of each new SGAuth session stamps `User.lastLoginAt`, and a blank Aplio name takes SGAuth's name. The user lands on the sanitized `redirectTo`.

### AN-5 Request a new code (retired)

Retired with the move to SGAuth: Aplio no longer sends sign-in codes. Code and password emails are SGAuth's.

### AN-6 Set your name on first sign-in

- **Trigger** — landing on `/login` with a session but no name, via [XC-2](#xc-2-name-gate). Rare: SGAuth names are required, and a blank Aplio name is filled from SGAuth at sign-in ([AN-4](#an-4-sign-in-with-sgauth)).
- **Happy path** — `NameField` posts to `setUserName`, which validates with the shared `nameSchema` (trimmed, 1–`NAME_MAX_LENGTH` = 100 chars) and writes scoped to the calling user. Toast **"Name saved"**, then on to the sanitized `redirectTo`.
- **Failure / edge**
  - Empty or whitespace-only → **"Enter your full name."** (the same string is both the zod message and the action's returned error).
  - Over 100 characters → "Name must be 100 characters or fewer."
  - The user navigates elsewhere without saving → every gated route bounces back here ([XC-2](#xc-2-name-gate)).
- **End state** — `User.name` set; the layout and sidebar re-render with it immediately (`revalidatePath('/', 'layout')`). The name is later snapshotted onto the application at submit ([AP-9](#ap-9-submit-an-application)).

### AN-7 Read the legal pages

- **Trigger** — the Privacy Policy / Terms of Service links in the footer and under the `/login` form.
- **Happy path** — `/privacy` and `/terms` render static content in `app/(legal)/layout.tsx` — no auth gate, no app chrome.
- **Failure / edge** — none; both are public and static.
- **End state** — read-only.

### AN-8 Dev bypass sign-in

- **Trigger** — `/login/bypass`, or the "switch user via bypass login" link shown under the `/login` form when `isBypassAllowed()`.
- **Happy path** — three buttons (Admin, Applicant, Position Manager) each submit `loginAsBypassUser` (`prisma/services/dev-bypass.ts`), which sets the `dev-bypass-user-id` cookie that `resolveUser` checks ahead of the real session, then lands on the sanitized `redirectTo`.
- **Failure / edge**
  - `isBypassAllowed()` false → `notFound()`. This is the env gate that keeps the route impossible in production and on any preview without `ALLOW_DEV_BYPASS=1`.
  - "Sign in with real auth" returns to `/login` carrying the same `redirectTo`.
- **End state** — a bypass session indistinguishable from a real one to the rest of the app; a deactivated bypass row still routes to `/login/deactivated` ([XC-7](#xc-7-deactivated-account)).

### AN-9 Nominate a Senate candidate

- **Trigger** — a link to `/positions/[id]/nominate`, optionally with `?candidate=<applicationId>`. Signed-in users use the same page.
- **Happy path** — the page shows who can nominate and one form: candidate (searchable by name), full name, Northeastern email, college, major, and academic or community constituency (community also names the community). A signed-in nominator's name and email come from their account and are read-only. A valid `candidate` parameter preselects that candidate; an unknown one is ignored. `submitNomination` stores the nomination, toasts that it was sent, and clears the form. No sign-in and no email verification.
- **Failure / edge**
  - Missing, standard or `draft` position → `notFound()`.
  - Nominations upcoming, not open or closed → a card saying so instead of the form.
  - No candidates (every application is a draft, withdrawn, rejected or deleted, or there are none) → `EmptyState` "No candidates yet".
  - Signed in without an `@northeastern.edu` address → "Use a Northeastern account".
  - Same email nominating the same candidate again → "You've already nominated {name}."; self-nomination and rate limits ([XC-6](#xc-6-rate-limiting)) also return a toast and keep the entered values.
- **End state** — a `Nomination` row awaiting review, linked to the user when signed in.

### Known open

- `/positions` has title-only search (no filter or sort). `/manage/applications` has the only status/applicant filter in the app.

---

## Applicant (AP)

Any signed-in user. Every user is an applicant; manager and admin capabilities are additive, so managers and admins run these workflows too.

### AP-1 See your dashboard

- **Trigger** — signing in, the logo, or the Home nav item (`/`).
- **Happy path** — `UserDashboard` renders "Welcome back, <first name>" and streams four independently-suspended sections: the profile-completeness banner, an application summary, the three most recent applications, and the three open positions closing soonest. Each has its own skeleton. The applications widget's row is `title · status badge · trailing slot`; for a draft or withdrawn application the trailing slot carries the deadline indicator instead of the usual submitted date — plain muted text normally, bold red `text-destructive-text` with the warning icon for any future deadline (`distant`, `soon`, or `urgent`) once the row is editable ([AP-10](#ap-10-track-your-applications)) — with the bare date, or the compact countdown (`Nh left`) once inside 24 hours, no `Closes`/`Closed` prefix. A `past` deadline always renders the plain muted date, regardless of status. A draft row additionally renders a `ProgressRing` (required-question completion, no answer content — just the count) directly beside the status badge, ahead of the trailing slot; withdrawn rows get the deadline indicator only, no ring. The deadline indicator itself always sits at the far right of the row. And its subtitle appends `N closing soon` when any at-risk draft or withdrawn application exists, so one that would otherwise sit outside the top-3 by recency still surfaces here. Recent activity lives in the activity panel, reachable from every page ([XC-10](#xc-10-activity-panel)), not on the dashboard.
- **Failure / edge**
  - Anonymous → `redirect('/positions')` — routing, not denial.
  - No name → [XC-2](#xc-2-name-gate).
  - Admin → `AdminDashboard`; manager → `ManagerDashboard` ([PM-1](#pm-1-see-your-dashboard)).
  - Nothing applied for yet → the widgets render their own empty states; the heading falls back to "Welcome to Aplio" when the name is missing.
  - No at-risk draft or withdrawn application → the subtitle omits the `closing soon` segment entirely; the widget's ordering is unchanged from plain recency.
- **End state** — read-only. The summary's **Submitted** card links to `/applications` and **Open positions** links to `/positions`; a zero-count card is unlinked.

### AP-2 Answer profile questions

- **Trigger** — the Profile item in the user menu, the completeness banner, or the apply page's **Go to Profile** button.
- **Happy path** — `getProfileData(user.id)` returns every non-deleted global question with the caller's answer. Each field autosaves on blur through `updateGlobalAnswer`, which validates format and option membership and upserts scoped to the caller. A `phone_number`-formatted answer is additionally normalized to digits with an optional leading `+` before it's stored. Answers are shared across every application: "Your answers are shared across every application."
- **Failure / edge**
  - Format mismatch on a `short_answer` with a `format` → the format's message from `SHORT_ANSWER_FORMAT_ERROR_MESSAGES`, inline; the autosave is skipped so the error isn't also toasted.
  - Option not in the question's list, too many values, or over the length limit → the message from `getAnswerValueError`.
  - Unexpected throw → toast **"Failed to save answer"**; the field keeps its unsaved value so a retry works.
  - `file_upload` questions do not go through this action — see [AP-8](#ap-8-upload-or-remove-a-file-answer).
  - A question deleted between render and save → the action throws (not user-actionable) → generic toast.
- **End state** — `GlobalAnswer` rows upserted. These are copied into a new application's answers at creation ([AP-5](#ap-5-start-an-application)) and, for any question still missing a snapshot row, resolved and materialized at submit ([AP-9](#ap-9-submit-an-application)).

### AP-3 Change your name

- **Trigger** — **Edit name** in the user menu.
- **Happy path** — `EditNameDialog` → `setUserName` with the same `nameSchema` as [AN-6](#an-6-set-your-name-on-first-sign-in). Toast **"Name updated."**, dialog closes, nav re-renders.
- **Failure / edge**
  - Invalid name → the zod message inline, dialog stays open.
  - Action throws → **"Something went wrong. Please try again."** from `FormDialog`.
  - Already-submitted applications keep the name they snapshotted; reviewers see the old name with the new one in parentheses (`getRenamedTo`).
- **End state** — `User.name` updated; past submissions unchanged.

### AP-4 Return to an interrupted flow

- **Trigger** — arriving at `/profile?redirectTo=<path>` from the "Complete your profile first" card on `/positions/[id]/apply` ([AP-5](#ap-5-start-an-application)); the round trip is the shared behaviour described in [XC-3](#xc-3-profile-completeness).
- **Happy path** — a sticky `ProfileReturnBar` shows "Profile complete" once every required question is answered, with a **Continue** button back to the destination.
- **Failure / edge**
  - Still incomplete → the status reads "N required questions left" (singular "question" at 1) and **Continue** is `aria-disabled` and non-interactive, described by that status.
  - No `redirectTo`, or an unsanitary one → the bar is not rendered at all.
- **End state** — the user resumes the flow they were pulled out of, with a complete profile.

### AP-5 Start an application

- **Trigger** — **Apply now** on `/positions/[id]`, or **Continue** on a draft row in `/applications`; both land on `/positions/[id]/apply`.
- **Happy path** — the page loads the position, the caller's profile data and any existing application in parallel. With no application yet it renders `StartApplicationCard`; its button calls `createDraftApplication`, which re-checks the window server-side and creates the `Application` at status `draft`, copying the caller's current `GlobalAnswer` values into `GlobalApplicationAnswer` rows in the same transaction. Toast **"Application started"** and the page re-renders as the stepper ([AP-6](#ap-6-answer-application-questions)).
- **Failure / edge**
  - Position soft-deleted or still a draft → `redirect('/positions')` before anything renders — resource state, not denial.
  - Position no longer accepting → the "Applications are closed" card ("This position is no longer accepting applications."), with **Browse positions** and **Back to position**.
  - Required profile questions unanswered → the "Complete your profile first" card with a **Go to Profile** button. This is the path for every caller, including managers and admins, and it gates only the _first_ application — a draft or withdrawn application already in hand bypasses it entirely.
  - An application already exists and is not `draft`/`withdrawn` → the "You've already applied" card with the status badge, the submitted date, and links to **View my applications**, **View my answers** and **Back to position**. The badge and every status name on this card are the public status ([XC-8](#xc-8-applicant-facing-status-grouping)) — `reached_out`/`interview_scheduled`/`reviewing` all read as **Applied**, with copy "To change your answers, withdraw this application from My Applications, then edit and resubmit it."; once decided it reads "This application has been Accepted/Rejected and can no longer be edited."
  - A deleted draft for this position exists → treated as no application: the entry card renders with the revival copy "You deleted a draft for this position. Starting again brings your saved answers back — you can change them before you submit."; **Start application** calls `createDraftApplication`, which clears `deletedAt`/`deletedById` on the same row instead of creating a new one. Toast **"Your saved answers are back"**.
  - Window closed between the page render and the click → `{ error: 'This position is no longer accepting applications.' }` → error toast.
  - Position soft-deleted between render and click → **"This position is no longer available."**
  - Two tabs racing the create → the loser gets **"You already have an application for this position."** and both paths revalidate, so the losing tab refreshes onto the stepper rather than sticking on the entry card.
  - Two tabs, one deleting the draft while the other clicks Start on the entry card → the second tab succeeds and revives the row (no error) — reviving is the intended outcome, not a race to guard against.
  - An existing draft short-circuits the window check — a draft that already exists survives a closed window, and submit is what blocks ([AP-9](#ap-9-submit-an-application)).
- **End state** — one `Application` at `draft` with the profile answers pre-filled, unique per (user, position). Deleting and re-applying reuses this same row rather than creating a second one.

### AP-6 Answer application questions

- **Trigger** — the stepper on `/positions/[id]/apply` for a `draft` or `withdrawn` application.
- **Happy path** — step 1 holds the global (profile) questions, step 2 the position questions; the stepper collapses to one step when the position has no questions of its own. Each field autosaves on blur via `createOrUpdateApplicationAnswer`, which re-reads the question's label and shape from the database (never from the client) and upserts the answer with that label snapshotted onto the row. A `phone_number`-formatted answer is normalized to digits with an optional leading `+` the same way as [AP-2](#ap-2-answer-profile-questions).
- **Failure / edge**
  - Format mismatch, bad option, too many values, or over-length → the specific message inline and as a toast; the value is not persisted.
  - Application no longer applicant-editable → **"This application has already been submitted. Withdraw it to make changes."**
  - A stale tab autosaves into a draft deleted in another tab → **"You deleted this draft. Refresh the page to apply again with your answers."**
  - The question id matches neither a global question nor one of this position's questions → the action throws (IDOR-shaped) → generic toast.
  - **Next** with an unanswered required global question → the fields are highlighted, the stepper jumps back to step 1, and the root error reads "Answer the highlighted required questions before continuing."
  - A required global question added after the draft was created is still unanswered once resolved against the profile ([AP-7](#ap-7-customize-or-revert-profile-answers)); the stepper opens in customize mode so it can be answered before proceeding.
- **End state** — `GlobalApplicationAnswer` / `PositionApplicationAnswer` rows for this application, each carrying its own `questionLabel`/`questionType` snapshot so a later question edit can't rewrite what a reviewer sees. The answer write also touches the parent `Application` row in the same transaction, so its `updatedAt` tracks the actual last edit rather than sitting frozen at `createdAt` ([AP-11](#ap-11-view-one-of-your-applications), [PM-8](#pm-8-work-the-application-queue)); a refused write (not editable, or deleted under the caller) touches nothing.

### AP-7 Customize or revert profile answers

- **Trigger** — the customize toggle above the profile questions in the stepper, which auto-opens with the "New required profile questions were added…" callout when a required global question resolves (via `resolveGlobalAnswerValues`, `lib/utils.ts`) to no answer at all — neither an application row nor a profile value. A required question the applicant already answered on their profile does not trigger it, even with no application row yet. The toggle is always the outline button — it is never the step's filled primary, which stays reserved for Next/Submit.
- **Happy path** — toggling on unlocks the profile answers for this application only. Toggling off (**Revert to profile answers**) compares each field to its profile value (`findDivergingGlobalAnswers`, `lib/utils.ts`, order- and whitespace-sensitive); with at least one differing answer, a confirmation dialog names the count ("N customized answers will be replaced with your profile answers. This can't be undone.") before anything is written. Confirming writes each changed field back to the profile value via `createOrUpdateApplicationAnswer`, waiting on any in-flight autosave first so the revert lands last. Toast **"Reverted to profile answers"**.
- **Failure / edge**
  - No fields differ from the profile → no dialog; reverting is a no-op with the same **"Reverted to profile answers"** toast.
  - Cancelling the dialog writes nothing and leaves customize mode on.
  - Any single field's revert returns `{ error }` → that message is toasted verbatim and the field keeps its last saved value; the others still revert.
  - The batch throws → **"Failed to revert some answers"**.
- **End state** — this application's answers match the profile again. `/profile` is untouched either way — customizing never writes back to the profile.

### AP-8 Upload or remove a file answer

- **Trigger** — a `file_upload` question's file input, on `/profile` or in the stepper.
- **Happy path** — client-side checks run first, then `uploadQuestionFileAnswer` re-validates size and type, **sniffs the real MIME type from the first 8 bytes** (the browser-supplied type is spoofable and is not trusted), stores the blob privately with a random suffix, and upserts the answer inside a transaction that also touches the parent `Application` row, same as [AP-6](#ap-6-answer-application-questions). Toast **"File uploaded"**. **Remove** calls `removeQuestionFileAnswer` → toast **"File removed"**, touching the application row the same way. Either way the previous blob is reference-counted and deleted only when no answer row still points at it.
- **Failure / edge**
  - Not PDF/PNG/JPG, or the sniffed type disagrees with the extension → **"Only PDF, PNG and JPG files are allowed."**
  - Over `FILE_UPLOAD_MAX_BYTES` (4 MB) → **"File must be 4MB or smaller."**; empty file → **"Select a file to upload."** The helper text reads "PDF, PNG or JPG · up to 4MB".
  - The application left an applicant-editable status in another tab, or was decided → **"This application has already been submitted. Withdraw it to make changes."** and the freshly uploaded blob is deleted rather than orphaned.
  - Ownership miss on the application, or a question that isn't a `file_upload` on this position → the action throws → generic toast.
  - Blob storage failure → throws → generic toast; nothing is written.
- **End state** — the answer's `value` holds exactly one blob URL (or none after a remove). Orphaned blobs are swept by `cleanupOrphanedBlob`, which is best-effort and never surfaces an error.

### AP-9 Submit an application

- **Trigger** — **Submit** at the end of the stepper on `/positions/[id]/apply`.
- **Happy path** — the client validates the position fields and re-checks required globals, then waits for every pending autosave so the server reads a complete snapshot. `submitApplication` runs one transaction, read → validate → write: it re-checks ownership, status, soft-deletion and the application window, resolves every global question's value via `resolveGlobalAnswerValues` (an application row wins even when empty; no row falls back to the profile), verifies every required question with no write yet, then — only once validation passes — materializes a snapshot row for each question still missing one with a non-empty resolved value, and flips the status to `applied` with `submittedAt` and an `applicantName` snapshot. Toast **"Application submitted"**, a reduced-motion-aware confetti burst fires alongside it, and the browser replaces the URL with `/applications/[id]`.
- **Failure / edge**
  - Not applicant-editable (checked first, ahead of the window and answer checks) → **"This application has already been submitted. Withdraw it to make changes."**
  - Deleted in another tab since the draft was opened → **"You deleted this draft. Refresh the page to apply again with your answers."**
  - Position soft-deleted since the draft was created → **"This position is no longer available."**
  - Window closed while the draft sat open → **"This position is no longer accepting applications."**
  - Required **profile** questions still unanswered after resolution → "Answer these required profile questions before submitting: <labels>." — up to three labels, then "and N more". Nothing is written when this fires — validation reads only.
  - Required **position** questions unanswered → **"Please answer all required questions before submitting."**
  - A second tab submitting concurrently → the status-scoped `updateMany` matches nothing → **"This application has already been submitted. Refresh to see its current status."**
  - Any of these also sets the stepper's root error, so the message is visible after the toast dismisses. An unexpected throw → **"Something went wrong. Please try again."**
- **End state** — status `applied`, `submittedAt` set, `applicantName` frozen at the name in force at that moment. The application leaves the draft list, enters the reviewer queue ([PM-8](#pm-8-work-the-application-queue)), and is now read-only to the applicant until withdrawn. A submission receipt emails immediately ([XC-9](#xc-9-applicant-email)).

### AP-10 Track your applications

- **Trigger** — the My Applications nav item (`/applications`).
- **Happy path** — `getMyApplications(user.id)` returns the caller's non-deleted applications on published positions, ordered by `submittedAt` (not `updatedAt` — [XC-8](#xc-8-applicant-facing-status-grouping)); a draft's `submittedAt` is null, and nulls sort first, so drafts cluster at the top of the default order. The table sorts client-side by position, status, applied date, or the new **Deadline** column, and collapses to stacked cards below `md`. Each row links to the detail page and carries its primary action and row action. Every status shown is the public one — `reached_out`/`interview_scheduled`/`reviewing` all read as **Applied**.
  - **Deadline column** — every row (draft, withdrawn, or submitted) shows `position.closesAt` via `DeadlineIndicator`, computed from `getDeadlineInfo` (`lib/utils.ts`) against a server-resolved `now` passed down as a prop, never a client-side `new Date()` (that would hydration-mismatch near a tier boundary). The **Deadline** column header already says what the date is, so the cell renders the bare date with no `Closes`/`Closed` prefix — except `upcoming`, which keeps its `Opens <date>` label since a bare date there would otherwise read as the deadline itself; a position with no `closesAt` shows the same neutral "—" the table already uses for missing values. A `past` deadline stays visually distinct from an upcoming one without the word: a `CalendarX` icon and `opacity-70` dimming ahead of the date, the same plain muted form for every status regardless of tier.
  - **Urgency tiers (draft and withdrawn rows only)** — any future deadline renders bold `text-destructive-text` with the warning icon, regardless of distance: `distant` and `soon` show the bare date, `urgent` (≤ 24 hours) shows the compact countdown "Nh left" instead — the same format the widget uses, unified across both surfaces. There is no amber tier; `soon` is retained only to drive the at-risk float and the `N closing soon` count, not a distinct look. `past` (closed): the same plain muted bare date as any other status, no red — the deadline column itself no longer flags it, since the Action column now carries the prompt (below).
  - **At-risk float** — drafts or withdrawn applications with an approaching deadline (tier `soon`/`urgent`) sort to the top, nearest deadline first; everything else keeps the table's normal order. Clicking any column header (including **Deadline**) takes over the sort completely — the float never reasserts itself afterward.
- **Failure / edge**
  - Nothing yet → `EmptyState` "No applications yet" · "Browse open positions to start your first application." with a **Browse positions** button.
  - A draft shows "—" for the applied date, a `ProgressRing` beside the Draft badge (required-question completion, matching the apply page's own stepper), **Continue** as its primary action and **Delete** as its row action. On a position no longer accepting, **Continue** stays in place but is disabled, with the reason in a tooltip on hover/focus (Deadline passed / Position closed / Not open yet, from `getApplicantActionBlockedReason`); **Delete** remains.
  - A deleted draft is never in this list — deleting one ([AP-15](#ap-15-delete-a-draft)) removes its row entirely; applying to the position again ([AP-5](#ap-5-start-an-application)) is the only way it reappears.
  - A withdrawn row shows **Edit & resubmit**, disabled with the same reason tooltip once the window has closed; it has no row action, and its deadline tiers exactly as a draft's does.
  - `accepted` / `rejected` rows show "—" instead of a withdraw button.
  - Applications on soft-deleted or unpublished positions are excluded entirely.
  - A not-yet-open or past-due draft or withdrawn application never floats to the top — only an actually-open, approaching window counts as at-risk.
- **End state** — read-only.

### AP-11 View one of your applications

- **Trigger** — a position title link on `/applications`, or the redirect after submitting ([AP-9](#ap-9-submit-an-application)).
- **Happy path** — `getMyApplication(id, user.id)` is scoped to the caller with the same visibility as the list, and returns the public status ([XC-8](#xc-8-applicant-facing-status-grouping)). The header shows the position title with the status badge directly beside it, the status sentence underneath, and the primary/row actions (Continue, Edit & resubmit, Withdraw, Delete draft — whichever applies) right-aligned on that same header row; below it, "Applied <date>" (or "Draft · last saved <relative time>", from `lastSavedAt` — a draft's own `updatedAt`, now moved by every answer write ([AP-6](#ap-6-answer-application-questions)), never exposed for a submitted application) and a link to the position, then both answer groups — "Your Profile Answers" and "Your Answers for This Position" — full width. The position-answers group lists **every** live position question, in the position's own question order, whether it was answered or not: an answered row renders from its snapshotted `questionLabel`/`value`/`type`, so a retyped or relabeled question still shows the original label and value; an unanswered one shows the current question's label with "No answer" in the value slot. An answer to a since-deleted question still renders, appended after the live questions. The header's primary action follows the same rule as the list ([AP-10](#ap-10-track-your-applications)): on a draft or withdrawn application whose position is no longer accepting, Continue/Edit & resubmit is disabled with the reason in a tooltip on hover/focus, and Delete/Withdraw still render alongside it. A `short_answer` with `format: 'phone_number'` renders 10-digit and 11-digit-leading-`1` values masked as `(555) 123-4567`; anything else — international numbers, legacy shapes that don't fit the mask — renders exactly as stored.
  - **Deadline (drafts and withdrawn applications only)** — a fourth segment after the **View position** link, `DeadlineIndicator` (`variant="full"`, `emphasizeUrgency`) tiered against a server-resolved `now` — same helper and thresholds as [AP-10](#ap-10-track-your-applications). The gate is separate from the "Draft · last saved" vs "Applied" prefix above it, so a withdrawn application keeps its "Applied <date>" prefix while still gaining the deadline segment. A submitted or terminal application's meta line is unchanged; `getMyApplication`'s select already carries the fields needed, so no data-layer change.
- **Failure / edge**
  - Not the caller's, soft-deleted, or on an unpublished position → `notFound()`, so a bookmarked URL cannot outlive its list row.
  - Empty profile answers → "No profile answers saved yet."
  - The position answers group is omitted entirely only when the position has no live questions and the application has no answer to a since-deleted one; otherwise it always lists at least one row, so "No position-specific answers." no longer fires in practice.
  - An individual answer with no stored value → "No answer".
- **End state** — read-only. This is the answer of record for what was submitted.

### AP-12 Preview or download your own file answer

- **Trigger** — the filename on a file answer, on `/applications/[id]` or `/profile`, opens a preview dialog; the **Download** button next to it downloads directly.
- **Happy path** — `downloadQuestionFileAnswer` authorizes **by row and caller, never by URL**, fetches the private blob and returns it base64-encoded; the client rebuilds a `Blob`. Download turns it into an object URL and triggers a save; preview opens a dialog naming the file and renders a PNG/JPEG inline as an image or a PDF inline in an iframe, with a Download button inside the dialog as well. No route handler is involved, and the preview re-fetches (and re-authorizes) on every open.
- **Failure / edge**
  - The answer row holds no URL, or the blob is gone → **"This file is no longer available."**, and an open preview dialog closes.
  - The application is neither owned by the caller nor in their reviewer scope → the action throws → toast **"Something went wrong"**, and an open preview dialog closes.
  - A content type outside PDF/PNG/JPEG (unreachable via normal upload) → the dialog shows "This file can't be previewed here. Download it to open it on your device."
- **End state** — the file is on the user's device (Download), or was viewed and discarded (Preview, object URL revoked on close); nothing is written.

### AP-13 Withdraw an application

- **Trigger** — **Withdraw** on a `/applications` row, behind a confirmation dialog ("Your application to '<title>' will be removed from review. You can edit and resubmit it later to put it back in the queue.").
- **Happy path** — `withdrawApplication` flips the status to `withdrawn` with one scoped `updateMany`. Toast **"Application withdrawn"**; the dialog closes and the row re-renders.
- **Failure / edge**
  - Already `draft`, already `withdrawn`, or in a terminal decision state (`accepted` / `rejected`) → **"This application can no longer be withdrawn."** The button is not rendered for those statuses, so this is the stale-tab path.
  - Unexpected throw → toast **"Something went wrong"**.
- **End state** — status `withdrawn`, plus a new `ApplicationStatusEvent` recording it. It drops out of the reviewable queue but stays visible to reviewers in the `listable` scope, including later edits ([AP-14](#ap-14-edit-and-resubmit-a-withdrawn-application)). Withdrawing does **not** reset a decision **via this action**: `accepted` and `rejected` stay excluded from `withdrawApplication`'s eligible source statuses — an applicant-initiated withdraw/resubmit round-trip must never let the applicant themselves launder a reviewer's decision. That guarantee is scoped to this action alone — an admin may deliberately bypass it via `forceWithdrawApplication` ([AD-13](#ad-13-force-withdraw-an-application)), which is a different, privileged path with its own audit trail, not a gap in this one. That holds independent of the status history `ApplicationStatusEvent` now keeps ([PM-14](#pm-14-override-a-status-undo-or-review-its-history)); reviewing that history is not itself a way back out of a decision. Withdrawal sends no email ([XC-9](#xc-9-applicant-email)).

### AP-14 Edit and resubmit a withdrawn application

- **Trigger** — **Edit & resubmit** on a withdrawn row in `/applications`, which returns to `/positions/[id]/apply`.
- **Happy path** — `withdrawn` is applicant-editable, so the stepper reopens with every answer intact and editable, files included, above an info callout: "This application is withdrawn — It's out of the review queue, but reviewers can still see your answers — including edits you make here. Resubmit to put it back in the queue." Submitting runs [AP-9](#ap-9-submit-an-application) and toasts **"Application resubmitted"**. This applies identically whether the application reached `withdrawn` through the applicant's own [AP-13](#ap-13-withdraw-an-application) or through an admin's [AD-13](#ad-13-force-withdraw-an-application) — the applicant sees no difference and is not told which happened.
- **Failure / edge**
  - The window closed while it was withdrawn → the row shows **Edit & resubmit** disabled with its reason in a tooltip, rather than the button; the apply page (if reached directly) renders "Applications are closed" ("This position stopped accepting applications, so this application can no longer be edited or submitted.").
  - Every [AP-9](#ap-9-submit-an-application) failure branch applies unchanged.
- **End state** — status back to `applied` with a fresh `submittedAt` and a re-snapshotted `applicantName`. A second submission receipt emails, same as the first ([XC-9](#xc-9-applicant-email)). If the row arrived at `withdrawn` via an admin's force-withdraw of an `accepted`/`rejected` decision, this is also where that decision stops being reflected in `Application.status` — it survives only in the append-only `ApplicationStatusEvent` history ([AD-13](#ad-13-force-withdraw-an-application)).

### AP-15 Delete a draft

- **Trigger** — **Delete** on a draft row in `/applications`, behind a confirmation dialog ("Your draft application to '<title>' will be removed from My Applications. If you apply to this position again, your answers come back.").
- **Happy path** — `deleteDraftApplication` sets `deletedAt`/`deletedById` on the `Application` row in one scoped `updateMany`; neither answer table nor any uploaded file is touched. Toast **"Draft deleted"** with description "Apply to this position again to bring your answers back."
- **Failure / edge**
  - Not the caller's, not `draft`, or already deleted → **"This draft can no longer be deleted."**
  - Unexpected throw → toast **"Something went wrong"**.
- **End state** — the application is soft-deleted with every answer intact and disappears from `/applications`, every reviewer query, and every count. There is no permanent-delete path and no restore control — applying to the same position again ([AP-5](#ap-5-start-an-application)) is the only way back, and it brings the historical answers with it.

### AP-16 Sign out

- **Trigger** — **Log out** in the user menu, or **Sign out** on `/login/deactivated`.
- **Happy path** — a plain link (never a prefetching `<Link>`) to SGAuth's sign-out (`sgauthLogoutUrl`), after `posthog.reset()`. SGAuth ends the session for every SGA product and returns the user to `/positions`.
- **Failure / edge**
  - A bypass session signs out locally through `logoutBypassUser()` and goes to `/login/bypass`.
- **End state** — anonymous on every SGA product. The user keeps browsing `/positions`.

### AP-17 See which positions you've already applied to

- **Trigger** — landing on `/positions` while signed in.
- **Happy path** — `getMyApplicationsByPosition(user.id)` returns the caller's applications keyed by position id; the browse page passes each card its matching entry via `myApplication`. A matched card shows the application's status badge — including `draft` — directly beside the title, left-aligned, while the position's availability badge stays on the right where it always sits; and swaps the applicant CTA: `draft` or `withdrawn` while the position still accepts → **Continue application** (with `ProgressRing` beside the Draft badge in the card header) / **Edit & resubmit** — both to the apply stepper; every other status, including a `draft` or `withdrawn` application on a position no longer accepting, → **View application** to `/applications/[id]`, with no Apply button and no ring.
- **Failure / edge**
  - Anonymous viewer → no badge, no CTA change; the ordinary Apply/View Details pair renders.
  - A manager or admin browsing a position they manage still gets their own applicant card and marker here — the manage affordances live on [PM-2](#pm-2-see-the-positions-you-manage) and the detail page instead.
  - The marker lands on the list only — the detail page's Apply CTA stays unconditional; the apply page's existing "You've already applied" card ([AP-5](#ap-5-start-an-application)) remains the guard there.
- **End state** — read-only.

---

## Position manager (PM)

A user who manages at least one non-deleted position. Manager status is **derived**, not stored — there is no role column; `isManager` counts `Position.managers` rows. A manager who manages nothing cannot create their first position; only an admin can bootstrap them, either by assigning them in [PM-3](#pm-3-create-a-position) when creating a new position or by adding them to an existing one ([PM-6](#pm-6-add-a-manager)). Managers run every [Applicant](#applicant-ap) workflow as well; they get no dashboard completeness banner, but the apply-page block applies to them like anyone else ([XC-3](#xc-3-profile-completeness)). The sidebar gains a **Manage** group with **Manage Positions** and Applications; Positions stays under Apply, since a manager browses and applies like any other user ([AN-1](#an-1-browse-positions)).

### PM-1 See your dashboard

- **Trigger** — Home (`/`).
- **Happy path** — `ManagerDashboard` — "Overview of applications for the positions you manage." — streams a pipeline summary, the three most recent applications, three managed positions, and the manager's own applications widget. Every section is scoped to positions they manage. The pipeline summary is Total plus eight status cards (Draft leads, then the six pipeline statuses, then Withdrawn trailing) — Draft and Withdrawn are included for visibility but excluded from Total, with a caption below the grid saying so. Recent activity — a manager's own application activity as well as new applications to their managed positions — lives in the activity panel instead ([XC-10](#xc-10-activity-panel)).
- **Failure / edge** — as [AP-1](#ap-1-see-your-dashboard); an admin gets `AdminDashboard` instead.
- **End state** — each pipeline summary card opens `/manage/applications` filtered to its status; **Total** opens it unfiltered.

### PM-2 See the positions you manage

- **Trigger** — **Manage Positions** under **Manage** (`/manage/positions`).
- **Happy path** — `requireManagerOrAdminOr404()` gates the route. `getManagedPositions(user.id)` plus per-position application stats render as a **Search** toolbar (title-only, `?q=` URL state, shareable) and three sections, in order — **Open**, **Closed**, **Draft** — each with its own heading and a count of its positions (e.g. Open (5); Closed's count includes archived positions), omitted entirely when it has no positions. Grouping keys off derived availability (`groupManagedPositions`, `lib/utils.ts`): an `open` position past its `closesAt` lands under Closed, matching its "Closed" badge, not under Open. Within Open the soonest `closesAt` sorts first (nulls last); within Closed the most recently closed sorts first; within Draft, `opensAt` sorts first (nulls last). Closed nests the active/archived split — non-archived cards first, then a collapsed **Archived (N)** disclosure for anything `!isPositionActive`. A **New position** action sits in the header, under "Manage Positions" · "Track applications and edit the positions you manage." Positions you manage also keep appearing in the Open Positions list on `/positions` ([AN-1](#an-1-browse-positions)) — the browse page never filters them out. Each card's stat cluster shows **Drafts & withdrawn** beside **Submitted** (the sum of the pipeline six, matching the dashboard Total), over Applied / In progress / Accepted / Rejected, where In progress sums Reached out + Interview scheduled + Reviewing. Drafts count in **Drafts & withdrawn** only while the position is accepting applications, matching the drafts view ([PM-8](#pm-8-work-the-application-queue)). A Senate position's card, active or archived, shows a **Senate** badge beside its status badge; `/positions` does not.
- **Filtering** — client-side, title-only substring match. Sections with no matches collapse and their section-nav entry disappears. An archived match auto-expands the Archived disclosure and labels it "Archived (N of M)"; collapsing while still searching sticks until the query changes. A query matching nothing shows a single `EmptyState` with a **Clear search** action. The "Nothing closed recently" line and the toolbar count update in real time.
- **Failure / edge**
  - Not a manager or admin → `notFound()` ([XC-4](#xc-4-denial-shape)); the nav item is not rendered for them either.
  - Closed has no non-archived positions but does have archived ones → "Nothing closed recently — expand Archived below to see older positions." (hidden while filtering so only the Archived disclosure is visible).
  - Managing nothing at all (defensive; `isManager` would already have 404'd) → "No positions yet" · "Positions you manage appear here. Create one to start accepting applications." No toolbar in this state.
- **End state** — read-only. Admins who also manage positions see a split layout — see [AD-1](#ad-1-see-every-position).

### PM-3 Create a position

- **Trigger** — **New position** on `/manage/positions` or the dashboard.
- **Happy path** — `PositionCreateDialog` → `createPosition`, guarded by `requireManagerOrAdmin`. The dialog asks for only a **title** and **managers** — description, status and both dates are configured afterward on the edit page ([PM-4](#pm-4-edit-position-details)). Managers are picked with the shared `ManagerPicker` (the same search used in [PM-6](#pm-6-add-a-manager)); the caller is **not** auto-connected — an admin or manager who wants to manage what they create must add themselves, via the picker or the **Add yourself** shortcut. Every position is created `draft`, server-side, regardless of what's posted. Toast **"Position created"**; if the caller is in the selected manager list (always true for an admin, since admins can edit any position) the dialog routes to the new position's edit page, otherwise it stays on `/manage/positions` with a toast noting only its managers can see it now.
- **Failure / edge**
  - Missing title → "Title is required" inline.
  - No manager selected → **"Choose at least one manager for this position."** inline, both client-side (blocking submit) and server-side (`POSITION_MANAGERS_REQUIRED_ERROR`, for a stale tab or hand-made request); nothing is created.
  - A selected user was soft-deleted between search and submit → **"One of the selected users is no longer available."**; nothing is created.
  - Not a manager or admin → the action throws ([XC-4](#xc-4-denial-shape)); the affordance is not rendered in the first place.
  - A posted `status`, `opensAt` or `closesAt` (stale tab, hand-made request) is silently ignored — there is no such input, so the position is created `draft` with no dates regardless.
- **End state** — a `draft` `Position` with an empty description, no dates, and exactly the managers selected in the dialog — the creator only if they picked themselves. A non-admin who left themselves off cannot see or edit the position they just created; only its managers and admins can. A `draft` position is invisible to everyone else ([AN-2](#an-2-view-a-position)).

### PM-4 Edit position details

- **Trigger** — **Edit** on `/positions/[id]`, or a managed position card (`/manage/positions/[id]/edit`).
- **Happy path** — the page is a single `max-w-5xl` scroll, no tabs: one merged Details card (title, then opens/closes side by side, then description), Managers and Questions side by side, then the danger zone last. The page loads the position, then `requireListedManagerOr404` against the already-loaded managers list. Status is not a form field anywhere — it lives in the header as a badge (`PositionStatusBadge`, next to the title) plus a split-button/caret action control ([PM-3](#pm-3-create-a-position) covers create; the header actions below cover every later move). Title and description each autosave independently on blur — `updatePositionTitle`/`updatePositionDescription` — with inline **Saving…**/**Saved**/error text under the field instead of a toast (a toast per field per save would be spam); `opensAt`/`closesAt` autosave together as a pair through `updatePositionSchedule`, sharing one status line, since a single date can't be validated alone. Every autosave debounces to blur only — nothing fires mid-keystroke. Each date field shows a ghost **✕** control beside it whenever it holds a value, labeled to name its field ("Clear open date" / "Clear close date"); clicking it empties the field and commits immediately through `updatePositionSchedule`, the same as any other date edit — there is no staged, uncommitted clear. Each write revalidates the position, its detail page, the dashboard, `/applications` and `/manage/applications`, since a status flip elsewhere changes what every one of those surfaces shows.
  - **Status transitions (header actions).** The legal targets from the current status (`getPositionTransitionTargets`) render as a split button — first target primary, the rest behind a caret — always behind a confirm dialog, since a header button has none of the deliberateness a select-then-Save had. `draft` → **Open position** is always rendered (never hidden): an admin sees it enabled; a manager sees it disabled with a tooltip, "Only an admin can open this position." `open`, no applications → **Close position** + caret → **Return to draft**; with applications, **Close position** alone. `closed` → **Reopen position** is always rendered (never hidden), disabled with a tooltip when it isn't currently legal: a manager sees it disabled with "Only an admin can reopen this position."; an admin past the close date sees it disabled with "Clear or extend Closes At to reopen this position."; an admin with `closesAt` null or in the future sees it enabled. There is no **Return to draft** from `closed` — that move no longer exists. Archived → no header actions. Toasts: **"Position opened"** / **"Position closed"** / **"Position reopened"** / **"Position returned to draft"**. `updatePositionStatus` re-reads the row inside a transaction, compare-and-swaps on the exact status just read, and — for every real transition — records a `PositionStatusEvent` in the same transaction; a same-status save writes none. A `to: 'open'` event is what feeds the managers' activity-panel item ([XC-10](#xc-10-activity-panel)); it is not application activity and does not affect the archive window below.
  - **Live-edit warning.** An `open` or `closed` position — never `draft` — shows a full-width warning bar under the page title: "Changes made here are immediately visible in the live application."
  - **Senate positions.** The header shows a **Senate** badge before the status badge. Details holds only title and description, followed by two cards side by side (stacked below `md`): **Availability** (the application dates and their warnings) and **Nominations**. Nominations holds, top to bottom: a status pill (**Draft**, **Upcoming**, **Open** or **Closed**; it reads **Closed** while nominations are open but the position is not) with the status buttons beside it, any warning, **Opens At** over **Closes At**, and "15 required · set by an admin in the database" (or "Required count not set · set by an admin in the database"). Managers and admins have the same controls, and no status change confirms: `draft` → **Open nominations** (disabled with "Open the position before you open nominations." until the position is open); `open` → **Close nominations** and **Back to draft** (disabled with "Nominations can't go back to draft once someone has been nominated. Close them instead." once anyone is nominated); `closed` → **Reopen nominations** (disabled with "The nominations close date has passed. Clear or extend it to reopen nominations."). Toasts: **"Nominations opened"** / **"Nominations closed"** / **"Nominations reopened"** / **"Nominations moved back to draft"**; a refused stale request toasts the sentence above, "Nominations can't move to that status." or "The nominations status just changed. Refresh and try again." (`updateNominationsStatus`). The dates autosave on blur through `updateNominationsSchedule` with the same clear buttons, inline **Saving…**/**Saved**/error text and date rules as the application dates, and never change them. Warnings: "Nominations closed on {date}. Set a future close date to accept them again." (open, past close date); "Nobody can submit a nomination until this position is open." (open, position not open); "Choose Open nominations before {date}." (draft, future open date).
- **Failure / edge**
  - Position missing or soft-deleted → `notFound()`, checked **before** the access guard so both paths 404 identically.
  - Not a listed manager and not an admin → `notFound()`.
  - Archived (closed >30 days with no application status change since) and the caller is not an admin → the merged Details card renders as read-only text (description through `Markdown`, dates through `LocalTime`) under a warning callout ("This position is archived. It closed more than 30 days ago and no application status has changed since…"), plus a stalled-applications line and a **Review applications** link when the position still holds unresolved applications; no header actions render at all. A Senate position shows its Availability and Nominations cards read-only, the latter keeping the pill and required count with no buttons. A stale tab that autosaves anyway gets `ARCHIVED_POSITION_EDIT_ERROR`: **"This position is archived. Ask an admin if it still needs changes."** ([AD-2](#ad-2-edit-an-archived-position))
  - A manager triggering a transition **to** `open` (stale tab, hand-made request — the header's **Open position**/**Reopen position** button stays visible but disabled, never actionable) → `{ error: POSITION_OPEN_REQUIRES_ADMIN_ERROR }`: **"Only an admin can open a position. Ask an admin to publish it for you."**
  - `draft → closed`, any caller (stale tab — no header control ever offers it, since `POSITION_STATUS_TRANSITIONS` has no entry for it) → `{ error: 'A draft has never accepted applications, so there is nothing to close. Publish it first, or leave it as a draft.' }`.
  - `closed → draft`, any caller (stale tab or hand-made request — no header control ever offers it, since `POSITION_STATUS_TRANSITIONS` has no entry for it, independent of application count or `closesAt`) → `{ error: 'A closed position cannot go back to draft. Reopen it instead, or leave it closed.' }`.
  - `open → draft` once any non-deleted application exists (stale tab or a race with a concurrent first application) → `{ error: 'Someone has already started an application, so this position cannot go back to draft. Close it instead.' }`; **Return to draft** drops out of the header the moment an application exists.
  - `closed → open` with `closesAt` still in the past (stale tab, or the manager didn't clear/extend it first) → `{ error: "This position's close date has passed. Clear or extend the close date to reopen it." }`; **Reopen position** stays visible but disabled, reading the position's stored `closesAt` — never a value from the request — with the same message in its tooltip.
  - A concurrent save changed the position's status between load and submit (the compare-and-swap's `updateMany` matches zero rows, and a re-read shows a different status than the one this request started from) → `{ error: POSITION_STATUS_CHANGED_ERROR }`: **"This position just changed. Refresh to see its current status."**
  - `opensAt` or `closesAt` **changed** to a date before today → the same past-date messages as [PM-3](#pm-3-create-a-position), checked against the position's own previous dates. An untouched past date on an already-open position saves normally — the rule only fires on a date the manager actually changed. A partially-typed date reads as empty to the form but the browser reports it as `badInput`; on blur that shows "This date is incomplete. Finish it, or use Clear to remove it." inline instead of committing, so a stray incomplete keystroke can no longer save as a silent clear — only a genuinely empty field clears. Clicking Clear on one date while the other is still incomplete never changes the clicked field — it shows "Not cleared — finish or clear the other date first." on the clicked field, since the pair only ever commits together. Clearing `closesAt` on an open position makes it accept applications indefinitely; clearing it on a closed position drops the `closesAtPast` block and re-enables **Reopen position** without a reload.
  - An empty title on blur → "Title is required" inline; nothing saves, the header keeps showing the last-saved title.
  - Deleted between render and an autosave → **"This position no longer exists."**, shown inline on the field, not a toast.
  - Unexpected throw during an autosave → the generic toast; a header-action throw does the same.
  - Status `open` with a `closesAt` already past → a warning callout at the top of the Details card ("Applicants see this position as Closed…"), naming the passed date and offering both remedies (extend `closesAt`, or use **Close position** to make that explicit).
  - Status `draft` with a `closesAt` already past → the same spot shows a warning callout ("This position was scheduled to close…"), naming the passed close date and offering both remedies (give it a future close date, or — role-aware — an admin sees "choose Open position to open it now", a manager sees "ask an admin to open it"). Status `draft` with an `opensAt` already past (no stale `closesAt`) → a simpler callout with no date: "This position is still a draft, applicants cannot see it. Ask an admin to open it." — the open date is already visible in the availability section, and opening always requires an admin regardless of who's reading, so no role-aware branch is needed here. Mutually exclusive with the `open`-past-`closesAt` case above (they gate on different statuses).
  - Status `draft` with an Opens At **strictly after today** — reactive to the typed form value, before blur and autosave — shows a role-aware warning callout under the Opens At/Closes At grid ("This position won't open on {date}."), naming the date and, role-aware, telling an admin to choose **Open position** or telling a manager to ask an admin; it disappears the moment the field is cleared or the position is opened, and never appears alongside the past-date callout above (that one fires at today or earlier). The Opens At description itself also becomes draft-aware once a date is set — "Once this position is open, applications open at 12:00 AM Eastern on this day." — so it never contradicts the callout.
- **Confirmations** — every header transition confirms first (there is no "just Save" anymore): **Open position** — "It becomes visible on the positions list. Applications open on its open date, or immediately if it has none." **Close position** (only when unresolved applications exist): "N applications are still in progress. Closing stops new applications; the ones you have stay reviewable." — otherwise "New applications stop immediately. Everything already submitted stays reviewable." **Reopen position** — "This position becomes listed and applyable again. Existing applications and decisions are unchanged." **Return to draft** — "Applicants stop seeing it entirely and no one can apply. You can publish it again later." All trap focus, Escape cancels (suppressed while pending), and focus returns to the trigger on close.
- **End state** — the position's fields, status and window are updated field by field; only an admin's flip to `open` publishes it, a draft can never become closed directly, a closed position can never return to draft directly, unpublishing from `open` is one-way once an application exists, and a stale `open` or `draft` position past its relevant date keeps its warning callout until the date is moved forward or the status is changed.

### PM-5 Manage position questions

- **Trigger** — the Questions section on `/manage/positions/[id]/edit`, at the bottom of the page.
- **Happy path** — `createPositionQuestion` appends at `max(order) + 1` inside a transaction (so concurrent inserts can't collide on order); `updatePositionQuestion` and `deletePositionQuestion` both scope their write to the `positionId` to prevent cross-position IDOR, and delete is a soft delete. Toasts **"Question added"**, **"Question updated"**, **"Question deleted"**.
- **Failure / edge**
  - Validation — a missing label ("Label is required"), a choice question with no options ("At least one option is required for choice questions"), options or `allowOther` on a non-choice type, more than `QUESTION_MAX_OPTIONS` (50), an option over 200 characters, or a format on a non-`short_answer` type ("Format is only available for short-answer questions") → the first zod issue's message, verbatim.
  - Archived position → `ARCHIVED_POSITION_EDIT_ERROR` from all three actions.
  - No access to the position → the action throws.
  - The question was deleted in another tab → **"This question no longer exists."**
  - Already-submitted applications are unaffected: every answer carries its own `questionLabel` snapshot ([AP-6](#ap-6-answer-application-questions)).
- **End state** — the position's question set changes for **new and in-progress** applications. A new required question blocks submit until answered ([AP-9](#ap-9-submit-an-application)).

### PM-6 Add a manager

- **Trigger** — the Managers section on `/manage/positions/[id]/edit`.
- **Happy path** — typing searches through `searchUsers` (gated to managers/admins, name or email, case-insensitive, capped at 10 results, and it returns display name + email only — never the user id). Picking a result calls `addPositionManager`, which authenticates, checks the position exists, checks access, checks editability, resolves the target by email, and connects them. Toast **"Manager added"**; `/positions`, `/manage/positions` and `/users` are revalidated too, since membership drives all three.
- **Failure / edge**
  - Query over 200 characters → **"Search is limited to 200 characters."**; an empty query returns no results without querying.
  - Position deleted since render → **"This position no longer exists."**
  - Archived position and the caller is not an admin → `ARCHIVED_POSITION_EDIT_ERROR`: **"This position is archived. Ask an admin if it still needs changes."** The Managers section renders read-only for this position (no search box) instead of reaching the action at all ([AD-2](#ad-2-edit-an-archived-position)).
  - The picked user was deactivated in the meantime → **"That user is no longer available."** (never a raw Prisma error).
  - Caller lacks access to the position → the action throws.
  - Unexpected throw → **"Something went wrong. Please try again."**
- **End state** — the target manages this position. If it was their first, they become a manager platform-wide: the Manage nav group and position creation unlock for them.

### PM-7 Remove a manager

- **Trigger** — the remove control next to a manager in the Managers section.
- **Happy path** — `removePositionManager` disconnects them. Toast **"Manager removed"**.
- **Failure / edge**
  - Removing yourself as a non-admin → **"You cannot remove yourself as a manager. Ask an admin to do it."** Admins are exempt.
  - Position deleted since render → **"This position no longer exists."**
  - Archived position → `ARCHIVED_POSITION_EDIT_ERROR`, same gate as [PM-6](#pm-6-add-a-manager); the read-only view draws no remove buttons at all.
  - No access → throws.
- **End state** — the user no longer manages this position. If it was their last, they lose manager status entirely — including the Manage nav and the ability to create positions.

### PM-8 Work the application queue

- **Trigger** — Applications under **Manage** (`/manage/applications`), or the **Applications** button on a managed position, which pre-applies `?positionId=`.
- **Happy path** — `requireManagerOrAdminOr404` gates the role (the `(auth)` layout only gates profile completeness). URL state is `nuqs` (`lib/search-params.ts`): each filter is a repeated param (`?status=a&status=b`), parsed by an allow-list/id parser that drops an invalid or oversized entry individually, so one malformed value never sinks the rest. The toolbar offers a multi-select position filter ("All positions", searchable), a multi-select applicant filter ("All applicants", searchable), a multi-select status filter ("All statuses", now including "Draft" and "Withdrawn" — picking several reads "N statuses" on the trigger), a debounced search over "Name, email, position, or date" — the date field accepts: `2026` (year), `Sep 2026` / `September 2026` / `9/2026` (month), `Sep 29, 2026` / `Sep 29 2026` / `9/29/2026` (day), and `September` / `Sep 29` (that month or day across the last `DATE_SEARCH_YEAR_SPAN` = 10 org years); `2026 Sep` also works; boundaries are in org time (America/New_York); an unparseable date falls back to the name/email/title match only, **Clear filters**, and sortable columns (date, name, status). Non-draft results are scoped by `buildApplicationWhere(user, 'listable')` — a manager sees only their positions' applications (withdrawn rows are kept). The position title in each row links to `/positions/[id]`. The applicant option list (`getReviewableApplicants`) is scoped the same way the results are, so a manager only ever sees applicants who applied to positions they manage. Every non-draft row — `accepted`, `rejected`, `withdrawn`, and the rest — renders the same `⋯` opening the shared `ApplicationStatusMenu` ([PM-11](#pm-11-move-one-application-through-the-status-path)): the four unresolved statuses get the next step as the first item instead of hoisted, then **See more**, with no separator between the next step and Reject when the next step already is Accept (`reviewing`); every other status gets a See-more-only menu with no leading separator, so history is reachable from every row, not just the unresolved ones. `draft` rows, in the merged "All statuses" view, get no `⋯` at all — a draft has no reviewer transition and no history to see. The row's `aria-label` reflects that split — "Change status for <name>" where a move is still possible, "Status history for <name>" for `withdrawn`. Opening the dialog via **See more** calls the read-only `loadApplicationStatusHistory` action since the table has no pre-fetched history per row, showing the dialog's loading skeleton while the fetch is in flight.
  - **Drafts.** With no status selected, or a status selection that mixes **Draft** with a submitted status, drafts merge into the same table instead of needing an exclusive Draft filter to be seen: `getAllDraftApplications` and `getAllApplications` run in parallel, unpaginated, are merged into one array, and that merged array is sorted by `compareMergedApplicationRows` — a comparator mirroring the DB-level `buildApplicationListOrderBy` ordering (a draft's `submittedAt` is null and it has no `status` column at all, so it compares as null/`'draft'`) — before being paginated in memory; with no explicit sort, this clusters drafts at the front (newest `updatedAt` first) ahead of the rest (newest `submittedAt` first), and toggling any sortable column (Name, Submitted, Status) reorders drafts and applications together as one list. Each draft row renders inertly within the regular columns rather than swapping the table's shape: no checkbox, no link on the applicant name (the detail page still 404s a draft), a plain **Draft** status badge with a `ProgressRing` beside it (required-question completion — a count, not the answers themselves) and no `⋯` at all (a draft has no reviewer transition and no history to see), and `updatedAt` in the date column in place of `submittedAt`. The status filter's **Draft** option carries no count, just the label. Picking **Draft** alone narrows to a pure drafts view instead, unchanged from before except for one addition: `getDraftApplications` — identity and timestamps only, scoped to positions still accepting applications (`buildAcceptingPositionWhere`) combined with `buildReviewablePositionWhere(user)`, plus `status: 'draft'`, never `buildApplicationWhere`; drafts whose position has `status: 'closed'`, or is `open` but past `closesAt` or before `opensAt`, are excluded because they cannot be submitted now (one waiting on `opensAt` reappears once the position opens) — with its own two-column swap (**Started**/**Last updated** in place of Status/Submitted) plus a **Progress** column between Position and Started (the same `ProgressRing`, not sortable), no checkbox/`⋯`/link on any row, and the bulk bar never appearing. **Last updated** is the draft's own `updatedAt`, moved by every answer write ([AP-6](#ap-6-answer-application-questions), [AP-8](#ap-8-upload-or-remove-a-file-answer)) rather than frozen at `createdAt`, and renders as a relative time (`Just now`/`Nm ago`/`Nh ago`/`Nd ago`, falling back to the absolute date past a week) so same-day edits are still visible; **Started** stays an absolute date — that dedicated view has no status column to host a control, and every row in it is a draft with provably identical (empty) history. Whenever the selection explicitly includes **Draft** — alone or mixed with a submitted status — a muted line directly above the table states the privacy boundary: "You can see who started an application and how far along it is, not what they've written. Draft answers stay private until the applicant submits." — it's contextual, not a persistent page-level notice; the drafts-only column layout above applies only to the exclusive selection. Choosing one or more statuses that exclude Draft leaves drafts out entirely. `/manage/applications/[id]` 404s for a draft in every case.
- **Failure / edge**
  - Not a manager or admin → `notFound()`.
  - More than 100 matches → the list is truncated to 100 and the toolbar says so; there is no pagination.
  - No matches with filters active → the table's filtered empty state; with none active → the plain empty state. Same split for the drafts view: "No drafts match these filters" with **Clear filters** back to the unfiltered drafts view, or "No drafts in progress" when there simply are none.
  - An unparseable filter value is dropped silently rather than erroring.
  - The history fetch fails → the dialog reads "Couldn't load the history. Close this and try again." plus an error toast.
- **End state** — read-only; the filter state lives in the URL and is shareable.

### PM-9 Open an application for review

- **Trigger** — a row on `/manage/applications` (`/manage/applications/[id]`).
- **Happy path** — `getApplicationForReview(id, user)` uses the `listable` scope — withdrawn rows are kept, drafts are not — and `getApplicationStatusHistory(id, user)` fetches alongside it. The page shows a "Back to Applications" link, then a header row with the applicant's snapshotted name and status badge together, their email underneath, and a header action appropriate to status, right-aligned on that same row — a split button for the four unresolved statuses (its caret dropdown ends in **See more**, which opens the status dialog), or for terminal decisions and non-reviewable statuses alike, the same explanatory note plus a standalone caret whose dropdown menu also ends in **See more** — there is no separate standalone `⋯` for any status, since that would be a second control shape doing the same job as the caret; below it, a linked position title and the applied date, then an "Other Applications" section (`getApplicantOtherApplications`) followed by the profile and position answer groups, then an "Email History" section (`getApplicationEmailHistory`) last, each full width. The "Other Applications" section lists this applicant's other applications platform-wide — including positions the viewer doesn't manage — with precise status, applied date, and the position title linked to `/positions/[id]`; a row links to `/manage/applications/[id]` only when the viewer can actually open it (admin, or a manager of that position) — otherwise the row shows no link at all. The position-answers group lists **every** live position question, in the position's own question order, whether it was answered or not: an answered row renders from its snapshotted `questionLabel`/`value`/`type`, so a question retyped or relabeled after submission still shows the original label and value; an unanswered one shows the current question's label with "No answer" in the value slot. An answer to a since-deleted question still renders, appended after the live questions. A `short_answer` with `format: 'phone_number'` renders 10-digit and 11-digit-leading-`1` values masked as `(555) 123-4567`, same as [AP-11](#ap-11-view-one-of-your-applications); anything else renders exactly as stored. The "Email History" section lists every `EmailLog` row for this application — subject, a status badge, and a meta line of `{Template label} · {timestamp} · {status description}` (`getEmailLogOccurredAt`) — through the same `listable` scope as the rest of the page, applied through the `application` relation; OTP rows never appear, since they're written with no `applicationId` and so can never match the equality filter (no template filter exists to be forgotten or bypassed). The template label is what tells `application_accepted` and `application_rejected` apart here, since both now render an identical subject ([XC-9](#xc-9-applicant-email)). `sent` is shown distinctly from `delivered` — a sentence under the timestamp states that delivery isn't confirmed yet, since a provider hand-off is not proof of receipt. See `PERMISSIONS.md` → "Cross-scope disclosure" for the authorization rule. A manager working this queue may separately receive a daily digest of new arrivals or a weekly reminder of everything still unresolved across their positions ([XC-10](#xc-10-manager-digests)) — neither email is tied to any one application, so neither appears in this page's Email History section.
- **Failure / edge**
  - Outside the caller's scope, a draft, or missing → `notFound()`; unauthorized and missing are indistinguishable.
  - The applicant renamed themselves since submitting → the heading reads "<snapshotted name> (<current name>)".
  - Empty profile answers → "No profile answers."
  - The position answers group is omitted entirely only when the position has no live questions and the application has no answer to a since-deleted one; otherwise it always lists at least one row, so "No position-specific answers." no longer fires in practice.
  - An individual answer with no stored value → "No answer".
  - `withdrawn` → the header shows the note "This application was withdrawn by the applicant and can no longer be updated." plus the caret (history-only) in place of a move control.
  - `accepted` / `rejected` → the note from `TERMINAL_DECISION_STATUS_NOTES`: "Accepted. The applicant can no longer withdraw this application." (and the `rejected` twin), plus the same caret used everywhere else, in place of the split button — there's no next step to make primary. Move-backs from either no longer render inline — they're reachable only through the status dialog's any-status Select ([PM-14](#pm-14-override-a-status-undo-or-review-its-history)).
  - The applicant has no other applications (the common case early on) → "No other applications" / "This is the only position this applicant has applied to recently."
  - No `EmailLog` row carries this application's id → "No emails yet" / "Nothing has been emailed to this applicant about this application."
  - A bounced row → a badge and sentence distinct from a delivered row, and further distinct by bounce type: "The address rejected it permanently — the applicant did not receive this." (`Permanent`) vs. "Temporarily undeliverable — the applicant did not receive this." (`Transient`, or anything else).
  - A decision email queued by [PM-14](#pm-14-override-a-status-undo-or-review-its-history)'s ~10-second self-managed delay, not yet sent → shown as **Scheduled**, with the sentence "Not sent yet. Changing this application's status again cancels it."
- **End state** — read-only until a transition is made.

### PM-10 Preview or download an applicant's file answer

- **Trigger** — the filename on a file answer on `/manage/applications/[id]` opens the same preview dialog; the **Download** button next to it downloads directly.
- **Happy path** — same action, same rendering, and same by-row authorization as [AP-12](#ap-12-preview-or-download-your-own-file-answer); a reviewer qualifies through the position-manager branch of the scope rather than ownership.
- **Failure / edge** — as [AP-12](#ap-12-preview-or-download-your-own-file-answer). An application outside the reviewer's scope throws rather than returning a message.
- **End state** — the file is on the reviewer's device (Download), or was viewed and discarded (Preview); nothing is written.

### PM-11 Move one application through the status path

- **Trigger** — the split button in the detail page header.
- **Happy path** — `APPLICATION_STATUS_PATH` is the single source of truth for "what's next"; `getNextApplicationStatus(from)` reads it. The main action is always the next path step: `applied` → **Mark reached out**; `reached_out` → **Interview scheduled**; `interview_scheduled` → **Move to reviewing**; `reviewing` → **Accept** (its next step on the path — there's no separate "move forward" for a status already under review). The caret's items come from the shared `ApplicationStatusMenu` component (`getApplicationStatusMenu`, `lib/constants.ts`) with the next step hoisted out, so it starts at the decisions group: Accept and Reject, deduped against whatever's already the main action — `reviewing`'s caret therefore holds only Reject — then a separator and **See more** (opens the dialog, [PM-14](#pm-14-override-a-status-undo-or-review-its-history)). Accept and Reject are offered from every one of the four unresolved statuses, symmetric. Move-backs never appear in this control — the one-click skips the old graph offered (`applied → reviewing`, `reached_out → reviewing`) are gone too; both are reachable only through the status dialog's any-status Select. `updateApplicationStatus` re-reads the row inside a transaction, compare-and-swaps on the exact status just read, and records an `ApplicationStatusEvent` in the same transaction. Toast **"Moved to <label>"**; a move to `accepted` also fires a reduced-motion-aware confetti burst for the acting reviewer only (no notification to the applicant). Accepting or rejecting confirms first: the dialog names the consequence, the email, and the applicant's address — _"Are you sure you want to accept/reject {Name}? They'll see Accepted/Rejected on their application and can no longer withdraw it. An email will be sent to {email}. Undo within 10 seconds to cancel."_ — and its confirm button names the send: **Accept and Send Email** / **Reject and Send Email**. On success, that same toast carries a Gmail-style **Undo** action for the ~10-second window the email is still cancellable, calling back into the same override path with the prior status as the target ([XC-9](#xc-9-applicant-email)).
- **Failure / edge**
  - The target already matches the current status (a stale render) → **"This application is already <label>."**
  - The status changed since the page rendered → "This application is now <label>, so that move is no longer available. Refresh to see the current options."
  - The status changed between the check and the write → **"This application just changed. Refresh to see its current status."**
  - The application is outside the caller's reviewable scope → the action throws (IDOR-shaped, unreachable from the UI) → generic toast.
  - `draft` and `withdrawn` render the header's note copy plus the caret instead of a move control; `accepted`/`rejected` render the terminal-decision note plus the same caret — none of the four renders the split button.
- **End state** — the new status, plus one `ApplicationStatusEvent` row recording it; `/manage/applications` and the detail page are revalidated. `accepted`/`rejected` also remove the applicant's ability to withdraw ([AP-13](#ap-13-withdraw-an-application)). A decision email waits 10 self-managed seconds before ever reaching Resend, cancellable by any further status change to the same application, including the toast's own Undo ([XC-9](#xc-9-applicant-email)).

### PM-12 Move several applications at once

- **Trigger** — selecting rows on `/manage/applications`, then a target status in the bulk bar, behind a confirmation.
- **Happy path** — the target Select offers all six reviewer statuses. `updateApplicationStatuses` dedupes the ids, reads each eligible row's current status, then compare-and-swaps every row inside one transaction so the target set cannot drift mid-write, recording one `ApplicationStatusEvent` per row actually moved. Eligibility is any reviewer status but the target itself, excluding `draft`/`withdrawn` — the forward-only restriction is retired, so a backward move or a flip of a final decision both apply in bulk now. Before anything is written, the confirmation states the split computed by `summarizeBulkStatusChange` (`lib/utils.ts`, via `getApplicationStatusRank`): "N will move forward.", "M will move backward.", "K will change a final decision — it's currently Accepted or Rejected.", "J skipped — drafts, withdrawn, or already <Target>.", plus a line about applicant visibility: "Applicants will see this decision on their application." when the target itself is Accepted/Rejected; when the target isn't a decision but the batch reverses one, "Applicants whose decision is reversed will see this change; the rest still show as Applied."; only when the batch has no final-decision rows at all does it read "Applicants won't see this change — every in-review application shows as Applied to them." (`summary.applicantVisible`). When the target is `accepted`/`rejected`, the confirmation additionally carries a prominent callout above that split, adapting [PM-11](#pm-11-move-one-application-through-the-status-path)'s single-decision copy for the count: _"N applications will be emailed. They'll see Accepted/Rejected on their application and can no longer withdraw it. Undo within 10 seconds to cancel."_ — and the confirm button names the send — "Reject N and send email" / "Accept N and send email" — so the last click is unambiguous, the same warning for every reviewer, manager or admin ([XC-9](#xc-9-applicant-email)). On success, the toast **"Updated N application(s)"** carries the same Gmail-style **Undo** action as the single-move path for the ~10-second window, reverting each row to its own individual prior status rather than one shared target ([XC-9](#xc-9-applicant-email)); deliberately no confetti here — bulk moves many rows at once with no single moment to animate ([PM-11](#pm-11-move-one-application-through-the-status-path) has the single-row burst).
- **Failure / edge**
  - Some ids ineligible → **"Updated N of M applications"** with the description "N skipped — drafts, withdrawn, or already <Target>."
  - None eligible → "None of the selected applications can move to <label> — they're already there, or they're drafts or withdrawn."
  - More than 100 ids, or an empty selection → `{ error: 'Invalid input' }`.
  - Unexpected throw → **"Something went wrong. Please try again."**
- **End state** — the eligible rows move — forward, backward, or a flipped decision — each with its own new `ApplicationStatusEvent`; the rest are untouched and counted as skipped. A bulk accept/reject also waits 10 self-managed seconds before emailing every moved applicant together, cancellable within that window via the toast's Undo, which reverts each row to its own prior status ([XC-9](#xc-9-applicant-email)).

### PM-13 Reorder position questions

- **Trigger** — the drag handle on a question card, Questions section on `/manage/positions/[id]/edit`.
- **Happy path** — the list is wrapped in a shared `SortableProvider` (dnd-kit); dropping a card calls `reorderPositionQuestions` with the full ordered id list, which renumbers every live question `1..N` in one transaction. The new order shows immediately (`useOptimistic`) while the write is in flight. Toast **"Order saved"**.
- **Failure / edge**
  - The id set changed since the page loaded (a question added or deleted in another tab) → **"The question list changed since this page loaded. Refresh and try reordering again."**; the list reverts to the server's order.
  - Archived position → `ARCHIVED_POSITION_EDIT_ERROR`, same gate as [PM-5](#pm-5-manage-position-questions); the read-only view draws no handles at all.
  - No access to the position → the action throws.
  - Unexpected throw → **"Something went wrong. Please try again."**
  - A card in inline-edit mode has no handle and can't be picked up; every other card still reorders around it.
  - Full keyboard support — Space/Enter picks up, arrows move, Space/Enter drops, Escape cancels — each step announced to screen readers ("Picked up …", "… moved to position N of M.").
- **End state** — new and in-progress applications see the new order immediately ([AP-6](#ap-6-answer-application-questions)). Already-submitted applications are unaffected: answers render in the order they were answered, not question order, so a later reorder never re-sequences a reviewer's view of a submitted application.

### PM-14 Override a status, undo, or review its history

- **Trigger** — on the detail page, the split button's caret **See more** item for the four unresolved statuses, or the standalone caret's **See more** item for terminal decisions and non-reviewable statuses alike; on a table row ([PM-8](#pm-8-work-the-application-queue)), **See more** at the end of the `⋯` menu, from any non-draft status including `accepted`/`rejected`/`withdrawn` (a draft row has no `⋯` and so no route into this dialog from the table).
- **Happy path** — the dialog shows two or three stacked regions. **Change status** — a `Select` over every reviewer status except the current one, plus **Apply**; this is the only route to any backward move (`reviewing → interview_scheduled`, `accepted`/`rejected → reviewing`, etc.) and to any other off-path target, going through `updateApplicationStatus` with `override: true`, which bypasses `isAllowedApplicationStatusTransition` but still authenticates, scopes to the caller's reviewable positions, and CAS-writes the row plus its event in one transaction. Choosing `accepted`/`rejected` shows the same 10-second delayed-send warning as the quick actions before Apply, and on success surfaces the same toast **Undo** action described in [PM-11](#pm-11-move-one-application-through-the-status-path) ([XC-9](#xc-9-applicant-email)) — there's no separate "Undo last change" control in this dialog; reverting any move, decision or not, is just a second **Change status** pick back to the prior value. **Force withdraw** — admin-only, hidden entirely for a manager or for `draft`/`withdrawn`: a destructive block below Change status, above History, described in full at [AD-13](#ad-13-force-withdraw-an-application). **History** — every `ApplicationStatusEvent` for the application, newest first, each row showing `<From> → <To>`, the actor's name, and the time; a row with no `from` (the one-time migration backfill) reads "Status recorded as <To> · before history tracking" instead. Opened from the detail page, history arrives pre-fetched; opened from a table row, the dialog opens immediately and shows three skeleton rows in an `aria-busy` region while `loadApplicationStatusHistory` fetches, re-fetching on every open. Accept/Reject picked from the Select still confirm through the same `ConfirmDialog` as the header's quick actions, and a resulting move to `accepted` fires the same reduced-motion-aware confetti burst as [PM-11](#pm-11-move-one-application-through-the-status-path), for the acting reviewer only, while the dialog is still open.
- **Failure / edge**
  - The target already matches the current status → **"This application is already <label>."**
  - The row changed since the dialog opened → **"This application just changed. Refresh to see its current status."**
  - `draft`/`withdrawn` → the dialog renders **history only**; Change status is hidden, since the override path is `reviewable`-scoped and would throw. Its description reads the same non-reviewable note shown beside the control (`NON_REVIEWABLE_APPLICATION_STATUS_NOTES`) instead of promising a Change status section that isn't there.
  - No events at all (an application created outside the app's own write paths, e.g. a fixture or seed) → "No status changes recorded yet." instead of an empty list.
  - The table row's history fetch fails → "Couldn't load the history. Close this and try again." plus an error toast.
  - Unexpected throw → generic toast.
- **End state** — the dialog stays open after a successful change so the reviewer watches the new row land in the timeline; the header, `/manage/applications`, and this page are all revalidated.

### Known open

- `/manage/applications` truncates at 100 rows with no pagination or cursor — the toolbar reports the truncation but there is no way to reach row 101 except by filtering.

---

## Admin (AD)

An admin is a **manager on every position**: every [Position manager](#position-manager-pm) workflow applies unchanged, with the scope widened from "positions I manage" to all of them (`buildReviewablePositionWhere`), and draft positions visible everywhere. Admins are exempt from the archived-position edit block ([PM-4](#pm-4-edit-position-details)) and from the self-removal rule ([PM-7](#pm-7-remove-a-manager)). Admins alone may set a position to `open`, from `draft` or `closed` ([PM-4](#pm-4-edit-position-details)) — publishing is a permission, not a workflow: no queue, no approve/reject, and the only signal back to the manager is an activity-panel item ([XC-10](#xc-10-activity-panel)). This section covers only the admin-exclusive surfaces. The sidebar gains a **Settings** group with **Users**, **Global Questions** and **Email Log**, alongside the **Manage** group with **Manage Positions** and Applications a manager already sees ([PM intro](#position-manager-pm)). The activity panel's `all` scope follows the same widening — an admin's reviewer group covers every published position, alongside their own application activity ([XC-10](#xc-10-activity-panel)).

### AD-1 See every position

- **Trigger** — **Manage Positions** under **Manage** (`/manage/positions`).
- **Happy path** — when the admin manages no positions themselves (`getManagedPositions` is empty), the page renders exactly as today: a single `ManagedPositionsSection` Open/Closed/Draft grouping scoped to every position via `getAdminPositions()`, under an "All Positions" heading and "Every position, with its application stats." description. When the admin manages at least one position, both lists are fetched in parallel (`getAdminPositions` + `getManagedPositions`) and the page renders under "Manage Positions", **Positions You Manage (n)** shows only the managed positions, keeping its nested Open/Closed/Draft grouping (`h3`, `managed-` ids, not in the sidebar nav); then an **All Other Positions (n)** heading (in the page only, not the sidebar nav) over top-level **Open**, **Closed** and **Draft**, which hold every position from `getAdminPositions` not in the managed set. Open, Closed and Draft are sidebar nav entries, and an empty group is omitted. Application stats come from one `getPositionApplicationStats` call over the union of both lists' ids, since `getManagedPositions` has no closed-age window and may surface archived positions that `getAdminPositions` drops.
- **Failure / edge**
  - No positions at all (admin manages none) → `EmptyState` "No positions yet" · "Create your first position to start accepting applications." with the create action.
  - Admin manages every listed position → only Positions You Manage renders, with no All Other Positions heading or top-level groups and a one-entry nav (so no sub-nav); the description reads "Every position is one you manage."
  - A search with no managed matches collapses Positions You Manage, dropping its nav entry.
  - A draft position's detail page carries the callout "This position is a draft. Only its managers and admins can see this page. Set it to Open in Edit to make it visible to applicants."
- **End state** — read-only.

### AD-2 Edit an archived position

- **Trigger** — `/manage/positions/[id]/edit` for a position closed more than 30 days ago with no application status change since.
- **Happy path** — `checkPositionEditable` returns true for an admin, so the autosaving Details card (title, availability, description), the question actions, and the managers section all render normally where a manager would see read-only text, the read-only question list, and the read-only managers list, respectively, under the warning callout ([PM-4](#pm-4-edit-position-details), [PM-5](#pm-5-manage-position-questions), [PM-6](#pm-6-add-a-manager)).
- **Failure / edge** — as [PM-4](#pm-4-edit-position-details); the archived branch simply does not fire.
- **End state** — as [PM-4](#pm-4-edit-position-details).

### AD-3 Delete a position

- **Trigger** — the Delete Position card at the bottom of `/manage/positions/[id]/edit`, rendered only for admins.
- **Happy path** — the card states "Deleting hides this position everywhere — the positions list, search results and any direct link. This can't be undone from the app." The confirmation names the position and, when relevant, adds "N unsubmitted draft applications will disappear too." `deletePosition` soft-deletes with the blocking condition folded into the `where`, so the check and the write are one atomic statement. Toast **"Position deleted"**. Deleting a position that was `open` or `closed` (not `draft`) signals its managers with an unlinked "\<title\> was deleted" activity-panel item, derived from `deletedAt`; its earlier opened/closed/deadline-close rows persist too, also unlinked ([XC-10](#xc-10-activity-panel)); a deleted draft produces no row.
- **Failure / edge**
  - Any non-draft application exists → the button is disabled, and a stale tab that posts anyway gets `POSITION_DELETE_BLOCKED_ERROR`: **"This position has applications, so it can't be deleted. Close it instead."**
  - Already deleted → **"This position no longer exists."**
  - Non-admin → `requireAdmin` throws; the card is not rendered for them at all.
  - Unexpected throw → **"Something went wrong. Please try again."**
- **End state** — `deletedAt` set. The position, its detail page and its applications vanish from every surface — including `/applications` for anyone who had a draft on it.

### AD-4 Create a global question

- **Trigger** — **New Question** on `/global-questions` ("Questions every applicant answers once; shared across all applications.").
- **Happy path** — `requireAdmin`, then `createGlobalQuestion` appends at `max(order) + 1` inside a transaction. Toast **"Question created"**; `/global-questions` and `/profile` are both revalidated.
- **Failure / edge**
  - Validation failures return the first zod issue verbatim — same rules as [PM-5](#pm-5-manage-position-questions).
  - Non-admin → the action throws; the page itself is `requireAdminOr404`.
- **End state** — every applicant now sees the question on `/profile`. **In-progress drafts are not stranded:** a required new question with no application row and no profile answer opens the stepper in customize mode with it highlighted ([AP-6](#ap-6-answer-application-questions)), and `submitApplication` resolves it from the profile at submit or blocks with "Answer these required profile questions before submitting: …" ([AP-9](#ap-9-submit-an-application)). Already-submitted applications are untouched.

### AD-5 Edit a global question

- **Trigger** — the edit control on a `/global-questions` row.
- **Happy path** — `updateGlobalQuestion` checks the question still exists, then updates label, type, required, options, `allowOther` and format. Toast **"Question updated"**.
- **Failure / edge**
  - Deleted in another tab → **"This question no longer exists."**
  - Validation → the first zod issue.
  - Existing answers are **not** re-validated against the new shape; each answer keeps the `questionLabel`/`questionType` it snapshotted, so reviewers still see the question as it was asked and rendered under the shape it was saved as, even after a type change.
- **End state** — the question changes for `/profile` and for every in-progress application.

### AD-6 Delete a global question

- **Trigger** — the delete control on a `/global-questions` row.
- **Happy path** — `deleteGlobalQuestion` soft-deletes it. Toast **"Question deleted"**; `/global-questions` and `/profile` revalidate.
- **Failure / edge**
  - Already deleted → **"This question no longer exists."**
  - Unexpected throw → **"Something went wrong. Please try again."**
- **End state** — the question disappears from `/profile` and from every stepper. Existing answer rows survive with their label snapshots, so submitted applications still read correctly.

### AD-7 Create a user

- **Trigger** — **Create user** on `/users` ("Manage platform accounts and admin access."). Hidden, and `createUser` throws, once `APLIO_READ_CUTOVER_AT` has passed.
- **Happy path** — `createUser` (behind `requireAdmin`) lowercases the email and inserts the user with the optional name and admin flag. Toast **"User created."**, or **"Admin user created."** when the admin box was checked.
- **Failure / edge**
  - Email already in use → **"A user with this email already exists."** The pre-check is racy; the `P2002` catch is what actually guarantees uniqueness, and it returns the same message.
  - The email belongs to a deactivated account → **"That email belongs to a deactivated account. Reactivating requires a direct database change — contact engineering."** Deactivation intentionally keeps the email so it is not freed for reuse.
  - Invalid email → "Enter a valid email address."
  - Non-admin → throws; the page is `requireAdminOr404`.
- **End state** — a `User` row exists before that person has ever signed in; their first SGAuth sign-in links this row by address rather than creating a new one, so the name survives. The admin box is provisional: from that first sign-in, `isAdmin` follows the person's SGAuth executive positions ([AD-8](#ad-8-grant-or-revoke-admin)). The new row is dual-written to SGAuth the same way as a first sign-in ([AN-4](#an-4-sign-in-with-sgauth)).

### AD-8 Grant or revoke admin

- **Trigger** — someone takes or leaves one of the SGA executive positions in SGAuth: `student-body-president`, `executive-vice-president` or `vice-president-of-operational-affairs` (`APLIO_ADMIN_POSITIONS`). The `/users` toggle still works, but only for accounts not yet linked to SGAuth: never signed in through it, or bypass users. Once `APLIO_READ_CUTOVER_AT` has passed the toggle is hidden and `toggleUserAdmin` throws.
- **Happy path** — on the holder's next request, `resolveSgauthUser` sets `User.isAdmin` from those positions, so every guard, scope and the `/users` list follow SGAuth. SGAuth admin and every other position, other VPs and senators included, grant nothing. Position managers are separate and stay Aplio-level ([PM-6](#pm-6-add-a-manager), [PM-7](#pm-7-remove-a-manager)). For an unlinked account, `toggleUserAdmin` writes the flag. Toast **"User promoted to admin."** or **"Admin removed."**
- **Failure / edge**
  - The `/users` toggle on an SGAuth-linked account → **"Admin access comes from holding an SGA executive position in SGAuth, so it can't be changed here."**
  - Targeting yourself → **"You cannot change your own admin role."** — enforced server-side as well as in the UI.
  - The user was deactivated in the meantime → the action **throws** (not reachable from a freshly-rendered list) → **"Something went wrong. Please try again."**
  - An unlinked account's toggled flag is replaced by SGAuth's answer at that person's first SGAuth sign-in.
- **End state** — `isAdmin` matches the executive positions as of the holder's latest request. Nav, scope and capabilities change on their next render.

### AD-9 Deactivate a user

- **Trigger** — the deactivate control on a `/users` row, behind a confirmation. Hidden, and `deactivateUser` throws, once `APLIO_READ_CUTOVER_AT` has passed; deactivation then happens in SGAuth, which fails the person's SGAuth session.
- **Happy path** — `deactivateUser` runs one transaction: soft-delete the user, then **delete** (not expire) every session they hold, so reactivation cannot resurrect a session on a device they no longer control. Toast **"User deactivated."**
- **Failure / edge**
  - Targeting yourself → **"You cannot deactivate your own account."**
  - Already deactivated → the action throws → generic toast.
  - Their email is deliberately left intact, which is why [AD-7](#ad-7-create-a-user) refuses to reuse it.
- **End state** — the user is signed out everywhere. A new sign-in attempt is refused before the code is sent, and any surviving session lands on `/login/deactivated` ([XC-7](#xc-7-deactivated-account)). Their applications remain visible to reviewers.

### AD-10 Find a user

- **Trigger** — `/users`.
- **Happy path** — rows default-sort by role: admins, then managers, then everyone else, alphabetical by name (email fallback) within each group. Roles is a sortable column; clicking it restores this order after another sort has replaced it. **Role** and **Managed position** are multi-select dropdowns (searchable for Managed position) that compose with the existing search box (name, email, or a managed position's title); the Managed position field is omitted entirely when no user manages anything. Both live in the URL (`?role=`, `?position=`, repeated for more than one) via `nuqs`, shallow — filtering happens in memory over the already-fetched user list, so picking a filter never refetches or flashes a skeleton, and the URL is still copy/paste shareable. The count line shows the filtered total plus admin and manager counts — both always render, including zero — and updates live as filters change. Role is badge semantics: a user who is both admin and manager counts toward, and is matched by, both figures, even though they sort into the admin group. A user who signed in but never set a name (blank, not missing) sorts and searches by email, and their row shows the email alone in the name position — no placeholder caption, and never a blank cell. The desktop row shows a manager's first two positions plus a `+N more` badge for the rest; hovering, focusing, or tapping the badge discloses the hidden titles in a tooltip, and its accessible name already carries them for screen readers even with the tooltip closed. The mobile card has the vertical room to skip the truncation and lists every managed position. A **Last sign-in** column (relative time, exact datetime on hover) shows `—` (announced as "No sign-in recorded") for a user with no stamped `lastLoginAt` — sorting it puts those `—` rows last in both directions, ahead of a stable `createdAt desc` order among themselves. The mobile card shows the same value or "No sign-in recorded" in its meta row.
- **Failure / edge**
  - No match → the table's "No users match your filters." row/card; **Clear filters** resets search, role and managed position together.
- **End state** — read-only; promote/deactivate ([AD-8](#ad-8-grant-or-revoke-admin), [AD-9](#ad-9-deactivate-a-user)) work unchanged from either the desktop row or the mobile card.

### AD-11 Reorder global questions

- **Trigger** — the drag handle on a `/global-questions` row (desktop table) or mobile card.
- **Happy path** — `reorderGlobalQuestions` renumbers every live question `1..N` in one transaction; the table holds the list in `useOptimistic` so the drop lands instantly. Dragging is only live while sorted by **Order** ascending — sorting by any other column disables the handles and shows the hint **"Sort by Order to drag questions into a new order."** above the table; clicking the Order header restores it. Toast **"Order saved"**.
- **Failure / edge**
  - The id set changed since the page loaded (a question added or deleted in another tab) → **"The question list changed since this page loaded. Refresh and try reordering again."**; the list reverts to the server's order.
  - Non-admin → the action throws; the page is `requireAdminOr404`.
  - Unexpected throw → **"Something went wrong. Please try again."**
  - Full keyboard support, same as [PM-13](#pm-13-reorder-position-questions).
- **End state** — `/profile` reflects the new order immediately ([AP-2](#ap-2-answer-profile-questions)); a gap left by a soft-deleted question closes on the next reorder.

### AD-12 Look up an email

- **Trigger** — `/emails`, or a failure-strip card's link (e.g. `/emails?status=bounced`).
- **Happy path** — the page opens with a **Delivery failures** strip (bounced, complained, failed counts over the last 7 days; each card links into the matching status filter) above a **Status** / **Template** / **Search by recipient address** toolbar and a newest-first table. Status and Template are multi-select dropdowns, live in the URL as repeated params (`?status=a&status=b`), and read a summary ("3 statuses") on the trigger once more than one is picked. Search is debounced and case-insensitive over the recipient address. A bounced row shows its `bounceType` (**Permanent** vs **Transient**) alongside the status badge, plus the provider's error text. A legend line above the table reads **"Sent means Resend accepted the message — only Delivered confirms it reached the inbox. Newest first."** — `sent` never renders with the success badge variant. Pagination round-trips through the URL exactly like [`/manage/applications`](#pm-8-work-the-application-queue); a filter change lands on page 1, and a stale `?page=` clamps to the last page instead of rendering blank. The **Template** filter includes `Manager daily digest` and `Manager weekly digest` ([XC-10](#xc-10-manager-digests)) alongside the applicant-facing templates; a digest row's recipient is a manager, not an applicant, and its `applicationId` is always null, so it never appears in any application's **Email history** ([PM-9](#pm-9-open-an-application-for-review)).
- **Failure / edge**
  - A manager or applicant visiting `/emails` directly → 404, same as any other admin-only route; no **Email Log** nav entry for either.
  - No emails match the current filters → the table's "No emails match your filters." row/card; **Clear filters** resets search, status and template together.
  - A fresh environment with zero `EmailLog` rows → the **"No emails yet"** empty state, no action button (the page cannot send anything).
  - A quiet week → the failure strip's three cards still render with `0` and the caption reads **"No delivery failures in the last 7 days."** instead of hiding the strip.
- **End state** — read-only. There is no resend, retry, or suppression-list control anywhere on the page, desktop or mobile; the log itself is the only place any admin can see a sign-in code's subject and recipient, which is why the route, its nav entry and its queries all sit behind the same admin gate.

### AD-13 Force-withdraw an application

- **Trigger** — a destructive **Force withdraw** entry, admin-only: in the status override dialog's own block (below **Change status**, reachable from the detail page's caret **See more** or **Change decision**, and from a table row's `⋯` → **See more**); and directly in the caret dropdown / table-row `⋯` menu for any status except `draft`/`withdrawn`, last item below a separator. Never rendered for a manager, for `draft`, or for `withdrawn`. Behind a `ConfirmDialog`: _"This moves {Name}'s application from {Current status} to Withdrawn. {Name} is not notified — no email is sent. They can edit and resubmit it, which puts it back in the queue as Applied. The change is recorded in the status history under your name."_ — from `accepted`/`rejected`, one more sentence: _"{Name} has already been told they were {Accepted|Rejected}, and will not be told that changed."_
- **Happy path** — `forceWithdrawApplication` guards with `requireAdmin()` (not `requireManagerOrAdmin`), then copies `updateApplicationStatus`'s transaction shape: a scoped `findFirst` (position scope, no status filter), CAS `updateMany` to `withdrawn` on the exact status just read, and an `ApplicationStatusEvent` in the same transaction recording the real `from` and the admin as `changedById`. No `after()` dispatch — this is the one write path to `withdrawn` that never emails, keeping [`updateApplicationStatus`](#pm-11-move-one-application-through-the-status-path)'s "everything here emails" invariant unconditional. Toast **"Application force-withdrawn"** with description _"{Name} was not notified."_
- **Failure / edge**
  - A manager or the owning applicant calling the action → throw (admin-only, unreachable from the UI); the control itself is not rendered for a manager.
  - Already `draft` → **"This application hasn't been submitted yet, so there's nothing to withdraw."** Already `withdrawn` → **"This application is already Withdrawn."** Neither control renders for these statuses, so both are stale-tab paths.
  - The row changed since the dialog opened (a write race) → **"This application just changed. Refresh to see its current status."**, the same sentence `updateApplicationStatus` uses.
  - Unexpected throw → generic toast.
- **End state** — status `withdrawn`, plus a new `ApplicationStatusEvent` recording the admin who did it; `/manage/applications/[id]` and `/manage/applications` are revalidated, same as [PM-11](#pm-11-move-one-application-through-the-status-path). **This deliberately reopens the withdraw → resubmit round-trip that [AP-13](#ap-13-withdraw-an-application) blocks for the applicant's own action** — a force-withdrawn `accepted`/`rejected` row is applicant-editable ([AP-14](#ap-14-edit-and-resubmit-a-withdrawn-application)), so the applicant can resubmit and land back at `applied` with the decision no longer reflected in `Application.status`. The decision is not erased: it survives permanently in the append-only `ApplicationStatusEvent` history. No email is sent and `EmailLog` gains no row ([XC-9](#xc-9-applicant-email)).

### AD-14 Run a Senate election

Senate positions collect nominations for each candidate application; the nomination window is separate from the application window and is reviewed by the Speaker.

- **Trigger** — an admin creates the position normally ([PM-3](#pm-3-create-a-position)) or uses an existing draft, then promotes it to a Senate position via a direct database update while it is still `draft` (application code never writes `type` or `requiredNominations`):

  ```sql
  UPDATE "Position"
  SET "type" = 'senate', "requiredNominations" = 15
  WHERE "id" = '<position-id>'
    AND "status" = 'draft';
  ```

  After confirming `1 row affected`, the admin adds questions and managers through the normal edit page, then asks an admin to publish.

- **Happy path** — once published, the nomination window is managed through the same `nominationsStatus` / `nominationsOpensAt` / `nominationsClosesAt` columns from the Nominations card on the edit page ([PM-4](#pm-4-edit-position-details)); `getNominationAvailability` (`lib/utils.ts`) governs what nominators see at any point in time, exactly as `getPositionAvailability` governs the application window.

- **Failure / edge**
  - Running the `UPDATE` on a position that is already `open` or has applications — the `AND "status" = 'draft'` guard returns 0 rows; nothing changes. Rerun only after confirming draft status.
  - Switching `type` once applications exist hides those applications' nominations from every nomination-aware surface, because the nominations exist on the application rows. The data is not lost (no cascade), but it is no longer surfaced. Avoid changing `type` after applications arrive.

- **End state** — the position's `type = senate`, `requiredNominations = N`, and all nomination columns carry their defaults (`nominationsStatus = draft`, opens/closes null). A manager or admin then opens and closes the nomination window from the edit page.

### Known open

- Reactivating a deactivated account has no UI at all — the copy in [AD-7](#ad-7-create-a-user) points at a direct database change.
- There is no audit trail surface. Rows carry `createdById` / `updatedById` / `deletedById`, but nothing renders them, so "who moved this application to rejected" is not answerable in the app.
- The email log's `to` search is an unindexed `contains` scan and the table has no retention/pruning policy — both fine at current volume, both a follow-up if the table grows.
