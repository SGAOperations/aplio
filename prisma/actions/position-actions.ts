'use server';

import { revalidatePath } from 'next/cache';

import { z } from 'zod/v4';

import type {
  PositionStatus,
  PositionType,
  Prisma,
  User,
} from '@/prisma/client';
import { hasPositionNominations } from '@/prisma/data/nominations';
import { checkPositionEditable } from '@/prisma/data/positions';

import {
  requireAdmin,
  requireManagerOrAdmin,
  requirePositionAccess,
} from '@/lib/auth/guards';
import { getCurrentUser } from '@/lib/auth/server';
import {
  ARCHIVED_POSITION_EDIT_ERROR,
  NOMINATIONS_NOT_SENATE_ERROR,
  NOMINATIONS_STATUS_CHANGED_ERROR,
  POSITION_CLOSES_AT_ORDER_ERROR,
  POSITION_CLOSES_AT_PAST_ERROR,
  POSITION_DELETE_BLOCKED_ERROR,
  POSITION_MANAGERS_REQUIRED_ERROR,
  POSITION_OPENS_AT_ORDER_ERROR,
  POSITION_OPENS_AT_PAST_ERROR,
  POSITION_OPEN_REQUIRES_ADMIN_ERROR,
  POSITION_STATUS_CHANGED_ERROR,
  POSITION_STATUS_VALUES,
  POSITION_UNPUBLISH_BLOCKED_ERROR,
  createPositionFormSchema,
  getNominationsStatusTransitionError,
  getPositionStatusTransitionError,
  positionDescriptionSchema,
  positionPastDateIssues,
  positionScheduleShape,
  positionTitleSchema,
  validatePositionDates,
} from '@/lib/constants';
import { orgDayEnd, orgDayStart, toOrgDayString } from '@/lib/dates';
import { prisma } from '@/lib/prisma';
import type { PositionManager, UserSearchResult } from '@/lib/types';
import { type ResponseType, displayUserName } from '@/lib/utils';

// The refinement's messages are the only user-actionable parse failures.
const parseError = (error: z.ZodError) =>
  error.issues.find(
    (issue) =>
      issue.message === POSITION_OPENS_AT_ORDER_ERROR ||
      issue.message === POSITION_CLOSES_AT_ORDER_ERROR ||
      issue.message === POSITION_OPENS_AT_PAST_ERROR ||
      issue.message === POSITION_CLOSES_AT_PAST_ERROR ||
      issue.message === POSITION_MANAGERS_REQUIRED_ERROR,
  )?.message ?? 'Invalid input';

const deletePositionSchema = z.object({ id: z.string().min(1) });

const addPositionManagerSchema = z.object({
  positionId: z.string().min(1),
  email: z.string().trim().email(),
});

const removePositionManagerSchema = z.object({
  positionId: z.string().min(1),
  userId: z.string().min(1),
});

export async function createPosition(
  input: unknown,
): Promise<{ id: string } | { error: string }> {
  const user = await requireManagerOrAdmin();

  const parsed = createPositionFormSchema.safeParse(input);
  if (!parsed.success) return { error: parseError(parsed.error) };

  const { title, managerEmails } = parsed.data;

  const managerUsers = await prisma.user.findMany({
    where: { email: { in: [...new Set(managerEmails)] }, deletedAt: null },
    select: { id: true },
  });
  if (managerUsers.length !== new Set(managerEmails).size)
    return { error: 'One of the selected users is no longer available.' };

  const position = await prisma.position.create({
    data: {
      title,
      description: '',
      status: 'draft',
      createdById: user.id,
      updatedById: user.id,
      managers: { connect: managerUsers.map((u) => ({ id: u.id })) },
    },
    select: { id: true },
  });

  revalidatePath('/positions');
  revalidatePath('/manage/positions');
  revalidatePath('/users');
  revalidatePath('/');
  return { id: position.id };
}

