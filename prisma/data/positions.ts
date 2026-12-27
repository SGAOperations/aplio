import 'server-only';

import { cache } from 'react';

import {
  buildDeletedPositionWhere,
  buildPositionHistoryWhere,
} from '@/lib/auth/scopes';
import {
  MANAGED_POSITIONS_WINDOW_DAYS,
  NON_REVIEWABLE_APPLICATION_STATUSES,
  PUBLISHED_POSITION_WHERE,
  RECENTLY_CLOSED_WINDOW_DAYS,
  UNRESOLVED_APPLICATION_STATUSES,
} from '@/lib/constants';
import { prisma } from '@/lib/prisma';
import {
  type ManagedPosition,
  type ManagedPositionSummaryItem,
  type NominationPosition,
  type OpenPositionSummaryItem,
  type PositionDeadlineCloseActivity,
  type PositionDeletionActivity,
  type PositionDeletionSummary,
  type PositionDetail,
  type PositionForEdit,
  type PositionStatusActivity,
  type PositionWithQuestions,
  type Reviewer,
} from '@/lib/types';
import {
  getPositionAvailability,
  isAcceptingApplications,
  isPositionActive,
  orderManagedPositions,
} from '@/lib/utils';

const positionWithQuestionsSelect = {
  id: true,
  title: true,
  status: true,
  description: true,
  opensAt: true,
  closesAt: true,
  questions: {
    where: { deletedAt: null },
    orderBy: { order: 'asc' },
    select: {
      id: true,
      label: true,
      type: true,
      required: true,
      options: true,
      allowOther: true,
      format: true,
      order: true,
    },
  },
} as const;

// Fragment for isPositionActive; must change together with withPositionActivity below.
export const positionActivitySelect = {
  updatedAt: true,
  type: true,
  nominationsStatus: true,
  nominationsClosesAt: true,
  applications: {
    where: { deletedAt: null },
    select: {
      statusEvents: {
        where: { to: { notIn: [...NON_REVIEWABLE_APPLICATION_STATUSES] } },
        orderBy: { createdAt: 'desc' as const },
        take: 1,
        select: { createdAt: true },
      },
      nominations: {
        where: { reviewedAt: { not: null } },
        orderBy: { reviewedAt: 'desc' as const },
        take: 1,
        select: { reviewedAt: true },
      },
    },
  },
};

// Decodes positionActivitySelect's per-application rows into the timestamps
// isPositionActive needs. Must change together with the fragment above.
export function withPositionActivity<
  T extends {
    applications: {
      statusEvents: { createdAt: Date }[];
      nominations: { reviewedAt: Date | null }[];
    }[];
  },
>(
  row: T,
): Omit<T, 'applications'> & {
  lastStatusChangeAt: Date | null;
  lastNominationDecisionAt: Date | null;
} {
  const { applications, ...rest } = row;

  return {
    ...rest,
    lastStatusChangeAt: latestDate(
      applications.map((app) => app.statusEvents[0]?.createdAt),
    ),
    lastNominationDecisionAt: latestDate(
      applications.map((app) => app.nominations[0]?.reviewedAt),
    ),
  };
}

function latestDate(dates: (Date | null | undefined)[]): Date | null {
  const times = dates.flatMap((date) => (date ? [date.getTime()] : []));
  return times.length > 0 ? new Date(Math.max(...times)) : null;
}

// Filtered post-fetch so isAcceptingApplications stays the single source of truth.
// Soonest deadline first, undated positions last (by opensAt, most recent first).
export async function getOpenPositions(): Promise<PositionWithQuestions[]> {
  const positions = await prisma.position.findMany({
    where: { status: 'open', deletedAt: null },
    select: positionWithQuestionsSelect,
    orderBy: [
      { closesAt: { sort: 'asc', nulls: 'last' } },
      { opensAt: { sort: 'desc', nulls: 'last' } },
      { title: 'asc' },
    ],
  });
  return positions.filter((p) => isAcceptingApplications(p));
}

// Three cases: explicit closesAt, closed with updatedAt standing in, open past close.
export async function getRecentlyClosedPositions(): Promise<
  PositionWithQuestions[]
> {
  const now = new Date();
  const cutoff = new Date(now);
  cutoff.setDate(cutoff.getDate() - RECENTLY_CLOSED_WINDOW_DAYS);

  const positions = await prisma.position.findMany({
    where: {
      deletedAt: null,
      OR: [
        { status: 'closed', closesAt: { gte: cutoff } },
        { status: 'closed', closesAt: null, updatedAt: { gte: cutoff } },
        { status: 'open', closesAt: { gte: cutoff, lte: now } },
      ],
    },
    select: positionWithQuestionsSelect,
    orderBy: [{ closesAt: 'desc' }, { title: 'asc' }],
  });

  // Defensive: keeps isAcceptingApplications as the single source of truth for the edge cases.
  return positions.filter((p) => {
    if (p.status === 'closed') return true;
    const availability = getPositionAvailability(p);
    return availability === 'closed_by_date';
  });
}

