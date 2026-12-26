import {
  cleanupFixtures,
  createTestApplication,
  createTestPosition,
  createTestUser,
} from '@/tests/helpers/fixtures';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import type { Application, Position, User } from '@/prisma/client';
import {
  getAllDraftApplications,
  getApplicationForReview,
  getDraftApplications,
  getDraftApplicationsCount,
} from '@/prisma/data/applications';

let admin: User;
let managerA: User;
let managerB: User;

let positionA: Position;
let positionB: Position;
let draftPosition: Position;
let deletedPosition: Position;

let draftApplicantA: User;
let draftApplicationA: Application;
let submittedApplicationA: Application;
let deletedDraftApplicantA: User;

beforeAll(async () => {
  admin = await createTestUser({ isAdmin: true });
  managerA = await createTestUser();
  managerB = await createTestUser();

  positionA = await createTestPosition(admin, { managers: [managerA] });
  positionB = await createTestPosition(admin, { managers: [managerB] });
  draftPosition = await createTestPosition(admin, {
    managers: [managerA],
    status: 'draft',
  });
  deletedPosition = await createTestPosition(admin, {
    managers: [managerA],
    deletedAt: new Date(),
  });

  draftApplicantA = await createTestUser();
  draftApplicationA = await createTestApplication(draftApplicantA, positionA, {
    status: 'draft',
  });

  const submittedApplicant = await createTestUser();
  submittedApplicationA = await createTestApplication(
    submittedApplicant,
    positionA,
    { status: 'applied' },
  );

  deletedDraftApplicantA = await createTestUser();
  await createTestApplication(deletedDraftApplicantA, positionA, {
    status: 'draft',
    deletedAt: new Date(),
  });

  const draftApplicantB = await createTestUser();
  await createTestApplication(draftApplicantB, positionB, { status: 'draft' });

  const draftPositionApplicant = await createTestUser();
  await createTestApplication(draftPositionApplicant, draftPosition, {
    status: 'draft',
  });

  const deletedPositionApplicant = await createTestUser();
  await createTestApplication(deletedPositionApplicant, deletedPosition, {
    status: 'draft',
  });
});

afterAll(async () => {
  await cleanupFixtures();
});

describe('getDraftApplications / getDraftApplicationsCount', () => {
  it('returns drafts only for positions the manager manages', async () => {
    const rows = await getDraftApplications(managerA, {});
    const ids = rows.map((r) => r.id);
    expect(ids).toContain(draftApplicationA.id);

    const otherManagerRow = await getDraftApplications(managerB, {});
    expect(otherManagerRow.map((r) => r.id)).not.toContain(
      draftApplicationA.id,
    );
  });

  it('gives an unrelated manager no drafts at all', async () => {
    const unrelatedManager = await createTestUser();
    const rows = await getDraftApplications(unrelatedManager, {});
    expect(rows).toEqual([]);
    expect(await getDraftApplicationsCount(unrelatedManager, {})).toBe(0);
  });

  it('shows an admin drafts across all published positions', async () => {
    const rows = await getDraftApplications(admin, {});
    const ids = rows.map((r) => r.id);
    expect(ids).toContain(draftApplicationA.id);
    const managerBRows = await getDraftApplications(managerB, {});
    expect(ids).toEqual(expect.arrayContaining(managerBRows.map((r) => r.id)));
  });

  it('excludes a soft-deleted draft', async () => {
    const asManagerA = (await getDraftApplications(managerA, {})).map(
      (r) => r.user.id,
    );
    expect(asManagerA).not.toContain(deletedDraftApplicantA.id);

    const asAdmin = (await getDraftApplications(admin, {})).map(
      (r) => r.user.id,
    );
    expect(asAdmin).not.toContain(deletedDraftApplicantA.id);
  });

  it('excludes drafts on an unpublished (draft-status) or soft-deleted position', async () => {
    const asManagerA = (await getDraftApplications(managerA, {})).map(
      (r) => r.position.id,
    );
    expect(asManagerA).not.toContain(draftPosition.id);
    expect(asManagerA).not.toContain(deletedPosition.id);

    const asAdmin = (await getDraftApplications(admin, {})).map(
      (r) => r.position.id,
    );
    expect(asAdmin).not.toContain(draftPosition.id);
    expect(asAdmin).not.toContain(deletedPosition.id);
  });

  it('never returns a non-draft application', async () => {
    const rows = await getDraftApplications(managerA, {});
    expect(rows.map((r) => r.id)).not.toContain(submittedApplicationA.id);
  });

  it('agrees on total with the rows returned', async () => {
    const total = await getDraftApplicationsCount(managerA, {});
    const rows = await getDraftApplications(managerA, {});
    expect(total).toBe(rows.length);
  });

  it('selects no answer, file, status, or applicantName field', async () => {
    const rows = await getDraftApplications(managerA, {});
    expect(rows.length).toBeGreaterThan(0);
    for (const row of rows) {
      expect(row).not.toHaveProperty('globalAnswers');
      expect(row).not.toHaveProperty('positionAnswers');
      expect(row).not.toHaveProperty('applicantName');
      expect(row).not.toHaveProperty('status');
    }
  });

  it('has a null submittedAt for every draft row', async () => {
    const rows = await getDraftApplications(managerA, {});
    expect(rows.length).toBeGreaterThan(0);
    for (const row of rows) expect(row.submittedAt).toBeNull();
  });

  it('still 404s (returns null) for getApplicationForReview on a draft', async () => {
    expect(
      await getApplicationForReview(draftApplicationA.id, managerA),
    ).toBeNull();
    expect(
      await getApplicationForReview(draftApplicationA.id, admin),
    ).toBeNull();
  });

  it('shows a blank-named applicant by email', async () => {
    const blankNameApplicant = await createTestUser({ name: '' });
    const blankNameDraft = await createTestApplication(
      blankNameApplicant,
      positionA,
      { status: 'draft' },
    );

    const rows = await getDraftApplications(managerA, {});
    const row = rows.find((r) => r.id === blankNameDraft.id);
    expect(row?.user.email).toBe(blankNameApplicant.email);
  });
});

