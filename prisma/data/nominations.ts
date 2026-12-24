import 'server-only';

import { APPLICATIONS_PAGE_SIZE } from '@/lib/constants';
import { prisma } from '@/lib/prisma';
import type {
  NominationFilters,
  NominationForApplication,
  NominationForPosition,
  NominationGroupedCount,
} from '@/lib/types';

const nominationForApplicationSelect = {
  id: true,
  fullName: true,
  email: true,
  college: true,
  major: true,
  constituencyType: true,
  constituency: true,
  status: true,
  reviewedAt: true,
  createdAt: true,
} as const;

const nominationForPositionSelect = {
  ...nominationForApplicationSelect,
  application: {
    select: {
      id: true,
      applicantName: true,
      user: { select: { id: true, name: true, email: true } },
    },
  },
} as const;

export async function getNominationsForApplication(
  applicationId: string,
): Promise<NominationForApplication[]> {
  return prisma.nomination.findMany({
    where: { applicationId },
    select: nominationForApplicationSelect,
    orderBy: { createdAt: 'asc' },
  });
}

function buildNominationWhere(
  positionId: string,
  filters: NominationFilters,
) {
  return {
    application: { positionId },
    ...(filters.applicationId
      ? { applicationId: filters.applicationId }
      : {}),
    ...(filters.statuses?.length ? { status: { in: filters.statuses } } : {}),
    ...(filters.constituencyType
      ? { constituencyType: filters.constituencyType }
      : {}),
  };
}

export async function getNominationsForPosition(
  positionId: string,
  filters: NominationFilters = {},
  page = 1,
): Promise<NominationForPosition[]> {
  return prisma.nomination.findMany({
    where: buildNominationWhere(positionId, filters),
    select: nominationForPositionSelect,
    orderBy: { createdAt: 'asc' },
    take: APPLICATIONS_PAGE_SIZE,
    skip: (page - 1) * APPLICATIONS_PAGE_SIZE,
  });
}

export async function getNominationsForPositionCount(
  positionId: string,
  filters: NominationFilters = {},
): Promise<number> {
  return prisma.nomination.count({
    where: buildNominationWhere(positionId, filters),
  });
}

// One grouped query for all applications on this position — no N+1.
export async function getNominationCountsByApplication(
  positionId: string,
): Promise<NominationGroupedCount[]> {
  const rows = await prisma.nomination.groupBy({
    by: ['applicationId', 'status', 'constituencyType'],
    where: { application: { positionId } },
    _count: { id: true },
  });

  return rows.map((row) => ({
    applicationId: row.applicationId,
    status: row.status,
    constituencyType: row.constituencyType,
    count: row._count.id,
  }));
}
