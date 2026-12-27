import { describe, expect, it } from 'vitest';

import { nominationSchema } from '@/lib/constants';
import { countNominations, getNominationPhase } from '@/lib/nominations';
import type { NominationCountRow, NominationPosition } from '@/lib/types';

const NOW = new Date('2026-03-10T12:00:00Z');
const PAST = new Date('2026-03-01T12:00:00Z');
const LONG_PAST = new Date('2025-01-01T12:00:00Z');
const FUTURE = new Date('2026-04-01T12:00:00Z');

const VALID = {
  positionId: 'position',
  applicationId: 'application',
  fullName: ' Nia Nominator ',
  email: ' Nia@Northeastern.edu ',
  college: 'College of Science',
  major: 'Biology',
  constituencyType: 'academic',
  constituency: '',
};

function position(
  overrides: Partial<NominationPosition> = {},
): NominationPosition {
  return {
    id: 'position',
    title: 'Senator',
    type: 'senate',
    status: 'open',
    opensAt: null,
    closesAt: null,
    nominationsStatus: 'open',
    nominationsOpensAt: null,
    nominationsClosesAt: null,
    updatedAt: NOW,
    lastStatusChangeAt: null,
    lastNominationDecisionAt: null,
    ...overrides,
  };
}

function messages(input: Record<string, unknown>): string[] {
  const result = nominationSchema.safeParse(input);
  return result.success ? [] : result.error.issues.map((i) => i.message);
}

describe('nominationSchema', () => {
  it('trims the name and lowercases the email', () => {
    expect(nominationSchema.parse(VALID)).toMatchObject({
      fullName: 'Nia Nominator',
      email: 'nia@northeastern.edu',
    });
  });

  it('refuses another domain', () => {
    expect(messages({ ...VALID, email: 'nia@neu.edu' })).toEqual([
      'Use your @northeastern.edu email.',
    ]);
  });

  it('refuses an email over 254 characters', () => {
    const email = `${'a'.repeat(250)}@northeastern.edu`;
    expect(messages({ ...VALID, email })).toEqual([
      'Use your @northeastern.edu email.',
    ]);
  });

  it('requires a community name only for community', () => {
    expect(messages({ ...VALID, constituencyType: 'community' })).toEqual([
      'Name the community you share.',
    ]);
  });

  it('reports the community error beside other field errors', () => {
    expect(
      messages({
        ...VALID,
        applicationId: '',
        major: '',
        constituencyType: 'community',
      }),
    ).toEqual([
      'Choose a candidate.',
      'Enter your major.',
      'Name the community you share.',
    ]);
  });
});

describe('getNominationPhase', () => {
  it.each([
    ['accepting', {}],
    ['upcoming', { nominationsOpensAt: FUTURE }],
    ['not_open', { nominationsStatus: 'draft' }],
    ['closed', { nominationsStatus: 'closed' }],
    ['closed', { nominationsClosesAt: PAST }],
    ['closed', { status: 'closed' }],
    [
      'closed',
      {
        status: 'closed',
        nominationsStatus: 'draft',
        closesAt: LONG_PAST,
        updatedAt: LONG_PAST,
      },
    ],
    // Archived, though nominations would otherwise read as not opened.
    [
      'closed',
      { nominationsStatus: 'draft', closesAt: LONG_PAST, updatedAt: LONG_PAST },
    ],
  ] as const)('is %s for %o', (phase, overrides) => {
    expect(getNominationPhase(position(overrides), NOW)).toBe(phase);
  });
});

function rows(
  count: number,
  status: NominationCountRow['status'],
  constituencyType: NominationCountRow['constituencyType'] = 'community',
): NominationCountRow[] {
  return [{ status, constituencyType, count }];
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
