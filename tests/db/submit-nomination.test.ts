import { setClientIp } from '@/tests/stubs/next-headers';

import {
  cleanupFixtures,
  createTestApplication,
  createTestPosition,
  createTestUser,
} from '@/tests/helpers/fixtures';
import { actAs } from '@/tests/stubs/auth-server';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { submitNomination } from '@/prisma/actions/nominations';
import type { Application, Position, Prisma, User } from '@/prisma/client';
import { getNominationCandidates } from '@/prisma/data/nominations';

import {
  NOMINATIONS_CLOSED_ERROR,
  NOMINATIONS_NOT_OPEN_MESSAGE,
  NOMINATION_CANDIDATE_UNAVAILABLE_ERROR,
  NOMINATION_EMAIL_LIMIT,
  NOMINATION_IP_LIMIT,
  NOMINATION_RATE_LIMIT_ERROR,
  NOMINATION_SELF_ERROR,
} from '@/lib/constants';
import { prisma } from '@/lib/prisma';

let admin: User;

beforeAll(async () => {
  admin = await createTestUser({ isAdmin: true });
});

beforeEach(() => {
  actAs(null);
  // A fresh address per test keeps the module-level limiter out of the way.
  setClientIp(randomUUID());
});

afterAll(async () => {
  await cleanupFixtures();
});

const PAST = new Date('2020-01-01T12:00:00Z');
const FUTURE = new Date('2999-05-04T12:00:00Z');

function nuEmail(): string {
  return `vitest-${randomUUID()}@northeastern.edu`;
}

function makePosition(
  overrides: Partial<
    Omit<Prisma.PositionUncheckedCreateInput, 'managers'>
  > = {},
): Promise<Position> {
  return createTestPosition(admin, {
    type: 'senate',
    requiredNominations: 15,
    nominationsStatus: 'open',
    ...overrides,
  });
}

async function makeCandidate(
  position: Position,
  overrides: Partial<Prisma.ApplicationUncheckedCreateInput> = {},
): Promise<{ user: User; application: Application }> {
  const user = await createTestUser({ email: nuEmail(), name: 'Maya Okafor' });
  const application = await createTestApplication(user, position, overrides);
  return { user, application };
}

function payload(
  position: Position,
  application: Application,
  overrides: Record<string, unknown> = {},
) {
  return {
    positionId: position.id,
    applicationId: application.id,
    fullName: 'Nia Nominator',
    email: nuEmail(),
    college: 'College of Engineering',
    major: 'Mechanical Engineering',
    constituencyType: 'academic',
    constituency: 'ignored',
    ...overrides,
  };
}

function nominationsFor(application: Application) {
  return prisma.nomination.findMany({
    where: { applicationId: application.id },
  });
}

