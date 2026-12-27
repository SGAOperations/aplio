'use client';

import { updatePositionSchedule } from '@/prisma/actions/position-actions';
import type { PositionStatus } from '@/prisma/client';

import { ORG_TIMEZONE } from '@/lib/constants';
import { orgDayStart } from '@/lib/dates';
import { isDraftFutureOpenDate } from '@/lib/utils';

import {
  type ScheduleFieldConfig,
  ScheduleFields,
} from '@/components/features/schedule-fields';
import { LocalTime } from '@/components/ui/local-time';
import { WarningCallout } from '@/components/ui/warning-callout';

const SCHEDULE_FIELDS: ScheduleFieldConfig[] = [
  {
    name: 'opensAt',
    label: 'Opens At',
    clearLabel: 'Clear open date',
    setDescription: 'Applications open at 12:00 AM Eastern on this day.',
    draftSetDescription:
      'Once this position is open, applications open at 12:00 AM Eastern on this day.',
    emptyDescription:
      'No open date — applications open as soon as this position is open.',
  },
  {
    name: 'closesAt',
    label: 'Closes At',
    clearLabel: 'Clear close date',
    setDescription: 'Applications close at 11:59 PM Eastern on this day.',
    emptyDescription:
      'No close date — applications stay open until you close this position.',
  },
];

interface PositionAvailabilitySectionProps {
  positionId: string;
  opensAt: string | null;
  closesAt: string | null;
  status: PositionStatus;
  today: string;
  isAdmin: boolean;
  stacked?: boolean;
}

export function PositionAvailabilitySection({
  positionId,
  opensAt,
  closesAt,
  status,
  today,
  isAdmin,
  stacked = false,
}: PositionAvailabilitySectionProps) {
  return (
    <ScheduleFields
      fields={SCHEDULE_FIELDS}
      opensAt={opensAt}
      closesAt={closesAt}
      isDraft={status === 'draft'}
      stacked={stacked}
      save={(value) => updatePositionSchedule({ id: positionId, ...value })}
      renderNotice={(watchedOpensAt) =>
        isDraftFutureOpenDate(status, watchedOpensAt, today) && (
          <WarningCallout>
            <p>
              {isAdmin
                ? 'Choose Open position before '
                : 'Ask an admin to open this position before '}
              <LocalTime
                date={orgDayStart(watchedOpensAt)}
                precision="date"
                timeZone={ORG_TIMEZONE}
              />
              .
            </p>
          </WarningCallout>
        )
      }
    />
  );
}
