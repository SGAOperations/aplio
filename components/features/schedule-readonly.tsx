import { cn } from '@/lib/utils';

import { LocalTime } from '@/components/ui/local-time';

interface ScheduleReadonlyProps {
  // Omit to show the close date alone.
  opensAt?: Date | null;
  closesAt: Date | null;
  stacked?: boolean;
}

export function ScheduleReadonly({
  opensAt,
  closesAt,
  stacked = false,
}: ScheduleReadonlyProps) {
  return (
    <dl className={cn('grid gap-4', !stacked && 'md:grid-cols-2')}>
      {[
        ...(opensAt === undefined ? [] : [{ label: 'Opens', date: opensAt }]),
        { label: 'Closes', date: closesAt },
      ].map(({ label, date }) => (
        <div key={label} className="min-w-0">
          <dt className="text-muted-foreground text-xs">{label}</dt>
          <dd className="text-sm">
            {date ? (
              <LocalTime date={date} precision="datetime" />
            ) : (
              <span className="text-muted-foreground">Not set</span>
            )}
          </dd>
        </div>
      ))}
    </dl>
  );
}
