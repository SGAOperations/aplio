import { getApplicantInsights } from '@/prisma/data/insights';

import type { InsightsRange } from '@/lib/types';

import {
  InsightSection,
  InsightSectionSkeleton,
} from '@/components/features/insights/insight-section';
import {
  InsightTile,
  InsightTileSkeleton,
} from '@/components/features/insights/insight-tile';

interface ApplicantsSectionProps {
  range: InsightsRange;
}

export async function ApplicantsSection({ range }: ApplicantsSectionProps) {
  const applicants = await getApplicantInsights(range);

  return (
    <InsightSection slug="applicants" title="Applicants">
      <div className="grid grid-cols-2 gap-4">
        <InsightTile
          label="Unique applicants"
          value={String(applicants.uniqueApplicants)}
          caption={`${applicants.totalSubmitted} submitted applications`}
        />
        <InsightTile
          label="Repeat applicants"
          value={String(applicants.repeatApplicantCount)}
          caption="Applied to 2+ positions"
        />
      </div>
    </InsightSection>
  );
}

export function ApplicantsSectionSkeleton() {
  return (
    <InsightSectionSkeleton title="Applicants">
      <div className="grid grid-cols-2 gap-4">
        <InsightTileSkeleton />
        <InsightTileSkeleton />
      </div>
    </InsightSectionSkeleton>
  );
}