type PositionEditRow = {
  id: string;
  status: PositionStatus;
  opensAt: Date | null;
  closesAt: Date | null;
  type: PositionType;
  nominationsStatus: PositionStatus;
  nominationsOpensAt: Date | null;
  nominationsClosesAt: Date | null;
};

// Existence check runs before the access guard so a stale link gives an actionable message.
async function authorizePositionEdit(
  id: string,
): Promise<{ position: PositionEditRow; user: User } | { error: string }> {
  // Before any DB work: an earlier query would let an anonymous caller probe ids.
  await getCurrentUser();

  const existing = await prisma.position.findFirst({
    where: { id, deletedAt: null },
    select: {
      id: true,
      status: true,
      opensAt: true,
      closesAt: true,
      type: true,
      nominationsStatus: true,
      nominationsOpensAt: true,
      nominationsClosesAt: true,
    },
  });
  if (!existing) return { error: 'This position no longer exists.' };

  const user = await requirePositionAccess(id);

  if (!(await checkPositionEditable(id, user)))
    return { error: ARCHIVED_POSITION_EDIT_ERROR };

  return { position: existing, user };
}

// title reaches every one of these — a status flip changes what every surface shows.
function revalidatePositionSurfaces(id: string) {
  revalidatePath('/positions');
  revalidatePath('/manage/positions');
  revalidatePath(`/positions/${id}`);
  revalidatePath(`/manage/positions/${id}/edit`);
  revalidatePath('/');
  revalidatePath('/applications');
  revalidatePath('/manage/applications');
}

const updatePositionTitleSchema = z.object({
  id: z.string().min(1),
  title: positionTitleSchema,
});

export async function updatePositionTitle(
  input: unknown,
): Promise<void | { error: string }> {
  const parsed = updatePositionTitleSchema.safeParse(input);
  if (!parsed.success) return { error: 'Invalid input' };

  const auth = await authorizePositionEdit(parsed.data.id);
  if ('error' in auth) return auth;

  const updateResult = await prisma.position.updateMany({
    where: { id: parsed.data.id, deletedAt: null },
    data: { title: parsed.data.title, updatedById: auth.user.id },
  });
  if (updateResult.count === 0)
    return { error: 'This position no longer exists.' };

  revalidatePositionSurfaces(parsed.data.id);
}

const updatePositionDescriptionSchema = z.object({
  id: z.string().min(1),
  description: positionDescriptionSchema,
});

export async function updatePositionDescription(
  input: unknown,
): Promise<void | { error: string }> {
  const parsed = updatePositionDescriptionSchema.safeParse(input);
  if (!parsed.success) return { error: 'Invalid input' };

  const auth = await authorizePositionEdit(parsed.data.id);
  if ('error' in auth) return auth;

  const updateResult = await prisma.position.updateMany({
    where: { id: parsed.data.id, deletedAt: null },
    data: { description: parsed.data.description, updatedById: auth.user.id },
  });
  if (updateResult.count === 0)
    return { error: 'This position no longer exists.' };

  revalidatePositionSurfaces(parsed.data.id);
}

// Ordering only — past-date runs separately below, against the loaded row's
// previous dates, matching how updatePositionStatus reads closesAtPast.
const updatePositionScheduleSchema = z
  .object({ id: z.string().min(1), ...positionScheduleShape })
  .superRefine(validatePositionDates);

const scheduleParseError = (error: z.ZodError) =>
  error.issues.find(
    (issue) =>
      issue.message === POSITION_OPENS_AT_ORDER_ERROR ||
      issue.message === POSITION_CLOSES_AT_ORDER_ERROR,
  )?.message ?? 'Invalid input';

