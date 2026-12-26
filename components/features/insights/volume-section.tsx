import { getVolumeInsights } from '@/prisma/data/insights';

import { maxByValue } from '@/lib/insights';
import type { InsightsRange } from '@/lib/types';

import { InsightCardSkeleton } from '@/components/features/insights/insight-card';
import {
  InsightSection,
  InsightSectionSkeleton,
} from '@/components/features/insights/insight-section';
import {
  InsightTile,
  InsightTileSkeleton,
} from '@/components/features/insights/insight-tile';
import { VolumeTrendCard } from '@/components/features/insights/volume-trend-card';

interface VolumeSectionProps {
  range: InsightsRange;
}

export async function VolumeSection({ range }: VolumeSectionProps) {
  const volume = await getVolumeInsights(range);
  const peakDay = maxByValue(volume.series, (p) => p.count);

  return (
    <InsightSection slug="volume" title="Volume" subgrid>
      <InsightTile
        label="Submitted Applications"
        value={volume.n.toLocaleString()}
        caption="in selected range"
      />
      <VolumeTrendCard
        series={volume.series}
        stackedSeries={volume.stackedSeries}
        stackedKeys={volume.stackedKeys}
        meta={`${volume.n} submitted application${volume.n === 1 ? '' : 's'}`}
        takeaway={
          peakDay && peakDay.count > 0
            ? `Busiest: ${peakDay.day} with ${peakDay.count} submissions.`
            : undefined
        }
        isEmpty={volume.n === 0}
        emptyMessage="No submitted applications in this range."
      />
    </InsightSection>
  );
}

export function VolumeSectionSkeleton() {
  return (
    <InsightSectionSkeleton title="Volume" subgrid>
      <InsightTileSkeleton />
      <InsightCardSkeleton />
    </InsightSectionSkeleton>
  );
}
