import type { ReactNode } from 'react';

import { DEADLINE_TIER_ICONS, STATE_ICONS } from '@/lib/icons';
import type { PositionWindow } from '@/lib/types';
import { cn, getDeadlineInfo } from '@/lib/utils';

import { LocalTime } from '@/components/ui/local-time';

interface DeadlineIndicatorProps {
  position: PositionWindow;
  now: Date;
  // Red line fires for distant/soon/urgent only when true; upcoming/past always muted.
  emphasizeUrgency: boolean;
  variant?: 'full' | 'compact';
}

// No 'use client' — LocalTime is the only client leaf this renders.
export function DeadlineIndicator({
  position,
  now,
  emphasizeUrgency,
  variant = 'full',
}: DeadlineIndicatorProps) {
  const info = getDeadlineInfo(position, now);
  if (!info) return <span className="text-muted-foreground">—</span>;

  const isPast = info.tier === 'past';
  const Icon = DEADLINE_TIER_ICONS[info.tier];

  // Deadline column header already says what the date is — the label would
  // be redundant, except "Opens" which reads as the deadline without it.
  const mutedLine = (
    <span
      className={cn(
        'text-muted-foreground flex items-center gap-1.5',
        variant === 'full' ? 'text-sm' : 'text-xs',
        isPast && 'opacity-70',
      )}
    >
      {variant === 'full' && <Icon className="size-4 shrink-0" />}
      {info.tier === 'upcoming' && `${info.label} `}
      {info.date !== null ? (
        <LocalTime date={info.date} precision="date" />
      ) : (
        info.label
      )}
    </span>
  );

  // Text, not Badge — a filled pill reads heavier than a metadata line; text-destructive-text passes AA at this weight.
  const emphasizedLine = (children: ReactNode) => (
    <span
      className={cn(
        'text-destructive-text flex items-center gap-1.5 font-semibold',
        variant === 'full' ? 'text-sm' : 'text-xs',
      )}
    >
      <STATE_ICONS.warning className="size-4 shrink-0" />
      {children}
    </span>
  );

  switch (info.tier) {
    case 'upcoming':
      return mutedLine;

    case 'distant':
    case 'soon':
      if (!emphasizeUrgency || !info.date) return mutedLine;
      return emphasizedLine(<LocalTime date={info.date} precision="date" />);

    case 'urgent':
      if (!emphasizeUrgency || !info.date) return mutedLine;
      return emphasizedLine(
        <LocalTime date={info.date} precision="date">
          {`${info.compactCountdown} left`}
        </LocalTime>,
      );

    case 'past':
      return mutedLine;

    default: {
      const exhaustive: never = info.tier;
      return exhaustive;
    }
  }
}
