import { type $Enums } from '@/prisma/client';

import {
  APPLICATION_STATUS_BADGE_VARIANT,
  APPLICATION_STATUS_LABELS,
  EMAIL_STATUS_BADGE_VARIANT,
  EMAIL_STATUS_LABELS,
  POSITION_AVAILABILITY_BADGE_VARIANT,
  POSITION_AVAILABILITY_LABELS,
  POSITION_STATUS_BADGE_VARIANT,
  POSITION_STATUS_LABELS,
} from '@/lib/constants';
import {
  APPLICATION_STATUS_ICONS,
  EMAIL_STATUS_ICONS,
  POSITION_AVAILABILITY_ICONS,
  POSITION_STATUS_ICONS,
} from '@/lib/icons';
import type { NominationWindow, PositionWindow } from '@/lib/types';
import { getPositionAvailability } from '@/lib/utils';

import { Badge } from '@/components/ui/badge';
import { StatusDot } from '@/components/ui/status-dot';

interface ApplicationStatusBadgeProps {
  status: $Enums.ApplicationStatus;
}

export function ApplicationStatusBadge({
  status,
}: ApplicationStatusBadgeProps) {
  const Icon = APPLICATION_STATUS_ICONS[status];
  return (
    <Badge variant={APPLICATION_STATUS_BADGE_VARIANT[status]}>
      <Icon />
      {APPLICATION_STATUS_LABELS[status]}
    </Badge>
  );
}

export function ApplicationStatusDot({ status }: ApplicationStatusBadgeProps) {
  return <StatusDot variant={APPLICATION_STATUS_BADGE_VARIANT[status]} />;
}

interface EmailStatusBadgeProps {
  status: $Enums.EmailStatus;
}

export function EmailStatusBadge({ status }: EmailStatusBadgeProps) {
  const Icon = EMAIL_STATUS_ICONS[status];
  return (
    <Badge variant={EMAIL_STATUS_BADGE_VARIANT[status]}>
      <Icon />
      {EMAIL_STATUS_LABELS[status]}
    </Badge>
  );
}

export function EmailStatusDot({ status }: EmailStatusBadgeProps) {
  return <StatusDot variant={EMAIL_STATUS_BADGE_VARIANT[status]} />;
}

interface PositionStatusBadgeProps {
  position: PositionWindow;
}

// Effective availability, so a date-closed 'open' position reads "Closed".
export function PositionStatusBadge({ position }: PositionStatusBadgeProps) {
  const availability = getPositionAvailability(position);
  const variant =
    availability === 'unavailable'
      ? POSITION_STATUS_BADGE_VARIANT[position.status]
      : POSITION_AVAILABILITY_BADGE_VARIANT[availability];
  const label =
    availability === 'unavailable'
      ? POSITION_STATUS_LABELS[position.status]
      : POSITION_AVAILABILITY_LABELS[availability];
  const Icon =
    availability === 'unavailable'
      ? POSITION_STATUS_ICONS[position.status]
      : POSITION_AVAILABILITY_ICONS[availability];

  return (
    <Badge variant={variant}>
      <Icon />
      {label}
    </Badge>
  );
}

// Nominations only run while the position is open, so otherwise they read "Closed".
export function NominationsStatusBadge({
  position,
}: {
  position: NominationWindow;
}) {
  const { status, nominationsStatus } = position;
  return (
    <PositionStatusBadge
      position={{
        status:
          nominationsStatus === 'open' && status !== 'open'
            ? 'closed'
            : nominationsStatus,
        opensAt: position.nominationsOpensAt,
        closesAt: position.nominationsClosesAt,
      }}
    />
  );
}

export function SenateBadge() {
  return <Badge variant="secondary">Senate</Badge>;
}
