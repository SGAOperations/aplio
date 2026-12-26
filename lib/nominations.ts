import type { NominationCountRow, NominationCounts } from '@/lib/types';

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
