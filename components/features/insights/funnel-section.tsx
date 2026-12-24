import { getFunnelInsights } from '@/prisma/data/insights';

import type { InsightsRange } from '@/lib/types';

import {
  InsightSection,
  InsightSectionSkeleton,
} from '@/components/features/insights/insight-section';
import {
  InsightTile,
  InsightTileSkeleton,
} from '@/components/features/insights/insight-tile';

interface FunnelSectionProps {
  range: InsightsRange;
}

export async function FunnelSection({ range }: FunnelSectionProps) {
  const funnel = await getFunnelInsights(range);

  return (
    <InsightSection slug="funnel" title="Funnel">
      <InsightTile
        label="Draft -> submit conversion"
        value={
          funnel.conversion.rate !== null ? `${funnel.conversion.rate}%` : '—'
        }
        caption={`${funnel.conversion.converted} of ${funnel.conversion.starts} drafts started in this range`}
      />
    </InsightSection>
  );
}

export function FunnelSectionSkeleton() {
  return (
    <InsightSectionSkeleton title="Funnel">
      <InsightTileSkeleton />
    </InsightSectionSkeleton>
  );
}
