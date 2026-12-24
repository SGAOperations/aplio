import { type ClassValue, clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';

import type { $Enums, PositionStatus } from '@/prisma/client';

import {
  ACTIVITY_MAX_ITEMS,
  APPLICANT_ACTION_BLOCKED_REASONS,
  APPLICATION_STATUS_LABELS,
  DEADLINE_SOON_DAYS,
  DEADLINE_URGENT_HOURS,
  DECISION_EMAIL_DELAY_SECONDS,
  EMAIL_STATUS_DESCRIPTIONS,
  MANAGED_POSITIONS_WINDOW_DAYS,
  PUBLIC_APPLICATION_STATUS,
  USER_ROLE_FILTER_OPTIONS,
  getApplicationStatusRank,
  isNonReviewableApplicationStatus,
} from '@/lib/constants';
import type {
  AnswerPartition,
  AnswerQuestion,
  ApplicationCompletion,
  ApplicationStatusFilter,
  ApplicationViewMode,
  DeadlineInfo,
  ManagedPositionRow,
  NominationWindow,
  PositionActivity,
  PositionAvailability,
  PositionDateInfo,
  PositionWindow,
  Reviewer,
  UserRoleFilter,
} from '@/lib/types';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/** Trimmed name, or `null` if blank — Better Auth can write `''` on first sign-in. */
export function getUserName(user: { name: string | null }): string | null {
  return user.name?.trim() || null;
}

/** Name if set, else the email — never renders a blank identity. */
export function displayUserName(user: {
  name: string | null;
  email: string;
}): string {
  return getUserName(user) ?? user.email;
}

/** Frozen `applicantName` if set, else the live user's name; `null` if neither. */
export function getApplicantName(app: {
  applicantName: string | null;
  user: { name: string | null };
}): string | null {
  return app.applicantName?.trim() || getUserName(app.user);
}

/** The live name, when it differs from the frozen `applicantName` on the application. */
export function getRenamedTo(app: {
  applicantName: string | null;
  user: { name: string | null };
}): string | null {
  return app.applicantName &&
    app.user.name &&
    app.applicantName !== app.user.name
    ? app.user.name
    : null;
}

/** Applicant's frozen name, falling back to the live user's name then email. */
export function getDisplayName(app: {
  applicantName: string | null;
  user: { name: string | null; email: string };
}): string {
  return getApplicantName(app) ?? app.user.email;
}

/** "<From> → <To>", or "Status recorded as <To>" for the null-`from` backfill row. */
export function getApplicationStatusHistoryRowLabel(entry: {
  from: $Enums.ApplicationStatus | null;
  to: $Enums.ApplicationStatus;
}): string {
  if (entry.from === null)
    return `Status recorded as ${APPLICATION_STATUS_LABELS[entry.to]}`;
  return `${APPLICATION_STATUS_LABELS[entry.from]} → ${APPLICATION_STATUS_LABELS[entry.to]}`;
}

/** When the current *public* status began; walks `events` newest-first, keeping
 * the oldest match; `fallback` covers no match. */
export function getPublicStatusSince(
  status: $Enums.ApplicationStatus,
  events: { to: $Enums.ApplicationStatus; createdAt: Date }[],
  fallback: Date,
): Date {
  const target = PUBLIC_APPLICATION_STATUS[status];
  let since = fallback;
  for (const event of events) {
    if (PUBLIC_APPLICATION_STATUS[event.to] !== target) break;
    since = event.createdAt;
  }
  return since;
}

/** The one sentence for a row's status; `bounced` branches on `bounceType`. */
export function getEmailLogDescription(entry: {
  status: $Enums.EmailStatus;
  bounceType: string | null;
}): string | null {
  if (entry.status !== 'bounced')
    return EMAIL_STATUS_DESCRIPTIONS[entry.status];

  if (entry.bounceType === 'Permanent')
    return 'The address rejected it permanently — the recipient did not receive this.';
  if (entry.bounceType === 'Transient')
    return 'Temporarily undeliverable — the recipient did not receive this.';
  return 'This could not be delivered.';
}

/** The one timestamp a status actually means — never the raw `createdAt` when a truer column exists. */
export function getEmailLogOccurredAt(entry: {
  status: $Enums.EmailStatus;
  scheduledAt: Date | null;
  sentAt: Date | null;
  deliveredAt: Date | null;
  createdAt: Date;
}): Date {
  switch (entry.status) {
    case 'scheduled':
      return entry.scheduledAt ?? entry.createdAt;
    case 'delivered':
      return entry.deliveredAt ?? entry.sentAt ?? entry.createdAt;
    case 'sent':
    case 'bounced':
    case 'complained':
    case 'suppressed':
    case 'failed':
    case 'cancelled':
      return entry.sentAt ?? entry.createdAt;
    default: {
      const exhaustiveCheck: never = entry.status;
      return exhaustiveCheck;
    }
  }
}

export type ErrorType = { error: string };

export type ResponseType<T> = T | ErrorType;

export function isError<T>(result: ResponseType<T>): result is ErrorType {
  return (
    result !== null &&
    result !== undefined &&
    typeof result === 'object' &&
    'error' in result
  );
}

/**
 * Re-thrown from a server action's `{ error }` result; its message is user-facing.
 */
export class ActionError extends Error {}

/**
 * Local dev, or a preview that opts in with ALLOW_DEV_BYPASS=1; never production.
 * Single gate for issuing and accepting the bypass cookie.
 */
export function isBypassAllowed(): boolean {
  const { VERCEL_ENV, NODE_ENV, ALLOW_DEV_BYPASS } = process.env;
  const isLocalDev = VERCEL_ENV === 'development' && NODE_ENV === 'development';
  const isOptedInPreview = VERCEL_ENV === 'preview' && ALLOW_DEV_BYPASS === '1';
  return isLocalDev || isOptedInPreview;
}

export function toStringArray(v: unknown): string[] {
  if (Array.isArray(v) && v.every((x) => typeof x === 'string')) return v;
  return [];
}

/** True when `a` and `b` contain exactly the same ids, no duplicates in either. */
export function isSameIdSet(
  a: readonly string[],
  b: readonly string[],
): boolean {
  if (a.length !== b.length) return false;
  const setA = new Set(a);
  const setB = new Set(b);
  if (setA.size !== a.length || setB.size !== b.length) return false;
  for (const id of setA) if (!setB.has(id)) return false;
  return true;
}

/** Joins truthy ids for `aria-describedby`; `undefined` when none apply. */
export function composeDescribedBy(
  ...ids: Array<string | false | null | undefined>
): string | undefined {
  return ids.filter((v): v is string => Boolean(v)).join(' ') || undefined;
}

/** Splits a stored answer into what still fits the question's shape (`fitted`) vs. what doesn't (`orphaned`); together always `value`. */
export function partitionAnswerValue(
  question: AnswerQuestion,
  value: string[],
): AnswerPartition {
  switch (question.type) {
    case 'short_answer':
    case 'long_answer':
    case 'file_upload':
      return { fitted: value.slice(0, 1), orphaned: value.slice(1) };

    case 'single_choice': {
      // entry 0 renders either as an option or as the "Other" text.
      if (question.allowOther)
        return { fitted: value.slice(0, 1), orphaned: value.slice(1) };

      const fittedIndex = value.findIndex((v) => question.options.includes(v));
      if (fittedIndex === -1) return { fitted: [], orphaned: value };
      return {
        fitted: [value[fittedIndex] as string],
        orphaned: [
          ...value.slice(0, fittedIndex),
          ...value.slice(fittedIndex + 1),
        ],
      };
    }

    case 'multiple_choice': {
      const inOptions = value.filter((v) => question.options.includes(v));
      const notInOptions = value.filter((v) => !question.options.includes(v));
      if (!question.allowOther)
        return { fitted: inOptions, orphaned: notInOptions };

      // Checked options plus first non-option entry ("Other" text); rest orphaned.
      const [otherValue, ...restOrphaned] = notInOptions;
      return {
        fitted:
          otherValue !== undefined ? [...inOptions, otherValue] : inOptions,
        orphaned: restOrphaned,
      };
    }

    default: {
      // Unreachable — a new type breaks the build via `never`, not silently at runtime.
      const exhaustiveCheck: never = question.type;
      return exhaustiveCheck;
    }
  }
}

/** True when the stored answer has any part that still fits the question's current shape. */
export function isAnswered(question: AnswerQuestion, value: string[]): boolean {
  return partitionAnswerValue(question, value).fitted.length > 0;
}

/**
 * Required-question completion, via `isAnswered` — the same rule Submit
 * enforces. Zero required → 100%; otherwise 100%/0% only at full/no answers.
 */
export function calculateAnswerCompletion(
  questions: AnswerQuestion[],
  values: Map<string, string[]>,
): ApplicationCompletion {
  const required = questions.filter((q) => q.required);
  const requiredCount = required.length;
  if (requiredCount === 0)
    return { answeredCount: 0, requiredCount: 0, percent: 100 };

  const answeredCount = required.filter((q) =>
    isAnswered(q, values.get(q.id) ?? []),
  ).length;

  if (answeredCount === requiredCount)
    return { answeredCount, requiredCount, percent: 100 };
  if (answeredCount === 0) return { answeredCount, requiredCount, percent: 0 };

  const percent = Math.min(
    99,
    Math.max(1, Math.round((answeredCount / requiredCount) * 100)),
  );
  return { answeredCount, requiredCount, percent };
}

/** An application row wins even when empty (a deliberate clear); no row falls back to the profile. */
export function resolveGlobalAnswerValues(
  questionIds: string[],
  applicationAnswers: { globalQuestionId: string; value: string[] }[],
  profileAnswers: { globalQuestionId: string; value: string[] }[],
): Map<string, string[]> {
  const appValues = new Map(
    applicationAnswers.map((a) => [a.globalQuestionId, a.value]),
  );
  const profileValues = new Map(
    profileAnswers.map((a) => [a.globalQuestionId, a.value]),
  );
  return new Map(
    questionIds.map((id) => [
      id,
      appValues.get(id) ?? profileValues.get(id) ?? [],
    ]),
  );
}

/** Questions whose current value differs from the profile value a revert would write; order- and whitespace-sensitive, matching what the server actually stores. */
export function findDivergingGlobalAnswers(
  questionIds: string[],
  currentValues: Map<string, string[]>,
  profileAnswers: { globalQuestionId: string; value: string[] }[],
): { questionId: string; profileValue: string[] }[] {
  const profileValues = new Map(
    profileAnswers.map((a) => [a.globalQuestionId, a.value]),
  );
  return questionIds
    .map((questionId) => {
      const current = currentValues.get(questionId) ?? [];
      const profileValue = profileValues.get(questionId) ?? [];
      return { questionId, profileValue, current };
    })
    .filter(
      ({ current, profileValue }) =>
        current.length !== profileValue.length ||
        !current.every((v, i) => v === profileValue[i]),
    )
    .map(({ questionId, profileValue }) => ({ questionId, profileValue }));
}

/** Ids shared by every answer surface, so a card's label/input/error/notice/status stay wired to each other. */
export function answerFieldIds(questionId: string) {
  return {
    labelId: `${questionId}-label`,
    inputId: `${questionId}-input`,
    errorId: `${questionId}-error`,
    noticeId: `${questionId}-mismatch`,
    statusId: `${questionId}-status`,
  };
}

/** Splits a fitted answer into its checked options and its free-text "Other" entry, if any. */
export function splitOtherAnswer(
  question: { options: string[] },
  fitted: string[],
): { selectedOptions: string[]; otherText: string } {
  return {
    selectedOptions: fitted.filter((v) => question.options.includes(v)),
    otherText: fitted.find((v) => !question.options.includes(v)) ?? '',
  };
}

/**
 * Strips markdown syntax to plain text for metadata and emptiness checks.
 * Never used to render a description — use `<Markdown>` for that.
 */
export function markdownToPlainText(markdown: string): string {
  return markdown
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/^(.+)\n(=+|-+)$/gm, '$1')
    .replace(/^\s{0,3}>\s?/gm, '')
    .replace(/^\s*([-*_]\s*){3,}$/gm, ' ')
    .replace(/^\s*[-*+]\s+/gm, '')
    .replace(/^\s*\d+[.)]\s+/gm, '')
    .replace(/\|/g, ' ')
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/(\*\*|__)(.*?)\1/g, '$2')
    .replace(/(\*|_)(.*?)\1/g, '$2')
    .replace(/~~(.*?)~~/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

export function getWindowAvailability(
  window: PositionWindow,
  now: Date,
): PositionAvailability {
  if (window.status !== 'open') return 'unavailable';
  if (window.opensAt !== null && now < window.opensAt) return 'upcoming';
  if (window.closesAt !== null && now > window.closesAt)
    return 'closed_by_date';
  return 'accepting';
}

export function getPositionAvailability(
  position: PositionWindow,
  now: Date = new Date(),
): PositionAvailability {
  return getWindowAvailability(position, now);
}

export function getNominationAvailability(
  position: NominationWindow,
  now: Date = new Date(),
): PositionAvailability {
  if (position.type !== 'senate' || position.status !== 'open')
    return 'unavailable';
  return getWindowAvailability(
    {
      status: position.nominationsStatus,
      opensAt: position.nominationsOpensAt,
      closesAt: position.nominationsClosesAt,
    },
    now,
  );
}

export function isAcceptingApplications(
  position: PositionWindow,
  now?: Date,
): boolean {
  return getPositionAvailability(position, now) === 'accepting';
}

// 'closed_by_date' is reachable only from status 'open' — that divergence is the whole condition.
export function isOpenPastCloseDate(
  position: PositionWindow,
  now?: Date,
): boolean {
  return getPositionAvailability(position, now) === 'closed_by_date';
}

/** `null` while accepting; otherwise the reason the draft/withdrawn action is disabled. */
export function getApplicantActionBlockedReason(
  position: PositionWindow,
  now?: Date,
): string | null {
  const availability = getPositionAvailability(position, now);
  if (availability === 'accepting') return null;
  return APPLICANT_ACTION_BLOCKED_REASONS[availability];
}

export function getPositionDateInfo(
  position: PositionWindow,
  now: Date = new Date(),
): PositionDateInfo | null {
  if (position.status === 'draft') {
    // A stale date outranks a future one — the missed date is the thing needing attention.
    if (position.closesAt && now > position.closesAt)
      return {
        label: 'Was scheduled to close',
        date: position.closesAt,
        emphasis: 'stale',
      };
    if (position.opensAt && now > position.opensAt)
      return {
        label: 'Was scheduled to open',
        date: position.opensAt,
        emphasis: 'stale',
      };
    if (position.closesAt)
      return { label: 'Closes', date: position.closesAt, emphasis: 'calm' };
    if (position.opensAt)
      return { label: 'Opens', date: position.opensAt, emphasis: 'calm' };
    return null;
  }

  // Past the draft branch, 'unavailable' can only mean status 'closed'.
  const availability = getPositionAvailability(position, now);
  if (availability === 'accepting' && position.closesAt)
    return { label: 'Closes', date: position.closesAt, emphasis: 'live' };
  if (availability === 'upcoming' && position.opensAt)
    return { label: 'Opens', date: position.opensAt, emphasis: 'live' };
  if (
    (availability === 'closed_by_date' || availability === 'unavailable') &&
    position.closesAt
  )
    return { label: 'Closed', date: position.closesAt, emphasis: 'calm' };

  return null;
}

/** True only for a draft with an Opens At strictly after `today` — it will never open by itself on that date. */
export function isDraftFutureOpenDate(
  status: PositionStatus,
  opensAt: string,
  today: string,
): boolean {
  return status === 'draft' && opensAt !== '' && opensAt > today;
}

const MS_PER_HOUR = 60 * 60 * 1000;
const MS_PER_DAY = 24 * MS_PER_HOUR;

/** Applicant-facing deadline urgency — kept separate from `getPositionDateInfo`'s calm/live/stale emphasis so position cards don't inherit this ticket's red tiering. */
export function getDeadlineInfo(
  position: PositionWindow,
  now: Date = new Date(),
): DeadlineInfo | null {
  if (position.status === 'draft') return null;

  const availability = getPositionAvailability(position, now);

  if (availability === 'upcoming' && position.opensAt)
    return {
      tier: 'upcoming',
      label: 'Opens',
      date: position.opensAt,
      compactCountdown: null,
    };

  if (availability === 'accepting' && position.closesAt) {
    const diffMs = position.closesAt.getTime() - now.getTime();

    if (diffMs <= DEADLINE_URGENT_HOURS * MS_PER_HOUR) {
      const hours = Math.max(1, Math.ceil(diffMs / MS_PER_HOUR));
      return {
        tier: 'urgent',
        label: 'Closes',
        date: position.closesAt,
        compactCountdown: `${hours}h`,
      };
    }

    if (diffMs <= DEADLINE_SOON_DAYS * MS_PER_DAY)
      return {
        tier: 'soon',
        label: 'Closes',
        date: position.closesAt,
        compactCountdown: null,
      };

    return {
      tier: 'distant',
      label: 'Closes',
      date: position.closesAt,
      compactCountdown: null,
    };
  }

  if (
    (availability === 'closed_by_date' || availability === 'unavailable') &&
    position.closesAt
  )
    return {
      tier: 'past',
      label: 'Closed',
      date: position.closesAt,
      compactCountdown: null,
    };

  return null;
}

/**
 * Single source of truth for active vs archived — a second implementation is
 * an authorization bug, not just a display bug.
 *
 * Active unless closed (status 'closed', or 'open' past closesAt) AND it's
 * been closed for at least MANAGED_POSITIONS_WINDOW_DAYS AND no application
 * status has changed in that same window — an unresolved application only
 * keeps a position active while it's still being worked.
 *
 * For senate positions the archive clock starts at the later of the
 * application close and the nomination close, and a nomination decision
 * (reviewedAt) counts as activity alongside an ApplicationStatusEvent.
 */
export function isPositionActive(
  position: PositionActivity,
  now: Date = new Date(),
): boolean {
  const isClosed =
    position.status === 'closed' ||
    getPositionAvailability(position, now) === 'closed_by_date';
  if (!isClosed) return true;

  const cutoff = new Date(now);
  cutoff.setDate(cutoff.getDate() - MANAGED_POSITIONS_WINDOW_DAYS);

  const appClose = position.closesAt ?? position.updatedAt;

  let closedSince: Date;
  if (position.type === 'senate') {
    // Nomination close: nominationsClosesAt, or updatedAt when status is 'closed'
    // (approximation — no event table; see plan risks/notes).
    const nomClose =
      position.nominationsClosesAt ??
      (position.nominationsStatus === 'closed' ? position.updatedAt : null);
    closedSince =
      nomClose !== null && nomClose > appClose ? nomClose : appClose;
  } else {
    closedSince = appClose;
  }

  if (closedSince >= cutoff) return true;

  if (
    position.lastStatusChangeAt !== null &&
    position.lastStatusChangeAt >= cutoff
  )
    return true;

  return (
    position.type === 'senate' &&
    position.lastNominationDecisionAt !== null &&
    position.lastNominationDecisionAt >= cutoff
  );
}

// A null date always sorts last, regardless of direction.
function compareDatesAscNullsLast(a: Date | null, b: Date | null): number {
  if (a === null && b === null) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  return a.getTime() - b.getTime();
}

function compareDatesDesc(a: Date, b: Date): number {
  return b.getTime() - a.getTime();
}

// Grouping is by derived availability, not raw status.
export function groupManagedPositions<T extends ManagedPositionRow>(
  positions: T[],
  now: Date = new Date(),
): { open: T[]; closed: T[]; draft: T[] } {
  const open: T[] = [];
  const closed: T[] = [];
  const draft: T[] = [];

  for (const position of positions) {
    if (position.status === 'draft') draft.push(position);
    else if (
      position.status === 'closed' ||
      getPositionAvailability(position, now) === 'closed_by_date'
    )
      closed.push(position);
    else open.push(position);
  }

  open.sort(
    (a, b) =>
      compareDatesAscNullsLast(a.closesAt, b.closesAt) ||
      compareDatesAscNullsLast(a.opensAt, b.opensAt) ||
      a.title.localeCompare(b.title),
  );
  closed.sort(
    (a, b) =>
      compareDatesDesc(a.closesAt ?? a.updatedAt, b.closesAt ?? b.updatedAt) ||
      a.title.localeCompare(b.title),
  );
  draft.sort(
    (a, b) =>
      compareDatesAscNullsLast(a.opensAt, b.opensAt) ||
      compareDatesDesc(a.updatedAt, b.updatedAt) ||
      a.title.localeCompare(b.title),
  );

  return { open, closed, draft };
}

/** Flattened open → closed → draft — the single ordering both `getManagedPositions` and `getManagedPositionsSummary` call, so they cannot drift. */
export function orderManagedPositions<T extends ManagedPositionRow>(
  positions: T[],
  now?: Date,
): T[] {
  const { open, closed, draft } = groupManagedPositions(positions, now);
  return [...open, ...closed, ...draft];
}

// Pure mirror of checkPositionAccess for rows already fetched. Compares ids
// (rather than trusting a pre-filtered list) so it's correct against a full manager list too.
export function canReviewPosition(
  user: Reviewer,
  managerIds: string[],
): boolean {
  return user.isAdmin || managerIds.includes(user.id);
}

interface FormatTableCountOptions {
  shown: number;
  total: number;
  /** Singular noun; pluralized by appending "s" unless `pluralNoun` is given. */
  noun: string;
  pluralNoun?: string;
  /** When false, collapses to "{total} {noun}" even if shown and total differ. */
  isFiltered?: boolean;
}

/**
 * Bare count when nothing is hidden, "{shown} / {total}" when filtered.
 */
export function formatTableCount({
  shown,
  total,
  noun,
  pluralNoun,
  isFiltered = false,
}: FormatTableCountOptions): string {
  const plural = pluralNoun ?? `${noun}s`;
  const nounLabel = total === 1 ? noun : plural;

  if (!isFiltered) return `${total} ${nounLabel}`;
  return `${shown} / ${total} ${nounLabel}`;
}

interface MultiSelectOption {
  value: string;
  label: string;
}

interface FormatMultiSelectSummaryOptions {
  values: string[];
  options: MultiSelectOption[];
  /** Label for a selected value absent from `options` — a stale/foreign deep link. */
  unknownLabel?: string;
  placeholder: string;
  noun: string;
  pluralNoun?: string;
}

/**
 * MultiSelect trigger text: `placeholder` when nothing's selected, the one
 * option's label (or `unknownLabel`) for a single pick, else "{n} {noun(s)}".
 */
export function formatMultiSelectSummary({
  values,
  options,
  unknownLabel,
  placeholder,
  noun,
  pluralNoun,
}: FormatMultiSelectSummaryOptions): string {
  if (values.length === 0) return placeholder;
  if (values.length === 1) {
    const value = values[0]!;
    return (
      options.find((o) => o.value === value)?.label ?? unknownLabel ?? value
    );
  }
  const plural = pluralNoun ?? `${noun}s`;
  return `${values.length} ${plural}`;
}

// empty → merged; exactly ['draft'] → drafts; no draft → submitted; mixed → merged.
export function getApplicationViewMode(
  statuses: ApplicationStatusFilter[] = [],
): ApplicationViewMode {
  if (statuses.length === 0) return 'merged';
  if (statuses.length === 1 && statuses[0] === 'draft') return 'drafts';
  if (statuses.includes('draft')) return 'merged';
  return 'submitted';
}

/**
 * Page-number window for pagination nav: always first + last, current ±1,
 * `'ellipsis'` for gaps. Caps at 7 slots.
 */
export function getPaginationRange(
  currentPage: number,
  totalPages: number,
): (number | 'ellipsis')[] {
  if (totalPages <= 7)
    return Array.from({ length: totalPages }, (_, i) => i + 1);

  const pages = new Set<number>([
    1,
    totalPages,
    currentPage,
    currentPage - 1,
    currentPage + 1,
  ]);
  const sorted = [...pages]
    .filter((p) => p >= 1 && p <= totalPages)
    .sort((a, b) => a - b);

  const result: (number | 'ellipsis')[] = [];
  sorted.forEach((page, i) => {
    if (i > 0) {
      const prev = sorted[i - 1] as number;
      if (page - prev === 2) result.push(prev + 1);
      else if (page - prev > 2) result.push('ellipsis');
    }
    result.push(page);
  });

  return result;
}

interface FormatPaginationSummaryOptions {
  rangeStart: number;
  rangeEnd: number;
  total: number;
  noun: string;
  pluralNoun?: string;
  isFiltered?: boolean;
}

/**
 * "Showing {start}–{end} of {total} [matching] {noun}" for multi-page results;
 * a bare count when everything fits on one page.
 */
export function formatPaginationSummary({
  rangeStart,
  rangeEnd,
  total,
  noun,
  pluralNoun,
  isFiltered = false,
}: FormatPaginationSummaryOptions): string {
  const plural = pluralNoun ?? `${noun}s`;
  const nounLabel = total === 1 ? noun : plural;
  const matching = isFiltered ? 'matching ' : '';

  if (rangeStart === 1 && rangeEnd === total)
    return `${total} ${matching}${nounLabel}`;
  return `Showing ${rangeStart}–${rangeEnd} of ${total} ${matching}${nounLabel}`;
}

interface PaginationBoundsInput {
  total: number;
  page: number;
  pageSize: number;
}

interface PaginationBounds {
  totalPages: number;
  currentPage: number;
  rangeStart: number;
  rangeEnd: number;
}

/** Clamps a stale `?page=` to the last page (`totalPages` floors at 1) and derives the range. */
export function getPaginationBounds({
  total,
  page,
  pageSize,
}: PaginationBoundsInput): PaginationBounds {
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const currentPage = total > 0 && page > totalPages ? totalPages : page;

  return {
    totalPages,
    currentPage,
    rangeStart: total === 0 ? 0 : (currentPage - 1) * pageSize + 1,
    rangeEnd: Math.min(currentPage * pageSize, total),
  };
}

const EMAIL_TIMESTAMP_LABELS = {
  delivered: 'Delivered',
  scheduled: 'Scheduled for',
  sent: 'Sent',
  bounced: 'Sent',
  complained: 'Sent',
  suppressed: 'Sent',
  failed: 'Attempted',
  cancelled: 'Cancelled',
} as const satisfies Record<$Enums.EmailStatus, string>;

/** The one instant worth showing for a row's status, and its label. */
export function getEmailLogTimestamp(row: {
  status: $Enums.EmailStatus;
  scheduledAt: Date | null;
  sentAt: Date | null;
  deliveredAt: Date | null;
  createdAt: Date;
}): { date: Date; label: string } {
  const label = EMAIL_TIMESTAMP_LABELS[row.status];

  switch (row.status) {
    case 'delivered':
      return { date: row.deliveredAt ?? row.sentAt ?? row.createdAt, label };
    case 'scheduled':
      return { date: row.scheduledAt ?? row.createdAt, label };
    case 'sent':
    case 'bounced':
    case 'complained':
    case 'suppressed':
      return { date: row.sentAt ?? row.createdAt, label };
    case 'failed':
    case 'cancelled':
      return { date: row.createdAt, label };
    default: {
      const _exhaustive: never = row.status;
      throw new Error(`Unhandled email status: ${_exhaustive}`);
    }
  }
}

/** `Permanent`/`Transient` as-is; any other provider string passes through; blank/null → `null`. */
export function formatBounceType(bounceType: string | null): string | null {
  return bounceType?.trim() || null;
}

interface RoleTokenInput {
  isAdmin: boolean;
  managedPositions: readonly unknown[];
}

/** Badge semantics — a user who is both admin and manager returns both tokens. */
export function getUserRoleTokens(user: RoleTokenInput): UserRoleFilter[] {
  const tokens: UserRoleFilter[] = [];
  if (user.isAdmin) tokens.push('admin');
  if (user.managedPositions.length > 0) tokens.push('manager');
  return tokens;
}

/** Rank for grouping/sorting — the first (highest) role token, or last when the user has none. */
export function getUserRoleRank(user: RoleTokenInput): number {
  const [first] = getUserRoleTokens(user);
  if (!first) return USER_ROLE_FILTER_OPTIONS.length;
  return USER_ROLE_FILTER_OPTIONS.findIndex((o) => o.value === first);
}

export type BulkStatusChangeSummary = {
  forwardCount: number;
  backwardCount: number;
  finalDecisionCount: number;
  skippedCount: number;
  eligibleCount: number;
  /** e.g. "1 skipped — drafts, withdrawn, or already Reviewing."; null when nothing is skipped. */
  skippedLabel: string | null;
  // True when the target is a decision, or the batch reverses one — either
  // way an applicant sees something other than the "Applied" collapse.
  applicantVisible: boolean;
};

/**
 * Four-way split of a bulk move toward `target`: skipped (draft, withdrawn,
 * or already at target) → final decision (currently accepted/rejected) →
 * backward (further along the path than target) → forward. Mutually
 * exclusive, evaluated in that order.
 */
export function summarizeBulkStatusChange(
  rows: { status: $Enums.ApplicationStatus }[],
  target: $Enums.ApplicationStatus,
): BulkStatusChangeSummary {
  let forwardCount = 0;
  let backwardCount = 0;
  let finalDecisionCount = 0;
  let skippedCount = 0;

  const targetRank = getApplicationStatusRank(target);

  for (const row of rows) {
    if (isNonReviewableApplicationStatus(row.status) || row.status === target) {
      skippedCount++;
      continue;
    }
    if (row.status === 'accepted' || row.status === 'rejected') {
      finalDecisionCount++;
      continue;
    }
    const rowRank = getApplicationStatusRank(row.status);
    if (rowRank !== null && targetRank !== null && rowRank > targetRank)
      backwardCount++;
    else forwardCount++;
  }

  return {
    forwardCount,
    backwardCount,
    finalDecisionCount,
    skippedCount,
    eligibleCount: rows.length - skippedCount,
    skippedLabel:
      skippedCount > 0
        ? `${skippedCount} skipped — drafts, withdrawn, or already ${APPLICATION_STATUS_LABELS[target]}.`
        : null,
    applicantVisible:
      target === 'accepted' || target === 'rejected' || finalDecisionCount > 0,
  };
}

/** First word of a name, or undefined for empty/missing — greeting fallback lives at the call site. */
export function getFirstName(name?: string | null): string | undefined {
  const trimmed = name?.trim();
  return trimmed ? trimmed.split(/\s+/)[0] : undefined;
}

/** Shared by the single-decision confirm dialog and the override dialog's inline warning. */
export function getDecisionEmailWarning(name?: string): string {
  const subject = name ?? 'The applicant';
  return `${subject} will be emailed in ${DECISION_EMAIL_DELAY_SECONDS} seconds. Undo on the confirmation toast and nothing is sent.`;
}

export type BulkDecisionEmailWarning = {
  count: number;
  lead: string;
  detail: string;
};

/** Bulk decisions get the same self-managed delay+undo as a single one now. */
export function getBulkDecisionEmailWarning(
  count: number,
  statusLabel: string,
): BulkDecisionEmailWarning {
  const isSingular = count === 1;
  const lead = isSingular
    ? '1 application will be emailed.'
    : `${count} applications will be emailed.`;
  const detail = `They'll see ${statusLabel} on their application and can no longer withdraw it. Undo within ${DECISION_EMAIL_DELAY_SECONDS} seconds to cancel.`;
  return { count, lead, detail };
}

/** Statuses meaning Resend has dispatched the email — the single bucket
 * the one-email-ever gate classifies against. */
export function classifyDecisionEmailStatus(
  status: $Enums.EmailStatus,
): 'scheduled' | 'sent' | null {
  switch (status) {
    case 'scheduled':
      return 'scheduled';
    case 'sent':
    case 'delivered':
    case 'bounced':
    case 'complained':
    case 'suppressed':
      return 'sent';
    case 'cancelled':
    case 'failed':
      return null;
    default: {
      const exhaustive: never = status;
      throw new Error(`Unhandled email status: ${JSON.stringify(exhaustive)}`);
    }
  }
}

/** Same predicate updateApplicationStatuses uses server-side. */
export function countBulkEmailRecipients(
  rows: { status: $Enums.ApplicationStatus }[],
  target: $Enums.ApplicationStatus,
): number {
  return rows.filter(
    (r) => !isNonReviewableApplicationStatus(r.status) && r.status !== target,
  ).length;
}

export function limitActivityItems<T>(items: T[]): T[] {
  return items.slice(0, ACTIVITY_MAX_ITEMS);
}
