import {
  TEST_PREFIX,
  cleanupFixtures,
  createTestApplication,
  createTestPosition,
  createTestUser,
} from '@/tests/helpers/fixtures';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import type { Nomination, Position, User } from '@/prisma/client';
import { getNominationCountsByApplication } from '@/prisma/data/nominations';
import { getManagedPositions } from '@/prisma/data/positions';

import { MANAGED_POSITIONS_WINDOW_DAYS } from '@/lib/constants';
import { prisma } from '@/lib/prisma';
import { isPositionActive } from '@/lib/utils';

let manager: User;
let applicant: User;

const daysAgo = (days: number) =>
  new Date(Date.now() - days * 24 * 60 * 60 * 1000);
const staleAt = daysAgo(MANAGED_POSITIONS_WINDOW_DAYS + 20);

function createSenatePosition(): Promise<Position> {
  return createTestPosition(manager, {
    managers: [manager],
    status: 'closed',
    closesAt: staleAt,
    type: 'senate',
    nominationsClosesAt: staleAt,
  });
}

function nominate(
  applicationId: string,
  name: string,
  reviewedAt?: Date,
): Promise<Nomination> {
  return prisma.nomination.create({
    data: {
      applicationId,
      fullName: `${TEST_PREFIX}${name}`,
      email: `${TEST_PREFIX}${name}@example.com`,
      college: 'College of Science',
      major: 'Biology',
      constituencyType: 'academic',
      reviewedAt,
    },
  });
}

beforeAll(async () => {
  manager = await createTestUser();
  applicant = await createTestUser();
});

afterAll(async () => {
  await cleanupFixtures();
});

describe('nominations', () => {
  it('rejects a duplicate email and returns grouped counts', async () => {
    const position = await createSenatePosition();
    const application = await createTestApplication(applicant, position);
    await nominate(application.id, 'alice');
    await nominate(application.id, 'bob');

    await expect(nominate(application.id, 'alice')).rejects.toThrow();
    expect(await getNominationCountsByApplication(position.id)).toEqual([
      {
        applicationId: application.id,
        status: 'reviewing',
        constituencyType: 'academic',
        count: 2,
      },
    ]);
  });

  it.each([
    { decidedAt: daysAgo(7), active: true },
    { decidedAt: staleAt, active: false },
  ])(
    'senate position active: $active by its latest nomination decision',
    async ({ decidedAt, active }) => {
      const position = await createSenatePosition();
      const application = await createTestApplication(applicant, position);
      await nominate(application.id, 'eve', decidedAt);

      const positions = await getManagedPositions(manager.id);
      const found = positions.find((row) => row.id === position.id);

      if (!found) throw new Error('senate position not found');
      expect(isPositionActive(found)).toBe(active);
    },
  );
});
