import { z } from 'zod/v4';

import { $Enums } from '@/prisma/client';
import type { PositionStatus, Prisma, QuestionType } from '@/prisma/client';

import type { ActivityScope, PositionAvailability } from '@/lib/types';

import type { BadgeVariant } from '@/components/ui/badge';

// Authoring zone for position windows — see lib/dates.ts.
export const ORG_TIMEZONE = 'America/New_York';

// Shared between app/layout.tsx metadata and app/manifest.ts.
export const APP_NAME = 'Aplio';
export const APP_DESCRIPTION =
  'A student government application management system.';

export const QUESTION_TYPE_VALUES = [
  'short_answer',
  'long_answer',
  'single_choice',
  'multiple_choice',
  'file_upload',
] as const;

export type QuestionTypeValue = (typeof QUESTION_TYPE_VALUES)[number];

export const QUESTION_TYPE_LABELS: Record<QuestionTypeValue, string> = {
  short_answer: 'Short Answer',
  long_answer: 'Long Answer',
  single_choice: 'Single Choice',
  multiple_choice: 'Multiple Choice',
  file_upload: 'File Upload',
};

// 'destructive' (error-only) and 'outline' (Required badge) deliberately unused here.
export const QUESTION_TYPE_BADGE_VARIANT: Record<QuestionType, BadgeVariant> = {
  short_answer: 'secondary',
  long_answer: 'info',
  single_choice: 'success',
  multiple_choice: 'warning',
  file_upload: 'default',
};

// Stays under Vercel's hard 4.5MB Function body limit (next.config.ts serverActions.bodySizeLimit).
export const FILE_UPLOAD_MAX_BYTES = 4 * 1024 * 1024;

// Must match the magic-byte signatures sniffed in lib/files.ts#sniffMimeType.
export const FILE_UPLOAD_MIME_TYPES = [
  'application/pdf',
  'image/png',
  'image/jpeg',
] as const;

export const FILE_UPLOAD_MIME_EXTENSIONS: Record<
  (typeof FILE_UPLOAD_MIME_TYPES)[number],
  string
> = { 'application/pdf': 'pdf', 'image/png': 'png', 'image/jpeg': 'jpg' };

// Extensions and MIME types both listed — browsers filter on one or the other.
export const FILE_UPLOAD_ACCEPT =
  '.pdf,.png,.jpg,.jpeg,application/pdf,image/png,image/jpeg';

export const FILE_UPLOAD_HELP_TEXT = 'PDF, PNG or JPG · up to 4MB';

// Addressed by question, not answer-row id; FormData is all strings, so isGlobal needs coercion.
export const questionFileTargetSchema = z.discriminatedUnion('scope', [
  z.object({ scope: z.literal('profile'), questionId: z.string().min(1) }),
  z.object({
    scope: z.literal('application'),
    applicationId: z.string().min(1),
    questionId: z.string().min(1),
    isGlobal: z.boolean(),
  }),
]);

export const CHOICE_TYPES = ['single_choice', 'multiple_choice'] as const;
export type ChoiceType = (typeof CHOICE_TYPES)[number];

// Shared between client-side inline checks and server actions so messages can't drift.
export const ANSWER_SHORT_MAX_LENGTH = 500;
export const ANSWER_LONG_MAX_LENGTH = 5000;
export const ANSWER_OTHER_MAX_LENGTH = 200;
export const QUESTION_OPTION_MAX_LENGTH = 200;
export const QUESTION_MAX_OPTIONS = 50;
// +1 for the free-text "Other" entry alongside a full set of options.
export const ANSWER_MAX_VALUES = QUESTION_MAX_OPTIONS + 1;

export const OTHER_OPTION_LABEL = 'Other';

// Distinct from OTHER_OPTION_LABEL: an admin option literally named "Other" can't collide.
export const OTHER_OPTION_VALUE = '__other__';

export const SHORT_ANSWER_FORMAT_VALUES = [
  'email',
  'phone_number',
  'url',
  'zip_code',
] as const;

export type ShortAnswerFormatValue =
  (typeof SHORT_ANSWER_FORMAT_VALUES)[number];

export const SHORT_ANSWER_FORMAT_LABELS: Record<
  ShortAnswerFormatValue,
  string
> = {
  email: 'Email',
  phone_number: 'Phone number',
  url: 'URL',
  zip_code: 'ZIP code',
};

export const SHORT_ANSWER_FORMAT_OPTIONS: {
  value: ShortAnswerFormatValue;
  label: string;
}[] = SHORT_ANSWER_FORMAT_VALUES.map((value) => ({
  value,
  label: SHORT_ANSWER_FORMAT_LABELS[value],
}));

export const FORMAT_INPUT_TYPES: Record<ShortAnswerFormatValue, string> = {
  email: 'email',
  phone_number: 'tel',
  url: 'url',
  zip_code: 'text',
};

// Deliberately permissive — never block a legitimate answer for RFC-grade strictness.
export const SHORT_ANSWER_FORMAT_PATTERNS: Record<
  ShortAnswerFormatValue,
  RegExp
> = {
  email: /^[^\s@]+@[^\s@]+\.[^\s@]+$/,
  // Optional + or 00 prefix, then digits with any mix of common separators.
  phone_number: /^(\+|00)?[\d\s().-]{7,20}$/,
  // Scheme and "www." optional; no nested quantifiers, to stay ReDoS-safe.
  url: /^(https?:\/\/)?(www\.)?[a-zA-Z0-9-]+(\.[a-zA-Z0-9-]+)+(:\d+)?([/?#]\S*)?$/,
  // US ZIP shape only, not a general postal code.
  zip_code: /^\d{5}(-?\d{4})?$/,
};

export const SHORT_ANSWER_FORMAT_ERROR_MESSAGES: Record<
  ShortAnswerFormatValue,
  string
> = {
  email: 'Enter a valid email address',
  phone_number: 'Enter a valid phone number',
  url: 'Enter a valid URL (e.g. example.com or https://example.com)',
  zip_code: 'Enter a valid ZIP code',
};

// Trims first: the patterns are anchored, so pasted whitespace would falsely fail.
export function matchesShortAnswerFormat(
  value: string,
  format: ShortAnswerFormatValue,
): boolean {
  return SHORT_ANSWER_FORMAT_PATTERNS[format].test(value.trim());
}

// Digits + optional leading +; 00 promotes to + (validator treats them as the same prefix).
export function normalizePhoneNumber(value: string): string {
  const trimmed = value.trim();
  if (!matchesShortAnswerFormat(trimmed, 'phone_number')) return trimmed;

  const hasPlus = trimmed.startsWith('+');
  const digits = trimmed.replace(/\D/g, '');
  if (hasPlus) return `+${digits}`;
  if (digits.startsWith('00')) return `+${digits.slice(2)}`;
  return digits;
}

// Digit-strips first so legacy, unnormalized rows also mask. Anything else renders unchanged.
export function formatPhoneNumber(value: string): string {
  const digits = value.replace(/\D/g, '');
  if (digits.length === 10)
    return `(${digits.slice(0, 3)}) ${digits.slice(3, 6)}-${digits.slice(6)}`;
  if (digits.length === 11 && digits.startsWith('1'))
    return `(${digits.slice(1, 4)}) ${digits.slice(4, 7)}-${digits.slice(7)}`;
  return value;
}

// Trims every format; phone_number additionally normalizes to digits + optional leading +.
export function normalizeShortAnswerValue(
  value: string,
  format: ShortAnswerFormatValue,
): string {
  return format === 'phone_number' ? normalizePhoneNumber(value) : value.trim();
}

// Identity for every format except phone_number, which masks US-shaped values.
export function formatShortAnswerValue(
  value: string,
  format: ShortAnswerFormatValue | null,
): string {
  return format === 'phone_number' ? formatPhoneNumber(value) : value;
}

export const baseQuestionSchema = z.object({
  label: z.string().min(1, 'Label is required'),
  type: z.enum(QUESTION_TYPE_VALUES),
  required: z.boolean(),
  options: z.array(z.string()),
  allowOther: z.boolean(),
  format: z.enum(SHORT_ANSWER_FORMAT_VALUES).nullable(),
});

// Rejects a format on a non-short-answer question as a field error, never silently.
export function validateShortAnswerFormat(
  data: { type: string; format: ShortAnswerFormatValue | null },
  ctx: z.RefinementCtx,
) {
  if (data.format !== null && data.type !== 'short_answer') {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['format'],
      message: 'Format is only available for short-answer questions',
    });
  }
}

