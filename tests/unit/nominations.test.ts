import { describe, expect, it } from 'vitest';

import { countNominations } from '@/lib/nominations';
import type { NominationCountRow } from '@/lib/types';

function row(
  status: NominationCountRow['status'],
  constituencyType: NominationCountRow['constituencyType'],
): NominationCountRow {
  return { status, constituencyType };
}

const A = 'accepted';
const R = 'reviewing';
const X = 'rejected';
const AC = 'academic';
const CM = 'community';

describe('countNominations', () => {
  it('returns all zeroes for an empty list', () => {
    const result = countNominations([], 10);
    expect(result).toEqual({
      accepted: 0,
      reviewing: 0,
      rejected: 0,
      missing: 10,
      communityLimit: 5,
      reviewingOverLimit: 0,
      acceptedOverLimit: 0,
    });
  });

  it('counts accepted, reviewing, and rejected totals correctly', () => {
    const rows = [row(A, AC), row(A, CM), row(R, AC), row(X, CM)];
    const result = countNominations(rows, 4);
    expect(result.accepted).toBe(2);
    expect(result.reviewing).toBe(1);
    expect(result.rejected).toBe(1);
  });

  it('computes missing as max(0, required - accepted)', () => {
    expect(countNominations([row(A, AC)], 3).missing).toBe(2);
    expect(
      countNominations([row(A, AC), row(A, CM), row(A, AC)], 3).missing,
    ).toBe(0);
  });

  it('communityLimit is floor(required / 2)', () => {
    expect(countNominations([], 7).communityLimit).toBe(3);
    expect(countNominations([], 8).communityLimit).toBe(4);
    expect(countNominations([], 1).communityLimit).toBe(0);
  });

  it('worked example: required=15, 6 accepted community, 3 reviewing community', () => {
    // communityLimit = floor(15/2) = 7
    // accepted: 6 community + 4 academic = 10
    // reviewing: 3 community + 2 academic = 5
    // acceptedOverLimit = max(0, 6 - 7) = 0
    // reviewingOverLimit = max(0, min(3, 6+3-7)) = max(0, min(3, 2)) = 2
    // missing = max(0, 15 - 10) = 5
    const rows = [
      ...Array(6)
        .fill(null)
        .map(() => row(A, CM)),
      ...Array(4)
        .fill(null)
        .map(() => row(A, AC)),
      ...Array(3)
        .fill(null)
        .map(() => row(R, CM)),
      ...Array(2)
        .fill(null)
        .map(() => row(R, AC)),
    ];
    const result = countNominations(rows, 15);
    expect(result).toEqual({
      accepted: 10,
      reviewing: 5,
      rejected: 0,
      missing: 5,
      communityLimit: 7,
      reviewingOverLimit: 2,
      acceptedOverLimit: 0,
    });
  });

  it('acceptedOverLimit triggers when accepted community exceeds communityLimit', () => {
    // required=4, communityLimit=2; 3 community accepted → acceptedOverLimit=1
    const rows = [row(A, CM), row(A, CM), row(A, CM), row(A, AC)];
    const result = countNominations(rows, 4);
    expect(result.acceptedOverLimit).toBe(1);
    expect(result.reviewingOverLimit).toBe(0);
  });

  it('reviewingOverLimit is capped by reviewingCommunity count', () => {
    // required=2, communityLimit=1
    // 1 accepted community, 1 reviewing community
    // acceptedCommunity + reviewingCommunity - limit = 1+1-1 = 1
    // min(reviewingCommunity=1, 1) = 1 → reviewingOverLimit=1
    const rows = [row(A, CM), row(R, CM)];
    const result = countNominations(rows, 2);
    expect(result.reviewingOverLimit).toBe(1);
    expect(result.acceptedOverLimit).toBe(0);
  });

  it('no over-limit flags when community stays within limit', () => {
    // required=10, communityLimit=5; 2 accepted community, 2 reviewing community
    const rows = [row(A, CM), row(A, CM), row(A, AC), row(R, CM), row(R, CM)];
    const result = countNominations(rows, 10);
    expect(result.acceptedOverLimit).toBe(0);
    expect(result.reviewingOverLimit).toBe(0);
  });

  it('reviewingOverLimit is 0 when reviewingCommunity is 0 regardless of accepted community', () => {
    // 5 accepted community, limit=4 → acceptedOverLimit=1 but no reviewing to flag
    const rows = Array(5)
      .fill(null)
      .map(() => row(A, CM));
    const result = countNominations(rows, 8);
    expect(result.reviewingOverLimit).toBe(0);
    expect(result.acceptedOverLimit).toBe(1);
  });
});
