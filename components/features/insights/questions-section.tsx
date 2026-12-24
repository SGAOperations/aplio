import { getQuestionInsights } from '@/prisma/data/insights';

import { maxByValue } from '@/lib/insights';
import type { InsightsRange } from '@/lib/types';

import { ChoiceDistributionChart } from '@/components/features/insights/choice-distribution-chart';
import {
  InsightCard,
  InsightCardSkeleton,
} from '@/components/features/insights/insight-card';
import {
  InsightSection,
  InsightSectionSkeleton,
} from '@/components/features/insights/insight-section';

interface QuestionsSectionProps {
  range: InsightsRange;
}

export async function QuestionsSection({ range }: QuestionsSectionProps) {
  const questions = await getQuestionInsights(range);
  const topChoiceValue = maxByValue(
    questions.choiceDistributions.flatMap((q) =>
      q.values.map((v) => ({ ...v, questionLabel: q.label })),
    ),
    (v) => v.count,
  );

  return (
    <InsightSection slug="questions" title="Questions">
      <InsightCard
        title="Choice Distribution"
        description="Answer distribution for a single- or multiple-choice question. Retired options are never dropped."
        meta={`n = ${questions.choiceDistributions.length} question${questions.choiceDistributions.length === 1 ? '' : 's'} charted`}
        takeaway={
          topChoiceValue
            ? `"${topChoiceValue.value}" is the most selected answer, on "${topChoiceValue.questionLabel}" (${topChoiceValue.count}).`
            : undefined
        }
        isEmpty={questions.choiceDistributions.length === 0}
        emptyMessage="No choice questions answered in this range."
      >
        <ChoiceDistributionChart questions={questions.choiceDistributions} />
      </InsightCard>
    </InsightSection>
  );
}

export function QuestionsSectionSkeleton() {
  return (
    <InsightSectionSkeleton title="Questions">
      <InsightCardSkeleton />
    </InsightSectionSkeleton>
  );
}
