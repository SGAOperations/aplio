'use server';

import { revalidatePath } from 'next/cache';
import { headers } from 'next/headers';

import { Prisma } from '@/prisma/client';
import { getPositionForNomination } from '@/prisma/data/positions';

import { createAttemptLimiter, forwardedClientIp } from '@/lib/attempt-limiter';
import { getOptionalUser } from '@/lib/auth/server';
import {
  NOMINATIONS_CLOSED_ERROR,
  NOMINATION_CANDIDATE_UNAVAILABLE_ERROR,
  NOMINATION_EMAIL_LIMIT,
  NOMINATION_INELIGIBLE_APPLICATION_STATUSES,
  NOMINATION_IP_LIMIT,
  NOMINATION_RATE_LIMIT_ERROR,
  NOMINATION_SELF_ERROR,
  nominationSchema,
} from '@/lib/constants';
import {
  getNominationPhase,
  getNominationPhaseMessage,
} from '@/lib/nominations';
import { prisma } from '@/lib/prisma';
import { getApplicantName, getUserName } from '@/lib/utils';

const ipLimiter = createAttemptLimiter(NOMINATION_IP_LIMIT);
const emailLimiter = createAttemptLimiter(NOMINATION_EMAIL_LIMIT);

// No auth required: the one anonymous write (docs/PERMISSIONS.md).
export async function submitNomination(
  input: unknown,
): Promise<void | { error: string }> {
  // Counted before parsing, so malformed submissions are limited too.
  const ip = forwardedClientIp((await headers()).get('x-forwarded-for'));
  if (!ipLimiter.hit(ip, Date.now()))
    return { error: NOMINATION_RATE_LIMIT_ERROR };

  const user = await getOptionalUser();
  let submitted = input;
  if (user) {
    const fullName = getUserName(user);
    if (!fullName) throw new Error('Signed-in nominator has no name');
    // Session identity wins over anything posted.
    submitted = {
      ...(typeof input === 'object' ? input : {}),
      fullName,
      email: user.email,
    };
  }

  const parsed = nominationSchema.safeParse(submitted);
  if (!parsed.success)
    return { error: parsed.error.issues[0]?.message ?? 'Invalid input' };
  const data = parsed.data;

  // Signed-in callers get their own key, so anonymous ones can't lock them out.
  const limitKey = user ? `user:${user.id}` : data.email;
  if (!emailLimiter.hit(limitKey, Date.now()))
    return { error: NOMINATION_RATE_LIMIT_ERROR };

  // Missing and standard positions read as closed, so ids aren't revealed.
  const position = await getPositionForNomination(data.positionId);
  if (!position || position.type !== 'senate' || position.status === 'draft')
    return { error: NOMINATIONS_CLOSED_ERROR };

  const phase = getNominationPhase(position);
  if (phase !== 'accepting')
    return {
      error: getNominationPhaseMessage(phase, position.nominationsOpensAt),
    };

  const application = await prisma.application.findFirst({
    where: {
      id: data.applicationId,
      positionId: position.id,
      deletedAt: null,
      status: { notIn: [...NOMINATION_INELIGIBLE_APPLICATION_STATUSES] },
    },
    select: {
      userId: true,
      applicantName: true,
      user: { select: { name: true, email: true } },
    },
  });
  if (!application) return { error: NOMINATION_CANDIDATE_UNAVAILABLE_ERROR };

  if (
    application.userId === user?.id ||
    application.user.email.toLowerCase() === data.email
  )
    return { error: NOMINATION_SELF_ERROR };

  try {
    await prisma.nomination.create({
      data: {
        applicationId: data.applicationId,
        fullName: data.fullName,
        email: data.email,
        college: data.college,
        major: data.major,
        constituencyType: data.constituencyType,
        constituency:
          data.constituencyType === 'community' ? data.constituency : null,
        userId: user?.id ?? null,
      },
    });
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === 'P2002'
    )
      return {
        error: `You've already nominated ${getApplicantName(application) ?? 'this candidate'}.`,
      };
    throw error;
  }

  revalidatePath(`/manage/positions/${position.id}/edit`);
}
