import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  ACTIVITY_MAX_ITEMS,
  MANAGED_POSITIONS_WINDOW_DAYS,
} from '@/lib/constants';
import type {
  AnswerQuestion,
  ManagedPositionRow,
  NominationWindow,
  PositionActivity,
} from '@/lib/types';
import {
  answerFieldIds,
  calculateAnswerCompletion,
  canReviewPosition,
  classifyDecisionEmailStatus,
  countBulkEmailRecipients,
  displayUserName,
  findDivergingGlobalAnswers,
  formatBounceType,
  formatMultiSelectSummary,
  formatPaginationSummary,
  formatTableCount,
  getApplicantActionBlockedReason,
  getApplicantName,
  getApplicationViewMode,
  getBulkDecisionEmailWarning,
  getDeadlineInfo,
  getDecisionEmailWarning,
  getEmailLogDescription,
  getEmailLogOccurredAt,
  getEmailLogTimestamp,
  getFirstName,
  getNominationAvailability,
  getPaginationBounds,
  getPaginationRange,
  getPositionAvailability,
  getPositionDateInfo,
  getPublicStatusSince,
  getUserName,
  getUserRoleRank,
  getUserRoleTokens,
  groupManagedPositions,
  isAnswered,
  isBypassAllowed,
  isDraftFutureOpenDate,
  isError,
  isOpenPastCloseDate,
  isPositionActive,
  isSameIdSet,
  limitActivityItems,
  orderManagedPositions,
  partitionAnswerValue,
  resolveGlobalAnswerValues,
  splitOtherAnswer,
  summarizeBulkStatusChange,
} from '@/lib/utils';

// Fixed, mid-August — clear of the March/November DST transitions.
const NOW = new Date('2026-08-15T12:00:00Z');

describe('getPositionAvailability', () => {
  it('is unavailable when draft', () => {
    expect(
      getPositionAvailability(
        { status: 'draft', opensAt: null, closesAt: null },
        NOW,
      ),
    ).toBe('unavailable');
  });

  it('is unavailable when closed', () => {
    expect(
      getPositionAvailability(
        { status: 'closed', opensAt: null, closesAt: null },
        NOW,
      ),
    ).toBe('unavailable');
  });

  it('is upcoming when opensAt is in the future', () => {
    const opensAt = new Date(NOW);
    opensAt.setDate(opensAt.getDate() + 5);
    expect(
      getPositionAvailability({ status: 'open', opensAt, closesAt: null }, NOW),
    ).toBe('upcoming');
  });

  it('is accepting when open with null opensAt/closesAt', () => {
    expect(
      getPositionAvailability(
        { status: 'open', opensAt: null, closesAt: null },
        NOW,
      ),
    ).toBe('accepting');
  });

  it('is closed_by_date once now passes closesAt', () => {
    const closesAt = new Date(NOW.getTime() - 1);
    expect(
      getPositionAvailability({ status: 'open', opensAt: null, closesAt }, NOW),
    ).toBe('closed_by_date');
  });

  it('is accepting at exactly closesAt (inclusive)', () => {
    const closesAt = new Date(NOW);
    expect(
      getPositionAvailability({ status: 'open', opensAt: null, closesAt }, NOW),
    ).toBe('accepting');
  });
});

describe('getApplicantActionBlockedReason', () => {
  it('is null when open with no window', () => {
    expect(
      getApplicantActionBlockedReason(
        { status: 'open', opensAt: null, closesAt: null },
        NOW,
      ),
    ).toBeNull();
  });

  it('is null at exactly closesAt (inclusive)', () => {
    const closesAt = new Date(NOW);
    expect(
      getApplicantActionBlockedReason(
        { status: 'open', opensAt: null, closesAt },
        NOW,
      ),
    ).toBeNull();
  });

  it('is "Deadline passed" once now passes closesAt', () => {
    const closesAt = new Date(NOW.getTime() - 1);
    expect(
      getApplicantActionBlockedReason(
        { status: 'open', opensAt: null, closesAt },
        NOW,
      ),
    ).toBe('Deadline passed');
  });

  it('is "Not open yet" while opensAt is in the future', () => {
    const opensAt = new Date(NOW);
    opensAt.setDate(opensAt.getDate() + 5);
    expect(
      getApplicantActionBlockedReason(
        { status: 'open', opensAt, closesAt: null },
        NOW,
      ),
    ).toBe('Not open yet');
  });

  it('is "Position closed" for status closed', () => {
    expect(
      getApplicantActionBlockedReason(
        { status: 'closed', opensAt: null, closesAt: null },
        NOW,
      ),
    ).toBe('Position closed');
  });

  it('is "Position closed" for status draft', () => {
    expect(
      getApplicantActionBlockedReason(
        { status: 'draft', opensAt: null, closesAt: null },
        NOW,
      ),
    ).toBe('Position closed');
  });
});

describe('getPositionDateInfo', () => {
  it('reads Closes, calm, for a draft with a future close date', () => {
    const closesAt = new Date(NOW);
    closesAt.setDate(closesAt.getDate() + 5);
    expect(
      getPositionDateInfo({ status: 'draft', opensAt: null, closesAt }, NOW),
    ).toEqual({ label: 'Closes', date: closesAt, emphasis: 'calm' });
  });

  it('reads Was scheduled to close, stale, for a draft with a past close date', () => {
    const closesAt = new Date(NOW);
    closesAt.setDate(closesAt.getDate() - 5);
    expect(
      getPositionDateInfo({ status: 'draft', opensAt: null, closesAt }, NOW),
    ).toEqual({
      label: 'Was scheduled to close',
      date: closesAt,
      emphasis: 'stale',
    });
  });

  it('reads Opens, calm, for a draft with only an open date', () => {
    const opensAt = new Date(NOW);
    opensAt.setDate(opensAt.getDate() + 5);
    expect(
      getPositionDateInfo({ status: 'draft', opensAt, closesAt: null }, NOW),
    ).toEqual({ label: 'Opens', date: opensAt, emphasis: 'calm' });
  });

  it('reads Was scheduled to open, stale, for a draft with a past open date', () => {
    const opensAt = new Date(NOW);
    opensAt.setDate(opensAt.getDate() - 5);
    expect(
      getPositionDateInfo({ status: 'draft', opensAt, closesAt: null }, NOW),
    ).toEqual({
      label: 'Was scheduled to open',
      date: opensAt,
      emphasis: 'stale',
    });
  });

  it('prefers closesAt over opensAt for a draft with both dates future', () => {
    const opensAt = new Date(NOW);
    opensAt.setDate(opensAt.getDate() + 1);
    const closesAt = new Date(NOW);
    closesAt.setDate(closesAt.getDate() + 5);
    expect(
      getPositionDateInfo({ status: 'draft', opensAt, closesAt }, NOW),
    ).toEqual({ label: 'Closes', date: closesAt, emphasis: 'calm' });
  });

  it('reads Was scheduled to close, stale, for a draft with both dates past', () => {
    const opensAt = new Date(NOW);
    opensAt.setDate(opensAt.getDate() - 10);
    const closesAt = new Date(NOW);
    closesAt.setDate(closesAt.getDate() - 5);
    expect(
      getPositionDateInfo({ status: 'draft', opensAt, closesAt }, NOW),
    ).toEqual({
      label: 'Was scheduled to close',
      date: closesAt,
      emphasis: 'stale',
    });
  });

  it('reads Was scheduled to open, stale, for a draft with a past open date and a future close date', () => {
    const opensAt = new Date(NOW);
    opensAt.setDate(opensAt.getDate() - 5);
    const closesAt = new Date(NOW);
    closesAt.setDate(closesAt.getDate() + 5);
    expect(
      getPositionDateInfo({ status: 'draft', opensAt, closesAt }, NOW),
    ).toEqual({
      label: 'Was scheduled to open',
      date: opensAt,
      emphasis: 'stale',
    });
  });

  it('reads Closes, calm, for a draft with a closesAt exactly at now (inclusive boundary)', () => {
    const closesAt = new Date(NOW);
    expect(
      getPositionDateInfo({ status: 'draft', opensAt: null, closesAt }, NOW),
    ).toEqual({ label: 'Closes', date: closesAt, emphasis: 'calm' });
  });

  it('returns null for a draft with no dates', () => {
    expect(
      getPositionDateInfo(
        { status: 'draft', opensAt: null, closesAt: null },
        NOW,
      ),
    ).toBeNull();
  });

  it('reads Closes, live, for an open position accepting applications', () => {
    const closesAt = new Date(NOW);
    closesAt.setDate(closesAt.getDate() + 5);
    expect(
      getPositionDateInfo({ status: 'open', opensAt: null, closesAt }, NOW),
    ).toEqual({ label: 'Closes', date: closesAt, emphasis: 'live' });
  });

  it('returns null for an accepting position with no closesAt', () => {
    expect(
      getPositionDateInfo(
        { status: 'open', opensAt: null, closesAt: null },
        NOW,
      ),
    ).toBeNull();
  });

  it('reads Opens, live, for an open position not yet open', () => {
    const opensAt = new Date(NOW);
    opensAt.setDate(opensAt.getDate() + 5);
    expect(
      getPositionDateInfo({ status: 'open', opensAt, closesAt: null }, NOW),
    ).toEqual({ label: 'Opens', date: opensAt, emphasis: 'live' });
  });

  it('reads Closed, calm, for an open position past its close date', () => {
    const closesAt = new Date(NOW);
    closesAt.setDate(closesAt.getDate() - 5);
    expect(
      getPositionDateInfo({ status: 'open', opensAt: null, closesAt }, NOW),
    ).toEqual({ label: 'Closed', date: closesAt, emphasis: 'calm' });
  });

  it('reads Closed, calm, for a closed position with a closesAt', () => {
    const closesAt = new Date(NOW);
    closesAt.setDate(closesAt.getDate() - 5);
    expect(
      getPositionDateInfo({ status: 'closed', opensAt: null, closesAt }, NOW),
    ).toEqual({ label: 'Closed', date: closesAt, emphasis: 'calm' });
  });

  it('returns null for a closed position with no closesAt', () => {
    expect(
      getPositionDateInfo(
        { status: 'closed', opensAt: null, closesAt: null },
        NOW,
      ),
    ).toBeNull();
  });
});