// Choice types need ≥1 option; non-choice types must carry none/no allowOther (orphaned data else).
export function validateOptions(
  data: { type: string; options: string[]; allowOther: boolean },
  ctx: z.RefinementCtx,
) {
  const isChoice = CHOICE_TYPES.includes(
    data.type as (typeof CHOICE_TYPES)[number],
  );
  if (isChoice && data.options.length === 0) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['options'],
      message: 'At least one option is required for choice questions',
    });
  }
  if (!isChoice && data.options.length > 0) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['options'],
      message: 'Options are not allowed for this question type',
    });
  }
  if (!isChoice && data.allowOther) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['allowOther'],
      message: "'Other' is only available for choice questions",
    });
  }
  // Caps option count/length so no answer-side limit becomes unselectable.
  if (data.options.length > QUESTION_MAX_OPTIONS) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['options'],
      message: `Remove some options — ${QUESTION_MAX_OPTIONS} is the maximum.`,
    });
  }
  if (data.options.some((o) => o.length > QUESTION_OPTION_MAX_LENGTH)) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['options'],
      message: `Each option must be ${QUESTION_OPTION_MAX_LENGTH} characters or fewer.`,
    });
  }
}

// Write-path only — an already-stored value that no longer fits still displays unchanged.
export function getAnswerValueError(
  question: { type: QuestionType; options: string[]; allowOther: boolean },
  value: string[],
): string | null {
  if (value.length === 0) return null;

  switch (question.type) {
    case 'short_answer':
      if (value.length > 1)
        return 'Only one answer is allowed for this question.';
      if ((value[0] ?? '').length > ANSWER_SHORT_MAX_LENGTH)
        return `Answer must be ${ANSWER_SHORT_MAX_LENGTH} characters or fewer.`;
      return null;

    case 'long_answer':
      if (value.length > 1)
        return 'Only one answer is allowed for this question.';
      if ((value[0] ?? '').length > ANSWER_LONG_MAX_LENGTH)
        return `Answer must be ${ANSWER_LONG_MAX_LENGTH} characters or fewer.`;
      return null;

    case 'single_choice': {
      if (value.length > 1)
        return 'Only one answer is allowed for this question.';
      const entry = value[0] ?? '';
      if (question.options.includes(entry)) return null;
      // Not a current option — no free text allowed, or this is the "Other" entry.
      if (!question.allowOther)
        return 'That choice is no longer available. Refresh the page and answer again.';
      if (entry.length > ANSWER_OTHER_MAX_LENGTH)
        return `Answer must be ${ANSWER_OTHER_MAX_LENGTH} characters or fewer.`;
      return null;
    }

    case 'multiple_choice': {
      // Checked first — catches a duplicate "Other" entry the membership check below can't see.
      if (new Set(value).size !== value.length)
        return 'That answer is already one of the choices — select it from the list instead.';

      const nonOptionEntries = value.filter(
        (v) => !question.options.includes(v),
      );
      if (!question.allowOther)
        return nonOptionEntries.length > 0
          ? 'That choice is no longer available. Refresh the page and answer again.'
          : null;
      if (nonOptionEntries.length > 1)
        return 'Only one "Other" answer is allowed.';
      if (
        nonOptionEntries.length === 1 &&
        (nonOptionEntries[0] ?? '').length > ANSWER_OTHER_MAX_LENGTH
      )
        return `Answer must be ${ANSWER_OTHER_MAX_LENGTH} characters or fewer.`;
      return null;
    }

    // file_upload values are blob URLs owned by prisma/actions/question-files.ts.
    case 'file_upload':
      return null;

    default: {
      const exhaustiveCheck: never = question.type;
      throw new Error(`Unhandled question type: ${exhaustiveCheck}`);
    }
  }
}

// Blur-time check: format on the raw first entry, then the shared value rules.
export function getAnswerBlurError(
  question: {
    type: QuestionType;
    options: string[];
    allowOther: boolean;
    format: ShortAnswerFormatValue | null;
  },
  value: string[],
): string | null {
  if (
    question.type === 'short_answer' &&
    question.format &&
    value[0] &&
    !matchesShortAnswerFormat(value[0], question.format)
  )
    return SHORT_ANSWER_FORMAT_ERROR_MESSAGES[question.format];

  return getAnswerValueError(question, value);
}

export const questionFormSchema = baseQuestionSchema
  .superRefine(validateOptions)
  .superRefine(validateShortAnswerFormat);

export const reorderIdsSchema = z.array(z.string().min(1)).min(1);

export const QUESTION_ORDER_STALE_ERROR =
  'The question list changed since this page loaded. Refresh and try reordering again.';

export const APPLICATION_STATUS_LABELS: Record<
  $Enums.ApplicationStatus,
  string
> = {
  draft: 'Draft',
  applied: 'Applied',
  reached_out: 'Reached out',
  interview_scheduled: 'Interview scheduled',
  reviewing: 'Reviewing',
  accepted: 'Accepted',
  rejected: 'Rejected',
  withdrawn: 'Withdrawn',
};

// 'info' is reserved for 'applied' alone; every in-review status is 'warning'.
export const APPLICATION_STATUS_BADGE_VARIANT: Record<
  $Enums.ApplicationStatus,
  BadgeVariant
> = {
  draft: 'secondary',
  applied: 'info',
  reached_out: 'warning',
  interview_scheduled: 'warning',
  reviewing: 'warning',
  accepted: 'success',
  rejected: 'destructive',
  withdrawn: 'outline',
};

// The /manage/applications queue's filter list — every ApplicationStatus,
// including 'draft' and 'withdrawn'.
export const APPLICATION_STATUS_VALUES = [
  'draft',
  'applied',
  'reached_out',
  'interview_scheduled',
  'reviewing',
  'accepted',
  'rejected',
  'withdrawn',
] as const satisfies $Enums.ApplicationStatus[];

export const APPLICATION_STATUS_OPTIONS: {
  value: $Enums.ApplicationStatus;
  label: string;
}[] = APPLICATION_STATUS_VALUES.map((value) => ({
  value,
  label: APPLICATION_STATUS_LABELS[value],
}));

