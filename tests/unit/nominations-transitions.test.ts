import { describe, expect, it } from 'vitest';

import {
  NOMINATIONS_OPEN_REQUIRES_OPEN_POSITION_ERROR,
  NOMINATIONS_REOPEN_PAST_CLOSE_ERROR,
  NOMINATIONS_TRANSITION_BLOCKED_ERROR,
  NOMINATIONS_UNPUBLISH_BLOCKED_ERROR,
  POSITION_STATUS_VALUES,
  getNominationsStatusTransitionError,
} from '@/lib/constants';

const FLAGS = [false, true];
const CONTEXTS = FLAGS.flatMap((positionOpen) =>
  FLAGS.flatMap((closesAtPast) =>
    FLAGS.map((hasNominations) => ({
      positionOpen,
      closesAtPast,
      hasNominations,
    })),
  ),
);

function expected(
  from: string,
  to: string,
  ctx: (typeof CONTEXTS)[number],
): string | null {
  switch (`${from}>${to}`) {
    case 'draft>open':
      return ctx.positionOpen
        ? null
        : NOMINATIONS_OPEN_REQUIRES_OPEN_POSITION_ERROR;
    case 'closed>open':
      return ctx.closesAtPast ? NOMINATIONS_REOPEN_PAST_CLOSE_ERROR : null;
    case 'open>draft':
      return ctx.hasNominations ? NOMINATIONS_UNPUBLISH_BLOCKED_ERROR : null;
    case 'draft>closed':
    case 'closed>draft':
      return NOMINATIONS_TRANSITION_BLOCKED_ERROR;
    default:
      return null;
  }
}

describe('getNominationsStatusTransitionError', () => {
  for (const from of POSITION_STATUS_VALUES)
    for (const to of POSITION_STATUS_VALUES)
      it(`${from} -> ${to} under every condition`, () => {
        for (const ctx of CONTEXTS)
          expect(getNominationsStatusTransitionError(from, to, ctx)).toBe(
            expected(from, to, ctx),
          );
      });
});