describe('isDraftFutureOpenDate', () => {
  it('returns true for a draft with a future open date', () => {
    expect(isDraftFutureOpenDate('draft', '2026-08-20', '2026-08-15')).toBe(
      true,
    );
  });

  it('returns false for a draft with today as the open date', () => {
    expect(isDraftFutureOpenDate('draft', '2026-08-15', '2026-08-15')).toBe(
      false,
    );
  });

  it('returns false for a draft with a past open date', () => {
    expect(isDraftFutureOpenDate('draft', '2026-08-10', '2026-08-15')).toBe(
      false,
    );
  });

  it('returns false for a draft with an empty open date', () => {
    expect(isDraftFutureOpenDate('draft', '', '2026-08-15')).toBe(false);
  });

  it('returns false for an open position with a future open date', () => {
    expect(isDraftFutureOpenDate('open', '2026-08-20', '2026-08-15')).toBe(
      false,
    );
  });

  it('returns false for a closed position with a future open date', () => {
    expect(isDraftFutureOpenDate('closed', '2026-08-20', '2026-08-15')).toBe(
      false,
    );
  });
});

describe('getDeadlineInfo', () => {
  it('returns null for an accepting position with no closesAt', () => {
    expect(
      getDeadlineInfo({ status: 'open', opensAt: null, closesAt: null }, NOW),
    ).toBeNull();
  });

  it('reads past for a closed position with a past closesAt', () => {
    const closesAt = new Date(NOW);
    closesAt.setDate(closesAt.getDate() - 5);
    expect(
      getDeadlineInfo({ status: 'closed', opensAt: null, closesAt }, NOW),
    ).toEqual({
      tier: 'past',
      label: 'Closed',
      date: closesAt,
      compactCountdown: null,
    });
  });

  it('reads past for an open position past its close date', () => {
    const closesAt = new Date(NOW.getTime() - 1);
    expect(
      getDeadlineInfo({ status: 'open', opensAt: null, closesAt }, NOW),
    ).toEqual({
      tier: 'past',
      label: 'Closed',
      date: closesAt,
      compactCountdown: null,
    });
  });

  it('is urgent at exactly the 24-hour boundary (inclusive)', () => {
    const closesAt = new Date(NOW.getTime() + 24 * 60 * 60 * 1000);
    const info = getDeadlineInfo(
      { status: 'open', opensAt: null, closesAt },
      NOW,
    );
    expect(info).toEqual({
      tier: 'urgent',
      label: 'Closes',
      date: closesAt,
      compactCountdown: '24h',
    });
  });

  it('is still urgent at 23 hours 59 minutes', () => {
    const closesAt = new Date(NOW.getTime() + (23 * 60 + 59) * 60 * 1000);
    const info = getDeadlineInfo(
      { status: 'open', opensAt: null, closesAt },
      NOW,
    );
    expect(info?.tier).toBe('urgent');
  });

  it('is soon at 25 hours, just past the 24-hour boundary', () => {
    const closesAt = new Date(NOW.getTime() + 25 * 60 * 60 * 1000);
    const info = getDeadlineInfo(
      { status: 'open', opensAt: null, closesAt },
      NOW,
    );
    expect(info?.tier).toBe('soon');
  });

  it('is soon at exactly the 7-day boundary (inclusive), with no countdown', () => {
    const closesAt = new Date(NOW.getTime() + 7 * 24 * 60 * 60 * 1000);
    const info = getDeadlineInfo(
      { status: 'open', opensAt: null, closesAt },
      NOW,
    );
    expect(info).toEqual({
      tier: 'soon',
      label: 'Closes',
      date: closesAt,
      compactCountdown: null,
    });
  });

  it('is distant just past the 7-day boundary', () => {
    const closesAt = new Date(NOW.getTime() + 7 * 24 * 60 * 60 * 1000 + 60_000);
    const info = getDeadlineInfo(
      { status: 'open', opensAt: null, closesAt },
      NOW,
    );
    expect(info).toEqual({
      tier: 'distant',
      label: 'Closes',
      date: closesAt,
      compactCountdown: null,
    });
  });

  it('is upcoming for an open position not yet open, with no countdown', () => {
    const opensAt = new Date(NOW);
    opensAt.setDate(opensAt.getDate() + 5);
    expect(
      getDeadlineInfo({ status: 'open', opensAt, closesAt: null }, NOW),
    ).toEqual({
      tier: 'upcoming',
      label: 'Opens',
      date: opensAt,
      compactCountdown: null,
    });
  });

  it('formats the compact countdown in hours below the day boundary', () => {
    const closesAt = new Date(NOW.getTime() + 30 * 60 * 1000);
    const info = getDeadlineInfo(
      { status: 'open', opensAt: null, closesAt },
      NOW,
    );
    expect(info?.compactCountdown).toBe('1h');
  });

  it('has no compact countdown at the soon tier', () => {
    const closesAt = new Date(NOW.getTime() + 3 * 24 * 60 * 60 * 1000);
    const info = getDeadlineInfo(
      { status: 'open', opensAt: null, closesAt },
      NOW,
    );
    expect(info?.tier).toBe('soon');
    expect(info?.compactCountdown).toBeNull();
  });
});

describe('isOpenPastCloseDate', () => {
  it('is true for an open position past its close date', () => {
    const closesAt = new Date(NOW);
    closesAt.setDate(closesAt.getDate() - 5);
    expect(
      isOpenPastCloseDate({ status: 'open', opensAt: null, closesAt }, NOW),
    ).toBe(true);
  });

  it('is false for an open position with a future close date', () => {
    const closesAt = new Date(NOW);
    closesAt.setDate(closesAt.getDate() + 5);
    expect(
      isOpenPastCloseDate({ status: 'open', opensAt: null, closesAt }, NOW),
    ).toBe(false);
  });

  it('is false for an open position with no close date', () => {
    expect(
      isOpenPastCloseDate(
        { status: 'open', opensAt: null, closesAt: null },
        NOW,
      ),
    ).toBe(false);
  });

  it('is false for a closed position', () => {
    const closesAt = new Date(NOW);
    closesAt.setDate(closesAt.getDate() - 5);
    expect(
      isOpenPastCloseDate({ status: 'closed', opensAt: null, closesAt }, NOW),
    ).toBe(false);
  });

  it('is false for a draft with a past close date', () => {
    const closesAt = new Date(NOW);
    closesAt.setDate(closesAt.getDate() - 5);
    expect(
      isOpenPastCloseDate({ status: 'draft', opensAt: null, closesAt }, NOW),
    ).toBe(false);
  });
});

// Shared standard-position defaults for PositionActivity.
const STANDARD: Pick<
  PositionActivity,
  | 'type'
  | 'nominationsStatus'
  | 'nominationsClosesAt'
  | 'lastNominationDecisionAt'
> = {
  type: 'standard',
  nominationsStatus: 'draft',
  nominationsClosesAt: null,
  lastNominationDecisionAt: null,
};

