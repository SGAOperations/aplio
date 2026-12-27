import {
  cleanupFixtures,
  createTestApplication,
  createTestPosition,
  createTestUser,
} from '@/tests/helpers/fixtures';
import { actAs } from '@/tests/stubs/auth-server';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import {
  updateNominationsSchedule,
  updateNominationsStatus,
  updatePositionStatus,
} from '@/prisma/actions/position-actions';
import type { Position, Prisma, User } from '@/prisma/client';

import {
  ARCHIVED_POSITION_EDIT_ERROR,
  NOMINATIONS_NOT_SENATE_ERROR,
  NOMINATIONS_OPEN_DRAFT_ERROR,
  NOMINATIONS_OPEN_PAST_CLOSE_ERROR,
  POSITION_CLOSES_AT_PAST_ERROR,
} from '@/lib/constants';
import { orgDayEnd } from '@/lib/dates';
import { prisma } from '@/lib/prisma';

let admin: User;
let manager: User;
let outsider: User;

beforeAll(async () => {
  admin = await createTestUser({ isAdmin: true });
  manager = await createTestUser();
  outsider = await createTestUser();
});

afterAll(async () => {
  await cleanupFixtures();
});

function makePosition(
  overrides: Partial<
    Omit<Prisma.PositionUncheckedCreateInput, 'managers'>
  > = {},
): Promise<Position> {
  return createTestPosition(admin, {
    managers: [manager],
    type: 'senate',
    requiredNominations: 15,
    ...overrides,
  });
}

function read(id: string): Promise<Position> {
  return prisma.position.findUniqueOrThrow({ where: { id } });
}

async function nominate(position: Position) {
  const applicant = await createTestUser();
  const application = await createTestApplication(applicant, position);
  return prisma.nomination.create({
    data: {
      applicationId: application.id,
      fullName: 'Nominator',
      email: 'nominator@example.com',
      college: 'Khoury',
      major: 'Computer Science',
      constituencyType: 'academic',
      constituency: 'Khoury',
    },
  });
}

const PAST = new Date('2020-01-01T12:00:00Z');

describe.each(['manager', 'admin'] as const)(
  'updateNominationsStatus as %s',
  (role) => {
    const actor = () => (role === 'admin' ? admin : manager);

    it.each([
      ['draft', 'open'],
      ['open', 'closed'],
      ['closed', 'open'],
    ] as const)('allows %s -> %s', async (from, to) => {
      // A closed position: nominations don't depend on its status.
      const position = await makePosition({
        status: 'closed',
        nominationsStatus: from,
      });
      actAs(actor());
      expect(
        await updateNominationsStatus({ id: position.id, status: to }),
      ).toBeUndefined();
      expect((await read(position.id)).nominationsStatus).toBe(to);
    });

    it('refuses opening past the close date', async () => {
      const position = await makePosition({
        nominationsStatus: 'closed',
        nominationsClosesAt: PAST,
      });
      actAs(actor());
      expect(
        await updateNominationsStatus({ id: position.id, status: 'open' }),
      ).toEqual({ error: NOMINATIONS_OPEN_PAST_CLOSE_ERROR });
      expect((await read(position.id)).nominationsStatus).toBe('closed');
    });

    it('refuses opening on a draft position', async () => {
      const position = await makePosition({
        status: 'draft',
        nominationsStatus: 'closed',
      });
      actAs(actor());
      expect(
        await updateNominationsStatus({ id: position.id, status: 'open' }),
      ).toEqual({ error: NOMINATIONS_OPEN_DRAFT_ERROR });
      expect((await read(position.id)).nominationsStatus).toBe('closed');
    });

    it('refuses a move to draft', async () => {
      const position = await makePosition({ nominationsStatus: 'open' });
      actAs(actor());
      expect(
        await updateNominationsStatus({ id: position.id, status: 'draft' }),
      ).toEqual({ error: 'Invalid input' });
      expect((await read(position.id)).nominationsStatus).toBe('open');
    });
  },
);

