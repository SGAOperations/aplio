import 'server-only';

import { cache } from 'react';

import { Prisma } from '@/prisma/client';

import {
  INSIGHTS_OLDEST_LIST_SIZE,
  INSIGHTS_OTHER_POSITIONS_LABEL,
  INSIGHTS_TOP_POSITION_SERIES,
  ORG_TIMEZONE,
  UNRESOLVED_APPLICATION_STATUSES,
} from '@/lib/constants';
import {
  bucketAgingDays,
  fillSeries,
  fillStackedSeries,
  summarizeDurationHours,
} from '@/lib/insights';
import { prisma } from '@/lib/prisma';
import type {
  AttentionInsights,
  InsightsRange,
  ReviewSpeedInsights,
  VolumeInsights,
} from '@/lib/types';
import { getDisplayName } from '@/lib/utils';

// Every aggregate on this admin-only surface lives here — admin-gated callers only.

// Naive `timestamp(3)` columns store UTC wall-clock; this resolves the org-local wall-clock instant for bucketing.
function orgLocal(column: Prisma.Sql): Prisma.Sql {
  return Prisma.sql`((${column}) AT TIME ZONE 'UTC') AT TIME ZONE ${ORG_TIMEZONE}`;
}

function orgDayTrunc(column: Prisma.Sql): Prisma.Sql {
  return Prisma.sql`date_trunc('day', ${orgLocal(column)})::date`;
}

function orgWeekTrunc(column: Prisma.Sql): Prisma.Sql {
  return Prisma.sql`date_trunc('week', ${orgLocal(column)})::date`;
}

function rangeStartFilter(column: Prisma.Sql, start: Date | null): Prisma.Sql {
  return start ? Prisma.sql`AND ${column} >= ${start}` : Prisma.empty;
}

function rangeEndFilter(column: Prisma.Sql, end: Date): Prisma.Sql {
  return Prisma.sql`AND ${column} <= ${end}`;
}

/** Earliest real (from IS NOT NULL) event timestamp globally; null on a fresh install. cache()d so three review-speed metrics share one query. */
export const getInsightsHistoryStart = cache(
  async function getInsightsHistoryStart(): Promise<Date | null> {
    const rows = await prisma.$queryRaw<{ historyStart: Date | null }[]>`
      SELECT min(e."createdAt") AS "historyStart"
      FROM "ApplicationStatusEvent" e
      WHERE e."from" IS NOT NULL
    `;
    return rows[0]?.historyStart ?? null;
  },
);

/** Picks between the page empty state and the full page. */
export async function hasAnySubmittedApplication(): Promise<boolean> {
  const count = await prisma.application.count({
    where: { deletedAt: null, submittedAt: { not: null } },
  });
  return count > 0;
}

// ─── Needs Attention (not range-bound — a stuck application never ages out) ─

