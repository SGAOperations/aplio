import 'server-only';

import { cache } from 'react';

import { Prisma } from '@/prisma/client';
import type { $Enums } from '@/prisma/client';

import {
  CHOICE_TYPES,
  INSIGHTS_OLDEST_LIST_SIZE,
  INSIGHTS_OTHER_POSITIONS_LABEL,
  INSIGHTS_TOP_POSITION_SERIES,
  ORG_TIMEZONE,
  UNRESOLVED_APPLICATION_STATUSES,
} from '@/lib/constants';
import {
  bucketAgingDays,
  classifyChoiceValue,
  classifyTransition,
  fillSeries,
  fillStackedSeries,
  percent,
  summarizeDurationHours,
} from '@/lib/insights';
import { prisma } from '@/lib/prisma';
import type {
  ApplicantInsights,
  AttentionInsights,
  ChoiceDistributionQuestion,
  FunnelInsights,
  InsightsRange,
  PipelineInsights,
  PositionInsights,
  QuestionInsights,
  ReviewSpeedInsights,
  VolumeInsights,
} from '@/lib/types';
import { displayUserName, getDisplayName } from '@/lib/utils';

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

// ─── Pipeline (#6, #7, #13, #14, T2) ────────────────────────────────────────

export async function getPipelineInsights(
  range: InsightsRange,
): Promise<PipelineInsights> {
  const createdAt = Prisma.sql`e."createdAt"`;
  const eventRangeFilter = Prisma.sql`${rangeStartFilter(createdAt, range.start)} ${rangeEndFilter(createdAt, range.end)}`;

  const matrixRows = await prisma.$queryRaw<
    { from: string; to: string; count: bigint }[]
  >`
    SELECT e."from"::text AS "from", e."to"::text AS "to", count(*)::int AS count
    FROM "ApplicationStatusEvent" e
    JOIN "Application" a ON a.id = e."applicationId" AND a."deletedAt" IS NULL
    JOIN "Position" p ON p.id = a."positionId" AND p."deletedAt" IS NULL
    JOIN "User" u ON u.id = a."userId" AND u."deletedAt" IS NULL
    WHERE e."from" IS NOT NULL AND e."from" <> 'draft'::"ApplicationStatus" ${eventRangeFilter}
    GROUP BY 1, 2
  `;

  const transitionMatrix = matrixRows.map((r) => ({
    from: r.from as $Enums.ApplicationStatus,
    to: r.to as $Enums.ApplicationStatus,
    count: Number(r.count),
  }));

  let backwardCount = 0;
  let decisionFlipCount = 0;
  let reviewerEventCount = 0;
  for (const cell of transitionMatrix) {
    const kind = classifyTransition(cell.from, cell.to);
    if (kind === 'backward') backwardCount += cell.count;
    if (kind === 'flip') decisionFlipCount += cell.count;
    if (kind !== 'offPath') reviewerEventCount += cell.count;
  }

  return {
    n: transitionMatrix.reduce((sum, c) => sum + c.count, 0),
    backwardCount,
    decisionFlipCount,
    reviewerEventCount,
  };
}

// ─── Funnel (#10) ────────────────────────────────────────────────────────────

export async function getFunnelInsights(
  range: InsightsRange,
): Promise<FunnelInsights> {
  const createdAt = Prisma.sql`a."createdAt"`;
  const cohortRangeFilter = Prisma.sql`${rangeStartFilter(createdAt, range.start)} ${rangeEndFilter(createdAt, range.end)}`;

  const conversionRows = await prisma.$queryRaw<
    { starts: bigint; converted: bigint }[]
  >`
    SELECT count(*)::int AS starts,
           count(*) FILTER (WHERE a."submittedAt" IS NOT NULL)::int AS converted
    FROM "Application" a
    JOIN "Position" p ON p.id = a."positionId" AND p."deletedAt" IS NULL
    JOIN "User" u ON u.id = a."userId" AND u."deletedAt" IS NULL
    WHERE a."deletedAt" IS NULL ${cohortRangeFilter}
  `;

  const starts = Number(conversionRows[0]?.starts ?? 0);
  const converted = Number(conversionRows[0]?.converted ?? 0);

  return {
    conversion: { starts, converted, rate: percent(converted, starts) },
  };
}

// ─── Questions (#16) ─────────────────────────────────────────────────────────

const NON_EMPTY_VALUE = (col: Prisma.Sql) =>
  Prisma.sql`EXISTS (SELECT 1 FROM unnest(${col}) v WHERE btrim(v) <> '')`;

