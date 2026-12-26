import { AttentionSectionSkeleton } from '@/components/features/insights/attention-section';
import { ReviewSpeedSectionSkeleton } from '@/components/features/insights/review-speed-section';
import { VolumeSectionSkeleton } from '@/components/features/insights/volume-section';
import { PageHeaderSkeleton } from '@/components/layouts/page-header';
import { DataTableToolbarSkeleton } from '@/components/ui/data-table-toolbar';
import { Skeleton } from '@/components/ui/skeleton';

export default function InsightsLoading() {
  return (
    <div className="flex flex-col gap-6">
      <PageHeaderSkeleton
        titleWidth="w-24"
        actionsContent={<DataTableToolbarSkeleton fields={['sm:w-52']} />}
      />
      <Skeleton className="h-5 w-64" />
      <AttentionSectionSkeleton />
      <div className="grid grid-cols-1 gap-6 md:grid-cols-2 md:grid-rows-[auto_auto_1fr]">
        <VolumeSectionSkeleton />
        <ReviewSpeedSectionSkeleton />
      </div>
    </div>
  );
}
