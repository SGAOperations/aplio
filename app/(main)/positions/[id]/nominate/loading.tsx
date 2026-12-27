import { NominationFormSkeleton } from '@/components/features/nomination-form-skeleton';
import { PageHeaderSkeleton } from '@/components/layouts/page-header';
import { Skeleton } from '@/components/ui/skeleton';

export default function NominateLoading() {
  return (
    <div className="mx-auto max-w-2xl">
      <div className="mb-6">
        <PageHeaderSkeleton titleWidth="w-64" />
      </div>
      <div className="flex flex-col gap-4">
        <Skeleton className="h-20 w-full rounded-lg" />
        <NominationFormSkeleton />
      </div>
    </div>
  );
}