// Reviewer can't set 'draft' (applicant-owned); literal tuple so z.enum() infers without a cast.
export const REVIEWER_APPLICATION_STATUSES = [
  'applied',
  'reached_out',
  'interview_scheduled',
  'reviewing',
  'accepted',
  'rejected',
] as const satisfies [
  Exclude<$Enums.ApplicationStatus, 'draft'>,
  ...Exclude<$Enums.ApplicationStatus, 'draft'>[],
];

export const REVIEWER_APPLICATION_STATUS_OPTIONS: {
  value: $Enums.ApplicationStatus;
  label: string;
}[] = REVIEWER_APPLICATION_STATUSES.map((value) => ({
  value,
  label: APPLICATION_STATUS_LABELS[value],
}));

// Collapses reviewer-internal statuses to what an applicant may see: the
// four in-review statuses all read as 'applied'; everything else maps to
// itself. Values (not keys) derive PublicApplicationStatus, so the type
// can't drift from the map.
export const PUBLIC_APPLICATION_STATUS = {
  draft: 'draft',
  applied: 'applied',
  reached_out: 'applied',
  interview_scheduled: 'applied',
  reviewing: 'applied',
  accepted: 'accepted',
  rejected: 'rejected',
  withdrawn: 'withdrawn',
} as const satisfies Record<$Enums.ApplicationStatus, $Enums.ApplicationStatus>;

export type PublicApplicationStatus =
  (typeof PUBLIC_APPLICATION_STATUS)[keyof typeof PUBLIC_APPLICATION_STATUS];

// 'delivered' is null — the badge and timestamp already say it. 'bounced' is
// null — getEmailLogDescription branches on bounceType for that one.
export const EMAIL_STATUS_DESCRIPTIONS: Record<
  $Enums.EmailStatus,
  string | null
> = {
  scheduled:
    "Not sent yet. Changing this application's status again cancels it.",
  sent: 'Handed off to the email provider — delivery not confirmed yet.',
  delivered: null,
  bounced: null,
  complained: 'The recipient marked this as spam.',
  suppressed:
    "Blocked before sending because the address is on the provider's suppression list.",
  failed: 'This was never sent.',
  cancelled: 'Cancelled before it was sent.',
};

// Array order is rank order — also drives getUserRoleRank's fallback and the
// role parser's canonical order (lib/search-params.ts).
export const USER_ROLE_FILTER_VALUES = ['admin', 'manager'] as const;

export const USER_ROLE_FILTER_LABELS: Record<
  (typeof USER_ROLE_FILTER_VALUES)[number],
  string
> = { admin: 'Admin', manager: 'Manager' };

export const USER_ROLE_FILTER_OPTIONS: {
  value: (typeof USER_ROLE_FILTER_VALUES)[number];
  label: string;
}[] = USER_ROLE_FILTER_VALUES.map((value) => ({
  value,
  label: USER_ROLE_FILTER_LABELS[value],
}));

// Single source for the /manage/applications sort union and its zod enum.
export const APPLICATION_SORT_FIELDS = ['date', 'name', 'status'] as const;
export const APPLICATION_SORT_DIRECTIONS = ['asc', 'desc'] as const;

// Sized so the bulk bar's "select all" still covers a useful batch per page.
export const APPLICATIONS_PAGE_SIZE = 50;

// Caps a repeated URL param (?positionId=&positionId=…) so a crafted deep
// link can't build an unbounded `IN`. Shared by every id-array parser.
export const FILTER_PARAM_MAX_VALUES = 50;
// Longest legal opaque id (cuid/uuid) value in a filter param.
export const FILTER_PARAM_MAX_LENGTH = 64;
export const FILTER_QUERY_MAX_LENGTH = 200;
// A MultiSelect popover past this many matches shows a "keep typing" footer
// instead of rendering every option.
export const FILTER_SELECT_MAX_VISIBLE = 100;
export const FILTER_SEARCH_DEBOUNCE_MS = 300;

// year span for yearless date searches
export const DATE_SEARCH_YEAR_SPAN = 10;

// Source of truth for "what comes next" — nothing else hardcodes an order.
// draft/withdrawn are off the path (applicant-owned); reviewing's next step
// is accepted, not another reviewer status.
export const APPLICATION_STATUS_PATH = [
  'draft',
  'applied',
  'reached_out',
  'interview_scheduled',
  'reviewing',
  'accepted',
] as const satisfies $Enums.ApplicationStatus[];

// Null for draft/withdrawn (applicant-owned, off-path) and for accepted/rejected (terminal).
export function getNextApplicationStatus(
  from: $Enums.ApplicationStatus,
): (typeof REVIEWER_APPLICATION_STATUSES)[number] | null {
  if (from === 'draft' || from === 'withdrawn') return null;
  const index = (
    APPLICATION_STATUS_PATH as readonly $Enums.ApplicationStatus[]
  ).indexOf(from);
  if (index === -1) return null;
  const next = APPLICATION_STATUS_PATH[index + 1];
  if (!next) return null;
  return next as (typeof REVIEWER_APPLICATION_STATUSES)[number];
}

// Path position; `rejected` shares `accepted`'s rank (both terminal); null
// for draft/withdrawn (off-path).
export function getApplicationStatusRank(
  status: $Enums.ApplicationStatus,
): number | null {
  if (status === 'draft' || status === 'withdrawn') return null;
  const rankOf = status === 'rejected' ? 'accepted' : status;
  const index = (
    APPLICATION_STATUS_PATH as readonly $Enums.ApplicationStatus[]
  ).indexOf(rankOf);
  return index === -1 ? null : index;
}

// The legal set from a status: its next path step, plus Accept/Reject while
// unresolved (deduped — reviewing's next step already is accepted).
export function getAllowedApplicationStatusTransitions(
  from: $Enums.ApplicationStatus,
): $Enums.ApplicationStatus[] {
  const next = getNextApplicationStatus(from);
  const isUnresolved = (
    UNRESOLVED_APPLICATION_STATUSES as readonly $Enums.ApplicationStatus[]
  ).includes(from);
  return [
    ...(next ? [next] : []),
    ...(isUnresolved && next !== 'accepted' ? (['accepted'] as const) : []),
    ...(isUnresolved ? (['rejected'] as const) : []),
  ];
}

export function isAllowedApplicationStatusTransition(
  from: $Enums.ApplicationStatus,
  to: $Enums.ApplicationStatus,
): boolean {
  return getAllowedApplicationStatusTransitions(from).includes(to);
}

// Never a menu target — no status ever has 'applied' as its next path step
// or a decision, but the Record must stay total over REVIEWER_APPLICATION_STATUSES.
export const APPLICATION_STATUS_ACTION_LABELS: Record<
  (typeof REVIEWER_APPLICATION_STATUSES)[number],
  string
> = {
  applied: 'Move to applied',
  reached_out: 'Mark reached out',
  reviewing: 'Move to reviewing',
  interview_scheduled: 'Interview scheduled',
  accepted: 'Accept',
  rejected: 'Reject',
};

export const TERMINAL_DECISION_STATUS_NOTES: Record<
  'accepted' | 'rejected',
  string
> = {
  accepted: 'Accepted. The applicant can no longer withdraw this application.',
  rejected: 'Rejected. The applicant can no longer withdraw this application.',
};

