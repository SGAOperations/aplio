'use client';

import { useId, useState, useTransition } from 'react';
import { useForm, useWatch } from 'react-hook-form';

import { zodResolver } from '@hookform/resolvers/zod';
import { toast } from 'sonner';
import type { z } from 'zod/v4';

import { submitNomination } from '@/prisma/actions/nominations';

import {
  NOMINATION_SENT_MESSAGE,
  NOMINATION_TEXT_MAX_LENGTH,
  SENATE_COLLEGES,
  nominationSchema,
} from '@/lib/constants';
import { ACTION_ICONS } from '@/lib/icons';
import {
  NOMINATION_FORM_CLASS,
  NOMINATION_GRID_CLASS,
} from '@/lib/nominations';
import type { NominationCandidate } from '@/lib/types';

import { CandidatePicker } from '@/components/features/candidate-picker';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

type NominationValues = z.input<typeof nominationSchema>;

const CONSTITUENCY_OPTIONS = [
  {
    value: 'academic',
    label: 'Academic constituency',
    description: 'Same college',
  },
  {
    value: 'community',
    label: 'Community constituency',
    description: 'A club, job, lab or team',
  },
] as const;

// Unchosen values are undefined at runtime; '' keeps the controls controlled.
function toControlValue(value: string | undefined): string {
  return value ?? '';
}

interface NominationFormProps {
  positionId: string;
  candidates: NominationCandidate[];
  preselectedId?: string;
  identity: { fullName: string; email: string } | null;
}

export function NominationForm({
  positionId,
  candidates,
  preselectedId,
  identity,
}: NominationFormProps) {
  const [isPending, startTransition] = useTransition();
  const [showLinkHint, setShowLinkHint] = useState(Boolean(preselectedId));
  const constituencyLabelId = useId();

  const emptyValues: Partial<NominationValues> = {
    positionId,
    applicationId: '',
    fullName: identity?.fullName ?? '',
    email: identity?.email ?? '',
    college: undefined,
    major: '',
    constituencyType: undefined,
    constituency: '',
  };

  const form = useForm<
    NominationValues,
    unknown,
    z.output<typeof nominationSchema>
  >({
    resolver: zodResolver(nominationSchema),
    defaultValues: { ...emptyValues, applicationId: preselectedId ?? '' },
  });

  const constituencyType = useWatch({
    control: form.control,
    name: 'constituencyType',
  });

  function onSubmit(values: z.output<typeof nominationSchema>) {
    startTransition(async () => {
      try {
        const result = await submitNomination(values);
        if (result && 'error' in result) {
          toast.error(result.error);
          return;
        }
        toast.success(NOMINATION_SENT_MESSAGE);
        form.reset(emptyValues);
        setShowLinkHint(false);
      } catch (error) {
        console.error(error);
        toast.error('Something went wrong. Please try again.');
      }
    });
  }

  return (
    <Card>
      <CardContent>
        <Form {...form}>
          <form
            noValidate
            onSubmit={(e) => void form.handleSubmit(onSubmit)(e)}
            className={NOMINATION_FORM_CLASS}
          >
            <FormField
              control={form.control}
              name="applicationId"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Candidate</FormLabel>
                  <FormControl>
                    <CandidatePicker
                      ref={field.ref}
                      onBlur={field.onBlur}
                      candidates={candidates}
                      value={field.value}
                      onValueChange={(value) => {
                        field.onChange(value);
                        setShowLinkHint(false);
                      }}
                    />
                  </FormControl>
                  {showLinkHint && (
                    <FormDescription>
                      Filled in from your link. You can pick someone else.
                    </FormDescription>
                  )}
                  <FormMessage />
                </FormItem>
              )}
            />

            <div className={NOMINATION_GRID_CLASS}>
              <FormField
                control={form.control}
                name="fullName"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Full name</FormLabel>
                    <FormControl>
                      <Input
                        {...field}
                        autoComplete="name"
                        readOnly={identity !== null}
                      />
                    </FormControl>
                    {identity && (
                      <FormDescription>From your account.</FormDescription>
                    )}
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="email"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Northeastern email</FormLabel>
                    <FormControl>
                      <Input
                        {...field}
                        type="email"
                        autoComplete="email"
                        readOnly={identity !== null}
                      />
                    </FormControl>
                    {identity && (
                      <FormDescription>From your account.</FormDescription>
                    )}
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="college"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>College</FormLabel>
                    <Select
                      value={toControlValue(field.value)}
                      onValueChange={field.onChange}
                    >
                      <FormControl>
                        <SelectTrigger ref={field.ref} className="w-full">
                          <SelectValue placeholder="Choose your college" />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        {SENATE_COLLEGES.map((college) => (
                          <SelectItem key={college} value={college}>
                            {college}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="major"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Major</FormLabel>
                    <FormControl>
                      <Input
                        {...field}
                        maxLength={NOMINATION_TEXT_MAX_LENGTH}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>

            <FormField
              control={form.control}
              name="constituencyType"
              render={({ field }) => (
                <FormItem>
                  <FormLabel id={constituencyLabelId}>Constituency</FormLabel>
                  <FormControl>
                    <RadioGroup
                      aria-labelledby={constituencyLabelId}
                      value={toControlValue(field.value)}
                      onValueChange={field.onChange}
                      className={NOMINATION_GRID_CLASS}
                    >
                      {CONSTITUENCY_OPTIONS.map((option, index) => (
                        <label
                          key={option.value}
                          className="has-data-[state=checked]:border-primary flex min-h-11 cursor-pointer items-start gap-3 rounded-lg border p-3"
                        >
                          <RadioGroupItem
                            // Focus target for a missing choice.
                            ref={index === 0 ? field.ref : undefined}
                            value={option.value}
                            className="mt-0.5"
                          />
                          <span className="flex flex-col">
                            <span className="text-sm font-medium">
                              {option.label}
                            </span>
                            <span className="text-muted-foreground text-sm">
                              {option.description}
                            </span>
                          </span>
                        </label>
                      ))}
                    </RadioGroup>
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            {constituencyType === 'community' && (
              <FormField
                control={form.control}
                name="constituency"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Community</FormLabel>
                    <FormControl>
                      <Input
                        {...field}
                        maxLength={NOMINATION_TEXT_MAX_LENGTH}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            )}

            <Button type="submit" disabled={isPending} className="w-fit">
              {isPending ? (
                <>
                  <ACTION_ICONS.pending className="animate-spin" />
                  Submitting…
                </>
              ) : (
                'Submit nomination'
              )}
            </Button>
          </form>
        </Form>
      </CardContent>
    </Card>
  );
}