describe('isPositionActive', () => {
  it('is active when open, regardless of activity', () => {
    const position: PositionActivity = {
      ...STANDARD,
      status: 'open',
      opensAt: null,
      closesAt: null,
      updatedAt: NOW,
      lastStatusChangeAt: null,
    };
    expect(isPositionActive(position, NOW)).toBe(true);
  });

  it('is active when closed 10 days ago, regardless of activity', () => {
    const closesAt = new Date(NOW);
    closesAt.setDate(closesAt.getDate() - 10);
    const position: PositionActivity = {
      ...STANDARD,
      status: 'closed',
      opensAt: null,
      closesAt,
      updatedAt: closesAt,
      lastStatusChangeAt: null,
    };
    expect(isPositionActive(position, NOW)).toBe(true);
  });

  it('is active when closed long ago with a recent status change', () => {
    const closesAt = new Date(NOW);
    closesAt.setDate(closesAt.getDate() - (MANAGED_POSITIONS_WINDOW_DAYS + 10));
    const lastStatusChangeAt = new Date(NOW);
    lastStatusChangeAt.setDate(lastStatusChangeAt.getDate() - 7);
    const position: PositionActivity = {
      ...STANDARD,
      status: 'closed',
      opensAt: null,
      closesAt,
      updatedAt: closesAt,
      lastStatusChangeAt,
    };
    expect(isPositionActive(position, NOW)).toBe(true);
  });

  it('is archived when closed long ago with stale activity and an unresolved application', () => {
    // The forgotten-applicant case (#581): an application sitting unresolved
    // no longer grants immunity once nothing has changed in over 30 days.
    const closesAt = new Date(NOW);
    closesAt.setDate(closesAt.getDate() - (MANAGED_POSITIONS_WINDOW_DAYS + 10));
    const lastStatusChangeAt = new Date(NOW);
    lastStatusChangeAt.setDate(
      lastStatusChangeAt.getDate() - (MANAGED_POSITIONS_WINDOW_DAYS + 5),
    );
    const position: PositionActivity = {
      ...STANDARD,
      status: 'closed',
      opensAt: null,
      closesAt,
      updatedAt: closesAt,
      lastStatusChangeAt,
    };
    expect(isPositionActive(position, NOW)).toBe(false);
  });

  it('is archived when closed long ago and fully resolved', () => {
    const closesAt = new Date(NOW);
    closesAt.setDate(closesAt.getDate() - (MANAGED_POSITIONS_WINDOW_DAYS + 10));
    const position: PositionActivity = {
      ...STANDARD,
      status: 'closed',
      opensAt: null,
      closesAt,
      updatedAt: closesAt,
      lastStatusChangeAt: null,
    };
    expect(isPositionActive(position, NOW)).toBe(false);
  });

  it('is active exactly at the closed-for window boundary (inclusive)', () => {
    const cutoff = new Date(NOW);
    cutoff.setDate(cutoff.getDate() - MANAGED_POSITIONS_WINDOW_DAYS);
    const position: PositionActivity = {
      ...STANDARD,
      status: 'closed',
      opensAt: null,
      closesAt: cutoff,
      updatedAt: cutoff,
      lastStatusChangeAt: null,
    };
    expect(isPositionActive(position, NOW)).toBe(true);
  });

  it('is active exactly at the idle-for window boundary (inclusive)', () => {
    const closesAt = new Date(NOW);
    closesAt.setDate(closesAt.getDate() - (MANAGED_POSITIONS_WINDOW_DAYS + 10));
    const cutoff = new Date(NOW);
    cutoff.setDate(cutoff.getDate() - MANAGED_POSITIONS_WINDOW_DAYS);
    const position: PositionActivity = {
      ...STANDARD,
      status: 'closed',
      opensAt: null,
      closesAt,
      updatedAt: closesAt,
      lastStatusChangeAt: cutoff,
    };
    expect(isPositionActive(position, NOW)).toBe(true);
  });

  it('falls back to updatedAt when closesAt is null', () => {
    const recentUpdatedAt = new Date(NOW);
    recentUpdatedAt.setDate(recentUpdatedAt.getDate() - 10);
    const activePosition: PositionActivity = {
      ...STANDARD,
      status: 'closed',
      opensAt: null,
      closesAt: null,
      updatedAt: recentUpdatedAt,
      lastStatusChangeAt: null,
    };
    expect(isPositionActive(activePosition, NOW)).toBe(true);

    const staleUpdatedAt = new Date(NOW);
    staleUpdatedAt.setDate(
      staleUpdatedAt.getDate() - (MANAGED_POSITIONS_WINDOW_DAYS + 10),
    );
    const archivedPosition: PositionActivity = {
      ...STANDARD,
      status: 'closed',
      opensAt: null,
      closesAt: null,
      updatedAt: staleUpdatedAt,
      lastStatusChangeAt: null,
    };
    expect(isPositionActive(archivedPosition, NOW)).toBe(false);
  });

  it('treats an open position past closesAt as closed', () => {
    const closesAt = new Date(NOW);
    closesAt.setDate(closesAt.getDate() - (MANAGED_POSITIONS_WINDOW_DAYS + 10));
    const position: PositionActivity = {
      ...STANDARD,
      status: 'open',
      opensAt: null,
      closesAt,
      updatedAt: closesAt,
      lastStatusChangeAt: null,
    };
    expect(isPositionActive(position, NOW)).toBe(false);
  });

  it('a lingering draft never counts as activity', () => {
    // lastStatusChangeAt is only ever populated from a counted status event
    // (never a draft's absence of one), so a draft-only position closed
    // outside the window still archives.
    const closesAt = new Date(NOW);
    closesAt.setDate(closesAt.getDate() - (MANAGED_POSITIONS_WINDOW_DAYS + 10));
    const position: PositionActivity = {
      ...STANDARD,
      status: 'closed',
      opensAt: null,
      closesAt,
      updatedAt: closesAt,
      lastStatusChangeAt: null,
    };
    expect(isPositionActive(position, NOW)).toBe(false);
  });

  describe('senate', () => {
    const staleAppClose = new Date(NOW);
    staleAppClose.setDate(
      staleAppClose.getDate() - (MANAGED_POSITIONS_WINDOW_DAYS + 20),
    );

    it('uses the later of app close and nom close as the archive clock start', () => {
      const recentNomClose = new Date(NOW);
      recentNomClose.setDate(recentNomClose.getDate() - 5);

      const position: PositionActivity = {
        type: 'senate',
        status: 'closed',
        opensAt: null,
        closesAt: staleAppClose,
        nominationsStatus: 'closed',
        nominationsClosesAt: recentNomClose,
        updatedAt: staleAppClose,
        lastStatusChangeAt: null,
        lastNominationDecisionAt: null,
      };
      expect(isPositionActive(position, NOW)).toBe(true);
    });

    it('archives when both app close and nom close are stale', () => {
      const staleNomClose = new Date(NOW);
      staleNomClose.setDate(
        staleNomClose.getDate() - (MANAGED_POSITIONS_WINDOW_DAYS + 10),
      );

      const position: PositionActivity = {
        type: 'senate',
        status: 'closed',
        opensAt: null,
        closesAt: staleAppClose,
        nominationsStatus: 'closed',
        nominationsClosesAt: staleNomClose,
        updatedAt: staleAppClose,
        lastStatusChangeAt: null,
        lastNominationDecisionAt: null,
      };
      expect(isPositionActive(position, NOW)).toBe(false);
    });

    it('stays active when a recent nomination decision falls inside the window', () => {
      const recentDecision = new Date(NOW);
      recentDecision.setDate(recentDecision.getDate() - 7);

      const staleNomClose = new Date(NOW);
      staleNomClose.setDate(
        staleNomClose.getDate() - (MANAGED_POSITIONS_WINDOW_DAYS + 10),
      );

      const position: PositionActivity = {
        type: 'senate',
        status: 'closed',
        opensAt: null,
        closesAt: staleAppClose,
        nominationsStatus: 'closed',
        nominationsClosesAt: staleNomClose,
        updatedAt: staleAppClose,
        lastStatusChangeAt: null,
        lastNominationDecisionAt: recentDecision,
      };
      expect(isPositionActive(position, NOW)).toBe(true);
    });

    it('standard positions ignore lastNominationDecisionAt', () => {
      const recentDecision = new Date(NOW);
      recentDecision.setDate(recentDecision.getDate() - 7);

      const position: PositionActivity = {
        type: 'standard',
        status: 'closed',
        opensAt: null,
        closesAt: staleAppClose,
        nominationsStatus: 'draft',
        nominationsClosesAt: null,
        updatedAt: staleAppClose,
        lastStatusChangeAt: null,
        lastNominationDecisionAt: recentDecision,
      };
      expect(isPositionActive(position, NOW)).toBe(false);
    });
  });
});

describe('getNominationAvailability', () => {
  it('is unavailable for a standard position', () => {
    const position: NominationWindow = {
      type: 'standard',
      status: 'open',
      nominationsStatus: 'open',
      nominationsOpensAt: null,
      nominationsClosesAt: null,
    };
    expect(getNominationAvailability(position, NOW)).toBe('unavailable');
  });

  it('is unavailable when position status is not open', () => {
    const position: NominationWindow = {
      type: 'senate',
      status: 'closed',
      nominationsStatus: 'open',
      nominationsOpensAt: null,
      nominationsClosesAt: null,
    };
    expect(getNominationAvailability(position, NOW)).toBe('unavailable');
  });

  it('is unavailable when nomination window is not open (draft)', () => {
    const position: NominationWindow = {
      type: 'senate',
      status: 'open',
      nominationsStatus: 'draft',
      nominationsOpensAt: null,
      nominationsClosesAt: null,
    };
    expect(getNominationAvailability(position, NOW)).toBe('unavailable');
  });

  it('is accepting when position and nominations are open with no dates', () => {
    const position: NominationWindow = {
      type: 'senate',
      status: 'open',
      nominationsStatus: 'open',
      nominationsOpensAt: null,
      nominationsClosesAt: null,
    };
    expect(getNominationAvailability(position, NOW)).toBe('accepting');
  });

  it('is upcoming when nominationsOpensAt is in the future', () => {
    const opensAt = new Date(NOW);
    opensAt.setDate(opensAt.getDate() + 5);
    const position: NominationWindow = {
      type: 'senate',
      status: 'open',
      nominationsStatus: 'open',
      nominationsOpensAt: opensAt,
      nominationsClosesAt: null,
    };
    expect(getNominationAvailability(position, NOW)).toBe('upcoming');
  });

  it('is closed_by_date once now passes nominationsClosesAt', () => {
    const closesAt = new Date(NOW.getTime() - 1);
    const position: NominationWindow = {
      type: 'senate',
      status: 'open',
      nominationsStatus: 'open',
      nominationsOpensAt: null,
      nominationsClosesAt: closesAt,
    };
    expect(getNominationAvailability(position, NOW)).toBe('closed_by_date');
  });

  it('is unavailable when position is closed even if nominations are open', () => {
    const position: NominationWindow = {
      type: 'senate',
      status: 'closed',
      nominationsStatus: 'open',
      nominationsOpensAt: null,
      nominationsClosesAt: null,
    };
    expect(getNominationAvailability(position, NOW)).toBe('unavailable');
  });
});