// Single source for the single-decision scheduled-send window.
export const DECISION_EMAIL_DELAY_SECONDS = 10;

export const DECISION_EMAIL_TEMPLATES: Record<
  'accepted' | 'rejected',
  $Enums.EmailTemplateKey
> = { accepted: 'application_accepted', rejected: 'application_rejected' };

// Resend's batch cap — chunk sendEmailBatch at this size regardless of the caller's own cap.
export const RESEND_BATCH_MAX_EMAILS = 100;

// States a reviewer may not act *on* — distinct from REVIEWER_APPLICATION_STATUSES (may set *to*).
export const NON_REVIEWABLE_APPLICATION_STATUSES = [
  'draft',
  'withdrawn',
] as const satisfies $Enums.ApplicationStatus[];

// Narrows a status without an unsafe cast at each call site.
export function isNonReviewableApplicationStatus(
  status: $Enums.ApplicationStatus,
): status is (typeof NON_REVIEWABLE_APPLICATION_STATUSES)[number] {
  return (
    NON_REVIEWABLE_APPLICATION_STATUSES as readonly $Enums.ApplicationStatus[]
  ).includes(status);
}

export const NON_REVIEWABLE_APPLICATION_STATUS_NOTES: Record<
  (typeof NON_REVIEWABLE_APPLICATION_STATUSES)[number],
  string
> = {
  withdrawn:
    'This application was withdrawn by the applicant and can no longer be updated.',
  draft: 'This application has not been submitted yet.',
};

// One menu shape for both surfaces: the next path step, then Accept/Reject
// (deduped against `next` — reviewing's next step already is accepted).
// Empty on both terminals and both applicant-owned statuses.
export function getApplicationStatusMenu(from: $Enums.ApplicationStatus): {
  next: (typeof REVIEWER_APPLICATION_STATUSES)[number] | null;
  decisions: ('accepted' | 'rejected')[];
} {
  const next = getNextApplicationStatus(from);
  const isUnresolved = (
    UNRESOLVED_APPLICATION_STATUSES as readonly $Enums.ApplicationStatus[]
  ).includes(from);
  return {
    next,
    decisions: isUnresolved
      ? (['accepted', 'rejected'] as const).filter((d) => d !== next)
      : [],
  };
}

// Positive list: a future enum value stays excluded until added — safer for this metric.
export const UNRESOLVED_APPLICATION_STATUSES = [
  'applied',
  'reached_out',
  'interview_scheduled',
  'reviewing',
] as const satisfies $Enums.ApplicationStatus[];

// UNRESOLVED_APPLICATION_STATUSES minus 'applied' — the position card's In progress tile.
export const IN_PROGRESS_APPLICATION_STATUSES = [
  'reached_out',
  'interview_scheduled',
  'reviewing',
] as const satisfies $Enums.ApplicationStatus[];

// Distinct from NON_REVIEWABLE_APPLICATION_STATUSES — same members, different meaning.
export const APPLICANT_EDITABLE_APPLICATION_STATUSES = [
  'draft',
  'withdrawn',
] as const satisfies $Enums.ApplicationStatus[];

// Narrows a status without an unsafe cast at each call site.
export function isApplicantEditableApplicationStatus(
  status: $Enums.ApplicationStatus,
): status is (typeof APPLICANT_EDITABLE_APPLICATION_STATUSES)[number] {
  return (
    APPLICANT_EDITABLE_APPLICATION_STATUSES as readonly $Enums.ApplicationStatus[]
  ).includes(status);
}

// Shared by the text- and file-answer edit paths so the sentence can't drift.
export const APPLICATION_NOT_EDITABLE_MESSAGE =
  'This application has already been submitted. Withdraw it to make changes.';

// Includes 'draft' (unlike UNRESOLVED): a draft-only applicant still needs attention.
export const NON_TERMINAL_APPLICATION_STATUSES = [
  'draft',
  'applied',
  'reached_out',
  'interview_scheduled',
  'reviewing',
] as const satisfies $Enums.ApplicationStatus[];

// Withdraw is an applicant action; reaching these would let a
// withdraw -> resubmit round-trip launder a reviewer's decision.
export const TERMINAL_DECISION_STATUSES: readonly $Enums.ApplicationStatus[] = [
  'accepted',
  'rejected',
];

// Narrows a status without an unsafe cast at each call site.
export function isTerminalDecisionApplicationStatus(
  status: $Enums.ApplicationStatus,
): status is 'accepted' | 'rejected' {
  return TERMINAL_DECISION_STATUSES.includes(status);
}

// Shared by updateApplicationStatus and forceWithdrawApplication — same CAS-loss sentence.
export const APPLICATION_STATUS_CHANGED_MESSAGE =
  'This application just changed. Refresh to see its current status.';

export const APPLICATION_DRAFT_NOT_WITHDRAWABLE_MESSAGE =
  "This application hasn't been submitted yet, so there's nothing to withdraw.";

export const RECENTLY_CLOSED_WINDOW_DAYS = 7;

// Maximum items per group in the activity panel.
export const ACTIVITY_MAX_ITEMS = 50;

// Sole owners of the applicant deadline-urgency boundaries — shared by
// getDeadlineInfo and the at-risk query in prisma/data/applications.ts.
export const DEADLINE_SOON_DAYS = 7;
export const DEADLINE_URGENT_HOURS = 24;

// Longer than the public window so managers and admins keep oversight during wrap-up.
export const MANAGED_POSITIONS_WINDOW_DAYS = 30;

// Returned by the position-field actions, addPositionManager/removePositionManager,
// and the three position-question actions when isPositionActive is false.
export const ARCHIVED_POSITION_EDIT_ERROR =
  'This position is archived. Ask an admin if it still needs changes.';

// Returned by createPosition/updatePositionStatus when a non-admin tries to set 'open'.
export const POSITION_OPEN_REQUIRES_ADMIN_ERROR =
  'Only an admin can open a position. Ask an admin to publish it for you.';

// The form-description twin of POSITION_OPEN_REQUIRES_ADMIN_ERROR — only ever
// rendered where the Status select omits 'open', so it can name the workaround.
export const POSITION_OPEN_REQUIRES_ADMIN_HINT =
  'Only an admin can open a position. Save it as a draft and ask an admin to publish it.';

// Shared by makePositionFormSchema and createPositionSchema/updatePositionSchema.
export const POSITION_OPENS_AT_ORDER_ERROR =
  'The open date must be on or before the close date.';
export const POSITION_CLOSES_AT_ORDER_ERROR =
  'The close date must be on or after the open date.';

// YYYY-MM-DD strings sort lexically the same as calendar order, so a plain
// comparison is exact without parsing into org-day boundaries.
export function positionDateOrderIssues(data: {
  opensAt?: string;
  closesAt?: string;
}): { path: 'opensAt' | 'closesAt'; message: string }[] {
  if (!data.opensAt || !data.closesAt || data.opensAt <= data.closesAt)
    return [];
  return [
    { path: 'opensAt', message: POSITION_OPENS_AT_ORDER_ERROR },
    { path: 'closesAt', message: POSITION_CLOSES_AT_ORDER_ERROR },
  ];
}

export function validatePositionDates(
  data: { opensAt?: string; closesAt?: string },
  ctx: z.RefinementCtx,
) {
  for (const issue of positionDateOrderIssues(data))
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: [issue.path],
      message: issue.message,
    });
}

