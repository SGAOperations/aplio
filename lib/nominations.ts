import type { NominationCountRow, NominationCounts } from '@/lib/types';

export function countNominations(
  rows: NominationCountRow[],
  requiredNominations: number,
): NominationCounts {
  let accepted = 0;
  let reviewing = 0;
  let rejected = 0;
  let acceptedCommunity = 0;
  let reviewingCommunity = 0;

  for (const row of rows) {
    if (row.status === 'accepted') {
      accepted++;
      if (row.constituencyType === 'community') acceptedCommunity++;
    } else if (row.status === 'reviewing') {
      reviewing++;
      if (row.constituencyType === 'community') reviewingCommunity++;
    } else {
      rejected++;
    }
  }

  const communityLimit = Math.floor(requiredNominations / 2);
  const missing = Math.max(0, requiredNominations - accepted);
  const reviewingOverLimit = Math.max(
    0,
    Math.min(
      reviewingCommunity,
      acceptedCommunity + reviewingCommunity - communityLimit,
    ),
  );
  const acceptedOverLimit = Math.max(0, acceptedCommunity - communityLimit);

  return {
    accepted,
    reviewing,
    rejected,
    missing,
    communityLimit,
    reviewingOverLimit,
    acceptedOverLimit,
  };
}
