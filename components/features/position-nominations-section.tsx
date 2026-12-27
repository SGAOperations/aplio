'use client';

import { type ReactNode, useTransition } from 'react';

import { toast } from 'sonner';

import {
  updateNominationsSchedule,
  updateNominationsStatus,
} from '@/prisma/actions/position-actions';
import type { PositionStatus } from '@/prisma/client';

import {
  NOMINATIONS_OPEN_DRAFT_ERROR,
  NOMINATIONS_OPEN_PAST_CLOSE_ERROR,
  NOMINATIONS_STATUS_ACTIONS,
  type NominationsTargetStatus,
  ORG_TIMEZONE,
  getRequiredNominationsNote,
} from '@/lib/constants';
import { toOrgDayString } from '@/lib/dates';
import { isError } from '@/lib/utils';

import { GatedActionButton } from '@/components/features/gated-action-button';
import {
  type ScheduleFieldConfig,
  ScheduleFields,
} from '@/components/features/schedule-fields';
import { LocalTime } from '@/components/ui/local-time';
import { WarningCallout } from '@/components/ui/warning-callout';

const NOMINATION_FIELDS: ScheduleFieldConfig[] = [
  {
    name: 'closesAt',
    label: 'Closes At',
    clearLabel: 'Clear nomination close date',
    setDescription: 'Nominations close at 11:59 PM Eastern on this day.',
    emptyDescription:
      'No close date — nominations stay open until you close them.',
  },
];

interface PositionNominationsSectionProps {
  positionId: string;
  nominationsStatus: PositionStatus;
  isDraft: boolean;
  closesAt: Date | null;
  closesAtPast: boolean;
  requiredNominations: number | null;
  statusBadge: ReactNode;
}

export function PositionNominationsSection({
  positionId,
  nominationsStatus,
  isDraft,
  closesAt,
  closesAtPast,
  requiredNominations,
  statusBadge,
}: PositionNominationsSectionProps) {
  const [isPending, startTransition] = useTransition();
  const isOpen = nominationsStatus === 'open';
  const target: NominationsTargetStatus = isOpen ? 'closed' : 'open';
  const action = NOMINATIONS_STATUS_ACTIONS[target];
  const openBlockedReason = isDraft
    ? NOMINATIONS_OPEN_DRAFT_ERROR
    : closesAtPast
      ? NOMINATIONS_OPEN_PAST_CLOSE_ERROR
      : null;
  const disabledReason = isOpen ? null : openBlockedReason;

  function performMove() {
    startTransition(async () => {
      try {
        const result = await updateNominationsStatus({
          id: positionId,
          status: target,
        });
        if (isError(result)) {
          toast.error(result.error);
          return;
        }
        toast.success(action.successToast);
      } catch (error) {
        console.error(error);
        toast.error('Something went wrong. Please try again.');
      }
    });
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        {statusBadge}
        <GatedActionButton
          variant="outline"
          label={action.label}
          disabled={isPending || disabledReason !== null}
          disabledReason={disabledReason}
          pending={isPending}
          onClick={performMove}
        />
      </div>

      {isOpen && closesAt && closesAtPast && (
        <WarningCallout>
          <p>
            Nominations closed on{' '}
            <LocalTime
              date={closesAt}
              precision="date"
              timeZone={ORG_TIMEZONE}
            />
            . Set a future close date to accept them again.
          </p>
        </WarningCallout>
      )}

      <ScheduleFields
        fields={NOMINATION_FIELDS}
        opensAt={null}
        closesAt={closesAt ? toOrgDayString(closesAt) : null}
        stacked
        save={({ closesAt }) =>
          updateNominationsSchedule({ id: positionId, closesAt })
        }
      />

      <p className="text-muted-foreground text-xs">
        {getRequiredNominationsNote(requiredNominations)}
      </p>
    </div>
  );
}
