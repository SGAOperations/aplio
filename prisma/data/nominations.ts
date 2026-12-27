import 'server-only';

import type { Nomination } from '@/prisma/client';

import {
  APPLICATIONS_PAGE_SIZE,
  NOMINATION_INELIGIBLE_APPLICATION_STATUSES,
} from '@/lib/constants';
import { prisma } from '@/lib/prisma';
import type {
  NominationCandidate,
  NominationFilters,
  NominationForPosition,
  NominationGroupedCount,
} from '@/lib/types';
import { getApplicantName } from '@/lib/utils';

// Public list: never the email, so not getDisplayName.
export async function getNominationCandidates(
  positionId: string,
): Promise<NominationCandidate[]> {
  const applications = await prisma.application.findMany({
    where: {
      positionId,
      deletedAt: null,
      status: { notIn: [...NOMINATION_INELIGIBLE_APPLICATION_STATUSES] },
    },
    select: { id: true, applicantName: true, user: { select: { name: true } } },
  });

  return applications
    .map((application) => ({
      id: application.id,
      name: getApplicantName(application) ?? 'Unnamed candidate',
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

export async function getNominationsForApplication(
  applicationId: string,
): Promise<Nomination[]> {
  return prisma.nomination.findMany({
    where: { applicationId, application: { deletedAt: null } },
    orderBy: { createdAt: 'asc' },
  });
}

// Soft-deleted applications included.
export async function hasPositionNominations(
  positionId: string,
): Promise<boolean> {
  const count = await prisma.nomination.count({
    where: { application: { positionId } },
  });
  return count > 0;
}

function buildNominationWhere(positionId: string, filters: NominationFilters) {
  return {
    application: { positionId, deletedAt: null },
    applicationId: filters.applicationId,
    status: filters.statuses?.length ? { in: filters.statuses } : undefined,
    constituencyType: filters.constituencyType,
  };
}

export async function getNominationsForPosition(
  positionId: string,
  filters: NominationFilters = {},
  page = 1,
): Promise<NominationForPosition[]> {
  return prisma.nomination.findMany({
    where: buildNominationWhere(positionId, filters),
    include: {
      application: {
        include: { user: { select: { id: true, name: true, email: true } } },
      },
    },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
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
    where: { application: { positionId, deletedAt: null } },
    _count: { id: true },
  });

  return rows.map(({ _count, ...row }) => ({ ...row, count: _count.id }));
}