// Manager-facing: every non-deleted position the user manages, including drafts —
// filtering into active/archived is delegated entirely to the pure isPositionActive
// predicate (lib/utils.ts), not encoded here, so the list, the archive toggle, and
// (#360) the manager edit freeze all share one source of truth. Row count is bounded
// by the caller's own managed positions, not by a status/date window.
export async function getManagedPositions(
  userId: string,
): Promise<ManagedPosition[]> {
  const positions = await prisma.position.findMany({
    where: { managers: { some: { id: userId } }, deletedAt: null },
    select: { ...positionWithQuestionsSelect, ...positionActivitySelect },
    orderBy: { title: 'asc' },
  });
  return orderManagedPositions(positions.map(withPositionActivity));
}

// Manager dashboard's "My Positions" widget: lean rows, aggregate counts only.
// `take` truncates a flat, Open-section-ordered list — applied after
// orderManagedPositions so it can't cut off before the real order is known.
export async function getManagedPositionsSummary(
  userId: string,
  take?: number,
): Promise<ManagedPositionSummaryItem[]> {
  const positions = await prisma.position.findMany({
    where: { managers: { some: { id: userId } }, deletedAt: null },
    select: {
      id: true,
      title: true,
      status: true,
      opensAt: true,
      closesAt: true,
      updatedAt: true,
      _count: {
        select: {
          applications: {
            where: {
              deletedAt: null,
              status: { notIn: ['draft', 'withdrawn'] },
            },
          },
        },
      },
    },
    orderBy: { title: 'asc' },
  });
  const ordered = orderManagedPositions(positions);
  return take !== undefined ? ordered.slice(0, take) : ordered;
}

// Cross-position data — admin-gated callers only. Closed stays while unresolved.
// Shares ManagedPosition's shape/ordering with getManagedPositions so admins get
// the same Open/Closed/Draft grouping through ManagedPositionsSection.
export async function getAdminPositions(): Promise<ManagedPosition[]> {
  const cutoff = new Date();
  cutoff.setDate(cutoff.getDate() - MANAGED_POSITIONS_WINDOW_DAYS);

  const positions = await prisma.position.findMany({
    where: {
      deletedAt: null,
      OR: [
        { status: { in: ['open', 'draft'] } },
        { status: 'closed', closesAt: { gte: cutoff } },
        { status: 'closed', closesAt: null, updatedAt: { gte: cutoff } },
        {
          status: 'closed',
          applications: {
            some: {
              deletedAt: null,
              status: { in: [...UNRESOLVED_APPLICATION_STATUSES] },
            },
          },
        },
      ],
    },
    select: { ...positionWithQuestionsSelect, ...positionActivitySelect },
    orderBy: { title: 'asc' },
  });
  return orderManagedPositions(positions.map(withPositionActivity));
}

// Cached so generateMetadata and the page component share one round-trip per request.
export const getPositionForApply = cache(async function getPositionForApply(
  id: string,
): Promise<PositionWithQuestions | null> {
  return prisma.position.findUnique({
    where: { id, ...PUBLISHED_POSITION_WHERE },
    select: positionWithQuestionsSelect,
  });
});

// Admin-gated callers only. Post-filter so isAcceptingApplications stays the single source of truth.
export async function getOpenPositionsSummary(
  take?: number,
): Promise<OpenPositionSummaryItem[]> {
  const positions = await prisma.position.findMany({
    where: { status: 'open', deletedAt: null },
    select: {
      id: true,
      title: true,
      status: true,
      opensAt: true,
      closesAt: true,
      _count: {
        select: {
          applications: {
            where: { deletedAt: null, status: { not: 'draft' } },
          },
        },
      },
    },
    orderBy: { title: 'asc' },
  });
  const filtered = positions
    .filter((p) => isAcceptingApplications(p))
    .map(({ id, title, _count }) => ({ id, title, _count }));
  return take !== undefined ? filtered.slice(0, take) : filtered;
}

// No status filter — the detail page gates drafts on the id-only manager list.
// Cached so generateMetadata and the page component share one round-trip per request.
export const getPositionDetail = cache(async function getPositionDetail(
  id: string,
): Promise<PositionDetail | null> {
  return prisma.position.findFirst({
    where: { id, deletedAt: null },
    select: {
      id: true,
      title: true,
      status: true,
      description: true,
      opensAt: true,
      closesAt: true,
      questions: {
        where: { deletedAt: null },
        orderBy: [{ order: 'asc' }, { createdAt: 'asc' }],
        select: {
          id: true,
          label: true,
          type: true,
          required: true,
          options: true,
          allowOther: true,
          format: true,
          order: true,
        },
      },
      managers: { select: { id: true } },
    },
  });
});

// No status or type filter — the nomination page and action each decide.
export async function getPositionForNomination(
  id: string,
): Promise<NominationPosition | null> {
  const position = await prisma.position.findFirst({
    where: { id, deletedAt: null },
    select: {
      id: true,
      title: true,
      status: true,
      opensAt: true,
      closesAt: true,
      nominationsOpensAt: true,
      ...positionActivitySelect,
    },
  });
  return position && withPositionActivity(position);
}

