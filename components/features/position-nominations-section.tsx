'use client';

import { type ReactNode, useState, useTransition } from 'react';

import { toast } from 'sonner';

import {
  updateNominationsSchedule,
  updateNominationsStatus,
} from '@/prisma/actions/position-actions';
import type { PositionStatus } from '@/prisma/client';

import {
  NOMINATIONS_POSITION_NOT_OPEN_WARNING,
  NOMINATIONS_TRANSITION_ACTIONS,
  ORG_TIMEZONE,
  POSITION_STATUS_TRANSITIONS,
  getNominationsStatusTransitionError,
  getRequiredNominationsNote,
} from '@/lib/constants';
import { orgDayStart, toOrgDayString } from '@/lib/dates';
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
    name: 'opensAt',
    label: 'Opens At',
    clearLabel: 'Clear nomination open date',
    setDescription: 'Nominations open at 12:00 AM Eastern on this day.',
    draftSetDescription:
      'Once nominations are open, they start at 12:00 AM Eastern on this day.',
    emptyDescription:
      'No open date — nominations start as soon as you open them.',
  },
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
  positionStatus: PositionStatus;
  nominationsStatus: PositionStatus;
  opensAt: Date | null;
  closesAt: Date | null;
  closesAtPast: boolean;
  today: string;
  hasNominations: boolean;
  requiredNominations: number | null;
  statusBadge: ReactNode;
}

export function PositionNominationsSection({
  positionId,
  positionStatus,
  nominationsStatus,
  opensAt,
  closesAt,
  closesAtPast,
  today,
  hasNominations,
  requiredNominations,
  statusBadge,
}: PositionNominationsSectionProps) {
  const [isPending, startTransition] = useTransition();
  const [pendingTarget, setPendingTarget] = useState<PositionStatus | null>(
    null,
  );
  const positionOpen = positionStatus === 'open';

  function performMove(target: PositionStatus) {
    setPendingTarget(target);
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
        const action =
          NOMINATIONS_TRANSITION_ACTIONS[nominationsStatus][target];
        toast.success(action?.successToast ?? 'Nominations updated');
      } catch (error) {
        console.error(error);
        toast.error('Something went wrong. Please try again.');
      } finally {
        setPendingTarget(null);
      }
    });
  }

  function renderWarning() {
    if (nominationsStatus !== 'open') return null;
    if (!positionOpen)
      return (
        <WarningCallout>{NOMINATIONS_POSITION_NOT_OPEN_WARNING}</WarningCallout>
      );
    if (closesAt && closesAtPast)
      return (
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
      );
    return null;
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        {statusBadge}
        <div className="flex flex-wrap gap-2">
          {POSITION_STATUS_TRANSITIONS[nominationsStatus].map((target) => {
            const action =
              NOMINATIONS_TRANSITION_ACTIONS[nominationsStatus][target];
            if (!action) return null;
            const reason = getNominationsStatusTransitionError(
              nominationsStatus,
              target,
              { positionOpen, closesAtPast, hasNominations },
            );
            return (
              <GatedActionButton
                key={target}
                variant="outline"
                label={action.label}
                disabled={isPending || reason !== null}
                disabledReason={reason}
                pending={isPending && pendingTarget === target}
                onClick={() => performMove(target)}
              />
            );
          })}
        </div>
      </div>

      {renderWarning()}

      <ScheduleFields
        fields={NOMINATION_FIELDS}
        opensAt={opensAt ? toOrgDayString(opensAt) : null}
        closesAt={closesAt ? toOrgDayString(closesAt) : null}
        isDraft={nominationsStatus === 'draft'}
        stacked
        save={(value) =>
          updateNominationsSchedule({ id: positionId, ...value })
        }
        renderNotice={(watchedOpensAt) =>
          nominationsStatus === 'draft' &&
          watchedOpensAt > today && (
            <WarningCallout>
              <p>
                Choose Open nominations before{' '}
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

      <p className="text-muted-foreground text-xs">
        {getRequiredNominationsNote(requiredNominations)}
      </p>
    </div>
  );
}
