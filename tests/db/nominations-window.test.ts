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
} from '@/prisma/actions/position-actions';
import type { Position, Prisma, User } from '@/prisma/client';

import {
  ARCHIVED_POSITION_EDIT_ERROR,
  NOMINATIONS_NOT_SENATE_ERROR,
  NOMINATIONS_OPEN_REQUIRES_OPEN_POSITION_ERROR,
  NOMINATIONS_REOPEN_PAST_CLOSE_ERROR,
  NOMINATIONS_TRANSITION_BLOCKED_ERROR,
  NOMINATIONS_UNPUBLISH_BLOCKED_ERROR,
  POSITION_CLOSES_AT_ORDER_ERROR,
  POSITION_OPENS_AT_ORDER_ERROR,
  POSITION_OPENS_AT_PAST_ERROR,
} from '@/lib/constants';
import { orgDayEnd, orgDayStart } from '@/lib/dates';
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
      ['open', 'draft'],
      ['closed', 'open'],
    ] as const)('allows %s -> %s', async (from, to) => {
      const position = await makePosition({ nominationsStatus: from });
      actAs(actor());
      expect(
        await updateNominationsStatus({ id: position.id, status: to }),
      ).toBeUndefined();
      expect((await read(position.id)).nominationsStatus).toBe(to);
    });

    it.each([
      [
        'opening while the position is not open',
        { status: 'draft', nominationsStatus: 'draft' },
        'open',
        NOMINATIONS_OPEN_REQUIRES_OPEN_POSITION_ERROR,
      ],
      [
        'reopening past the close date',
        { nominationsStatus: 'closed', nominationsClosesAt: PAST },
        'open',
        NOMINATIONS_REOPEN_PAST_CLOSE_ERROR,
      ],
      [
        'draft -> closed',
        { nominationsStatus: 'draft' },
        'closed',
        NOMINATIONS_TRANSITION_BLOCKED_ERROR,
      ],
      [
        'closed -> draft',
        { nominationsStatus: 'closed' },
        'draft',
        NOMINATIONS_TRANSITION_BLOCKED_ERROR,
      ],
    ] as const)('refuses %s', async (_name, overrides, to, error) => {
      const position = await makePosition(overrides);
      actAs(actor());
      expect(
        await updateNominationsStatus({ id: position.id, status: to }),
      ).toEqual({ error });
      expect((await read(position.id)).nominationsStatus).toBe(
        overrides.nominationsStatus,
      );
    });

    it('refuses back to draft once someone is nominated', async () => {
      const position = await makePosition({ nominationsStatus: 'open' });
      await nominate(position);
      actAs(actor());
      expect(
        await updateNominationsStatus({ id: position.id, status: 'draft' }),
      ).toEqual({ error: NOMINATIONS_UNPUBLISH_BLOCKED_ERROR });
      expect((await read(position.id)).nominationsStatus).toBe('open');
    });
  },
);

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
        opensAt: '2999-01-01',
        closesAt: '2999-01-01',
      }),
    ).toBeUndefined();
    let row = await read(position.id);
    expect(row.nominationsOpensAt).toEqual(orgDayStart('2999-01-01'));
    expect(row.nominationsClosesAt).toEqual(orgDayEnd('2999-01-01'));
    expect(row.opensAt).toBeNull();
    expect(row.closesAt).toBeNull();

    await updateNominationsSchedule({ id: position.id });
    row = await read(position.id);
    expect(row.nominationsOpensAt).toBeNull();
    expect(row.nominationsClosesAt).toBeNull();
  });

  it('rejects reversed and newly past dates', async () => {
    const position = await makePosition();
    actAs(manager);
    expect(
      await updateNominationsSchedule({
        id: position.id,
        opensAt: '2999-02-01',
        closesAt: '2999-01-01',
      }),
    ).toEqual({
      error: expect.stringMatching(
        new RegExp(
          `${POSITION_OPENS_AT_ORDER_ERROR}|${POSITION_CLOSES_AT_ORDER_ERROR}`,
        ),
      ),
    });
    expect(
      await updateNominationsSchedule({
        id: position.id,
        opensAt: '2020-01-01',
      }),
    ).toEqual({ error: POSITION_OPENS_AT_PAST_ERROR });
    expect((await read(position.id)).nominationsOpensAt).toBeNull();
  });
});
