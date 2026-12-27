import {
  NOMINATION_FORM_CLASS,
  NOMINATION_GRID_CLASS,
} from '@/lib/nominations';

import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';

function FieldSkeleton() {
  return (
    <div className="grid gap-2">
      <Skeleton className="h-3.5 w-28" />
      <Skeleton className="h-11 w-full md:h-9" />
    </div>
  );
}

export function NominationFormSkeleton() {
  return (
    <Card>
      <CardContent className={NOMINATION_FORM_CLASS}>
        <FieldSkeleton />
        <div className={NOMINATION_GRID_CLASS}>
          {[0, 1, 2, 3].map((i) => (
            <FieldSkeleton key={i} />
          ))}
        </div>
        <div className="grid gap-2">
          <Skeleton className="h-3.5 w-28" />
          <div className={NOMINATION_GRID_CLASS}>
            <Skeleton className="h-16 w-full rounded-lg" />
            <Skeleton className="h-16 w-full rounded-lg" />
          </div>
        </div>
        <Skeleton className="h-11 w-40 md:h-9" />
      </CardContent>
    </Card>
  );
}
