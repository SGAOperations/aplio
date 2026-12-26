import { describe, expect, it } from 'vitest';

import { countNominations } from '@/lib/nominations';
import type { NominationCountRow } from '@/lib/types';

function rows(
  count: number,
  status: NominationCountRow['status'],
  constituencyType: NominationCountRow['constituencyType'] = 'community',
): NominationCountRow[] {
  return Array(count).fill({ status, constituencyType });
}

describe('countNominations', () => {
  it('counts each status and what is still missing', () => {
    const result = countNominations(
      [...rows(2, 'accepted'), ...rows(1, 'reviewing'), ...rows(1, 'rejected')],
      7,
    );
    expect(result).toMatchObject({
      accepted: 2,
      reviewing: 1,
      rejected: 1,
      missing: 5,
      communityLimit: 3,
    });
  });

  it('handles the worked example', () => {
    const result = countNominations(
      [
        ...rows(6, 'accepted'),
        ...rows(4, 'accepted', 'academic'),
        ...rows(3, 'reviewing'),
        ...rows(2, 'reviewing', 'academic'),
      ],
      15,
    );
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

  it('flags accepted community over the limit without going negative', () => {
    expect(countNominations(rows(5, 'accepted'), 4)).toMatchObject({
      missing: 0,
      reviewingOverLimit: 0,
      acceptedOverLimit: 3,
    });
  });

  it('caps reviewingOverLimit at the reviewing community count', () => {
    const result = countNominations(
      [...rows(3, 'accepted'), ...rows(1, 'reviewing')],
      2,
    );
    expect(result.reviewingOverLimit).toBe(1);
  });
});
