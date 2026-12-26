import type { ReactNode } from 'react';

import { cn } from '@/lib/utils';

interface InsightSectionProps {
  slug: string;
  title: string;
  note?: string;
  /** When true the section participates in a 3-row parent subgrid (heading / tile / chart). */
  subgrid?: boolean;
  children: ReactNode;
}

/** Section shell: gives the sidebar in-page sub-nav for free (`docs/DESIGN.md` §5). */
export function InsightSection({
  slug,
  title,
  note,
  subgrid,
  children,
}: InsightSectionProps) {
  const headingId = `insights-${slug}-heading`;
  return (
    <section
      id={`insights-${slug}`}
      data-section-nav={title}
      aria-labelledby={headingId}
      className={cn(
        'flex scroll-mt-6 flex-col gap-4',
        subgrid && 'md:row-span-3 md:grid md:grid-rows-subgrid md:gap-y-6',
      )}
    >
      <div>
        <h2 id={headingId} className="text-lg font-semibold">
          {title}
        </h2>
        {note && <p className="text-muted-foreground text-xs">{note}</p>}
      </div>
      <div className={cn('grid grid-cols-1 gap-4', subgrid && 'md:contents')}>
        {children}
      </div>
    </section>
  );
}

/** Layout-only twin for `loading.tsx` — no `data-section-nav` (nothing to jump to yet). */
export function InsightSectionSkeleton({
  title,
  subgrid,
  children,
}: {
  title: string;
  subgrid?: boolean;
  children: ReactNode;
}) {
  return (
    <section
      aria-hidden
      className={cn(
        'flex flex-col gap-4',
        subgrid && 'md:row-span-3 md:grid md:grid-rows-subgrid md:gap-y-6',
      )}
    >
      <h2 className="text-lg font-semibold">{title}</h2>
      <div className={cn('grid grid-cols-1 gap-4', subgrid && 'md:contents')}>
        {children}
      </div>
    </section>
  );
}
