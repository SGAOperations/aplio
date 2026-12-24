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
import {
  InsightTile,
  InsightTileSkeleton,
} from '@/components/features/insights/insight-tile';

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

  const medianLabel =
    speed.timeToDecision.medianHours !== null
      ? formatDuration(speed.timeToDecision.medianHours)
      : '—';

  return (
    <InsightSection slug="review-speed" title="Review Speed">
      <InsightTile
        label="Awaiting Decision"
        value={speed.timeToDecision.awaitingCount.toLocaleString()}
        caption={
          speed.timeToDecision.medianHours !== null
            ? `Median ${medianLabel}`
            : undefined
        }
      />
      <InsightCard
        title="Time to Decision"
        description="Time from submission to the first accept or reject."
        meta={formatCoverage(speed.timeToDecision.coverage)}
        takeaway={
          speed.timeToDecision.medianHours !== null
            ? `Median ${medianLabel} · ${speed.timeToDecision.awaitingCount} still awaiting a decision.`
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
      <InsightTileSkeleton />
      <InsightCardSkeleton />
    </InsightSectionSkeleton>
  );
}