export async function getQuestionInsights(
  range: InsightsRange,
): Promise<QuestionInsights> {
  const submittedAt = Prisma.sql`a."submittedAt"`;
  const rangeFilter = Prisma.sql`${rangeStartFilter(submittedAt, range.start)} ${rangeEndFilter(submittedAt, range.end)}`;
  const withSubmitted = Prisma.sql`WITH submitted AS (
    SELECT a.id, a."positionId"
    FROM "Application" a
    JOIN "Position" p ON p.id = a."positionId" AND p."deletedAt" IS NULL
    JOIN "User" u ON u.id = a."userId" AND u."deletedAt" IS NULL
    WHERE a."deletedAt" IS NULL AND a."submittedAt" IS NOT NULL ${rangeFilter}
  )`;

  const [
    globalChoiceValueRows,
    globalChoiceNRows,
    positionChoiceValueRows,
    positionChoiceNRows,
  ] = await Promise.all([
    prisma.$queryRaw<{ questionId: string; value: string; count: bigint }[]>`
      ${withSubmitted}
      SELECT gq.id AS "questionId", v AS value, count(*)::int AS count
      FROM "GlobalQuestion" gq
      JOIN "GlobalApplicationAnswer" gaa ON gaa."globalQuestionId" = gq.id AND gaa."deletedAt" IS NULL
      JOIN submitted s ON s.id = gaa."applicationId"
      CROSS JOIN LATERAL unnest(gaa.value) AS v
      WHERE gq."deletedAt" IS NULL AND gq.type IN (${Prisma.join(CHOICE_TYPES)}) AND btrim(v) <> ''
      GROUP BY gq.id, v
    `,
    prisma.$queryRaw<{ questionId: string; n: bigint }[]>`
      ${withSubmitted}
      SELECT gq.id AS "questionId", count(DISTINCT gaa."applicationId")::int AS n
      FROM "GlobalQuestion" gq
      JOIN "GlobalApplicationAnswer" gaa ON gaa."globalQuestionId" = gq.id AND gaa."deletedAt" IS NULL
      JOIN submitted s ON s.id = gaa."applicationId"
      WHERE gq."deletedAt" IS NULL AND gq.type IN (${Prisma.join(CHOICE_TYPES)})
        AND ${NON_EMPTY_VALUE(Prisma.sql`gaa.value`)}
      GROUP BY gq.id
    `,
    prisma.$queryRaw<{ questionId: string; value: string; count: bigint }[]>`
      ${withSubmitted}
      SELECT pq.id AS "questionId", v AS value, count(*)::int AS count
      FROM "PositionQuestion" pq
      JOIN "Position" pos ON pos.id = pq."positionId" AND pos."deletedAt" IS NULL
      JOIN "PositionApplicationAnswer" paa ON paa."positionQuestionId" = pq.id AND paa."deletedAt" IS NULL
      JOIN submitted s ON s.id = paa."applicationId"
      CROSS JOIN LATERAL unnest(paa.value) AS v
      WHERE pq."deletedAt" IS NULL AND pq.type IN (${Prisma.join(CHOICE_TYPES)}) AND btrim(v) <> ''
      GROUP BY pq.id, v
    `,
    prisma.$queryRaw<{ questionId: string; n: bigint }[]>`
      ${withSubmitted}
      SELECT pq.id AS "questionId", count(DISTINCT paa."applicationId")::int AS n
      FROM "PositionQuestion" pq
      JOIN "Position" pos ON pos.id = pq."positionId" AND pos."deletedAt" IS NULL
      JOIN "PositionApplicationAnswer" paa ON paa."positionQuestionId" = pq.id AND paa."deletedAt" IS NULL
      JOIN submitted s ON s.id = paa."applicationId"
      WHERE pq."deletedAt" IS NULL AND pq.type IN (${Prisma.join(CHOICE_TYPES)})
        AND ${NON_EMPTY_VALUE(Prisma.sql`paa.value`)}
      GROUP BY pq.id
    `,
  ]);

  const choiceQuestionIds = [
    ...new Set([
      ...globalChoiceValueRows.map((r) => r.questionId),
      ...positionChoiceValueRows.map((r) => r.questionId),
    ]),
  ];
  const [globalChoiceQuestions, positionChoiceQuestions] =
    choiceQuestionIds.length
      ? await Promise.all([
          prisma.globalQuestion.findMany({
            where: { id: { in: choiceQuestionIds }, deletedAt: null },
            select: { id: true, label: true, options: true, allowOther: true },
          }),
          prisma.positionQuestion.findMany({
            where: { id: { in: choiceQuestionIds }, deletedAt: null },
            select: { id: true, label: true, options: true, allowOther: true },
          }),
        ])
      : [[], []];
  const choiceQuestionMeta = new Map(
    [...globalChoiceQuestions, ...positionChoiceQuestions].map((q) => [
      q.id,
      q,
    ]),
  );
  const nByQuestion = new Map(
    [...globalChoiceNRows, ...positionChoiceNRows].map((r) => [
      r.questionId,
      Number(r.n),
    ]),
  );

  const valuesByQuestion = new Map<
    string,
    { value: string; count: bigint }[]
  >();
  for (const row of [...globalChoiceValueRows, ...positionChoiceValueRows]) {
    const list = valuesByQuestion.get(row.questionId) ?? [];
    list.push(row);
    valuesByQuestion.set(row.questionId, list);
  }

  const choiceDistributions: ChoiceDistributionQuestion[] = [
    ...valuesByQuestion.entries(),
  ]
    .map(([questionId, rows]) => {
      const meta = choiceQuestionMeta.get(questionId);
      if (!meta) return null;
      return {
        questionId,
        label: meta.label,
        n: nByQuestion.get(questionId) ?? 0,
        values: rows.map((r) => ({
          value: r.value,
          kind: classifyChoiceValue(r.value, meta.options, meta.allowOther),
          count: Number(r.count),
        })),
      };
    })
    .filter((q): q is ChoiceDistributionQuestion => q !== null);

  return { choiceDistributions };
}

