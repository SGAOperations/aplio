import Link from 'next/link';

import {
  APPLICANT_EDITABLE_APPLICATION_STATUSES,
  APPLICATION_STATUS_BADGE_VARIANT,
  POSITION_CARD_DRAFT_WITHDRAWN_STATUSES,
  POSITION_CARD_STAT_TILES,
} from '@/lib/constants';
import { ACTION_ICONS, CONCEPT_ICONS } from '@/lib/icons';
import type {
  MyPositionApplication,
  PositionApplicationStats,
  PositionWithQuestions,
} from '@/lib/types';
import { cn, getPositionAvailability, markdownToPlainText } from '@/lib/utils';

import { PositionDateLine } from '@/components/features/position-date-line';
import {
  ApplicationStatusBadge,
  PositionStatusBadge,
  SenateBadge,
} from '@/components/features/status-badge';
import type { BadgeVariant } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Markdown } from '@/components/ui/markdown';
import { ProgressRing } from '@/components/ui/progress-ring';
import { Skeleton } from '@/components/ui/skeleton';
import { StatusDot } from '@/components/ui/status-dot';

interface PositionCardProps {
  position: PositionWithQuestions;
  canManage?: boolean;
  isAuthenticated?: boolean;
  applicationStats?: PositionApplicationStats;
  myApplication?: MyPositionApplication;
  isSenate?: boolean;
}

interface PositionStatClusterProps {
  stats: PositionApplicationStats;
}

interface StatTileProps {
  label: string;
  count: number;
  variant: BadgeVariant;
  dimmable: boolean;
  dotClassName: string;
}

// Zero-count tiles are dimmed rather than hidden, so the cluster keeps a stable shape.
function StatTile({
  label,
  count,
  variant,
  dimmable,
  dotClassName,
}: StatTileProps) {
  const isDimmed = dimmable && count === 0;

  return (
    <div>
      <dt className="flex items-center gap-1.5">
        <StatusDot
          variant={variant}
          className={cn(dotClassName, isDimmed && 'opacity-40')}
        />
        <span
          className={cn(
            'text-[11px] leading-tight',
            isDimmed ? 'text-muted-foreground/60' : 'text-muted-foreground',
          )}
        >
          {label}
        </span>
      </dt>
      <dd
        className={cn(
          'mt-0.5 text-xl leading-none font-semibold tabular-nums',
          isDimmed && 'text-muted-foreground/60',
        )}
      >
        {count}
      </dd>
    </div>
  );
}

function sumCounts(
  counts: PositionApplicationStats['counts'],
  statuses: readonly (keyof PositionApplicationStats['counts'])[],
): number {
  return statuses.reduce((sum, status) => sum + (counts[status] ?? 0), 0);
}

function PositionStatCluster({ stats }: PositionStatClusterProps) {
  const draftWithdrawnCount = sumCounts(
    stats.counts,
    POSITION_CARD_DRAFT_WITHDRAWN_STATUSES,
  );

  return (
    <dl role="region" aria-label="Application stats" className="shrink-0">
      <div className="border-border mb-2 grid grid-cols-2 gap-x-4 border-b pb-2">
        <StatTile
          label="Drafts & withdrawn"
          count={draftWithdrawnCount}
          variant={APPLICATION_STATUS_BADGE_VARIANT.draft}
          dimmable
          dotClassName="size-2"
        />
        <StatTile
          label="Submitted"
          count={stats.total}
          variant="default"
          dimmable={false}
          dotClassName="size-2"
        />
      </div>

      <div className="grid grid-cols-2 gap-x-4 gap-y-2">
        {POSITION_CARD_STAT_TILES.map((tile) => (
          <StatTile
            key={tile.label}
            label={tile.label}
            count={sumCounts(stats.counts, tile.statuses)}
            variant={APPLICATION_STATUS_BADGE_VARIANT[tile.statuses[0]]}
            dimmable
            dotClassName="size-1.5"
          />
        ))}
      </div>
    </dl>
  );
}