export const POSITION_OPENS_AT_PAST_ERROR =
  'The open date must be today or later.';
export const POSITION_CLOSES_AT_PAST_ERROR =
  'The close date must be today or later.';

// Skips empty/unset and unchanged values; flags only a new or changed
// date before today.
export function positionPastDateIssues(
  data: { opensAt?: string; closesAt?: string },
  today: string,
  previous?: { opensAt?: string; closesAt?: string },
): { path: 'opensAt' | 'closesAt'; message: string }[] {
  const issues: { path: 'opensAt' | 'closesAt'; message: string }[] = [];

  if (
    data.opensAt &&
    data.opensAt !== previous?.opensAt &&
    data.opensAt < today
  )
    issues.push({ path: 'opensAt', message: POSITION_OPENS_AT_PAST_ERROR });

  if (
    data.closesAt &&
    data.closesAt !== previous?.closesAt &&
    data.closesAt < today
  )
    issues.push({ path: 'closesAt', message: POSITION_CLOSES_AT_PAST_ERROR });

  return issues;
}

// Client-only: a partial date never leaves the browser, so the server has
// no counterpart to validate.
export const POSITION_DATE_INCOMPLETE_ERROR =
  'This date is incomplete. Finish it, or use Clear to remove it.';

// Surfaced on the field being cleared when its own Clear is blocked by the
// other field, so it doesn't look cleared while nothing actually saved.
export const POSITION_DATE_CLEAR_BLOCKED_ERROR =
  'Not cleared — finish or clear the other date first.';

// The schedule autosave blur decision: an incomplete field blocks the pair
// and suppresses order/past checks; otherwise those checks run as usual.
export function positionScheduleIssues(
  values: { opensAt?: string; closesAt?: string },
  incomplete: { opensAt?: boolean; closesAt?: boolean },
  today: string,
  previous?: { opensAt?: string; closesAt?: string },
): { path: 'opensAt' | 'closesAt'; message: string }[] {
  const incompleteIssues: { path: 'opensAt' | 'closesAt'; message: string }[] =
    [];
  if (incomplete.opensAt)
    incompleteIssues.push({
      path: 'opensAt',
      message: POSITION_DATE_INCOMPLETE_ERROR,
    });
  if (incomplete.closesAt)
    incompleteIssues.push({
      path: 'closesAt',
      message: POSITION_DATE_INCOMPLETE_ERROR,
    });
  if (incompleteIssues.length > 0) return incompleteIssues;

  return [
    ...positionDateOrderIssues(values),
    ...positionPastDateIssues(values, today, previous),
  ];
}

// The Clear-button commit decision: forces the cleared field empty and
// not-incomplete first, so clearing one date can only ever be blocked by the other.
export function positionScheduleClearIssues(
  name: 'opensAt' | 'closesAt',
  values: { opensAt?: string; closesAt?: string },
  incomplete: { opensAt?: boolean; closesAt?: boolean },
  today: string,
  previous?: { opensAt?: string; closesAt?: string },
): { path: 'opensAt' | 'closesAt'; message: string }[] {
  return positionScheduleIssues(
    { ...values, [name]: '' },
    { ...incomplete, [name]: false },
    today,
    previous,
  );
}

// Ordering plus past-date, for the client form and createPosition —
// updatePositionSchedule runs positionPastDateIssues directly against its loaded row.
export function positionDatesRefinement(
  today: string,
  previous?: { opensAt?: string; closesAt?: string },
) {
  return (
    data: { opensAt?: string; closesAt?: string },
    ctx: z.RefinementCtx,
  ) => {
    validatePositionDates(data, ctx);
    for (const issue of positionPastDateIssues(data, today, previous))
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: [issue.path],
        message: issue.message,
      });
  };
}

// Returned by deletePosition when it has non-draft applications.
export const POSITION_DELETE_BLOCKED_ERROR =
  "This position has applications, so it can't be deleted. Close it instead.";

export const POSITION_STATUS_VALUES = [
  'draft',
  'open',
  'closed',
] as const satisfies PositionStatus[];

export const POSITION_STATUS_LABELS: Record<PositionStatus, string> = {
  draft: 'Draft',
  open: 'Open',
  closed: 'Closed',
};

export const POSITION_STATUS_OPTIONS: {
  value: PositionStatus;
  label: string;
}[] = POSITION_STATUS_VALUES.map((value) => ({
  value,
  label: POSITION_STATUS_LABELS[value],
}));

// Non-admins never get 'open' to choose, except to keep an already-open position selectable.
export function getStatusOptions(
  isAdmin: boolean,
  currentStatus?: PositionStatus,
): typeof POSITION_STATUS_OPTIONS {
  if (isAdmin || currentStatus === 'open') return POSITION_STATUS_OPTIONS;
  return POSITION_STATUS_OPTIONS.filter((opt) => opt.value !== 'open');
}

// Legal position status moves — draft <-> closed is deliberately absent both ways.
export const POSITION_STATUS_TRANSITIONS = {
  draft: ['open'],
  open: ['closed', 'draft'],
  closed: ['open'],
} as const satisfies Record<PositionStatus, readonly PositionStatus[]>;

export const POSITION_DRAFT_CLOSE_BLOCKED_ERROR =
  'A draft has never accepted applications, so there is nothing to close. Publish it first, or leave it as a draft.';
export const POSITION_CLOSED_DRAFT_BLOCKED_ERROR =
  'A closed position cannot go back to draft. Reopen it instead, or leave it closed.';
export const POSITION_UNPUBLISH_BLOCKED_ERROR =
  'Someone has already started an application, so this position cannot go back to draft. Close it instead.';
// A concurrent save changed the position's status between load and submit.
export const POSITION_STATUS_CHANGED_ERROR =
  'This position just changed. Refresh to see its current status.';
export const POSITION_REOPEN_PAST_CLOSE_ERROR =
  "This position's close date has passed. Clear or extend the close date to reopen it.";

// The header note's twin of the reopen error above.
export const POSITION_REOPEN_PAST_CLOSE_HINT =
  'Clear or extend Closes At to reopen this position.';

// Tooltip on a disabled Open position button for a manager viewing a draft.
export const POSITION_OPEN_REQUIRES_ADMIN_NOTE =
  'Only an admin can open this position.';
// Tooltip on a disabled Reopen button for a manager viewing a closed position.
export const POSITION_REOPEN_REQUIRES_ADMIN_NOTE =
  'Only an admin can reopen this position.';

// Shown on the edit page for a live (open or closed) position, never draft.
export const POSITION_LIVE_EDIT_WARNING =
  'Changes made here are immediately visible in the live application.';

// null = legal. from === to, then closed->draft, then the map, then the two conditional rules.
export function getPositionStatusTransitionError(
  from: PositionStatus,
  to: PositionStatus,
  ctx: { hasApplications: boolean; closesAtPast: boolean },
): string | null {
  if (from === to) return null;
  if (from === 'closed' && to === 'draft')
    return POSITION_CLOSED_DRAFT_BLOCKED_ERROR;
  if (
    !(POSITION_STATUS_TRANSITIONS[from] as readonly PositionStatus[]).includes(
      to,
    )
  )
    return POSITION_DRAFT_CLOSE_BLOCKED_ERROR;
  if (to === 'draft' && ctx.hasApplications)
    return POSITION_UNPUBLISH_BLOCKED_ERROR;
  if (from === 'closed' && to === 'open' && ctx.closesAtPast)
    return POSITION_REOPEN_PAST_CLOSE_ERROR;
  return null;
}