function row(overrides: Partial<ManagedPositionRow> = {}): ManagedPositionRow {
  return {
    status: 'open',
    opensAt: null,
    closesAt: null,
    updatedAt: NOW,
    title: 'Untitled',
    ...overrides,
  };
}

describe('groupManagedPositions', () => {
  it('groups an open position past its closesAt as closed, matching its badge', () => {
    const closesAt = new Date(NOW.getTime() - 1);
    const position = row({ status: 'open', closesAt });
    const { open, closed, draft } = groupManagedPositions([position], NOW);
    expect(open).toEqual([]);
    expect(closed).toEqual([position]);
    expect(draft).toEqual([]);
  });

  it('groups a draft with any dates as draft, never open or closed', () => {
    const opensAt = new Date(NOW.getTime() - 1000);
    const closesAt = new Date(NOW.getTime() + 1000);
    const position = row({ status: 'draft', opensAt, closesAt });
    const { open, closed, draft } = groupManagedPositions([position], NOW);
    expect(open).toEqual([]);
    expect(closed).toEqual([]);
    expect(draft).toEqual([position]);
  });

  it('orders open by closesAt ascending, nulls last, then opensAt, then title', () => {
    const soonest = row({
      title: 'Soonest',
      closesAt: new Date(NOW.getTime() + 1000),
    });
    const later = row({
      title: 'Later',
      closesAt: new Date(NOW.getTime() + 2000),
    });
    const noCloseA = row({ title: 'B no close' });
    const noCloseB = row({ title: 'A no close' });
    const { open } = groupManagedPositions(
      [noCloseA, later, noCloseB, soonest],
      NOW,
    );
    expect(open.map((p) => p.title)).toEqual([
      'Soonest',
      'Later',
      'A no close',
      'B no close',
    ]);
  });

  it('orders closed by closesAt descending, falling back to updatedAt when closesAt is null', () => {
    const recentClose = row({
      status: 'closed',
      title: 'Recent close',
      closesAt: new Date(NOW.getTime() - 1000),
    });
    const olderClose = row({
      status: 'closed',
      title: 'Older close',
      closesAt: new Date(NOW.getTime() - 2000),
    });
    const manuallyClosed = row({
      status: 'closed',
      title: 'Manually closed',
      closesAt: null,
      updatedAt: new Date(NOW.getTime() - 500),
    });
    const { closed } = groupManagedPositions(
      [olderClose, manuallyClosed, recentClose],
      NOW,
    );
    expect(closed.map((p) => p.title)).toEqual([
      'Manually closed',
      'Recent close',
      'Older close',
    ]);
  });

  it('orders draft by opensAt ascending, nulls last, then updatedAt descending', () => {
    const soonest = row({
      status: 'draft',
      title: 'Soonest',
      opensAt: new Date(NOW.getTime() + 1000),
    });
    const later = row({
      status: 'draft',
      title: 'Later',
      opensAt: new Date(NOW.getTime() + 2000),
    });
    const noOpenNewer = row({
      status: 'draft',
      title: 'No open, newer',
      updatedAt: new Date(NOW.getTime() + 100),
    });
    const noOpenOlder = row({
      status: 'draft',
      title: 'No open, older',
      updatedAt: new Date(NOW.getTime() - 100),
    });
    const { draft } = groupManagedPositions(
      [noOpenOlder, later, noOpenNewer, soonest],
      NOW,
    );
    expect(draft.map((p) => p.title)).toEqual([
      'Soonest',
      'Later',
      'No open, newer',
      'No open, older',
    ]);
  });
});

describe('orderManagedPositions', () => {
  it('never interleaves groups — flattens open, then closed, then draft', () => {
    const openPosition = row({ status: 'open', title: 'Open' });
    const closedPosition = row({ status: 'closed', title: 'Closed' });
    const draftPosition = row({ status: 'draft', title: 'Draft' });
    const result = orderManagedPositions(
      [draftPosition, closedPosition, openPosition],
      NOW,
    );
    expect(result).toEqual([openPosition, closedPosition, draftPosition]);
  });
});

describe('canReviewPosition', () => {
  it('lets an admin through regardless of the manager list', () => {
    expect(canReviewPosition({ id: 'admin-1', isAdmin: true }, [])).toBe(true);
  });

  it('lets a manager through when their id is in the list', () => {
    expect(
      canReviewPosition({ id: 'mgr-1', isAdmin: false }, ['mgr-1', 'mgr-2']),
    ).toBe(true);
  });

  it('denies a manager whose id is not in the list', () => {
    expect(
      canReviewPosition({ id: 'mgr-3', isAdmin: false }, ['mgr-1', 'mgr-2']),
    ).toBe(false);
  });
});

describe('formatTableCount', () => {
  it('shows a bare count when nothing is hidden', () => {
    expect(formatTableCount({ shown: 5, total: 5, noun: 'application' })).toBe(
      '5 applications',
    );
  });

  it('uses the singular noun for a total of one', () => {
    expect(formatTableCount({ shown: 1, total: 1, noun: 'application' })).toBe(
      '1 application',
    );
  });

  it('shows "shown / total" when filtered', () => {
    expect(
      formatTableCount({
        shown: 3,
        total: 10,
        noun: 'application',
        isFiltered: true,
      }),
    ).toBe('3 / 10 applications');
  });

  it('supports an irregular plural noun', () => {
    expect(
      formatTableCount({
        shown: 2,
        total: 2,
        noun: 'query',
        pluralNoun: 'queries',
      }),
    ).toBe('2 queries');
  });
});

describe('getPaginationRange', () => {
  it('returns every page when there are 7 or fewer', () => {
    expect(getPaginationRange(1, 5)).toEqual([1, 2, 3, 4, 5]);
    expect(getPaginationRange(4, 7)).toEqual([1, 2, 3, 4, 5, 6, 7]);
  });

  it('windows around the current page with ellipses at both ends', () => {
    expect(getPaginationRange(5, 20)).toEqual([
      1,
      'ellipsis',
      4,
      5,
      6,
      'ellipsis',
      20,
    ]);
  });

  it('fills a gap of exactly one page instead of an ellipsis', () => {
    expect(getPaginationRange(4, 20)).toEqual([1, 2, 3, 4, 5, 'ellipsis', 20]);
  });

  it('has no leading ellipsis near the first page', () => {
    expect(getPaginationRange(1, 20)).toEqual([1, 2, 'ellipsis', 20]);
  });

  it('has no trailing ellipsis near the last page', () => {
    expect(getPaginationRange(20, 20)).toEqual([1, 'ellipsis', 19, 20]);
  });
});

describe('formatPaginationSummary', () => {
  it('shows a bare count when everything fits on one page', () => {
    expect(
      formatPaginationSummary({
        rangeStart: 1,
        rangeEnd: 18,
        total: 18,
        noun: 'application',
      }),
    ).toBe('18 applications');
  });

  it('uses the singular noun for a total of one', () => {
    expect(
      formatPaginationSummary({
        rangeStart: 1,
        rangeEnd: 1,
        total: 1,
        noun: 'application',
      }),
    ).toBe('1 application');
  });

  it('marks a single-page result as matching when filtered', () => {
    expect(
      formatPaginationSummary({
        rangeStart: 1,
        rangeEnd: 18,
        total: 18,
        noun: 'application',
        isFiltered: true,
      }),
    ).toBe('18 matching applications');
  });

  it('shows the range across multiple pages', () => {
    expect(
      formatPaginationSummary({
        rangeStart: 51,
        rangeEnd: 100,
        total: 412,
        noun: 'application',
      }),
    ).toBe('Showing 51–100 of 412 applications');
  });

  it('marks a multi-page range as matching when filtered', () => {
    expect(
      formatPaginationSummary({
        rangeStart: 1,
        rangeEnd: 50,
        total: 137,
        noun: 'application',
        isFiltered: true,
      }),
    ).toBe('Showing 1–50 of 137 matching applications');
  });
});