export async function getAttentionInsights(): Promise<AttentionInsights> {
  const [untouchedRows, agingRows] = await Promise.all([
    prisma.$queryRaw<{ count: bigint; oldestDays: number | null }[]>`
      SELECT count(*)::int AS count,
             (extract(epoch FROM max(now() - a."submittedAt")) / 86400)::float8 AS "oldestDays"
      FROM "Application" a
      JOIN "Position" p ON p.id = a."positionId" AND p."deletedAt" IS NULL
      JOIN "User" u ON u.id = a."userId" AND u."deletedAt" IS NULL
      WHERE a."deletedAt" IS NULL
        AND a."submittedAt" IS NOT NULL
        AND a.status = 'applied'::"ApplicationStatus"
    `,
    prisma.$queryRaw<
      {
        applicationId: string;
        applicantName: string | null;
        userName: string | null;
        userEmail: string;
        positionTitle: string;
        status: string;
        ageDays: number;
      }[]
    >`
      WITH last_real_event AS (
        SELECT e."applicationId", max(e."createdAt") AS "lastAt"
        FROM "ApplicationStatusEvent" e
        WHERE e."from" IS NOT NULL
        GROUP BY e."applicationId"
      )
      SELECT a.id AS "applicationId",
             a."applicantName",
             u.name AS "userName",
             u.email AS "userEmail",
             p.title AS "positionTitle",
             a.status::text AS status,
             (extract(epoch FROM (now() - GREATEST(COALESCE(lre."lastAt", a."submittedAt"), a."submittedAt"))) / 86400)::float8 AS "ageDays"
      FROM "Application" a
      JOIN "Position" p ON p.id = a."positionId" AND p."deletedAt" IS NULL
      JOIN "User" u ON u.id = a."userId" AND u."deletedAt" IS NULL
      LEFT JOIN last_real_event lre ON lre."applicationId" = a.id
      WHERE a."deletedAt" IS NULL
        AND a."submittedAt" IS NOT NULL
        AND a.status IN (${Prisma.join(UNRESOLVED_APPLICATION_STATUSES)})
      ORDER BY "ageDays" DESC
    `,
  ]);

  const untouched = untouchedRows[0] ?? { count: 0n, oldestDays: null };
  const agingAll = agingRows.map((r) => ({
    ...r,
    status:
      r.status as AttentionInsights['agingQueue']['oldest'][number]['status'],
  }));

  return {
    untouched: {
      count: Number(untouched.count),
      oldestDays: untouched.oldestDays,
    },
    agingQueue: {
      n: agingAll.length,
      buckets: bucketAgingDays(agingAll.map((r) => r.ageDays)),
      oldest: agingAll
        .slice(0, INSIGHTS_OLDEST_LIST_SIZE)
        .map((r) => ({
          applicationId: r.applicationId,
          name: getDisplayName({
            applicantName: r.applicantName,
            user: { name: r.userName, email: r.userEmail },
          }),
          positionTitle: r.positionTitle,
          status: r.status,
          ageDays: r.ageDays,
        })),
    },
  };
}

// ─── Volume (#3, #4) ─────────────────────────────────────────────────────────

export async function getVolumeInsights(
  range: InsightsRange,
): Promise<VolumeInsights> {
  const submittedAt = Prisma.sql`a."submittedAt"`;
  const dayOrWeek =
    range.granularity === 'week'
      ? orgWeekTrunc(submittedAt)
      : orgDayTrunc(submittedAt);
  const rangeFilter = Prisma.sql`${rangeStartFilter(submittedAt, range.start)} ${rangeEndFilter(submittedAt, range.end)}`;

  const [seriesRows, byPositionRows, positionRows] = await Promise.all([
    prisma.$queryRaw<{ day: string; count: bigint }[]>`
        SELECT ${dayOrWeek}::text AS day, count(*)::int AS count
        FROM "Application" a
        JOIN "Position" p ON p.id = a."positionId" AND p."deletedAt" IS NULL
        JOIN "User" u ON u.id = a."userId" AND u."deletedAt" IS NULL
        WHERE a."deletedAt" IS NULL AND a."submittedAt" IS NOT NULL ${rangeFilter}
        GROUP BY 1
      `,
    prisma.$queryRaw<{ day: string; positionId: string; count: bigint }[]>`
        SELECT ${dayOrWeek}::text AS day, p.id AS "positionId", count(*)::int AS count
        FROM "Application" a
        JOIN "Position" p ON p.id = a."positionId" AND p."deletedAt" IS NULL
        JOIN "User" u ON u.id = a."userId" AND u."deletedAt" IS NULL
        WHERE a."deletedAt" IS NULL AND a."submittedAt" IS NOT NULL ${rangeFilter}
        GROUP BY 1, p.id
      `,
    prisma.$queryRaw<{ positionId: string; title: string; count: bigint }[]>`
        SELECT p.id AS "positionId", p.title, count(*)::int AS count
        FROM "Application" a
        JOIN "Position" p ON p.id = a."positionId" AND p."deletedAt" IS NULL
        JOIN "User" u ON u.id = a."userId" AND u."deletedAt" IS NULL
        WHERE a."deletedAt" IS NULL AND a."submittedAt" IS NOT NULL ${rangeFilter}
        GROUP BY p.id, p.title
        ORDER BY count DESC
      `,
  ]);

  const series = fillSeries(
    new Map(seriesRows.map((r) => [r.day, Number(r.count)])),
    range,
  );

  const topRows = positionRows.slice(0, INSIGHTS_TOP_POSITION_SERIES);
  const topIds = new Set(topRows.map((r) => r.positionId));
  const hasOther = positionRows.length > INSIGHTS_TOP_POSITION_SERIES;
  const stackedKeys = [
    ...topRows.map((r) => ({ positionId: r.positionId, label: r.title })),
    ...(hasOther
      ? [{ positionId: 'other', label: INSIGHTS_OTHER_POSITIONS_LABEL }]
      : []),
  ];
  const stackedSeries = fillStackedSeries(
    byPositionRows.map((r) => ({
      day: r.day,
      key: topIds.has(r.positionId) ? r.positionId : 'other',
      count: Number(r.count),
    })),
    range,
    stackedKeys.map((k) => k.positionId),
  );

  return {
    n: positionRows.reduce((sum, r) => sum + Number(r.count), 0),
    series,
    stackedSeries,
    stackedKeys,
  };
}