// A plain count would include upcoming and closed-by-date, so JS applies the window.
export async function getAcceptingPositionsCount(): Promise<number> {
  const positions = await prisma.position.findMany({
    where: { status: 'open', deletedAt: null },
    select: { status: true, opensAt: true, closesAt: true },
  });
  return positions.filter((p) => isAcceptingApplications(p)).length;
}

// Cached so generateMetadata and the page component share one round-trip per request.
export const getPositionForEdit = cache(async function getPositionForEdit(
  id: string,
): Promise<PositionForEdit | null> {
  const position = await prisma.position.findFirst({
    where: { id, deletedAt: null },
    select: {
      id: true,
      title: true,
      description: true,
      status: true,
      opensAt: true,
      closesAt: true,
      requiredNominations: true,
      nominationsOpensAt: true,
      questions: {
        where: { deletedAt: null },
        orderBy: [{ order: 'asc' }, { createdAt: 'asc' }],
        select: {
          id: true,
          positionId: true,
          label: true,
          type: true,
          required: true,
          options: true,
          allowOther: true,
          format: true,
          order: true,
          // Filtered count of non-deleted answers on non-deleted applications —
          // powers the delete-question confirmation's "N applications already
          // answered" warning (advisory only; see the ticket's risks/notes).
          _count: {
            select: {
              answers: {
                where: { deletedAt: null, application: { deletedAt: null } },
              },
            },
          },
        },
      },
      managers: { select: { id: true, name: true, email: true } },
      ...positionActivitySelect,
    },
  });

  if (!position) return null;

  // Read before withPositionActivity strips the relation — same rows
  // positionActivitySelect already fetches, so this is free.
  const hasApplications = position.applications.length > 0;
  const { questions, ...rest } = withPositionActivity(position);

  return {
    ...rest,
    hasApplications,
    questions: questions.map(({ _count, ...question }) => ({
      ...question,
      answerCount: _count.answers,
    })),
  };
});

// Mirrors checkPositionAccess's admin short-circuit; a missing/deleted position
// returns false, so a caller needing "no longer exists" checks existence first.
export async function checkPositionEditable(
  positionId: string,
  user: { id: string; isAdmin: boolean },
): Promise<boolean> {
  if (user.isAdmin) return true;

  const position = await prisma.position.findFirst({
    where: { id: positionId, deletedAt: null },
    select: {
      status: true,
      opensAt: true,
      closesAt: true,
      ...positionActivitySelect,
    },
  });

  return position !== null && isPositionActive(withPositionActivity(position));
}

// Admin-gated edit page only; counts exclude soft-deleted applications.
export async function getPositionDeletionSummary(
  positionId: string,
): Promise<PositionDeletionSummary> {
  const [submittedCount, draftCount] = await Promise.all([
    prisma.application.count({
      where: { positionId, deletedAt: null, status: { not: 'draft' } },
    }),
    prisma.application.count({
      where: { positionId, deletedAt: null, status: 'draft' },
    }),
  ]);

  return { submittedCount, draftCount };
}

// buildPositionHistoryWhere, not buildReviewablePositionWhere, so opened/closed
// rows outlive the position's own later deletion.
export async function getRecentPositionStatusEvents(
  reviewer: Reviewer,
  take: number,
): Promise<PositionStatusActivity[]> {
  return prisma.positionStatusEvent.findMany({
    where: {
      to: { in: ['open', 'closed'] },
      position: buildPositionHistoryWhere(reviewer),
    },
    select: {
      id: true,
      from: true,
      to: true,
      createdAt: true,
      position: { select: { id: true, title: true, deletedAt: true } },
    },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take,
  });
}

// No event backs a deadline lapse, so this derives from closesAt; status: 'open'
// excludes a manually-closed position from double-reporting.
export async function getRecentPositionDeadlineCloses(
  reviewer: Reviewer,
  take: number,
): Promise<PositionDeadlineCloseActivity[]> {
  const now = new Date();

  const positions = await prisma.position.findMany({
    where: {
      ...buildPositionHistoryWhere(reviewer),
      status: 'open',
      closesAt: { lte: now },
    },
    select: { id: true, title: true, closesAt: true, deletedAt: true },
    orderBy: [{ closesAt: 'desc' }, { id: 'desc' }],
  });

  // Excludes a deadline lapsing only after deletion — Prisma can't compare two
  // columns of one row in a where, so this runs post-fetch.
  return positions
    .filter((p) => p.deletedAt === null || p.closesAt! <= p.deletedAt)
    .slice(0, take);
}

// buildDeletedPositionWhere, not buildReviewablePositionWhere, since these
// rows are excluded by the latter's deletedAt: null.
export async function getRecentPositionDeletions(
  reviewer: Reviewer,
  take: number,
): Promise<PositionDeletionActivity[]> {
  return prisma.position.findMany({
    where: buildDeletedPositionWhere(reviewer),
    select: { id: true, title: true, deletedAt: true },
    orderBy: [{ deletedAt: 'desc' }, { id: 'desc' }],
    take,
  });
}