describe('formatMultiSelectSummary', () => {
  const options = [
    { value: 'a', label: 'Alpha' },
    { value: 'b', label: 'Beta' },
  ];

  it('returns the placeholder when nothing is selected', () => {
    expect(
      formatMultiSelectSummary({
        values: [],
        options,
        placeholder: 'All positions',
        noun: 'position',
      }),
    ).toBe('All positions');
  });

  it('returns the single option label', () => {
    expect(
      formatMultiSelectSummary({
        values: ['a'],
        options,
        placeholder: 'All positions',
        noun: 'position',
      }),
    ).toBe('Alpha');
  });

  it('falls back to unknownLabel for a value absent from options', () => {
    expect(
      formatMultiSelectSummary({
        values: ['ghost'],
        options,
        unknownLabel: 'Unknown applicant',
        placeholder: 'All applicants',
        noun: 'applicant',
      }),
    ).toBe('Unknown applicant');
  });

  it('pluralizes the count for two or more', () => {
    expect(
      formatMultiSelectSummary({
        values: ['a', 'b'],
        options,
        placeholder: 'All statuses',
        noun: 'status',
        pluralNoun: 'statuses',
      }),
    ).toBe('2 statuses');
  });
});

describe('getApplicationViewMode', () => {
  it('is merged with no statuses', () => {
    expect(getApplicationViewMode([])).toBe('merged');
    expect(getApplicationViewMode()).toBe('merged');
  });

  it('is drafts for exactly draft', () => {
    expect(getApplicationViewMode(['draft'])).toBe('drafts');
  });

  it('is submitted with no draft in the mix', () => {
    expect(getApplicationViewMode(['applied', 'accepted'])).toBe('submitted');
  });

  it('is merged for a mixed draft + submitted selection', () => {
    expect(getApplicationViewMode(['draft', 'applied'])).toBe('merged');
  });
});

describe('getPaginationBounds', () => {
  it('floors totalPages at 1 for an empty set', () => {
    const bounds = getPaginationBounds({ total: 0, page: 1, pageSize: 50 });
    expect(bounds).toEqual({
      totalPages: 1,
      currentPage: 1,
      rangeStart: 0,
      rangeEnd: 0,
    });
  });

  it('clamps a stale page past the last page', () => {
    const bounds = getPaginationBounds({ total: 55, page: 999, pageSize: 50 });
    expect(bounds.currentPage).toBe(2);
    expect(bounds.totalPages).toBe(2);
    expect(bounds.rangeStart).toBe(51);
    expect(bounds.rangeEnd).toBe(55);
  });

  it('reports the range for a mid-set page', () => {
    const bounds = getPaginationBounds({ total: 120, page: 2, pageSize: 50 });
    expect(bounds).toEqual({
      totalPages: 3,
      currentPage: 2,
      rangeStart: 51,
      rangeEnd: 100,
    });
  });
});

describe('getEmailLogTimestamp', () => {
  const scheduledAt = new Date('2026-01-01T00:00:00Z');
  const sentAt = new Date('2026-01-02T00:00:00Z');
  const deliveredAt = new Date('2026-01-03T00:00:00Z');
  const createdAt = new Date('2025-12-31T00:00:00Z');

  it('delivered prefers deliveredAt, falling back to sentAt then createdAt', () => {
    expect(
      getEmailLogTimestamp({
        status: 'delivered',
        scheduledAt: null,
        sentAt,
        deliveredAt,
        createdAt,
      }),
    ).toEqual({ date: deliveredAt, label: 'Delivered' });
    expect(
      getEmailLogTimestamp({
        status: 'delivered',
        scheduledAt: null,
        sentAt,
        deliveredAt: null,
        createdAt,
      }),
    ).toEqual({ date: sentAt, label: 'Delivered' });
    expect(
      getEmailLogTimestamp({
        status: 'delivered',
        scheduledAt: null,
        sentAt: null,
        deliveredAt: null,
        createdAt,
      }),
    ).toEqual({ date: createdAt, label: 'Delivered' });
  });

  it('scheduled prefers scheduledAt, falling back to createdAt', () => {
    expect(
      getEmailLogTimestamp({
        status: 'scheduled',
        scheduledAt,
        sentAt: null,
        deliveredAt: null,
        createdAt,
      }),
    ).toEqual({ date: scheduledAt, label: 'Scheduled for' });
    expect(
      getEmailLogTimestamp({
        status: 'scheduled',
        scheduledAt: null,
        sentAt: null,
        deliveredAt: null,
        createdAt,
      }),
    ).toEqual({ date: createdAt, label: 'Scheduled for' });
  });

  it.each(['sent', 'bounced', 'complained', 'suppressed'] as const)(
    '%s prefers sentAt, falling back to createdAt',
    (status) => {
      expect(
        getEmailLogTimestamp({
          status,
          scheduledAt: null,
          sentAt,
          deliveredAt: null,
          createdAt,
        }),
      ).toEqual({ date: sentAt, label: 'Sent' });
      expect(
        getEmailLogTimestamp({
          status,
          scheduledAt: null,
          sentAt: null,
          deliveredAt: null,
          createdAt,
        }),
      ).toEqual({ date: createdAt, label: 'Sent' });
    },
  );

  it('failed always uses createdAt, labeled Attempted', () => {
    expect(
      getEmailLogTimestamp({
        status: 'failed',
        scheduledAt: null,
        sentAt,
        deliveredAt: null,
        createdAt,
      }),
    ).toEqual({ date: createdAt, label: 'Attempted' });
  });

  it('cancelled always uses createdAt', () => {
    expect(
      getEmailLogTimestamp({
        status: 'cancelled',
        scheduledAt: null,
        sentAt,
        deliveredAt: null,
        createdAt,
      }),
    ).toEqual({ date: createdAt, label: 'Cancelled' });
  });
});

describe('formatBounceType', () => {
  it('passes Permanent and Transient through', () => {
    expect(formatBounceType('Permanent')).toBe('Permanent');
    expect(formatBounceType('Transient')).toBe('Transient');
  });

  it('passes an unknown provider string through verbatim', () => {
    expect(formatBounceType('Undetermined')).toBe('Undetermined');
  });

  it('returns null for null or blank', () => {
    expect(formatBounceType(null)).toBeNull();
    expect(formatBounceType('')).toBeNull();
    expect(formatBounceType('   ')).toBeNull();
  });
});

const shortAnswerQuestion: AnswerQuestion = {
  id: 'q1',
  label: 'Q',
  type: 'short_answer',
  required: true,
  options: [],
  allowOther: false,
  format: null,
};

const singleChoiceQuestion: AnswerQuestion = {
  id: 'q2',
  label: 'Q',
  type: 'single_choice',
  required: true,
  options: ['a', 'b'],
  allowOther: false,
  format: null,
};

const singleChoiceOtherQuestion: AnswerQuestion = {
  ...singleChoiceQuestion,
  allowOther: true,
};

const multipleChoiceQuestion: AnswerQuestion = {
  id: 'q3',
  label: 'Q',
  type: 'multiple_choice',
  required: true,
  options: ['a', 'b'],
  allowOther: false,
  format: null,
};

const multipleChoiceOtherQuestion: AnswerQuestion = {
  ...multipleChoiceQuestion,
  allowOther: true,
};

describe('partitionAnswerValue', () => {
  it('splits a single-value question at index 1', () => {
    expect(partitionAnswerValue(shortAnswerQuestion, ['hi', 'stray'])).toEqual({
      fitted: ['hi'],
      orphaned: ['stray'],
    });
  });

  it('single_choice without allowOther orphans a non-option value', () => {
    expect(partitionAnswerValue(singleChoiceQuestion, ['c'])).toEqual({
      fitted: [],
      orphaned: ['c'],
    });
  });

  it('single_choice without allowOther fits a current option', () => {
    expect(partitionAnswerValue(singleChoiceQuestion, ['a'])).toEqual({
      fitted: ['a'],
      orphaned: [],
    });
  });

  it('single_choice with allowOther treats entry 0 as fitted regardless', () => {
    expect(
      partitionAnswerValue(singleChoiceOtherQuestion, ['freeform']),
    ).toEqual({ fitted: ['freeform'], orphaned: [] });
  });

  it('multiple_choice without allowOther keeps only current options', () => {
    expect(partitionAnswerValue(multipleChoiceQuestion, ['a', 'c'])).toEqual({
      fitted: ['a'],
      orphaned: ['c'],
    });
  });

  it('multiple_choice with allowOther fits options plus one "Other" entry', () => {
    expect(
      partitionAnswerValue(multipleChoiceOtherQuestion, [
        'a',
        'other1',
        'other2',
      ]),
    ).toEqual({ fitted: ['a', 'other1'], orphaned: ['other2'] });
  });
});

describe('isAnswered', () => {
  it('is true when the fitted part is non-empty', () => {
    expect(isAnswered(shortAnswerQuestion, ['hi'])).toBe(true);
  });

  it('is false when everything orphans', () => {
    expect(isAnswered(singleChoiceQuestion, ['c'])).toBe(false);
  });

  it('is false for an empty value', () => {
    expect(isAnswered(shortAnswerQuestion, [])).toBe(false);
  });
});

const fileUploadQuestion: AnswerQuestion = {
  id: 'q4',
  label: 'Q',
  type: 'file_upload',
  required: true,
  options: [],
  allowOther: false,
  format: null,
};

const optionalShortAnswerQuestion: AnswerQuestion = {
  ...shortAnswerQuestion,
  id: 'q5',
  required: false,
};