// ─── Applicants (#20) ────────────────────────────────────────────────────────

export async function getApplicantInsights(
  range: InsightsRange,
): Promise<ApplicantInsights> {
  const submittedAt = Prisma.sql`a."submittedAt"`;
  const rangeFilter = Prisma.sql`${rangeStartFilter(submittedAt, range.start)} ${rangeEndFilter(submittedAt, range.end)}`;

  const perApplicantRows = await prisma.$queryRaw<
    { userId: string; count: bigint }[]
  >`
    SELECT a."userId", count(*)::int AS count
    FROM "Application" a
    JOIN "Position" p ON p.id = a."positionId" AND p."deletedAt" IS NULL
    JOIN "User" u ON u.id = a."userId" AND u."deletedAt" IS NULL
    WHERE a."deletedAt" IS NULL AND a."submittedAt" IS NOT NULL ${rangeFilter}
    GROUP BY a."userId"
  `;

  const counts = perApplicantRows.map((r) => Number(r.count));
  return {
    totalSubmitted: counts.reduce((sum, c) => sum + c, 0),
    uniqueApplicants: perApplicantRows.length,
    repeatApplicantCount: counts.filter((c) => c >= 2).length,
  };
}

// ─── Positions and Reviewers (#29, #31) ─────────────────────────────────────

export async function getPositionInsights(
  range: InsightsRange,
): Promise<PositionInsights> {
  const submittedAt = Prisma.sql`a."submittedAt"`;
  const rangeFilter = Prisma.sql`${rangeStartFilter(submittedAt, range.start)} ${rangeEndFilter(submittedAt, range.end)}`;
  const windowOpensAt = Prisma.sql`COALESCE(p."opensAt", p."createdAt")`;

  const [zeroApplicationRows, managerLoadRows] = await Promise.all([
    prisma.$queryRaw<{ positionId: string; title: string }[]>`
      SELECT p.id AS "positionId", p.title
      FROM "Position" p
      WHERE p."deletedAt" IS NULL
        AND p.status <> 'draft'::"PositionStatus"
        AND ${windowOpensAt} <= ${range.end}
        AND (p."closesAt" IS NULL ${range.start ? Prisma.sql`OR p."closesAt" >= ${range.start}` : Prisma.sql`OR true`})
        AND NOT EXISTS (
          SELECT 1 FROM "Application" a
          WHERE a."positionId" = p.id AND a."deletedAt" IS NULL AND a."submittedAt" IS NOT NULL ${rangeFilter}
        )
      ORDER BY p.title ASC
    `,
    prisma.$queryRaw<
      {
        managerId: string;
        managerName: string | null;
        managerEmail: string;
        submitted: bigint;
        unresolved: bigint;
      }[]
    >`
      WITH pm AS (SELECT "A" AS "positionId", "B" AS "managerId" FROM "_PositionManagers")
      SELECT pm."managerId", u.name AS "managerName", u.email AS "managerEmail",
             count(a.id) FILTER (WHERE a."submittedAt" IS NOT NULL ${rangeFilter})::int AS submitted,
             count(a.id) FILTER (WHERE a.status = 'applied'::"ApplicationStatus")::int AS unresolved
      FROM pm
      JOIN "User" u ON u.id = pm."managerId" AND u."deletedAt" IS NULL
      JOIN "Position" p ON p.id = pm."positionId" AND p."deletedAt" IS NULL
      LEFT JOIN "Application" a ON a."positionId" = p.id AND a."deletedAt" IS NULL
      GROUP BY pm."managerId", u.name, u.email
    `,
  ]);

  return {
    zeroApplicationPositions: zeroApplicationRows,
    managerLoad: managerLoadRows.map((r) => ({
      managerId: r.managerId,
      name: displayUserName({ name: r.managerName, email: r.managerEmail }),
      submitted: Number(r.submitted),
      unresolved: Number(r.unresolved),
    })),
  };
}
