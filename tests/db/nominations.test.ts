import {
  TEST_PREFIX,
  cleanupFixtures,
  createTestApplication,
  createTestPosition,
  createTestUser,
} from '@/tests/helpers/fixtures';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import type { Application, Position, User } from '@/prisma/client';
import { getManagedPositions } from '@/prisma/data/positions';
import { getNominationCountsByApplication } from '@/prisma/data/nominations';

import { MANAGED_POSITIONS_WINDOW_DAYS } from '@/lib/constants';
import { prisma } from '@/lib/prisma';
import { isPositionActive } from '@/lib/utils';

let admin: User;
let manager: User;
let applicantA: User;
let applicantB: User;
let position: Position;
let appA: Application;
let appB: Application;

const now = new Date();
const staleAt = new Date(
  now.getTime() - (MANAGED_POSITIONS_WINDOW_DAYS + 20) * 24 * 60 * 60 * 1000,
);
const recentAt = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);

beforeAll(async () => {
  admin = await createTestUser({ isAdmin: true });
  manager = await createTestUser();
  applicantA = await createTestUser();
  applicantB = await createTestUser();

  position = await createTestPosition(admin, {
    managers: [manager],
    status: 'closed',
    closesAt: staleAt,
    // @ts-expect-error — senate type not in overrides helper, raw prisma data
    type: 'senate',
  });

  appA = await createTestApplication(applicantA, position);
  appB = await createTestApplication(applicantB, position);
});

afterAll(async () => {
  await cleanupFixtures();
});

describe('@@unique([applicationId, email])', () => {
  it('allows two nominations on the same application with different emails', async () => {
    await prisma.nomination.createMany({
      data: [
        {
          applicationId: appA.id,
          fullName: `${TEST_PREFIX}Alice`,
          email: `${TEST_PREFIX}alice@example.com`,
          college: 'College of Science',
          major: 'Biology',
          constituencyType: 'academic',
        },
        {
          applicationId: appA.id,
          fullName: `${TEST_PREFIX}Bob`,
          email: `${TEST_PREFIX}bob@example.com`,
          college: 'College of Science',
          major: 'Chemistry',
          constituencyType: 'academic',
        },
      ],
    });

    const count = await prisma.nomination.count({ where: { applicationId: appA.id } });
    expect(count).toBe(2);
  });

  it('rejects a duplicate (applicationId, email) pair', async () => {
    await expect(
      prisma.nomination.create({
        data: {
          applicationId: appA.id,
          fullName: `${TEST_PREFIX}Alice Again`,
          email: `${TEST_PREFIX}alice@example.com`,
          college: 'College of Science',
          major: 'Biology',
          constituencyType: 'academic',
        },
      }),
    ).rejects.toThrow();
  });
});

describe('getNominationCountsByApplication', () => {
  it('returns per-application grouped counts for a position', async () => {
    // appA already has 2 nominations (alice=academic, bob=academic) from above.
    // Add one community nomination for appA and one for appB.
    await prisma.nomination.create({
      data: {
        applicationId: appA.id,
        fullName: `${TEST_PREFIX}Carol`,
        email: `${TEST_PREFIX}carol@example.com`,
        college: 'College of Science',
        major: 'Chemistry',
        constituencyType: 'community',
        status: 'accepted',
      },
    });

    await prisma.nomination.create({
      data: {
        applicationId: appB.id,
        fullName: `${TEST_PREFIX}Dan`,
        email: `${TEST_PREFIX}dan@example.com`,
        college: 'College of Engineering',
        major: 'ME',
        constituencyType: 'academic',
        status: 'reviewing',
      },
    });

    const counts = await getNominationCountsByApplication(position.id);

    const aReviewing = counts.find(
      (r) => r.applicationId === appA.id && r.status === 'reviewing',
    );
    const aAcademic = counts.find(
      (r) =>
        r.applicationId === appA.id &&
        r.status === 'reviewing' &&
        r.constituencyType === 'academic',
    );
    const aAccepted = counts.find(
      (r) => r.applicationId === appA.id && r.status === 'accepted',
    );
    const bReviewing = counts.find(
      (r) => r.applicationId === appB.id && r.status === 'reviewing',
    );

    // alice and bob are both 'reviewing' academic
    expect(aReviewing?.count).toBe(2);
    expect(aAcademic?.count).toBe(2);
    // carol is 'accepted' community
    expect(aAccepted?.count).toBe(1);
    // dan is 'reviewing' academic for appB
    expect(bReviewing?.count).toBe(1);
  });

  it('returns an empty array when a position has no nominations', async () => {
    const emptyPosition = await createTestPosition(admin, { status: 'open' });
    const counts = await getNominationCountsByApplication(emptyPosition.id);
    expect(counts).toEqual([]);
  });
});

describe('senate archive rule: lastNominationDecisionAt', () => {
  it('stays active when a nomination decision is recent even if everything else is stale', async () => {
    const senatePosition = await createTestPosition(admin, {
      managers: [manager],
      status: 'closed',
      closesAt: staleAt,
      // @ts-expect-error — senate type not in overrides helper
      type: 'senate',
      nominationsClosesAt: staleAt,
    });

    const app = await createTestApplication(applicantA, senatePosition);

    await prisma.nomination.create({
      data: {
        applicationId: app.id,
        fullName: `${TEST_PREFIX}Eve`,
        email: `${TEST_PREFIX}eve-${app.id}@example.com`,
        college: 'College of Science',
        major: 'Physics',
        constituencyType: 'academic',
        status: 'accepted',
        reviewedAt: recentAt,
      },
    });

    const positions = await getManagedPositions(manager.id);
    const found = positions.find((p) => p.id === senatePosition.id);

    expect(found?.lastNominationDecisionAt?.getTime()).toBe(recentAt.getTime());
    expect(isPositionActive(found!, now)).toBe(true);
  });

  it('archives once the nomination decision ages past the window', async () => {
    const senatePosition = await createTestPosition(admin, {
      managers: [manager],
      status: 'closed',
      closesAt: staleAt,
      // @ts-expect-error — senate type not in overrides helper
      type: 'senate',
      nominationsClosesAt: staleAt,
    });

    const app = await createTestApplication(applicantA, senatePosition);

    await prisma.nomination.create({
      data: {
        applicationId: app.id,
        fullName: `${TEST_PREFIX}Frank`,
        email: `${TEST_PREFIX}frank-${app.id}@example.com`,
        college: 'College of Engineering',
        major: 'EE',
        constituencyType: 'academic',
        status: 'rejected',
        reviewedAt: staleAt,
      },
    });

    const positions = await getManagedPositions(manager.id);
    const found = positions.find((p) => p.id === senatePosition.id);

    expect(isPositionActive(found!, now)).toBe(false);
  });
});