describe('calculateAnswerCompletion', () => {
  it('is 0% when none are answered', () => {
    expect(calculateAnswerCompletion([shortAnswerQuestion], new Map())).toEqual(
      { answeredCount: 0, requiredCount: 1, percent: 0 },
    );
  });

  it('is 100% when all required questions are answered', () => {
    expect(
      calculateAnswerCompletion(
        [shortAnswerQuestion],
        new Map([['q1', ['hi']]]),
      ),
    ).toEqual({ answeredCount: 1, requiredCount: 1, percent: 100 });
  });

  it('rounds a partial count but never to the 100/0 clamps', () => {
    const questions = Array.from({ length: 3 }, (_, i) => ({
      ...shortAnswerQuestion,
      id: `q${i}`,
    }));
    const values = new Map([['q0', ['hi']]]);
    // 1/3 rounds to 33%, well clear of either clamp.
    expect(calculateAnswerCompletion(questions, values)).toEqual({
      answeredCount: 1,
      requiredCount: 3,
      percent: 33,
    });
  });

  it('never reports 100% unless every required question is answered', () => {
    const questions = Array.from({ length: 200 }, (_, i) => ({
      ...shortAnswerQuestion,
      id: `q${i}`,
    }));
    const values = new Map(questions.slice(0, 199).map((q) => [q.id, ['hi']]));
    // 199/200 rounds to 100 — clamped to 99 since one is still unanswered.
    expect(calculateAnswerCompletion(questions, values)).toEqual({
      answeredCount: 199,
      requiredCount: 200,
      percent: 99,
    });
  });

  it('never reports 0% while at least one required question is answered', () => {
    const questions = Array.from({ length: 200 }, (_, i) => ({
      ...shortAnswerQuestion,
      id: `q${i}`,
    }));
    const values = new Map([['q0', ['hi']]]);
    // 1/200 rounds to 0 — clamped to 1 since one is answered.
    expect(calculateAnswerCompletion(questions, values)).toEqual({
      answeredCount: 1,
      requiredCount: 200,
      percent: 1,
    });
  });

  it('is 100% with no NaN when there are no required questions', () => {
    expect(
      calculateAnswerCompletion([optionalShortAnswerQuestion], new Map()),
    ).toEqual({ answeredCount: 0, requiredCount: 0, percent: 100 });
  });

  it('an unanswered optional question does not affect the denominator', () => {
    expect(
      calculateAnswerCompletion(
        [shortAnswerQuestion, optionalShortAnswerQuestion],
        new Map([['q1', ['hi']]]),
      ),
    ).toEqual({ answeredCount: 1, requiredCount: 1, percent: 100 });
  });

  it('an empty-string value does not count as answered', () => {
    expect(
      calculateAnswerCompletion([shortAnswerQuestion], new Map([['q1', []]])),
    ).toEqual({ answeredCount: 0, requiredCount: 1, percent: 0 });
  });

  it('a file_upload value counts as answered', () => {
    expect(
      calculateAnswerCompletion(
        [fileUploadQuestion],
        new Map([['q4', ['https://blob.example/file']]]),
      ),
    ).toEqual({ answeredCount: 1, requiredCount: 1, percent: 100 });
  });

  it('counts a global answered only through the resolved profile fallback', () => {
    const resolved = resolveGlobalAnswerValues(
      ['q1'],
      [],
      [{ globalQuestionId: 'q1', value: ['profile answer'] }],
    );
    expect(calculateAnswerCompletion([shortAnswerQuestion], resolved)).toEqual({
      answeredCount: 1,
      requiredCount: 1,
      percent: 100,
    });
  });
});

describe('answerFieldIds', () => {
  it('derives every id from the question id', () => {
    expect(answerFieldIds('q1')).toEqual({
      labelId: 'q1-label',
      inputId: 'q1-input',
      errorId: 'q1-error',
      noticeId: 'q1-mismatch',
      statusId: 'q1-status',
    });
  });
});

describe('splitOtherAnswer', () => {
  const options = { options: ['a', 'b'] };

  it('splits checked options from a trailing "Other" entry', () => {
    expect(splitOtherAnswer(options, ['a', 'freeform'])).toEqual({
      selectedOptions: ['a'],
      otherText: 'freeform',
    });
  });

  it('finds an entry not among the options as the "Other" text', () => {
    expect(splitOtherAnswer(options, ['b', 'typed'])).toEqual({
      selectedOptions: ['b'],
      otherText: 'typed',
    });
  });

  it('treats an option literally named "Other" as a normal option', () => {
    expect(splitOtherAnswer({ options: ['a', 'Other'] }, ['Other'])).toEqual({
      selectedOptions: ['Other'],
      otherText: '',
    });
  });

  it('returns an empty otherText when nothing orphans', () => {
    expect(splitOtherAnswer(options, ['a', 'b'])).toEqual({
      selectedOptions: ['a', 'b'],
      otherText: '',
    });
  });
});

describe('isError', () => {
  it('is true for a result with an error key', () => {
    expect(isError({ error: 'oops' })).toBe(true);
  });

  it('is false for a plain value', () => {
    expect(isError('ok')).toBe(false);
  });

  it('is false for null and undefined', () => {
    expect(isError(null)).toBe(false);
    expect(isError(undefined)).toBe(false);
  });
});

describe('summarizeBulkStatusChange', () => {
  it('has no skipped label when nothing is skipped', () => {
    expect(
      summarizeBulkStatusChange(
        [{ status: 'applied' }, { status: 'reviewing' }],
        'accepted',
      ),
    ).toEqual({
      forwardCount: 2,
      backwardCount: 0,
      finalDecisionCount: 0,
      skippedCount: 0,
      eligibleCount: 2,
      skippedLabel: null,
      applicantVisible: true,
    });
  });

  it('skips draft, withdrawn, and rows already at the target', () => {
    expect(
      summarizeBulkStatusChange(
        [
          { status: 'draft' },
          { status: 'withdrawn' },
          { status: 'reached_out' },
        ],
        'reached_out',
      ),
    ).toEqual({
      forwardCount: 0,
      backwardCount: 0,
      finalDecisionCount: 0,
      skippedCount: 3,
      eligibleCount: 0,
      skippedLabel: '3 skipped — drafts, withdrawn, or already Reached out.',
      applicantVisible: false,
    });
  });

  it('counts a currently-decided row as a final decision, not forward/backward', () => {
    expect(
      summarizeBulkStatusChange([{ status: 'accepted' }], 'reviewing'),
    ).toEqual({
      forwardCount: 0,
      backwardCount: 0,
      finalDecisionCount: 1,
      skippedCount: 0,
      eligibleCount: 1,
      skippedLabel: null,
      applicantVisible: true,
    });
  });

  it('splits a mixed selection into forward, backward, final decision and skipped', () => {
    expect(
      summarizeBulkStatusChange(
        [
          { status: 'applied' },
          { status: 'reviewing' },
          { status: 'accepted' },
          { status: 'draft' },
        ],
        'reached_out',
      ),
    ).toEqual({
      forwardCount: 1,
      backwardCount: 1,
      finalDecisionCount: 1,
      skippedCount: 1,
      eligibleCount: 3,
      skippedLabel: '1 skipped — drafts, withdrawn, or already Reached out.',
      applicantVisible: true,
    });
  });

  it('is applicant-visible when the target is a decision, even with nothing to reverse', () => {
    expect(
      summarizeBulkStatusChange([{ status: 'applied' }], 'rejected')
        .applicantVisible,
    ).toBe(true);
  });

  it('is not applicant-visible for an unresolved target with no decisions in the batch', () => {
    expect(
      summarizeBulkStatusChange([{ status: 'applied' }], 'reviewing')
        .applicantVisible,
    ).toBe(false);
  });

  it('is applicant-visible for an unresolved target that reverses a decision', () => {
    expect(
      summarizeBulkStatusChange([{ status: 'rejected' }], 'reviewing')
        .applicantVisible,
    ).toBe(true);
  });
});

describe('getUserRoleTokens', () => {
  it('returns admin for an admin who manages nothing', () => {
    expect(getUserRoleTokens({ isAdmin: true, managedPositions: [] })).toEqual([
      'admin',
    ]);
  });

  it('returns manager for a non-admin who manages a position', () => {
    expect(
      getUserRoleTokens({ isAdmin: false, managedPositions: [{ id: 'p1' }] }),
    ).toEqual(['manager']);
  });

  it('returns both, admin first, for an admin who also manages a position', () => {
    expect(
      getUserRoleTokens({ isAdmin: true, managedPositions: [{ id: 'p1' }] }),
    ).toEqual(['admin', 'manager']);
  });

  it('returns no tokens for neither', () => {
    expect(getUserRoleTokens({ isAdmin: false, managedPositions: [] })).toEqual(
      [],
    );
  });
});

describe('getUserRoleRank', () => {
  it('ranks admin 0', () => {
    expect(getUserRoleRank({ isAdmin: true, managedPositions: [] })).toBe(0);
  });

  it('ranks manager 1', () => {
    expect(
      getUserRoleRank({ isAdmin: false, managedPositions: [{ id: 'p1' }] }),
    ).toBe(1);
  });

  it('ranks an admin who also manages by the higher (admin) rank', () => {
    expect(
      getUserRoleRank({ isAdmin: true, managedPositions: [{ id: 'p1' }] }),
    ).toBe(0);
  });

  it('ranks neither last', () => {
    expect(getUserRoleRank({ isAdmin: false, managedPositions: [] })).toBe(2);
  });
});