// Folds the admin-only `-> open` rule on top of the transition graph above.
export function getPositionTransitionTargets(
  isAdmin: boolean,
  from: PositionStatus,
  ctx: { hasApplications: boolean; closesAtPast: boolean },
): PositionStatus[] {
  return POSITION_STATUS_TRANSITIONS[from].filter((to) => {
    if (to === 'open' && !isAdmin) return false;
    return getPositionStatusTransitionError(from, to, ctx) === null;
  });
}

export interface PositionTransitionAction {
  label: string;
  confirmTitle: string;
  confirmDescription: (ctx: { unresolvedApplicationCount: number }) => string;
  confirmLabel: string;
  pendingLabel: string;
  successToast: string;
}

const RETURN_TO_DRAFT_ACTION: PositionTransitionAction = {
  label: 'Return to draft',
  confirmTitle: 'Return this position to draft?',
  confirmDescription: () =>
    'Applicants stop seeing it entirely and no one can apply. You can publish it again later.',
  confirmLabel: 'Return to draft',
  pendingLabel: 'Returning to draft…',
  successToast: 'Position returned to draft',
};

// Covers exactly the four legal (from, to) pairs in POSITION_STATUS_TRANSITIONS.
export const POSITION_TRANSITION_ACTIONS: Record<
  PositionStatus,
  Partial<Record<PositionStatus, PositionTransitionAction>>
> = {
  draft: {
    open: {
      label: 'Open position',
      confirmTitle: 'Open this position?',
      confirmDescription: () =>
        'It becomes visible on the positions list. Applications open on its open date, or immediately if it has none.',
      confirmLabel: 'Open position',
      pendingLabel: 'Opening…',
      successToast: 'Position opened',
    },
  },
  open: {
    closed: {
      label: 'Close position',
      confirmTitle: 'Close this position?',
      confirmDescription: ({ unresolvedApplicationCount }) =>
        unresolvedApplicationCount > 0
          ? `${unresolvedApplicationCount} ${unresolvedApplicationCount === 1 ? 'application is' : 'applications are'} still in progress. Closing stops new applications; the ones you have stay reviewable.`
          : 'New applications stop immediately. Everything already submitted stays reviewable.',
      confirmLabel: 'Close position',
      pendingLabel: 'Closing…',
      successToast: 'Position closed',
    },
    draft: RETURN_TO_DRAFT_ACTION,
  },
  closed: {
    open: {
      label: 'Reopen position',
      confirmTitle: 'Reopen this position?',
      confirmDescription: () =>
        'This position becomes listed and applyable again. Existing applications and decisions are unchanged.',
      confirmLabel: 'Reopen position',
      pendingLabel: 'Reopening…',
      successToast: 'Position reopened',
    },
  },
};

export const NOMINATIONS_NOT_SENATE_ERROR =
  'Nominations are only available on Senate positions.';
export const NOMINATIONS_OPEN_REQUIRES_OPEN_POSITION_ERROR =
  'Open the position before you open nominations.';
export const NOMINATIONS_REOPEN_PAST_CLOSE_ERROR =
  'The nominations close date has passed. Clear or extend it to reopen nominations.';
export const NOMINATIONS_UNPUBLISH_BLOCKED_ERROR =
  "Nominations can't go back to draft once someone has been nominated. Close them instead.";
export const NOMINATIONS_TRANSITION_BLOCKED_ERROR =
  "Nominations can't move to that status.";
export const NOMINATIONS_STATUS_CHANGED_ERROR =
  'The nominations status just changed. Refresh and try again.';
export const NOMINATIONS_POSITION_NOT_OPEN_WARNING =
  'Nobody can submit a nomination until this position is open.';

export function getRequiredNominationsNote(required: number | null): string {
  const count =
    required === null ? 'Required count not set' : `${required} required`;
  return `${count} · set by an admin in the database`;
}

// Same graph as position status; the conditions differ.
export function getNominationsStatusTransitionError(
  from: PositionStatus,
  to: PositionStatus,
  ctx: {
    positionOpen: boolean;
    closesAtPast: boolean;
    hasNominations: boolean;
  },
): string | null {
  if (from === to) return null;
  if (
    !(POSITION_STATUS_TRANSITIONS[from] as readonly PositionStatus[]).includes(
      to,
    )
  )
    return NOMINATIONS_TRANSITION_BLOCKED_ERROR;
  if (from === 'draft' && !ctx.positionOpen)
    return NOMINATIONS_OPEN_REQUIRES_OPEN_POSITION_ERROR;
  if (from === 'closed' && ctx.closesAtPast)
    return NOMINATIONS_REOPEN_PAST_CLOSE_ERROR;
  if (to === 'draft' && ctx.hasNominations)
    return NOMINATIONS_UNPUBLISH_BLOCKED_ERROR;
  return null;
}

export const NOMINATIONS_TRANSITION_ACTIONS: Record<
  PositionStatus,
  Partial<Record<PositionStatus, { label: string; successToast: string }>>
> = {
  draft: {
    open: { label: 'Open nominations', successToast: 'Nominations opened' },
  },
  open: {
    closed: { label: 'Close nominations', successToast: 'Nominations closed' },
    draft: {
      label: 'Back to draft',
      successToast: 'Nominations moved back to draft',
    },
  },
  closed: {
    open: { label: 'Reopen nominations', successToast: 'Nominations reopened' },
  },
};

export const POSITION_DESCRIPTION_MAX_LENGTH = 10000;
export const MARKDOWN_GUIDE_URL = 'https://www.markdownguide.org/basic-syntax/';

// Spread into both makePositionFormSchema and updatePositionScheduleSchema
// below; '' normalises to null in updatePositionSchedule.
const orgDayInputSchema = z.union([z.iso.date(), z.literal('')], {
  error: 'Enter a valid date',
});

// Shared by makePositionFormSchema (both title/description fields at once)
// and each field's own autosave section (one field at a time).
export const positionTitleSchema = z.string().min(1, 'Title is required');
export const positionDescriptionSchema = z
  .string()
  .max(
    POSITION_DESCRIPTION_MAX_LENGTH,
    `Description must be ${POSITION_DESCRIPTION_MAX_LENGTH.toLocaleString()} characters or fewer.`,
  );

export const positionScheduleShape = {
  opensAt: orgDayInputSchema.optional(),
  closesAt: orgDayInputSchema.optional(),
};

const positionFormShape = {
  title: positionTitleSchema,
  description: positionDescriptionSchema,
  status: z.enum(POSITION_STATUS_VALUES),
  ...positionScheduleShape,
};

// `today`/`previous` are injected — this module must not import lib/dates.ts
// (it imports ORG_TIMEZONE from here, so the reverse import would cycle).
export function makePositionFormSchema(
  today: string,
  previous?: { opensAt?: string; closesAt?: string },
) {
  return z
    .object(positionFormShape)
    .superRefine(positionDatesRefinement(today, previous));
}

export type PositionFormValues = z.infer<z.ZodObject<typeof positionFormShape>>;