describe('submitNomination', () => {
  it('stores an anonymous academic nomination and returns nothing', async () => {
    const position = await makePosition();
    const { application } = await makeCandidate(position);
    const input = payload(position, application);

    expect(await submitNomination(input)).toBeUndefined();

    const [row] = await nominationsFor(application);
    expect(row).toMatchObject({
      email: input.email,
      fullName: 'Nia Nominator',
      constituency: null,
      userId: null,
      status: 'reviewing',
    });
  });

  it('stores the community name for a community nomination', async () => {
    const position = await makePosition();
    const { application } = await makeCandidate(position);

    await submitNomination(
      payload(position, application, {
        constituencyType: 'community',
        constituency: ' Rowing club ',
      }),
    );

    const [row] = await nominationsFor(application);
    expect(row?.constituency).toBe('Rowing club');
  });

  it('stores the session identity over a forged one', async () => {
    const position = await makePosition();
    const { application } = await makeCandidate(position);
    const nominator = await createTestUser({
      email: nuEmail(),
      name: 'Real Name',
    });
    actAs(nominator);

    expect(
      await submitNomination(
        payload(position, application, {
          fullName: 'Forged Name',
          email: nuEmail(),
        }),
      ),
    ).toBeUndefined();

    const [row] = await nominationsFor(application);
    expect(row).toMatchObject({
      fullName: 'Real Name',
      email: nominator.email,
      userId: nominator.id,
    });
  });

  it('throws for a signed-in caller with no name', async () => {
    const position = await makePosition();
    const { application } = await makeCandidate(position);
    actAs(await createTestUser({ email: nuEmail(), name: ' ' }));

    await expect(
      submitNomination(payload(position, application)),
    ).rejects.toThrow();
  });

  it.each([
    [{ email: 'someone@example.com' }, 'Use your @northeastern.edu email.'],
    [{ applicationId: '' }, 'Choose a candidate.'],
    [{ college: 'Hogwarts' }, 'Choose your college.'],
    [{ major: '  ' }, 'Enter your major.'],
    [{ constituencyType: undefined }, 'Choose a constituency.'],
    [
      { constituencyType: 'community', constituency: ' ' },
      'Name the community you share.',
    ],
  ])('rejects invalid input %o', async (overrides, error) => {
    const position = await makePosition();
    const { application } = await makeCandidate(position);

    expect(
      await submitNomination(payload(position, application, overrides)),
    ).toEqual({ error });
    expect(await nominationsFor(application)).toHaveLength(0);
  });

  it.each([
    ['a standard position', { type: 'standard' }],
    ['a draft position', { status: 'draft' }],
    ['a closed position', { status: 'closed' }],
    ['closed nominations', { nominationsStatus: 'closed' }],
    ['a passed close date', { nominationsClosesAt: PAST }],
    [
      'an archived position',
      { status: 'closed', closesAt: PAST, updatedAt: PAST },
    ],
  ] as const)('rejects %s as closed', async (_name, overrides) => {
    const position = await makePosition(overrides);
    const { application } = await makeCandidate(position);

    expect(await submitNomination(payload(position, application))).toEqual({
      error: NOMINATIONS_CLOSED_ERROR,
    });
    expect(await nominationsFor(application)).toHaveLength(0);
  });

  it('rejects a position that does not exist as closed', async () => {
    const position = await makePosition();
    const { application } = await makeCandidate(position);

    expect(
      await submitNomination(
        payload(position, application, { positionId: randomUUID() }),
      ),
    ).toEqual({ error: NOMINATIONS_CLOSED_ERROR });
  });

  it('names the opening date while upcoming', async () => {
    const position = await makePosition({ nominationsOpensAt: FUTURE });
    const { application } = await makeCandidate(position);

    expect(await submitNomination(payload(position, application))).toEqual({
      error: 'Nominations open on May 4, 2999.',
    });
  });

  it('rejects nominations that are not open yet', async () => {
    const position = await makePosition({ nominationsStatus: 'draft' });
    const { application } = await makeCandidate(position);

    expect(await submitNomination(payload(position, application))).toEqual({
      error: NOMINATIONS_NOT_OPEN_MESSAGE,
    });
  });

  it.each(['draft', 'withdrawn', 'rejected'] as const)(
    'rejects a %s candidate',
    async (status) => {
      const position = await makePosition();
      const { application } = await makeCandidate(position, { status });

      expect(await submitNomination(payload(position, application))).toEqual({
        error: NOMINATION_CANDIDATE_UNAVAILABLE_ERROR,
      });
    },
  );

  it('rejects a deleted candidate and one from another position', async () => {
    const position = await makePosition();
    const deleted = await makeCandidate(position, { deletedAt: new Date() });
    const elsewhere = await makeCandidate(await makePosition());

    for (const { application } of [deleted, elsewhere])
      expect(await submitNomination(payload(position, application))).toEqual({
        error: NOMINATION_CANDIDATE_UNAVAILABLE_ERROR,
      });
  });

  it('rejects self-nomination by email, ignoring case', async () => {
    const position = await makePosition();
    const { user, application } = await makeCandidate(position);

    expect(
      await submitNomination(
        payload(position, application, { email: user.email.toUpperCase() }),
      ),
    ).toEqual({ error: NOMINATION_SELF_ERROR });
  });

  it('rejects a signed-in self-nomination', async () => {
    const position = await makePosition();
    const { user, application } = await makeCandidate(position);
    actAs(user);

    expect(await submitNomination(payload(position, application))).toEqual({
      error: NOMINATION_SELF_ERROR,
    });
  });

  it('rejects a duplicate, ignoring email case', async () => {
    const position = await makePosition();
    const { application } = await makeCandidate(position);
    const email = nuEmail();
    await submitNomination(payload(position, application, { email }));

    expect(
      await submitNomination(
        payload(position, application, { email: email.toUpperCase() }),
      ),
    ).toEqual({ error: "You've already nominated Maya Okafor." });
    expect(await nominationsFor(application)).toHaveLength(1);
  });

  it('limits attempts per IP, malformed ones included', async () => {
    for (let i = 0; i < NOMINATION_IP_LIMIT.limit; i++)
      await submitNomination({});

    expect(await submitNomination({})).toEqual({
      error: NOMINATION_RATE_LIMIT_ERROR,
    });
  });

  it('limits attempts per email', async () => {
    const position = await makePosition({ nominationsStatus: 'closed' });
    const { application } = await makeCandidate(position);
    const input = payload(position, application);
    for (let i = 0; i < NOMINATION_EMAIL_LIMIT.limit; i++)
      await submitNomination(input);

    expect(await submitNomination(input)).toEqual({
      error: NOMINATION_RATE_LIMIT_ERROR,
    });
  });
});

describe('getNominationCandidates', () => {
  it('lists eligible candidates by name and nothing else', async () => {
    const position = await makePosition();
    const eligible = [
      'applied',
      'reached_out',
      'interview_scheduled',
      'reviewing',
      'accepted',
    ] as const;
    const ids: string[] = [];
    for (const status of eligible)
      ids.push((await makeCandidate(position, { status })).application.id);
    for (const status of ['draft', 'withdrawn', 'rejected'] as const)
      await makeCandidate(position, { status });
    await makeCandidate(position, { deletedAt: new Date() });

    const candidates = await getNominationCandidates(position.id);

    expect(candidates.map((c) => c.id).sort()).toEqual(ids.sort());
    for (const candidate of candidates)
      expect(candidate).toEqual({ id: candidate.id, name: 'Maya Okafor' });
  });

  it('never falls back to the email', async () => {
    const position = await makePosition();
    const user = await createTestUser({ email: nuEmail(), name: null });
    await createTestApplication(user, position);

    const [candidate] = await getNominationCandidates(position.id);

    expect(candidate?.name).toBe('Unnamed candidate');
  });
});
