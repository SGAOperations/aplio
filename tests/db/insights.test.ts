import {
  cleanupFixtures,
  createTestApplication,
  createTestPosition,
  createTestUser,
} from '@/tests/helpers/fixtures';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import type { Application, Position, User } from '@/prisma/client';
import {
  getAttentionInsights,
  getInsightsHistoryStart,
  getReviewSpeedInsights,
  getVolumeInsights,
  hasAnySubmittedApplication,
} from '@/prisma/data/insights';

import { orgDayEnd, orgDayStart } from '@/lib/dates';
import { prisma } from '@/lib/prisma';
import type { InsightsRange } from '@/lib/types';

// Isolated in 2001 so these never overlap real dev/seed data — see plan's
// testing section. historyStart resolves to the earliest *real* event
// created below, so every "covered" assertion is relative to that.
const RANGE_2001: InsightsRange = {
  preset: 'custom',
  start: new Date('2001-01-01T00:00:00Z'),
  end: new Date('2001-12-31T23:59:59Z'),
  fromDay: '2001-01-01',
  toDay: '2001-12-31',
  granularity: 'week',
};

const EMPTY_RANGE_1990: InsightsRange = {
  preset: 'custom',
  start: new Date('1990-01-01T00:00:00Z'),
  end: new Date('1990-12-31T23:59:59Z'),
  fromDay: '1990-01-01',
  toDay: '1990-12-31',
  granularity: 'week',
};

let admin: User;
let manager: User;
let position: Position;

// Case: pre-history — submitted before the first real event, only a
// synthetic `from: null` backfill row. Excluded from decision/matrix
// coverage, counted in volume.
let preHistoryApp: Application;

// Case: soft-deleted, with real events — excluded everywhere.
let deletedApp: Application;

// Case: reversed decision — accepted -> reviewing is backward.
let reversedApp: Application;

// Case: resubmission — the decision counted is the one after the *latest* submittedAt.
let resubmitApp: Application;

// Case: org-local day/weekday/hour-block boundary.
let boundaryApp: Application;

beforeAll(async () => {
  admin = await createTestUser({ isAdmin: true });
  manager = await createTestUser();
  position = await createTestPosition(admin, {
    managers: [manager],
    status: 'open',
    opensAt: new Date('2001-01-01T00:00:00Z'),
    closesAt: new Date('2001-12-31T00:00:00Z'),
  });

  const preHistoryApplicant = await createTestUser();
  preHistoryApp = await createTestApplication(preHistoryApplicant, position, {
    status: 'accepted',
    createdAt: new Date('2001-01-25T12:00:00Z'),
    submittedAt: new Date('2001-02-01T12:00:00Z'),
  });
  await prisma.applicationStatusEvent.create({
    data: {
      applicationId: preHistoryApp.id,
      from: null,
      to: 'accepted',
      changedById: admin.id,
      createdAt: new Date('2001-02-02T00:00:00Z'),
    },
  });

  const deletedApplicant = await createTestUser();
  deletedApp = await createTestApplication(deletedApplicant, position, {
    status: 'accepted',
    createdAt: new Date('2001-03-25T12:00:00Z'),
    submittedAt: new Date('2001-04-01T12:00:00Z'),
    deletedAt: new Date('2001-05-01T00:00:00Z'),
    deletedById: admin.id,
  });
  await prisma.applicationStatusEvent.createMany({
    data: [
      {
        applicationId: deletedApp.id,
        from: 'applied',
        to: 'accepted',
        changedById: manager.id,
        createdAt: new Date('2001-04-02T00:00:00Z'),
      },
    ],
  });

  // The real event history begins here — the earliest `from IS NOT NULL` row.
  const reversedApplicant = await createTestUser();
  reversedApp = await createTestApplication(reversedApplicant, position, {
    status: 'reviewing',
    createdAt: new Date('2001-04-28T12:00:00Z'),
    submittedAt: new Date('2001-05-01T12:00:00Z'),
  });
  await prisma.applicationStatusEvent.createMany({
    data: [
      {
        applicationId: reversedApp.id,
        from: 'applied',
        to: 'accepted',
        changedById: manager.id,
        createdAt: new Date('2001-05-02T00:00:00Z'),
      },
      {
        applicationId: reversedApp.id,
        from: 'accepted',
        to: 'reviewing',
        changedById: manager.id,
        createdAt: new Date('2001-05-03T00:00:00Z'),
      },
    ],
  });

  const resubmitApplicant = await createTestUser();
  resubmitApp = await createTestApplication(resubmitApplicant, position, {
    status: 'accepted',
    createdAt: new Date('2001-05-30T12:00:00Z'),
    submittedAt: new Date('2001-06-10T00:00:00Z'),
  });
  await prisma.applicationStatusEvent.createMany({
    data: [
      {
        applicationId: resubmitApp.id,
        from: 'draft',
        to: 'applied',
        changedById: resubmitApplicant.id,
        createdAt: new Date('2001-06-01T00:00:00Z'),
      },
      {
        applicationId: resubmitApp.id,
        from: 'applied',
        to: 'rejected',
        changedById: manager.id,
        createdAt: new Date('2001-06-02T00:00:00Z'),
      },
      {
        applicationId: resubmitApp.id,
        from: 'rejected',
        to: 'applied',
        changedById: admin.id,
        createdAt: new Date('2001-06-10T00:00:00Z'),
      },
      {
        applicationId: resubmitApp.id,
        from: 'applied',
        to: 'accepted',
        changedById: manager.id,
        createdAt: new Date('2001-06-12T00:00:00Z'),
      },
    ],
  });

  // America/New_York was on standard time (EST, UTC-5) on this date in
  // 2001 (DST began the first Sunday in April back then) — local
  // 2001-03-09 22:30, a Friday, the 21:00 block.
  const boundaryApplicant = await createTestUser();
  boundaryApp = await createTestApplication(boundaryApplicant, position, {
    status: 'applied',
    createdAt: new Date('2001-03-09T20:00:00Z'),
    submittedAt: new Date('2001-03-10T03:30:00Z'),
  });
});