export async function updatePositionSchedule(
  input: unknown,
): Promise<void | { error: string }> {
  const parsed = updatePositionScheduleSchema.safeParse(input);
  if (!parsed.success) return { error: scheduleParseError(parsed.error) };

  const { id, opensAt, closesAt } = parsed.data;

  const auth = await authorizePositionEdit(id);
  if ('error' in auth) return auth;
  const { position: existing, user } = auth;

  const previous = {
    opensAt: existing.opensAt ? toOrgDayString(existing.opensAt) : undefined,
    closesAt: existing.closesAt ? toOrgDayString(existing.closesAt) : undefined,
  };
  const pastDateIssues = positionPastDateIssues(
    { opensAt, closesAt },
    toOrgDayString(new Date()),
    previous,
  );
  if (pastDateIssues.length > 0)
    return { error: pastDateIssues[0]?.message ?? 'Invalid input' };

  const updateResult = await prisma.position.updateMany({
    where: { id, deletedAt: null },
    data: {
      opensAt: opensAt ? orgDayStart(opensAt) : null,
      closesAt: closesAt ? orgDayEnd(closesAt) : null,
      updatedById: user.id,
    },
  });
  if (updateResult.count === 0)
    return { error: 'This position no longer exists.' };

  revalidatePositionSurfaces(id);
}

export async function updateNominationsSchedule(
  input: unknown,
): Promise<void | { error: string }> {
  const parsed = updatePositionScheduleSchema.safeParse(input);
  if (!parsed.success) return { error: scheduleParseError(parsed.error) };

  const { id, opensAt, closesAt } = parsed.data;

  const auth = await authorizePositionEdit(id);
  if ('error' in auth) return auth;
  const { position: existing, user } = auth;
  if (existing.type !== 'senate')
    return { error: NOMINATIONS_NOT_SENATE_ERROR };

  const previous = {
    opensAt: existing.nominationsOpensAt
      ? toOrgDayString(existing.nominationsOpensAt)
      : undefined,
    closesAt: existing.nominationsClosesAt
      ? toOrgDayString(existing.nominationsClosesAt)
      : undefined,
  };
  const pastDateIssues = positionPastDateIssues(
    { opensAt, closesAt },
    toOrgDayString(new Date()),
    previous,
  );
  if (pastDateIssues.length > 0)
    return { error: pastDateIssues[0]?.message ?? 'Invalid input' };

  const updateResult = await prisma.position.updateMany({
    where: { id, deletedAt: null, type: 'senate' },
    data: {
      nominationsOpensAt: opensAt ? orgDayStart(opensAt) : null,
      nominationsClosesAt: closesAt ? orgDayEnd(closesAt) : null,
      updatedById: user.id,
    },
  });
  if (updateResult.count === 0)
    return { error: 'This position no longer exists.' };

  revalidatePositionSurfaces(id);
}

const updatePositionStatusSchema = z.object({
  id: z.string().min(1),
  status: z.enum(POSITION_STATUS_VALUES),
});

export async function updatePositionStatus(
  input: unknown,
): Promise<void | { error: string }> {
  const parsed = updatePositionStatusSchema.safeParse(input);
  if (!parsed.success) return { error: 'Invalid input' };

  const { id, status } = parsed.data;

  const auth = await authorizePositionEdit(id);
  if ('error' in auth) return auth;
  const { position: existing, user } = auth;

  if (status === 'open' && existing.status !== 'open' && !user.isAdmin)
    return { error: POSITION_OPEN_REQUIRES_ADMIN_ERROR };

  const isUnpublishing = status === 'draft' && existing.status !== 'draft';
  const hasApplications =
    status === 'draft'
      ? (await prisma.application.count({
          where: { positionId: id, deletedAt: null },
        })) > 0
      : false;
  // Read from the stored row, never a submitted value — the client never
  // gets to assert its own closesAt is (or isn't) in the past.
  const closesAtPast =
    existing.closesAt !== null && existing.closesAt < new Date();

  const transitionError = getPositionStatusTransitionError(
    existing.status,
    status,
    { hasApplications, closesAtPast },
  );
  if (transitionError) return { error: transitionError };

  // status: existing.status is the CAS — a concurrent status change can't
  // slip past, and can't double-write the event.
  const updateCount = await prisma.$transaction(async (tx) => {
    const updateResult = await tx.position.updateMany({
      where: {
        id,
        deletedAt: null,
        status: existing.status,
        ...(isUnpublishing
          ? { applications: { none: { deletedAt: null } } }
          : {}),
      },
      data: { status, updatedById: user.id },
    });

    if (updateResult.count === 1 && existing.status !== status)
      await tx.positionStatusEvent.create({
        data: {
          positionId: id,
          from: existing.status,
          to: status,
          changedById: user.id,
        },
      });

    return updateResult.count;
  });

  if (updateCount === 0) {
    const current = await prisma.position.findFirst({
      where: { id, deletedAt: null },
      select: { status: true },
    });
    if (!current) return { error: 'This position no longer exists.' };
    return {
      error:
        current.status !== existing.status
          ? POSITION_STATUS_CHANGED_ERROR
          : POSITION_UNPUBLISH_BLOCKED_ERROR,
    };
  }

  revalidatePositionSurfaces(id);
}