describe('closed-position draft exclusion', () => {
  it('excludes drafts on a status:closed position for manager and admin', async () => {
    const manager = await createTestUser();
    const closedPosition = await createTestPosition(manager, {
      managers: [manager],
      status: 'closed',
    });
    const applicant = await createTestUser();
    const draft = await createTestApplication(applicant, closedPosition, {
      status: 'draft',
    });

    const now = new Date();
    const rows = await getDraftApplications(manager, {}, 1, now);
    expect(rows.map((r) => r.id)).not.toContain(draft.id);
    expect(await getDraftApplicationsCount(manager, {}, now)).toBe(0);

    const adminRows = await getDraftApplications(admin, {}, 1, now);
    expect(adminRows.map((r) => r.id)).not.toContain(draft.id);
  });

  it('excludes drafts on an open position past its closesAt deadline', async () => {
    const manager = await createTestUser();
    const past = new Date(Date.now() - 60 * 60 * 1000);
    const pastDeadlinePosition = await createTestPosition(manager, {
      managers: [manager],
      status: 'open',
      closesAt: past,
    });
    const applicant = await createTestUser();
    const draft = await createTestApplication(applicant, pastDeadlinePosition, {
      status: 'draft',
    });

    const now = new Date();
    const rows = await getDraftApplications(manager, {}, 1, now);
    expect(rows.map((r) => r.id)).not.toContain(draft.id);
    expect(await getDraftApplicationsCount(manager, {}, now)).toBe(0);

    const adminRows = await getDraftApplications(admin, {}, 1, now);
    expect(adminRows.map((r) => r.id)).not.toContain(draft.id);
  });

  it('excludes drafts on an open position before its opensAt', async () => {
    const manager = await createTestUser();
    const future = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
    const notYetOpenPosition = await createTestPosition(manager, {
      managers: [manager],
      status: 'open',
      opensAt: future,
    });
    const applicant = await createTestUser();
    const draft = await createTestApplication(applicant, notYetOpenPosition, {
      status: 'draft',
    });

    const now = new Date();
    const rows = await getDraftApplications(manager, {}, 1, now);
    expect(rows.map((r) => r.id)).not.toContain(draft.id);
    expect(await getDraftApplicationsCount(manager, {}, now)).toBe(0);

    const adminRows = await getDraftApplications(admin, {}, 1, now);
    expect(adminRows.map((r) => r.id)).not.toContain(draft.id);
  });

  it('still shows a draft on an open position within its window', async () => {
    const manager = await createTestUser();
    const future = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
    const acceptingPosition = await createTestPosition(manager, {
      managers: [manager],
      status: 'open',
      closesAt: future,
    });
    const applicant = await createTestUser();
    const draft = await createTestApplication(applicant, acceptingPosition, {
      status: 'draft',
    });

    const now = new Date();
    const rows = await getDraftApplications(manager, {}, 1, now);
    expect(rows.map((r) => r.id)).toContain(draft.id);
  });

  it('a submitted application on a closed position is unaffected by the draft filter', async () => {
    const manager = await createTestUser();
    const closedPosition = await createTestPosition(manager, {
      managers: [manager],
      status: 'closed',
    });
    const applicant = await createTestUser();
    await createTestApplication(applicant, closedPosition, {
      status: 'applied',
    });

    // getDraftApplications only fetches drafts — submitted rows are simply not in scope
    const now = new Date();
    const rows = await getDraftApplications(manager, {}, 1, now);
    // no draft should appear, submitted application is not returned here
    expect(rows.every((r) => r.position.id !== closedPosition.id)).toBe(true);
  });

  it('getAllDraftApplications also excludes drafts on closed/past-deadline positions', async () => {
    const manager = await createTestUser();
    const closedPosition = await createTestPosition(manager, {
      managers: [manager],
      status: 'closed',
    });
    const past = new Date(Date.now() - 60 * 60 * 1000);
    const pastDeadlinePosition = await createTestPosition(manager, {
      managers: [manager],
      status: 'open',
      closesAt: past,
    });
    const applicant1 = await createTestUser();
    const draft1 = await createTestApplication(applicant1, closedPosition, {
      status: 'draft',
    });
    const applicant2 = await createTestUser();
    const draft2 = await createTestApplication(
      applicant2,
      pastDeadlinePosition,
      { status: 'draft' },
    );

    const now = new Date();
    const rows = await getAllDraftApplications(manager, {}, now);
    const ids = rows.map((r) => r.id);
    expect(ids).not.toContain(draft1.id);
    expect(ids).not.toContain(draft2.id);
  });
});
