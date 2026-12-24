import { getReviewSpeedInsights } from '@/prisma/data/insights';

import { ORG_TIMEZONE } from '@/lib/constants';
import { formatInstant } from '@/lib/dates';
import { formatDuration } from '@/lib/insights';
import type { InsightsCoverage, InsightsRange } from '@/lib/types';

import { InsightBarChart } from '@/components/features/insights/insight-bar-chart';
import {
  InsightCard,
  InsightCardSkeleton,
} from '@/components/features/insights/insight-card';
import {
  InsightSection,
  InsightSectionSkeleton,
} from '@/components/features/insights/insight-section';

function formatCoverage(coverage: InsightsCoverage): string {
  if (!coverage.historyStart) return 'No status history recorded yet.';
  const start = formatInstant(coverage.historyStart, {
    precision: 'date',
    timeZone: ORG_TIMEZONE,
  });
  return `Based on ${coverage.coveredCount} of ${coverage.totalCount} applications submitted in this range — status change logging began ${start}, so applications submitted earlier aren't included.`;
}

interface ReviewSpeedSectionProps {
  range: InsightsRange;
}

export async function ReviewSpeedSection({ range }: ReviewSpeedSectionProps) {
  const speed = await getReviewSpeedInsights(range);

  return (
    <InsightSection slug="review-speed" title="Review Speed">
      <InsightCard
        title="Time to Decision"
        description="Time from submission to the first accept or reject."
        meta={formatCoverage(speed.timeToDecision.coverage)}
        takeaway={
          speed.timeToDecision.medianHours !== null
            ? `Median ${formatDuration(speed.timeToDecision.medianHours)} · ${speed.timeToDecision.awaitingCount} still awaiting a decision.`
            : undefined
        }
        isEmpty={speed.timeToDecision.n === 0}
        emptyMessage="No decisions in this range."
      >
        <InsightBarChart
          data={speed.timeToDecision.histogram.map((b) => ({
            label: b.label,
            value: b.count,
          }))}
        />
      </InsightCard>
    </InsightSection>
  );
}

export function ReviewSpeedSectionSkeleton() {
  return (
    <InsightSectionSkeleton title="Review Speed">
      <InsightCardSkeleton />
    </InsightSectionSkeleton>
  );
}
