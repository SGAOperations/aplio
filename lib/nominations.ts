import type { NominationCountRow, NominationCounts } from '@/lib/types';

export function countNominations(
  rows: NominationCountRow[],
  requiredNominations: number,
): NominationCounts {
  const withStatus = (status: NominationCountRow['status']) =>
    rows.filter((row) => row.status === status);
  const communityCount = (matches: NominationCountRow[]) =>
    matches.filter((row) => row.constituencyType === 'community').length;

  const accepted = withStatus('accepted');
  const reviewing = withStatus('reviewing');
  const communityLimit = Math.floor(requiredNominations / 2);
  const acceptedCommunity = communityCount(accepted);
  const reviewingCommunity = communityCount(reviewing);

  return {
    accepted: accepted.length,
    reviewing: reviewing.length,
    rejected: withStatus('rejected').length,
    missing: Math.max(0, requiredNominations - accepted.length),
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