// ─── Review Speed (#1, T1) ───────────────────────────────────────────────────

// Pre-history submissions have no real event to measure against — survivorship bias.
function coveredFilter(historyStart: Date | null): Prisma.Sql {
  return historyStart
    ? Prisma.sql`AND a."submittedAt" >= ${historyStart}`
    : Prisma.sql`AND false`;
}

export async function getReviewSpeedInsights(
  range: InsightsRange,
): Promise<ReviewSpeedInsights> {
  const submittedAt = Prisma.sql`a."submittedAt"`;
  const rangeFilter = Prisma.sql`${rangeStartFilter(submittedAt, range.start)} ${rangeEndFilter(submittedAt, range.end)}`;
  const historyStart = await getInsightsHistoryStart();
  const covered = coveredFilter(historyStart);

  const [totalCountRows, coveredCountRows, decisionRows] = await Promise.all([
    prisma.$queryRaw<{ count: bigint }[]>`
      SELECT count(*)::int AS count
      FROM "Application" a
      JOIN "Position" p ON p.id = a."positionId" AND p."deletedAt" IS NULL
      JOIN "User" u ON u.id = a."userId" AND u."deletedAt" IS NULL
      WHERE a."deletedAt" IS NULL AND a."submittedAt" IS NOT NULL ${rangeFilter}
    `,
    prisma.$queryRaw<{ count: bigint }[]>`
      SELECT count(*)::int AS count
      FROM "Application" a
      JOIN "Position" p ON p.id = a."positionId" AND p."deletedAt" IS NULL
      JOIN "User" u ON u.id = a."userId" AND u."deletedAt" IS NULL
      WHERE a."deletedAt" IS NULL AND a."submittedAt" IS NOT NULL ${rangeFilter} ${covered}
    `,
    prisma.$queryRaw<{ hours: number }[]>`
      SELECT (extract(epoch FROM (first_decision."createdAt" - a."submittedAt")) / 3600)::float8 AS hours
      FROM "Application" a
      JOIN "Position" p ON p.id = a."positionId" AND p."deletedAt" IS NULL
      JOIN "User" u ON u.id = a."userId" AND u."deletedAt" IS NULL
      JOIN LATERAL (
        SELECT e."createdAt" FROM "ApplicationStatusEvent" e
        WHERE e."applicationId" = a.id AND e."from" IS NOT NULL
          AND e."to" IN ('accepted', 'rejected') AND e."createdAt" >= a."submittedAt"
        ORDER BY e."createdAt" ASC LIMIT 1
      ) first_decision ON true
      WHERE a."deletedAt" IS NULL AND a."submittedAt" IS NOT NULL ${rangeFilter} ${covered}
    `,
  ]);

  const totalCount = Number(totalCountRows[0]?.count ?? 0);
  const coveredCount = Number(coveredCountRows[0]?.count ?? 0);
  const coverage = { coveredCount, totalCount, historyStart };
  const timeToDecision = summarizeDurationHours(
    decisionRows.map((r) => r.hours),
  );

  return {
    timeToDecision: {
      ...timeToDecision,
      awaitingCount: coveredCount - timeToDecision.n,
      coverage,
    },
  };
}