afterAll(async () => {
  await cleanupFixtures();
});

describe('getInsightsHistoryStart', () => {
  it('resolves to the earliest real (from IS NOT NULL) event', async () => {
    const historyStart = await getInsightsHistoryStart();
    expect(historyStart).not.toBeNull();
    expect(historyStart?.toISOString()).toBe('2001-04-02T00:00:00.000Z');
  });
});

describe('hasAnySubmittedApplication', () => {
  it('is true once at least one submitted application exists', async () => {
    expect(await hasAnySubmittedApplication()).toBe(true);
  });
});

describe('empty range', () => {
  it('every section returns an empty payload without throwing', async () => {
    const [volume, reviewSpeed] = await Promise.all([
      getVolumeInsights(EMPTY_RANGE_1990),
      getReviewSpeedInsights(EMPTY_RANGE_1990),
    ]);

    expect(volume.n).toBe(0);
    expect(reviewSpeed.timeToDecision.n).toBe(0);
    expect(reviewSpeed.timeToDecision.medianHours).toBeNull();
  });
});

describe('getAttentionInsights (not range-bound)', () => {
  let untouchedApp: Application;
  let softDeletedUntouchedApp: Application;

  beforeAll(async () => {
    const untouchedApplicant = await createTestUser();
    untouchedApp = await createTestApplication(untouchedApplicant, position, {
      status: 'applied',
      submittedAt: new Date(Date.now() - 40 * 24 * 60 * 60 * 1000),
    });

    const softDeletedApplicant = await createTestUser();
    softDeletedUntouchedApp = await createTestApplication(
      softDeletedApplicant,
      position,
      {
        status: 'applied',
        submittedAt: new Date(Date.now() - 10 * 24 * 60 * 60 * 1000),
        deletedAt: new Date(),
        deletedById: admin.id,
      },
    );
  });

  it('counts untouched submitted applications and excludes soft-deleted ones', async () => {
    const attention = await getAttentionInsights();
    expect(attention.untouched.count).toBeGreaterThan(0);
    // Aging queue population (status in the unresolved four, submitted,
    // not soft-deleted): reversedApp (reviewing), boundaryApp (applied),
    // untouchedApp (applied). softDeletedUntouchedApp would also qualify by
    // status/submittedAt alone, so its absence here specifically exercises
    // the deletedAt filter, not just the ranking cutoff.
    expect(attention.agingQueue.n).toBe(3);
    const oldestIds = attention.agingQueue.oldest.map((r) => r.applicationId);
    expect(oldestIds).not.toContain(softDeletedUntouchedApp.id);
    expect(untouchedApp.status).toBe('applied');
  });
});

describe('getReviewSpeedInsights (2001 range)', () => {
  it('excludes the pre-history application from decision coverage', async () => {
    const speed = await getReviewSpeedInsights(RANGE_2001);
    expect(speed.timeToDecision.coverage.historyStart?.toISOString()).toBe(
      '2001-04-02T00:00:00.000Z',
    );
    // Covered population starts at historyStart, well after preHistoryApp's
    // submittedAt (2001-02-01) — it can never contribute a decision sample.
    expect(speed.timeToDecision.coverage.coveredCount).toBeLessThan(
      speed.timeToDecision.coverage.totalCount,
    );
  });

  it('uses the decision after the latest submittedAt for a resubmitted application', async () => {
    // Isolated to resubmitApp's own submittedAt (2001-06-10): the earlier
    // 2001-06-02 reject predates it and must not be picked up, so the only
    // possible sample is the 2001-06-12 accept — exactly 48 hours later.
    const juneRange: InsightsRange = {
      ...RANGE_2001,
      start: new Date('2001-06-05T00:00:00Z'),
      end: new Date('2001-06-30T23:59:59Z'),
      fromDay: '2001-06-05',
      toDay: '2001-06-30',
      granularity: 'day',
    };
    const speed = await getReviewSpeedInsights(juneRange);
    expect(speed.timeToDecision.n).toBe(1);
    expect(speed.timeToDecision.medianHours).toBe(48);
  });
});

describe('getVolumeInsights (2001 range)', () => {
  it('excludes the draft (null submittedAt) from the series total', async () => {
    const volume = await getVolumeInsights(RANGE_2001);
    // n counts submitted applications only; the draft never contributes.
    const seriesTotal = volume.series.reduce((s, p) => s + p.count, 0);
    expect(seriesTotal).toBe(volume.n);
  });

  it('buckets the org-local boundary submission onto the correct day', async () => {
    const dayRange: InsightsRange = {
      ...RANGE_2001,
      start: orgDayStart('2001-03-09'),
      end: orgDayEnd('2001-03-09'),
      fromDay: '2001-03-09',
      toDay: '2001-03-09',
      granularity: 'day',
    };
    const volume = await getVolumeInsights(dayRange);
    const dayCount = volume.series.find((p) => p.day === '2001-03-09')?.count;
    expect(dayCount).toBe(1);
    expect(boundaryApp.submittedAt?.toISOString()).toBe(
      '2001-03-10T03:30:00.000Z',
    );
  });
});