function nominationsMoveCondition(
  from: PositionStatus,
  to: PositionStatus,
): Prisma.PositionWhereInput {
  if (from === to) return {};
  if (to === 'draft')
    return { applications: { none: { nominations: { some: {} } } } };
  if (from === 'draft') return { status: 'open' };
  if (from === 'closed')
    return {
      OR: [
        { nominationsClosesAt: null },
        { nominationsClosesAt: { gt: new Date() } },
      ],
    };
  return {};
}

export async function updateNominationsStatus(
  input: unknown,
): Promise<void | { error: string }> {
  const parsed = updatePositionStatusSchema.safeParse(input);
  if (!parsed.success) return { error: 'Invalid input' };

  const { id, status } = parsed.data;

  const auth = await authorizePositionEdit(id);
  if ('error' in auth) return auth;
  const { position: existing, user } = auth;
  if (existing.type !== 'senate')
    return { error: NOMINATIONS_NOT_SENATE_ERROR };

  const from = existing.nominationsStatus;
  const getTransitionError = async (row: {
    status: PositionStatus;
    nominationsClosesAt: Date | null;
  }) =>
    getNominationsStatusTransitionError(from, status, {
      positionOpen: row.status === 'open',
      closesAtPast:
        row.nominationsClosesAt !== null &&
        row.nominationsClosesAt < new Date(),
      hasNominations: status === 'draft' && (await hasPositionNominations(id)),
    });

  const transitionError = await getTransitionError(existing);
  if (transitionError) return { error: transitionError };

  // The move's condition sits in the where, so a concurrent change can't slip past.
  const condition = nominationsMoveCondition(from, status);

  const updateResult = await prisma.position.updateMany({
    where: {
      id,
      deletedAt: null,
      type: 'senate',
      nominationsStatus: from,
      ...condition,
    },
    data: { nominationsStatus: status, updatedById: user.id },
  });

  if (updateResult.count === 0) {
    const current = await prisma.position.findFirst({
      where: { id, deletedAt: null },
      select: {
        status: true,
        nominationsStatus: true,
        nominationsClosesAt: true,
      },
    });
    if (!current) return { error: 'This position no longer exists.' };
    const currentError =
      current.nominationsStatus === from
        ? await getTransitionError(current)
        : null;
    return { error: currentError ?? NOMINATIONS_STATUS_CHANGED_ERROR };
  }

  revalidatePositionSurfaces(id);
}

export async function deletePosition(
  input: unknown,
): Promise<void | { error: string }> {
  const user = await requireAdmin();

  const parsed = deletePositionSchema.safeParse(input);
  if (!parsed.success) return { error: 'Invalid input' };

  const { id } = parsed.data;

  // Guard folded into the where so the check and the write are one atomic
  // statement — a separate count-then-write would race a concurrent submit.
  const deleteResult = await prisma.position.updateMany({
    where: {
      id,
      deletedAt: null,
      applications: { none: { deletedAt: null, status: { not: 'draft' } } },
    },
    data: { deletedAt: new Date(), deletedById: user.id },
  });

  if (deleteResult.count === 0) {
    const exists = await prisma.position.findFirst({
      where: { id, deletedAt: null },
      select: { id: true },
    });
    return {
      error: exists
        ? POSITION_DELETE_BLOCKED_ERROR
        : 'This position no longer exists.',
    };
  }

  revalidatePath('/positions');
  revalidatePath('/manage/positions');
  revalidatePath(`/positions/${id}`);
  revalidatePath(`/manage/positions/${id}/edit`);
  // Soft-deleting hides this position's applications everywhere.
  revalidatePath('/');
  revalidatePath('/applications');
  revalidatePath('/manage/applications');
}