describe('opening a position', () => {
  it('opens its nominations too', async () => {
    const position = await makePosition({
      status: 'draft',
      nominationsOpensAt: new Date('2999-01-01T12:00:00Z'),
    });
    actAs(admin);
    await updatePositionStatus({ id: position.id, status: 'open' });
    const row = await read(position.id);
    expect(row.nominationsStatus).toBe('open');
    expect(row.nominationsOpensAt).toBeNull();
  });

  it('leaves nominations closed past their close date', async () => {
    const position = await makePosition({
      status: 'closed',
      nominationsStatus: 'closed',
      nominationsClosesAt: PAST,
    });
    actAs(admin);
    await updatePositionStatus({ id: position.id, status: 'open' });
    expect((await read(position.id)).nominationsStatus).toBe('closed');
  });

  it('unpublishing the position closes nominations', async () => {
    const position = await makePosition({ nominationsStatus: 'open' });
    actAs(manager);
    await updatePositionStatus({ id: position.id, status: 'draft' });
    expect((await read(position.id)).nominationsStatus).toBe('closed');
  });

  it('closing the position leaves nominations open', async () => {
    const position = await makePosition({ nominationsStatus: 'open' });
    actAs(manager);
    await updatePositionStatus({ id: position.id, status: 'closed' });
    expect((await read(position.id)).nominationsStatus).toBe('open');
  });
});

describe('closing nominations', () => {
  it('changes only the status and leaves nominations and events alone', async () => {
    const position = await makePosition({ nominationsStatus: 'open' });
    const nomination = await nominate(position);
    const before = await read(position.id);
    actAs(manager);
    await updateNominationsStatus({ id: position.id, status: 'closed' });

    const after = await read(position.id);
    expect(after).toEqual({
      ...before,
      nominationsStatus: 'closed',
      updatedAt: after.updatedAt,
      updatedById: manager.id,
    });
    expect(
      await prisma.nomination.findUnique({ where: { id: nomination.id } }),
    ).toEqual(nomination);
    expect(
      await prisma.positionStatusEvent.count({
        where: { positionId: position.id },
      }),
    ).toBe(0);
  });
});

describe('nomination actions — refusals', () => {
  const calls = (id: string) => [
    () => updateNominationsStatus({ id, status: 'open' }),
    () => updateNominationsSchedule({ id, closesAt: '2999-01-01' }),
  ];

  it('refuses a standard position', async () => {
    const position = await makePosition({
      type: 'standard',
      requiredNominations: null,
    });
    actAs(manager);
    for (const call of calls(position.id))
      expect(await call()).toEqual({ error: NOMINATIONS_NOT_SENATE_ERROR });
    expect((await read(position.id)).nominationsClosesAt).toBeNull();
  });

  it('refuses a manager on an archived position', async () => {
    const position = await makePosition({ status: 'closed', closesAt: PAST });
    await prisma.position.update({
      where: { id: position.id },
      data: { updatedAt: PAST },
    });
    actAs(manager);
    for (const call of calls(position.id))
      expect(await call()).toEqual({ error: ARCHIVED_POSITION_EDIT_ERROR });
  });

  it('throws for a caller without access', async () => {
    const position = await makePosition();
    actAs(outsider);
    for (const call of calls(position.id))
      await expect(call()).rejects.toThrow();
  });
});

describe('updateNominationsSchedule', () => {
  it('saves and clears without touching the application dates', async () => {
    const position = await makePosition();
    actAs(manager);
    expect(
      await updateNominationsSchedule({
        id: position.id,
        closesAt: '2999-01-01',
      }),
    ).toBeUndefined();
    let row = await read(position.id);
    expect(row.nominationsOpensAt).toBeNull();
    expect(row.nominationsClosesAt).toEqual(orgDayEnd('2999-01-01'));
    expect(row.opensAt).toBeNull();
    expect(row.closesAt).toBeNull();

    await updateNominationsSchedule({ id: position.id });
    row = await read(position.id);
    expect(row.nominationsOpensAt).toBeNull();
    expect(row.nominationsClosesAt).toBeNull();
  });

  it('rejects a newly past close date', async () => {
    const position = await makePosition();
    actAs(manager);
    expect(
      await updateNominationsSchedule({
        id: position.id,
        closesAt: '2020-01-01',
      }),
    ).toEqual({ error: POSITION_CLOSES_AT_PAST_ERROR });
    expect((await read(position.id)).nominationsClosesAt).toBeNull();
  });
});