// Returned by createPosition when managerEmails is empty — validated client and
// server so the two never disagree about what an orphaned position looks like.
export const POSITION_MANAGERS_REQUIRED_ERROR =
  'Choose at least one manager for this position.';

export const positionManagerEmailsSchema = z
  .array(z.string().trim().email())
  .min(1, POSITION_MANAGERS_REQUIRED_ERROR);

const createPositionShape = {
  title: positionTitleSchema,
  managerEmails: positionManagerEmailsSchema,
};

export const createPositionFormSchema = z.object(createPositionShape);

export type CreatePositionFormValues = z.infer<typeof createPositionFormSchema>;

export const POSITION_STATUS_BADGE_VARIANT: Record<
  PositionStatus,
  BadgeVariant
> = { draft: 'secondary', open: 'default', closed: 'outline' };

// No 'deleted' member on PositionStatus, so the deletion activity row's badge
// isn't part of the map above.
export const POSITION_DELETED_BADGE_VARIANT: BadgeVariant = 'destructive';

// Position-scoped surfaces (draft still shows its applications); PUBLISHED is for cross-position ones.
export const VISIBLE_POSITION_WHERE = {
  deletedAt: null,
} satisfies Prisma.PositionWhereInput;

export const PUBLISHED_POSITION_WHERE = {
  deletedAt: null,
  status: { not: 'draft' },
} satisfies Prisma.PositionWhereInput;

export const QUESTION_TYPE_OPTIONS: { value: QuestionType; label: string }[] =
  QUESTION_TYPE_VALUES.map((value) => ({
    value,
    label: QUESTION_TYPE_LABELS[value],
  }));

// Mirrors POSITION_STATUS_LABELS 'open'/'closed' so the badge reflects effective state, not the raw enum.
export const POSITION_AVAILABILITY_LABELS: Record<
  PositionAvailability,
  string
> = {
  accepting: 'Open',
  upcoming: 'Upcoming',
  closed_by_date: 'Closed',
  unavailable: 'Closed',
};

export const POSITION_AVAILABILITY_BADGE_VARIANT: Record<
  PositionAvailability,
  BadgeVariant
> = {
  accepting: 'default',
  upcoming: 'secondary',
  closed_by_date: 'outline',
  unavailable: 'outline',
};

// Reason shown beside a disabled Continue/Edit & resubmit — draft and
// withdrawn share one gate, so the copy can't drift between them.
export const APPLICANT_ACTION_BLOCKED_REASONS: Record<
  Exclude<PositionAvailability, 'accepting'>,
  string
> = {
  closed_by_date: 'Deadline passed',
  unavailable: 'Position closed',
  upcoming: 'Not open yet',
};

export const PRIVACY_HREF = '/privacy';
export const TERMS_HREF = '/terms';

export const createUserSchema = z.object({
  // Lowercased to match Better Auth, which lowercases before its
  // case-sensitive lookup on sign-in. A mixed-case invite would miss that
  // lookup and — the unique index being case-sensitive too — succeed as a
  // second, non-admin row instead of resolving the invited one.
  email: z
    .string()
    .trim()
    .email('Enter a valid email address.')
    .transform((value) => value.toLowerCase()),
  name: z.string().trim().optional(),
  isAdmin: z.boolean().default(false),
});

// Maximum character length for a user's full name — shared between the zod schema
// in the server action and the client-side NameField component.
export const NAME_MAX_LENGTH = 100;

// Name validation shared between the server action and the client form so
// they can't drift apart (ENGINEERING §1: abstract at 2+ occurrences).
export const nameSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, 'Enter your full name.')
    .max(
      NAME_MAX_LENGTH,
      `Name must be ${NAME_MAX_LENGTH} characters or fewer.`,
    ),
});

export const STATUS_BADGE_VARIANT_TO_DOT: Record<BadgeVariant, string> = {
  info: 'bg-info',
  warning: 'bg-warning',
  success: 'bg-success',
  destructive: 'bg-destructive',
  secondary: 'bg-muted-foreground',
  default: 'bg-primary',
  outline: 'border border-muted-foreground',
};

// Heading for the activity panel's applicant-scoped group — the only group
// a 'none'-scope user sees, rendered with no heading at all in that case.
export const ACTIVITY_MINE_TITLE = 'Your applications';

// Drives the activity panel's empty state, keyed by the caller's derived
// scope (lib/types.ts#ActivityScope).
export const ACTIVITY_FEED_COPY: Record<
  ActivityScope,
  { emptyDescription: string; reviewedTitle: string | null }
> = {
  none: {
    emptyDescription: 'Updates to your applications will show up here.',
    reviewedTitle: null,
  },
  managed: {
    emptyDescription:
      'Updates to your applications and new applications to the positions you manage will show up here.',
    reviewedTitle: 'Positions you manage',
  },
  all: {
    emptyDescription:
      'Updates to your applications and new applications across all positions will show up here.',
    reviewedTitle: 'All positions',
  },
};

// Activity panel copy for a position's "to: open" event, keyed by the status
// it moved from — reopened (from closed) reads differently than opened.
export const POSITION_ACTIVITY_SENTENCE: Record<
  'draft' | 'closed',
  (title: string) => string
> = {
  draft: (title) => `${title} was opened`,
  closed: (title) => `${title} was reopened`,
};

// "to: closed" event copy — always from 'open', the only legal transition in.
export const POSITION_CLOSED_SENTENCE = (title: string) =>
  `${title} was closed`;

// Derived deadline-close copy (no event, so no "was" — nothing acted on it).
export const POSITION_CLOSED_BY_DATE_SENTENCE = (title: string) =>
  `${title} closed`;

export const POSITION_DELETED_SENTENCE = (title: string) =>
  `${title} was deleted`;

// Summed into the header tile beside Submitted — deliberately not the same list as APPLICANT_EDITABLE_APPLICATION_STATUSES/NON_REVIEWABLE_APPLICATION_STATUSES.
export const POSITION_CARD_DRAFT_WITHDRAWN_STATUSES = [
  'draft',
  'withdrawn',
] as const satisfies $Enums.ApplicationStatus[];

// Order is meaningful — rendered left to right, top to bottom on position cards.
export const POSITION_CARD_STAT_TILES: readonly {
  label: string;
  statuses: readonly [$Enums.ApplicationStatus, ...$Enums.ApplicationStatus[]];
}[] = [
  { label: APPLICATION_STATUS_LABELS.applied, statuses: ['applied'] },
  { label: 'In progress', statuses: IN_PROGRESS_APPLICATION_STATUSES },
  { label: APPLICATION_STATUS_LABELS.accepted, statuses: ['accepted'] },
  { label: APPLICATION_STATUS_LABELS.rejected, statuses: ['rejected'] },
];

export const EMAIL_STATUS_VALUES = [
  'scheduled',
  'sent',
  'delivered',
  'bounced',
  'complained',
  'suppressed',
  'failed',
  'cancelled',
] as const satisfies $Enums.EmailStatus[];

export const EMAIL_TEMPLATE_VALUES = [
  'otp',
  'application_received',
  'application_accepted',
  'application_rejected',
  'manager_daily_digest',
  'manager_weekly_digest',
] as const satisfies $Enums.EmailTemplateKey[];

// Keeps a digest run under Resend's 2 req/s (docs.resend.com/api-reference/introduction#rate-limit).
export const MANAGER_DIGEST_SEND_SPACING_MS = 600;