export async function addPositionManager(
  input: unknown,
): Promise<ResponseType<PositionManager>> {
  const parsed = addPositionManagerSchema.safeParse(input);
  if (!parsed.success) return { error: 'Invalid input' };

  const { positionId, email } = parsed.data;

  // Authenticate before the existence query — see authorizePositionEdit.
  await getCurrentUser();

  const exists = await prisma.position.findFirst({
    where: { id: positionId, deletedAt: null },
    select: { id: true },
  });
  if (!exists) return { error: 'This position no longer exists.' };

  const user = await requirePositionAccess(positionId);

  if (!(await checkPositionEditable(positionId, user)))
    return { error: ARCHIVED_POSITION_EDIT_ERROR };

  // A stale search result must not connect a deleted user via a raw P2025.
  const target = await prisma.user.findFirst({
    where: { email, deletedAt: null },
    select: { id: true, name: true, email: true },
  });
  if (!target) return { error: 'That user is no longer available.' };

  await prisma.position.update({
    where: { id: positionId },
    data: { managers: { connect: { id: target.id } }, updatedById: user.id },
  });

  // Membership also drives the manager's positions list and the /users columns.
  revalidatePath(`/manage/positions/${positionId}/edit`);
  revalidatePath('/positions');
  revalidatePath('/manage/positions');
  revalidatePath('/users');

  return target;
}

export async function removePositionManager(
  input: unknown,
): Promise<void | { error: string }> {
  const parsed = removePositionManagerSchema.safeParse(input);
  if (!parsed.success) return { error: 'Invalid input' };

  const { positionId, userId } = parsed.data;

  // Authenticate before the existence query — see authorizePositionEdit.
  await getCurrentUser();

  const exists = await prisma.position.findFirst({
    where: { id: positionId, deletedAt: null },
    select: { id: true },
  });
  if (!exists) return { error: 'This position no longer exists.' };

  const user = await requirePositionAccess(positionId);

  if (!(await checkPositionEditable(positionId, user)))
    return { error: ARCHIVED_POSITION_EDIT_ERROR };

  // A manager may remove any other but never themselves; admins are exempt.
  if (userId === user.id && !user.isAdmin)
    return {
      error: 'You cannot remove yourself as a manager. Ask an admin to do it.',
    };

  await prisma.position.update({
    where: { id: positionId },
    data: { managers: { disconnect: { id: userId } }, updatedById: user.id },
  });

  // Membership also drives the manager's positions list and the /users columns.
  revalidatePath(`/manage/positions/${positionId}/edit`);
  revalidatePath('/positions');
  revalidatePath('/manage/positions');
  revalidatePath('/users');
}

const searchUsersSchema = z.object({ query: z.string().max(200) });

// Gated to managers/admins, matching its only consumer; id withheld until an add.
export async function searchUsers(
  input: unknown,
): Promise<ResponseType<UserSearchResult[]>> {
  await requireManagerOrAdmin();

  const parsed = searchUsersSchema.safeParse(input);
  if (!parsed.success) return { error: 'Search is limited to 200 characters.' };

  const { query } = parsed.data;

  if (!query.trim()) return [];

  const users = await prisma.user.findMany({
    where: {
      deletedAt: null,
      OR: [
        { name: { contains: query, mode: 'insensitive' } },
        { email: { contains: query, mode: 'insensitive' } },
      ],
    },
    select: { name: true, email: true },
    take: 10,
  });

  return users.map((u) => ({
    displayName: displayUserName(u),
    primaryEmail: u.email,
  }));
}