describe('isBypassAllowed', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('defaults to deny when VERCEL_ENV is unset', () => {
    vi.stubEnv('NODE_ENV', 'development');
    vi.stubEnv('VERCEL_ENV', undefined);
    expect(isBypassAllowed()).toBe(false);
  });

  it('allows local development', () => {
    vi.stubEnv('NODE_ENV', 'development');
    vi.stubEnv('VERCEL_ENV', 'development');
    expect(isBypassAllowed()).toBe(true);
  });

  it('denies a production build even with VERCEL_ENV=development', () => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('VERCEL_ENV', 'development');
    expect(isBypassAllowed()).toBe(false);
  });

  it.each(['preview', 'production'])('denies the deployed %s env', (env) => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('VERCEL_ENV', env);
    vi.stubEnv('ALLOW_DEV_BYPASS', undefined);
    expect(isBypassAllowed()).toBe(false);
  });

  it('allows a preview that opts in with ALLOW_DEV_BYPASS=1', () => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('VERCEL_ENV', 'preview');
    vi.stubEnv('ALLOW_DEV_BYPASS', '1');
    expect(isBypassAllowed()).toBe(true);
  });

  it.each([
    ['production', 'production'],
    ['an unset env', undefined],
  ])('ignores ALLOW_DEV_BYPASS on %s', (_label, env) => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('VERCEL_ENV', env);
    vi.stubEnv('ALLOW_DEV_BYPASS', '1');
    expect(isBypassAllowed()).toBe(false);
  });
});

describe('isSameIdSet', () => {
  it('is true for the same ids in a different order', () => {
    expect(isSameIdSet(['a', 'b', 'c'], ['c', 'a', 'b'])).toBe(true);
  });

  it('is false for a different length', () => {
    expect(isSameIdSet(['a', 'b'], ['a', 'b', 'c'])).toBe(false);
  });

  it('is false when an id is missing', () => {
    expect(isSameIdSet(['a', 'b', 'c'], ['a', 'b', 'd'])).toBe(false);
  });

  it('is false when an extra id is injected', () => {
    expect(isSameIdSet(['a', 'b'], ['a', 'c'])).toBe(false);
  });

  it('is false when either side has a duplicate', () => {
    expect(isSameIdSet(['a', 'a', 'b'], ['a', 'b', 'c'])).toBe(false);
    expect(isSameIdSet(['a', 'b', 'c'], ['a', 'a', 'b'])).toBe(false);
  });
});

describe('resolveGlobalAnswerValues', () => {
  it('falls back to the profile value when no application row exists', () => {
    const resolved = resolveGlobalAnswerValues(
      ['q1'],
      [],
      [{ globalQuestionId: 'q1', value: ['profile'] }],
    );
    expect(resolved.get('q1')).toEqual(['profile']);
  });

  it('keeps a deliberately cleared application row empty, not the profile value', () => {
    const resolved = resolveGlobalAnswerValues(
      ['q1'],
      [{ globalQuestionId: 'q1', value: [] }],
      [{ globalQuestionId: 'q1', value: ['profile'] }],
    );
    expect(resolved.get('q1')).toEqual([]);
  });

  it('prefers a non-empty application row over the profile value', () => {
    const resolved = resolveGlobalAnswerValues(
      ['q1'],
      [{ globalQuestionId: 'q1', value: ['application'] }],
      [{ globalQuestionId: 'q1', value: ['profile'] }],
    );
    expect(resolved.get('q1')).toEqual(['application']);
  });

  it('resolves to an empty array when neither row exists', () => {
    const resolved = resolveGlobalAnswerValues(['q1'], [], []);
    expect(resolved.get('q1')).toEqual([]);
  });

  it('resolves every requested question id independently', () => {
    const resolved = resolveGlobalAnswerValues(
      ['q1', 'q2'],
      [{ globalQuestionId: 'q1', value: [] }],
      [
        { globalQuestionId: 'q1', value: ['profile1'] },
        { globalQuestionId: 'q2', value: ['profile2'] },
      ],
    );
    expect(resolved.get('q1')).toEqual([]);
    expect(resolved.get('q2')).toEqual(['profile2']);
  });
});

describe('findDivergingGlobalAnswers', () => {
  it('returns nothing when every current value equals its profile value', () => {
    const result = findDivergingGlobalAnswers(
      ['q1'],
      new Map([['q1', ['same']]]),
      [{ globalQuestionId: 'q1', value: ['same'] }],
    );
    expect(result).toEqual([]);
  });

  it('is not diverging when both sides are empty, including no profile row at all', () => {
    const result = findDivergingGlobalAnswers(
      ['q1', 'q2'],
      new Map([
        ['q1', []],
        ['q2', []],
      ]),
      [{ globalQuestionId: 'q1', value: [] }],
    );
    expect(result).toEqual([]);
  });

  it('returns only the diverging ids, in questionIds order, with the profile value a revert would write', () => {
    const result = findDivergingGlobalAnswers(
      ['q1', 'q2', 'q3'],
      new Map([
        ['q1', ['changed']],
        ['q2', ['same']],
        ['q3', ['also changed']],
      ]),
      [
        { globalQuestionId: 'q1', value: ['profile1'] },
        { globalQuestionId: 'q2', value: ['same'] },
        { globalQuestionId: 'q3', value: ['profile3'] },
      ],
    );
    expect(result).toEqual([
      { questionId: 'q1', profileValue: ['profile1'] },
      { questionId: 'q3', profileValue: ['profile3'] },
    ]);
  });

  it('treats a different array order as diverging', () => {
    const result = findDivergingGlobalAnswers(
      ['q1'],
      new Map([['q1', ['b', 'a']]]),
      [{ globalQuestionId: 'q1', value: ['a', 'b'] }],
    );
    expect(result).toEqual([{ questionId: 'q1', profileValue: ['a', 'b'] }]);
  });

  it('treats a whitespace-only difference as diverging', () => {
    const result = findDivergingGlobalAnswers(
      ['q1'],
      new Map([['q1', ['Yes ']]]),
      [{ globalQuestionId: 'q1', value: ['Yes'] }],
    );
    expect(result).toEqual([{ questionId: 'q1', profileValue: ['Yes'] }]);
  });

  it('diverges with an empty profileValue when no profile row exists but the current value is non-empty', () => {
    const result = findDivergingGlobalAnswers(
      ['q1'],
      new Map([['q1', ['answered']]]),
      [],
    );
    expect(result).toEqual([{ questionId: 'q1', profileValue: [] }]);
  });
});

describe('getUserName', () => {
  it('returns null for a null name', () => {
    expect(getUserName({ name: null })).toBeNull();
  });

  it('returns null for an empty string', () => {
    expect(getUserName({ name: '' })).toBeNull();
  });

  it('returns null for a whitespace-only name', () => {
    expect(getUserName({ name: '   ' })).toBeNull();
  });

  it('returns a real name unchanged', () => {
    expect(getUserName({ name: 'Ada Lovelace' })).toBe('Ada Lovelace');
  });

  it('trims surrounding whitespace', () => {
    expect(getUserName({ name: '  Ada Lovelace  ' })).toBe('Ada Lovelace');
  });
});

describe('displayUserName', () => {
  it('falls back to email when the name is null', () => {
    expect(displayUserName({ name: null, email: 'ada@example.com' })).toBe(
      'ada@example.com',
    );
  });

  it('falls back to email when the name is blank', () => {
    expect(displayUserName({ name: '   ', email: 'ada@example.com' })).toBe(
      'ada@example.com',
    );
  });

  it('prefers a real name over the email', () => {
    expect(
      displayUserName({ name: 'Ada Lovelace', email: 'ada@example.com' }),
    ).toBe('Ada Lovelace');
  });
});

describe('getApplicantName', () => {
  it('prefers the frozen applicantName over the live user name', () => {
    expect(
      getApplicantName({
        applicantName: 'Frozen Name',
        user: { name: 'Live Name' },
      }),
    ).toBe('Frozen Name');
  });

  it('falls back to the live user name when applicantName is blank', () => {
    expect(
      getApplicantName({ applicantName: '   ', user: { name: 'Live Name' } }),
    ).toBe('Live Name');
  });

  it('falls back to the live user name when applicantName is null', () => {
    expect(
      getApplicantName({ applicantName: null, user: { name: 'Live Name' } }),
    ).toBe('Live Name');
  });

  it('returns null when neither name is set', () => {
    expect(
      getApplicantName({ applicantName: '', user: { name: null } }),
    ).toBeNull();
  });
});

