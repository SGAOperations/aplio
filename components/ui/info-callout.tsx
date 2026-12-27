import type { ReactNode } from 'react';

import { STATE_ICONS } from '@/lib/icons';

interface InfoCalloutProps {
  children: ReactNode;
}

export function InfoCallout({ children }: InfoCalloutProps) {
  return (
    <div className="border-info/40 bg-info/10 text-foreground flex gap-2 rounded-lg border p-3 text-sm">
      <STATE_ICONS.info className="mt-0.5 size-4 shrink-0" />
      {children}
    </div>
  );
}
