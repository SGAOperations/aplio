'use client';

import { type ComponentProps, useState } from 'react';

import { defaultFilter } from 'cmdk';

import { ACTION_ICONS } from '@/lib/icons';
import type { NominationCandidate } from '@/lib/types';
import { cn } from '@/lib/utils';

import {
  Command,
  CommandEmpty,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command';
import { COMBOBOX_TRIGGER_CLASS } from '@/components/ui/multi-select';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';

interface CandidatePickerProps extends Omit<
  ComponentProps<'button'>,
  'value' | 'onChange'
> {
  candidates: NominationCandidate[];
  value: string;
  onValueChange: (value: string) => void;
}

// Rest props and ref reach the trigger, so FormControl can label and focus it.
export function CandidatePicker({
  candidates,
  value,
  onValueChange,
  className,
  ...props
}: CandidatePickerProps) {
  const [open, setOpen] = useState(false);
  const [listboxId, setListboxId] = useState<string | undefined>();
  const selected = candidates.find((candidate) => candidate.id === value);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          {...props}
          type="button"
          role="combobox"
          aria-expanded={open}
          aria-haspopup="listbox"
          aria-controls={listboxId}
          data-placeholder={selected ? undefined : ''}
          data-size="default"
          className={cn(COMBOBOX_TRIGGER_CLASS, className)}
        >
          <span className="line-clamp-1 text-left">
            {selected?.name ?? 'Choose a candidate'}
          </span>
          <ACTION_ICONS.expand className="size-4 opacity-50" />
        </button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        className="w-[var(--radix-popover-trigger-width)] p-0"
      >
        {/* Items are valued by id, so match on the name. */}
        <Command
          filter={(_, search, keywords) =>
            defaultFilter((keywords ?? []).join(' '), search)
          }
        >
          <CommandInput placeholder="Search candidates…" />
          <CommandList
            ref={(node) => setListboxId(node?.id)}
            className="max-h-72"
          >
            <CommandEmpty>No candidates found.</CommandEmpty>
            {candidates.map((candidate) => (
              <CommandItem
                key={candidate.id}
                value={candidate.id}
                keywords={[candidate.name]}
                aria-checked={candidate.id === value}
                className="min-h-11 md:min-h-9"
                onSelect={() => {
                  onValueChange(candidate.id);
                  setOpen(false);
                }}
              >
                <ACTION_ICONS.selected
                  className={cn(
                    'size-4',
                    candidate.id !== value && 'invisible',
                  )}
                />
                {candidate.name}
              </CommandItem>
            ))}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
