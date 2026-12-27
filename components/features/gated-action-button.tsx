'use client';

import type { ComponentProps } from 'react';

import { ACTION_ICONS } from '@/lib/icons';

import { DisabledActionTooltip } from '@/components/features/disabled-action-tooltip';
import { Button } from '@/components/ui/button';

interface GatedActionButtonProps {
  label: string;
  disabled: boolean;
  disabledReason: string | null;
  pending: boolean;
  onClick: () => void;
  variant?: ComponentProps<typeof Button>['variant'];
}

export function GatedActionButton({
  label,
  disabled,
  disabledReason,
  pending,
  onClick,
  variant = 'default',
}: GatedActionButtonProps) {
  return (
    <DisabledActionTooltip reason={disabledReason}>
      <Button
        variant={variant}
        size="sm"
        className="min-h-11 sm:min-h-9"
        disabled={disabled}
        onClick={onClick}
      >
        {pending && <ACTION_ICONS.pending className="animate-spin" />}
        {label}
      </Button>
    </DisabledActionTooltip>
  );
}