export function PositionCard({
  position,
  canManage = false,
  isAuthenticated = false,
  applicationStats,
  myApplication,
  isSenate = false,
}: PositionCardProps) {
  const availability = getPositionAvailability(position);
  const isAccepting = availability === 'accepting';
  const isDraft = myApplication?.status === 'draft';
  const canContinueOrResubmit =
    myApplication &&
    APPLICANT_EDITABLE_APPLICATION_STATUSES.includes(
      myApplication.status as (typeof APPLICANT_EDITABLE_APPLICATION_STATUSES)[number],
    ) &&
    isAccepting;

  return (
    <Card className="flex flex-col gap-0 p-0">
      {/* Two-column layout: when applicationStats is present the outer div becomes a
          flex row at sm+, with CardHeader + CardContent in the left column and the
          stat cluster in a right column that reaches the card's top edge.
          One-column view (no applicationStats): wrapper and column divs add no classes,
          card renders exactly as before. */}
      <div className={cn(applicationStats && 'sm:flex sm:flex-row')}>
        {/* Left column — header + content stacked; grows to fill available width */}
        <div
          className={cn(
            applicationStats && 'sm:flex sm:min-w-0 sm:flex-1 sm:flex-col',
          )}
        >
          <CardHeader className="p-4 pb-3">
            <div
              className={cn(
                'flex flex-wrap items-center gap-2',
                !applicationStats && 'justify-between',
              )}
            >
              <div className="flex items-center gap-2">
                <CardTitle className="text-lg leading-snug">
                  {position.title}
                </CardTitle>
                {myApplication && (
                  <div className="flex shrink-0 items-center gap-1">
                    <ApplicationStatusBadge status={myApplication.status} />
                    {isDraft && isAccepting && myApplication.completion && (
                      <ProgressRing
                        percent={myApplication.completion.percent}
                        size="sm"
                      />
                    )}
                  </div>
                )}
              </div>
              <div className="flex items-center gap-2">
                {isSenate && <SenateBadge />}
                <PositionStatusBadge position={position} />
              </div>
            </div>
            <PositionDateLine position={position} className="mt-1" />
          </CardHeader>

          <CardContent
            className={cn(
              'px-4 pb-4',
              applicationStats && 'sm:flex sm:flex-1 sm:flex-col',
            )}
          >
            {markdownToPlainText(position.description) && (
              <div className="max-h-15 overflow-clip text-sm [overflow-wrap:anywhere]">
                <Markdown
                  variant="compact"
                  source={position.description}
                  className="[&_p]:line-clamp-3"
                />
              </div>
            )}

            {/* mt-auto ensures buttons always sit at the bottom of the left column */}
            <div className="mt-auto flex flex-wrap items-center gap-2 pt-3">
              {canManage ? (
                <>
                  <Button asChild variant="outline" size="sm">
                    <Link href={`/positions/${position.id}`}>
                      <ACTION_ICONS.goTo />
                      View Details
                    </Link>
                  </Button>
                  <Button asChild variant="outline" size="sm">
                    <Link href={`/manage/positions/${position.id}/edit`}>
                      <ACTION_ICONS.edit />
                      Edit
                    </Link>
                  </Button>
                  <Button asChild variant="outline" size="sm">
                    <Link
                      href={`/manage/applications?positionId=${position.id}`}
                    >
                      <CONCEPT_ICONS.application />
                      Applications
                    </Link>
                  </Button>
                </>
              ) : (
                <>
                  {myApplication ? (
                    canContinueOrResubmit ? (
                      <Button asChild size="sm">
                        <Link href={`/positions/${position.id}/apply`}>
                          <ACTION_ICONS.submit />
                          {isDraft ? 'Continue application' : 'Edit & resubmit'}
                        </Link>
                      </Button>
                    ) : (
                      <Button asChild variant="outline" size="sm">
                        <Link
                          href={`/applications/${myApplication.id}`}
                          aria-label={`View your application for ${position.title}`}
                        >
                          <ACTION_ICONS.goTo />
                          View application
                        </Link>
                      </Button>
                    )
                  ) : (
                    isAccepting && (
                      <Button asChild size="sm">
                        {isAuthenticated ? (
                          <Link href={`/positions/${position.id}/apply`}>
                            <ACTION_ICONS.submit />
                            Apply
                          </Link>
                        ) : (
                          // The detail page states the Northeastern-email requirement first.
                          <Link href={`/positions/${position.id}`}>
                            <ACTION_ICONS.submit />
                            Apply
                          </Link>
                        )}
                      </Button>
                    )
                  )}
                  <Button asChild variant="outline" size="sm">
                    <Link href={`/positions/${position.id}`}>
                      <ACTION_ICONS.goTo />
                      View Details
                    </Link>
                  </Button>
                </>
              )}
            </div>
          </CardContent>
        </div>

        {/* Right column — stat cluster; stacks below left column on mobile,
            sits beside it at sm+ in a two-column layout */}
        {applicationStats && (
          <div className="px-4 pb-4 sm:flex sm:shrink-0 sm:items-start sm:p-6 sm:pl-0">
            <PositionStatCluster stats={applicationStats} />
          </div>
        )}
      </div>
    </Card>
  );
}

