import {
  NOMINATIONS_CLOSED_ERROR,
  NOMINATIONS_NOT_OPEN_MESSAGE,
  ORG_TIMEZONE,
} from '@/lib/constants';
import { formatInstant } from '@/lib/dates';
import type {
  NominationCountRow,
  NominationCounts,
  NominationPhase,
  NominationPosition,
} from '@/lib/types';
import { getNominationAvailability, isPositionActive } from '@/lib/utils';

// Shared by the form and its skeleton.
export const NOMINATION_FORM_CLASS = 'flex flex-col gap-4';
export const NOMINATION_GRID_CLASS = 'grid gap-4 md:grid-cols-2';

export function getNominationPhase(
  position: NominationPosition,
  now: Date = new Date(),
): NominationPhase {
  if (!isPositionActive(position, now)) return 'closed';

  const availability = getNominationAvailability(position, now);
  if (availability === 'accepting' || availability === 'upcoming')
    return availability;
  if (
    availability === 'unavailable' &&
    position.status !== 'closed' &&
    position.nominationsStatus === 'draft'
  )
    return 'not_open';
  return 'closed';
}

export function formatNominationDate(date: Date): string {
  return formatInstant(date, { precision: 'date', timeZone: ORG_TIMEZONE });
}

/** The sentence both the page and the action show outside the accepting phase. */
export function getNominationPhaseMessage(
  phase: Exclude<NominationPhase, 'accepting'>,
  opensAt: Date | null,
): string {
  if (phase === 'closed') return NOMINATIONS_CLOSED_ERROR;
  if (phase === 'upcoming' && opensAt)
    return `Nominations open on ${formatNominationDate(opensAt)}.`;
  return NOMINATIONS_NOT_OPEN_MESSAGE;
}

export function countNominations(
  rows: NominationCountRow[],
  requiredNominations: number,
): NominationCounts {
  const total = (
    status: NominationCountRow['status'],
    constituencyType?: NominationCountRow['constituencyType'],
  ) =>
    rows
      .filter(
        (row) =>
          row.status === status &&
          (!constituencyType || row.constituencyType === constituencyType),
      )
      .reduce((sum, row) => sum + row.count, 0);

  const accepted = total('accepted');
  const communityLimit = Math.floor(requiredNominations / 2);
  const acceptedCommunity = total('accepted', 'community');
  const reviewingCommunity = total('reviewing', 'community');

  return {
    accepted,
    reviewing: total('reviewing'),
    rejected: total('rejected'),
    missing: Math.max(0, requiredNominations - accepted),
    communityLimit,
    reviewingOverLimit: Math.max(
      0,
      Math.min(
        reviewingCommunity,
        acceptedCommunity + reviewingCommunity - communityLimit,
      ),
    ),
    acceptedOverLimit: Math.max(0, acceptedCommunity - communityLimit),
  };
}