describe('getEmailLogDescription', () => {
  it('describes a permanent bounce', () => {
    expect(
      getEmailLogDescription({ status: 'bounced', bounceType: 'Permanent' }),
    ).toBe(
      'The address rejected it permanently — the recipient did not receive this.',
    );
  });

  it('describes a transient bounce', () => {
    expect(
      getEmailLogDescription({ status: 'bounced', bounceType: 'Transient' }),
    ).toBe('Temporarily undeliverable — the recipient did not receive this.');
  });

  it('describes a bounce with no bounceType', () => {
    expect(
      getEmailLogDescription({ status: 'bounced', bounceType: null }),
    ).toBe('This could not be delivered.');
  });

  it('returns the scheduled sentence', () => {
    expect(
      getEmailLogDescription({ status: 'scheduled', bounceType: null }),
    ).toBe(
      "Not sent yet. Changing this application's status again cancels it.",
    );
  });

  it('returns the sent sentence', () => {
    expect(getEmailLogDescription({ status: 'sent', bounceType: null })).toBe(
      'Handed off to the email provider — delivery not confirmed yet.',
    );
  });

  it('returns the cancelled sentence', () => {
    expect(
      getEmailLogDescription({ status: 'cancelled', bounceType: null }),
    ).toBe('Cancelled before it was sent.');
  });

  it('returns null for delivered', () => {
    expect(
      getEmailLogDescription({ status: 'delivered', bounceType: null }),
    ).toBeNull();
  });
});

describe('getEmailLogOccurredAt', () => {
  const scheduledAt = new Date('2026-01-01T00:00:00Z');
  const sentAt = new Date('2026-01-02T00:00:00Z');
  const deliveredAt = new Date('2026-01-03T00:00:00Z');
  const createdAt = new Date('2025-12-31T00:00:00Z');

  it('picks scheduledAt for scheduled', () => {
    expect(
      getEmailLogOccurredAt({
        status: 'scheduled',
        scheduledAt,
        sentAt: null,
        deliveredAt: null,
        createdAt,
      }),
    ).toBe(scheduledAt);
  });

  it('picks deliveredAt for delivered', () => {
    expect(
      getEmailLogOccurredAt({
        status: 'delivered',
        scheduledAt: null,
        sentAt,
        deliveredAt,
        createdAt,
      }),
    ).toBe(deliveredAt);
  });

  it('picks sentAt for sent', () => {
    expect(
      getEmailLogOccurredAt({
        status: 'sent',
        scheduledAt: null,
        sentAt,
        deliveredAt: null,
        createdAt,
      }),
    ).toBe(sentAt);
  });

  it('picks createdAt for failed', () => {
    expect(
      getEmailLogOccurredAt({
        status: 'failed',
        scheduledAt: null,
        sentAt: null,
        deliveredAt: null,
        createdAt,
      }),
    ).toBe(createdAt);
  });

  it('picks createdAt for cancelled', () => {
    expect(
      getEmailLogOccurredAt({
        status: 'cancelled',
        scheduledAt: null,
        sentAt: null,
        deliveredAt: null,
        createdAt,
      }),
    ).toBe(createdAt);
  });

  it('falls back to createdAt when the preferred column is null', () => {
    expect(
      getEmailLogOccurredAt({
        status: 'scheduled',
        scheduledAt: null,
        sentAt: null,
        deliveredAt: null,
        createdAt,
      }),
    ).toBe(createdAt);

    expect(
      getEmailLogOccurredAt({
        status: 'delivered',
        scheduledAt: null,
        sentAt: null,
        deliveredAt: null,
        createdAt,
      }),
    ).toBe(createdAt);
  });
});

describe('getFirstName', () => {
  it('returns the first word of a multi-word name', () => {
    expect(getFirstName('Jane Doe')).toBe('Jane');
  });

  it('returns a single-word name as-is', () => {
    expect(getFirstName('Cher')).toBe('Cher');
  });

  it('returns undefined for an empty string', () => {
    expect(getFirstName('')).toBeUndefined();
  });

  it('returns undefined for null and undefined', () => {
    expect(getFirstName(null)).toBeUndefined();
    expect(getFirstName(undefined)).toBeUndefined();
  });
});

describe('getDecisionEmailWarning', () => {
  it('names the applicant when given', () => {
    expect(getDecisionEmailWarning('Jane')).toBe(
      'Jane will be emailed in 10 seconds. Undo on the confirmation toast and nothing is sent.',
    );
  });

  it('falls back to "The applicant" with no name', () => {
    expect(getDecisionEmailWarning()).toBe(
      'The applicant will be emailed in 10 seconds. Undo on the confirmation toast and nothing is sent.',
    );
  });
});

describe('getBulkDecisionEmailWarning', () => {
  it('uses singular copy for one recipient', () => {
    const warning = getBulkDecisionEmailWarning(1, 'Accepted');
    expect(warning.lead).toBe('1 application will be emailed.');
    expect(warning.detail).toContain('Accepted');
    expect(warning.detail).toContain('Undo within 10 seconds to cancel.');
  });

  it('uses plural copy with the count for several recipients', () => {
    const warning = getBulkDecisionEmailWarning(23, 'Rejected');
    expect(warning.lead).toBe('23 applications will be emailed.');
    expect(warning.detail).toContain('Rejected');
  });
});

describe('classifyDecisionEmailStatus', () => {
  it('buckets scheduled as scheduled', () => {
    expect(classifyDecisionEmailStatus('scheduled')).toBe('scheduled');
  });

  it('buckets every dispatched-or-later status as sent', () => {
    for (const status of [
      'sent',
      'delivered',
      'bounced',
      'complained',
      'suppressed',
    ] as const)
      expect(classifyDecisionEmailStatus(status)).toBe('sent');
  });

  it('buckets cancelled and failed as null', () => {
    expect(classifyDecisionEmailStatus('cancelled')).toBeNull();
    expect(classifyDecisionEmailStatus('failed')).toBeNull();
  });
});

describe('countBulkEmailRecipients', () => {
  it('counts every row that is not skipped', () => {
    const rows = [
      { status: 'applied' as const },
      { status: 'reviewing' as const },
      { status: 'accepted' as const },
      { status: 'withdrawn' as const },
    ];
    expect(countBulkEmailRecipients(rows, 'rejected')).toBe(3);
  });

  it('excludes rows already at the target status', () => {
    const rows = [
      { status: 'rejected' as const },
      { status: 'applied' as const },
    ];
    expect(countBulkEmailRecipients(rows, 'rejected')).toBe(1);
  });
});

describe('getPublicStatusSince', () => {
  const FALLBACK = new Date('2026-01-01T00:00:00Z');
  const T0 = new Date('2026-01-02T00:00:00Z');
  const T1 = new Date('2026-01-03T00:00:00Z');
  const T2 = new Date('2026-01-04T00:00:00Z');

  it('collapses the in-review group, returning the applied event’s time', () => {
    const events = [
      { to: 'reviewing' as const, createdAt: T2 },
      { to: 'reached_out' as const, createdAt: T1 },
      { to: 'applied' as const, createdAt: T0 },
    ];
    expect(getPublicStatusSince('reviewing', events, FALLBACK)).toEqual(T0);
  });

  it('returns the accept time for reviewing -> accepted', () => {
    const events = [
      { to: 'accepted' as const, createdAt: T1 },
      { to: 'reviewing' as const, createdAt: T0 },
    ];
    expect(getPublicStatusSince('accepted', events, FALLBACK)).toEqual(T1);
  });

  it('returns the undo time for accepted undone back to reviewing', () => {
    const events = [
      { to: 'reviewing' as const, createdAt: T2 },
      { to: 'accepted' as const, createdAt: T1 },
      { to: 'reviewing' as const, createdAt: T0 },
    ];
    expect(getPublicStatusSince('reviewing', events, FALLBACK)).toEqual(T2);
  });

  it('returns the resubmit time for withdrawn -> resubmitted', () => {
    const events = [
      { to: 'applied' as const, createdAt: T1 },
      { to: 'withdrawn' as const, createdAt: T0 },
    ];
    expect(getPublicStatusSince('applied', events, FALLBACK)).toEqual(T1);
  });

  it('falls back with no events', () => {
    expect(getPublicStatusSince('applied', [], FALLBACK)).toEqual(FALLBACK);
  });

  it('falls back when the latest event no longer matches the current status', () => {
    const events = [{ to: 'reviewing' as const, createdAt: T1 }];
    expect(getPublicStatusSince('accepted', events, FALLBACK)).toEqual(
      FALLBACK,
    );
  });
});

describe('limitActivityItems', () => {
  it('returns all items when count is below the cap', () => {
    const items = Array.from({ length: 10 }, (_, i) => ({ id: i }));
    expect(limitActivityItems(items)).toEqual(items);
  });

  it('returns all items when count equals the cap exactly', () => {
    const items = Array.from({ length: ACTIVITY_MAX_ITEMS }, (_, i) => ({
      id: i,
    }));
    expect(limitActivityItems(items)).toHaveLength(ACTIVITY_MAX_ITEMS);
    expect(limitActivityItems(items)).toEqual(items);
  });

  it('returns exactly 50 items when count exceeds the cap', () => {
    const items = Array.from({ length: 75 }, (_, i) => ({ id: i }));
    const result = limitActivityItems(items);
    expect(result).toHaveLength(ACTIVITY_MAX_ITEMS);
    expect(result).toEqual(items.slice(0, ACTIVITY_MAX_ITEMS));
  });

  it('returns empty array for empty input', () => {
    expect(limitActivityItems([])).toEqual([]);
  });
});