interface PositionCardSkeletonProps {
  hasStats?: boolean;
  actions?: number;
}

// Mirrors PositionStatCluster's header row + tile grid — update alongside it.
function PositionStatClusterSkeleton() {
  return (
    <div className="w-fit shrink-0">
      <div className="border-border mb-2 grid grid-cols-2 gap-x-4 border-b pb-2">
        <div>
          <Skeleton className="h-3 w-24" />
          <Skeleton className="mt-1 h-5 w-8" />
        </div>
        <div>
          <Skeleton className="h-3 w-16" />
          <Skeleton className="mt-1 h-5 w-8" />
        </div>
      </div>
      <div className="grid grid-cols-2 gap-x-4 gap-y-2">
        {POSITION_CARD_STAT_TILES.map((tile) => (
          <div key={tile.label}>
            <Skeleton className="h-3 w-16" />
            <Skeleton className="mt-0.5 h-5 w-6" />
          </div>
        ))}
      </div>
    </div>
  );
}

export function PositionCardSkeleton({
  hasStats = false,
  actions = 2,
}: PositionCardSkeletonProps) {
  return (
    <Card className="flex flex-col gap-0 p-0">
      <div className={cn(hasStats && 'sm:flex sm:flex-row')}>
        <div
          className={cn(hasStats && 'sm:flex sm:min-w-0 sm:flex-1 sm:flex-col')}
        >
          <CardHeader className="p-4 pb-3">
            <div
              className={cn(
                'flex flex-wrap items-center gap-2',
                !hasStats && 'justify-between',
              )}
            >
              <div className="flex items-center gap-2">
                <Skeleton className="h-6 w-48" />
              </div>
              <Skeleton className="h-5.5 w-16 rounded-md" />
            </div>
            <Skeleton className="mt-1 h-5 w-40" />
          </CardHeader>

          <CardContent
            className={cn(
              'px-4 pb-4',
              hasStats && 'sm:flex sm:flex-1 sm:flex-col',
            )}
          >
            <div className="flex flex-col gap-1.5">
              <Skeleton className="h-4 w-full" />
              <Skeleton className="h-4 w-11/12" />
              <Skeleton className="h-4 w-3/5" />
            </div>

            <div className="mt-auto flex flex-wrap items-center gap-2 pt-3">
              {Array.from({ length: actions }).map((_, i) => (
                <Skeleton key={i} className="h-11 w-28 md:h-8" />
              ))}
            </div>
          </CardContent>
        </div>

        {hasStats && (
          <div className="px-4 pb-4 sm:flex sm:shrink-0 sm:items-start sm:p-6 sm:pl-0">
            <PositionStatClusterSkeleton />
          </div>
        )}
      </div>
    </Card>
  );
}
