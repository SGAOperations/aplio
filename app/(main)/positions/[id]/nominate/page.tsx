import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';

import { getNominationCandidates } from '@/prisma/data/nominations';
import { getPositionForNomination } from '@/prisma/data/positions';

import { getOptionalUser, requireName } from '@/lib/auth/server';
import { NORTHEASTERN_EMAIL_DOMAIN } from '@/lib/constants';
import { CONCEPT_ICONS } from '@/lib/icons';
import {
  formatNominationDate,
  getNominationPhase,
  getNominationPhaseMessage,
} from '@/lib/nominations';
import { getUserName } from '@/lib/utils';

import { NominationForm } from '@/components/features/nomination-form';
import { PageHeader } from '@/components/layouts/page-header';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { InfoCallout } from '@/components/ui/info-callout';

interface NominatePageProps {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ candidate?: string | string[] }>;
}

export const metadata: Metadata = { title: 'Nominate a Candidate' };

export default async function NominatePage({
  params,
  searchParams,
}: NominatePageProps) {
  const [{ id }, { candidate }, user] = await Promise.all([
    params,
    searchParams,
    getOptionalUser(),
  ]);
  if (user) await requireName(user);

  const position = await getPositionForNomination(id);
  if (!position || position.type !== 'senate' || position.status === 'draft')
    notFound();

  const phase = getNominationPhase(position);
  const candidates =
    phase === 'accepting' ? await getNominationCandidates(id) : [];

  const backToPosition = (
    <Button asChild variant="outline">
      <Link href={`/positions/${id}`}>Back to position</Link>
    </Button>
  );

  function renderContent() {
    if (phase !== 'accepting')
      return (
        <EmptyState
          icon={CONCEPT_ICONS.nomination}
          title={getNominationPhaseMessage(
            phase,
            position?.nominationsOpensAt ?? null,
          )}
          action={backToPosition}
        />
      );

    if (user && !user.email.toLowerCase().endsWith(NORTHEASTERN_EMAIL_DOMAIN))
      return (
        <EmptyState
          icon={CONCEPT_ICONS.nomination}
          title="Use a Northeastern account"
          description="Nominations need a @northeastern.edu email. Sign out to nominate with yours."
          action={backToPosition}
        />
      );

    if (candidates.length === 0)
      return (
        <EmptyState
          icon={CONCEPT_ICONS.nomination}
          title="No candidates yet"
          description="Candidates appear here once they've applied. Check back soon."
          action={backToPosition}
        />
      );

    return (
      <div className="flex flex-col gap-4">
        <InfoCallout>
          <p>
            Only nominate students you could be a constituent of. For an
            academic nomination, pick the college your advisor is housed in;
            students with double or combined majors may choose either college.
            For a community nomination, name the club, job, lab or team you
            share.
          </p>
        </InfoCallout>
        <NominationForm
          positionId={id}
          candidates={candidates}
          preselectedId={candidates.find((c) => c.id === candidate)?.id}
          identity={
            user
              ? { fullName: getUserName(user) ?? '', email: user.email }
              : null
          }
        />
      </div>
    );
  }

  const closes = position.nominationsClosesAt;

  return (
    <div className="mx-auto max-w-2xl">
      <div className="mb-6">
        <PageHeader
          title="Nominate a Candidate"
          description={
            phase === 'accepting' && closes
              ? `${position.title} · nominations close ${formatNominationDate(closes)}`
              : position.title
          }
        />
      </div>
      {renderContent()}
    </div>
  );
}