// Daily digest fallback window for a manager with no prior digest — every
// later run instead windows from that manager's own last digest, so a
// missed/delayed cron fire never drops a gap of applications.
export const DAILY_DIGEST_LOOKBACK_MS = 24 * 60 * 60 * 1000;

export const EMAIL_STATUS_LABELS: Record<$Enums.EmailStatus, string> = {
  scheduled: 'Scheduled',
  sent: 'Sent',
  delivered: 'Delivered',
  bounced: 'Bounced',
  complained: 'Complained',
  suppressed: 'Suppressed',
  failed: 'Failed',
  cancelled: 'Cancelled',
};

// 'sent' is deliberately not 'success' — acceptance by Resend is not receipt.
export const EMAIL_STATUS_BADGE_VARIANT: Record<
  $Enums.EmailStatus,
  BadgeVariant
> = {
  scheduled: 'outline',
  sent: 'secondary',
  delivered: 'success',
  bounced: 'destructive',
  complained: 'destructive',
  suppressed: 'warning',
  failed: 'destructive',
  cancelled: 'outline',
};

export const EMAIL_TEMPLATE_LABELS: Record<$Enums.EmailTemplateKey, string> = {
  otp: 'Sign-in code',
  application_received: 'Application received',
  application_accepted: 'Application accepted',
  application_rejected: 'Application rejected',
  manager_daily_digest: 'Manager daily digest',
  manager_weekly_digest: 'Manager weekly digest',
};

export const EMAIL_STATUS_OPTIONS: {
  value: $Enums.EmailStatus;
  label: string;
}[] = EMAIL_STATUS_VALUES.map((value) => ({
  value,
  label: EMAIL_STATUS_LABELS[value],
}));

export const EMAIL_TEMPLATE_OPTIONS: {
  value: $Enums.EmailTemplateKey;
  label: string;
}[] = EMAIL_TEMPLATE_VALUES.map((value) => ({
  value,
  label: EMAIL_TEMPLATE_LABELS[value],
}));

export const EMAIL_LOG_PAGE_SIZE = 50;

export const EMAIL_FAILURE_WINDOW_DAYS = 7;

// The failure strip's three — 'suppressed' is filterable in the table but not one of these.
export const EMAIL_FAILURE_STATUSES = [
  'bounced',
  'complained',
  'failed',
] as const satisfies $Enums.EmailStatus[];

// Statuses surfaced in the reviewer dashboard's PipelineSummary (excludes draft).
// Also what Total sums — PIPELINE_SUMMARY_STATUSES adds draft/withdrawn beside it.
export const APPLICATION_PIPELINE_STATUSES = [
  'applied',
  'reached_out',
  'interview_scheduled',
  'reviewing',
  'accepted',
  'rejected',
] as const satisfies $Enums.ApplicationStatus[];

// All nine PipelineSummary cards, in display order — draft leads the pipeline
// six, and withdrawn trails them all.
export const PIPELINE_SUMMARY_STATUSES = [
  'draft',
  ...APPLICATION_PIPELINE_STATUSES,
  'withdrawn',
] as const satisfies $Enums.ApplicationStatus[];

// Every student has one; there is no domain exception for applicants.
export const NU_EMAIL_REQUIREMENT =
  'Applying needs an SGA account with your Northeastern email address (@northeastern.edu).';

// SGAuth positions whose holders are Aplio admins. SGAuth admin grants nothing
// here, and position managers stay an Aplio relation.
export const APLIO_ADMIN_POSITIONS = [
  'student-body-president',
  'executive-vice-president',
  'vice-president-of-operational-affairs',
] as const;

// Senate nomination form college choices, verbatim from SenatePath.
export const SENATE_COLLEGES = [
  'College of Arts, Media and Design',
  "D'Amore-McKim School of Business",
  'Khoury College of Computer Sciences',
  'College of Engineering',
  'Bouvé College of Health Sciences',
  'College of Science',
  'College of Social Sciences and Humanities',
  'Explore Program',
] as const;

export const NOMINATION_INELIGIBLE_APPLICATION_STATUSES = [
  ...NON_REVIEWABLE_APPLICATION_STATUSES,
  'rejected',
] as const satisfies $Enums.ApplicationStatus[];

export const NORTHEASTERN_EMAIL_DOMAIN = '@northeastern.edu';
export const NOMINATION_TEXT_MAX_LENGTH = 100;

const NOMINATION_CANDIDATE_ERROR = 'Choose a candidate.';
const NOMINATION_EMAIL_ERROR = `Use your ${NORTHEASTERN_EMAIL_DOMAIN} email.`;
const NOMINATION_MAJOR_ERROR = 'Enter your major.';

const nominationFields = z.object({
  positionId: z.string().min(1),
  applicationId: z
    .string(NOMINATION_CANDIDATE_ERROR)
    .min(1, NOMINATION_CANDIDATE_ERROR),
  fullName: nameSchema.shape.name,
  email: z
    .string(NOMINATION_EMAIL_ERROR)
    .trim()
    .toLowerCase()
    .max(254, NOMINATION_EMAIL_ERROR)
    .email(NOMINATION_EMAIL_ERROR)
    .endsWith(NORTHEASTERN_EMAIL_DOMAIN, NOMINATION_EMAIL_ERROR),
  college: z.enum(SENATE_COLLEGES, 'Choose your college.'),
  major: z
    .string(NOMINATION_MAJOR_ERROR)
    .trim()
    .min(1, NOMINATION_MAJOR_ERROR)
    .max(
      NOMINATION_TEXT_MAX_LENGTH,
      `Major must be ${NOMINATION_TEXT_MAX_LENGTH} characters or fewer.`,
    ),
  constituencyType: z.enum(['academic', 'community'], 'Choose a constituency.'),
  constituency: z
    .string()
    .trim()
    .max(
      NOMINATION_TEXT_MAX_LENGTH,
      `Community must be ${NOMINATION_TEXT_MAX_LENGTH} characters or fewer.`,
    ),
});

export const nominationSchema = nominationFields.refine(
  (value) =>
    value.constituencyType !== 'community' || value.constituency !== '',
  {
    message: 'Name the community you share.',
    path: ['constituency'],
    // Report beside other field errors, not only once every field passes.
    when: ({ value }) =>
      nominationFields
        .pick({ constituencyType: true, constituency: true })
        .safeParse(value).success,
  },
);

export const NOMINATION_IP_LIMIT = {
  limit: 60,
  windowMs: 10 * 60_000,
  maxKeys: 10_000,
};
export const NOMINATION_EMAIL_LIMIT = {
  limit: 20,
  windowMs: 60 * 60_000,
  maxKeys: 10_000,
};

export const NOMINATIONS_CLOSED_ERROR =
  'Nominations for this election are closed.';
export const NOMINATIONS_NOT_OPEN_MESSAGE =
  "Nominations for this election aren't open yet.";
export const NOMINATION_CANDIDATE_UNAVAILABLE_ERROR =
  "This candidate can't be nominated right now. Pick someone else.";
export const NOMINATION_SELF_ERROR = "You can't nominate yourself.";
export const NOMINATION_RATE_LIMIT_ERROR =
  'Too many attempts. Wait a few minutes and try again.';
export const NOMINATION_SENT_MESSAGE =
  'Nomination sent. The Speaker will review it.';
