import type { RevisionRating } from '../../shared/types/domain';
import {
  DEFAULT_QUIZ_SR_RULES,
  DEFAULT_QUIZ_THRESHOLDS,
  type ConceptMasteryRecord,
  type LessonConcept,
  type MasteryStatus,
  type QuizAnswer,
  type QuizAttempt,
  type QuizSpacedRepetitionRules,
  type QuizThresholds,
} from '../../shared/types/quiz';

/**
 * Classifies a concept mastery status strictly using configurable thresholds.
 * Refuses to mark a concept mastered from insufficient evidence (e.g. 1 single answer).
 */
export function classifyMasteryStatus(
  answeredCount: number,
  successRate: number | null,
  thresholds: QuizThresholds = DEFAULT_QUIZ_THRESHOLDS,
): MasteryStatus {
  if (
    answeredCount < Math.max(1, thresholds.minQuestionsForJudgement) ||
    successRate === null
  ) {
    return 'insufficient_data';
  }
  if (successRate >= thresholds.masteredMin) {
    return 'mastered';
  }
  if (successRate >= thresholds.consolidatingMin) {
    return 'consolidating';
  }
  return 'needs_review';
}

/**
 * Computes per-concept mastery snapshots for a given child + lesson + content version.
 * Pending manual review answers are EXCLUDED from final mastery percentages until graded.
 */
export function computeConceptMasteryRecords(params: {
  childId: string;
  lessonId: string;
  contentVersionId: string;
  concepts: readonly LessonConcept[];
  answers: readonly QuizAnswer[];
  attempts: readonly QuizAttempt[];
  thresholds?: QuizThresholds;
}): ConceptMasteryRecord[] {
  const thresholds = params.thresholds ?? DEFAULT_QUIZ_THRESHOLDS;
  const attemptDateMap = new Map(
    params.attempts.map((a) => [a.id, a.completedAt ?? a.startedAt]),
  );
  const now = new Date().toISOString();

  return params.concepts
    .filter((c) => c.contentVersionId === params.contentVersionId)
    .map((concept) => {
      const conceptAnswers = params.answers.filter(
        (ans) =>
          ans.conceptId === concept.id &&
          ans.contentVersionId === params.contentVersionId,
      );

      let correctCount = 0;
      let partialCount = 0;
      let incorrectCount = 0;
      let unansweredCount = 0;
      let creditSum = 0;
      let lastTestedAt: string | null = null;

      // Group by attempt to maintain honest mastery evolution history
      const byAttempt = new Map<string, { credit: number; correct: number; total: number; testedAt: string }>();

      for (const ans of conceptAnswers) {
        if (ans.correctness === 'pending_manual_review') {
          continue;
        }
        let credit = 0;
        if (ans.correctness === 'correct') {
          correctCount += 1;
          credit = 1;
        } else if (ans.correctness === 'partial') {
          partialCount += 1;
          credit = typeof ans.partialScore === 'number' ? ans.partialScore : 0.5;
        } else if (ans.correctness === 'incorrect' || ans.correctness === 'incomplete') {
          incorrectCount += 1;
        } else {
          unansweredCount += 1;
        }
        creditSum += credit;

        const testedAt = attemptDateMap.get(ans.attemptId) ?? ans.answeredAt;
        if (!lastTestedAt || testedAt > lastTestedAt) {
          lastTestedAt = testedAt;
        }

        const bucket = byAttempt.get(ans.attemptId) ?? { credit: 0, correct: 0, total: 0, testedAt };
        bucket.total += 1;
        bucket.credit += credit;
        if (ans.correctness === 'correct') bucket.correct += 1;
        byAttempt.set(ans.attemptId, bucket);
      }

      const evaluatedTotal = correctCount + partialCount + incorrectCount + unansweredCount;
      const successRate =
        evaluatedTotal > 0 ? Math.round((creditSum / evaluatedTotal) * 100) : null;

      const history = Array.from(byAttempt.entries())
        .map(([attemptId, data]) => ({
          attemptId,
          testedAt: data.testedAt,
          correctCount: data.correct,
          totalCount: data.total,
          successRate: data.total > 0 ? Math.round((data.credit / data.total) * 100) : 0,
        }))
        .sort((a, b) => a.testedAt.localeCompare(b.testedAt));

      return {
        id: `${params.childId}__${concept.id}`,
        childId: params.childId,
        lessonId: params.lessonId,
        conceptId: concept.id,
        contentVersionId: params.contentVersionId,
        conceptLabelSnapshot: concept.label,
        answeredCount: evaluatedTotal,
        correctCount,
        partialCount,
        incorrectCount,
        unansweredCount,
        successRate,
        status: classifyMasteryStatus(evaluatedTotal, successRate, thresholds),
        lastTestedAt,
        history,
        updatedAt: now,
      };
    });
}

export interface SpacedRepetitionRecommendation {
  shouldUpdateSchedule: boolean;
  recommendedRating: RevisionRating | null;
  reasonCode:
    | 'incomplete_or_ungraded'
    | 'clear_failure_reset'
    | 'weak_concept_blocks_advance'
    | 'consolidating_concepts'
    | 'all_mastered_advance';
  weakConceptIds: string[];
  consolidatingConceptIds: string[];
  masteredConceptIds: string[];
}

/**
 * Integrates quiz outcome + per-concept mastery with the existing spaced repetition engine
 * WITHOUT replacing or overwriting its core interval rules.
 *
 * Key guarantees:
 * - Incomplete or ungraded quizzes NEVER change the review date.
 * - An 80% total score with a weak core concept does NOT blindly advance the lesson.
 */
export function recommendSpacedRepetitionOutcome(params: {
  attempt: QuizAttempt;
  attemptAnswers: readonly QuizAnswer[];
  masteryRecords: readonly ConceptMasteryRecord[];
  rules?: QuizSpacedRepetitionRules;
}): SpacedRepetitionRecommendation {
  const rules = params.rules ?? DEFAULT_QUIZ_SR_RULES;

  // Never change schedule on incomplete or pending manual review attempts
  if (
    params.attempt.status !== 'completed' ||
    params.attempt.pendingReviewCount > 0 ||
    params.attemptAnswers.some((a) => a.correctness === 'pending_manual_review') ||
    params.attempt.scorePercent === null
  ) {
    return {
      shouldUpdateSchedule: false,
      recommendedRating: null,
      reasonCode: 'incomplete_or_ungraded',
      weakConceptIds: [],
      consolidatingConceptIds: [],
      masteredConceptIds: [],
    };
  }

  const weakConceptIds: string[] = [];
  const consolidatingConceptIds: string[] = [];
  const masteredConceptIds: string[] = [];

  for (const m of params.masteryRecords) {
    if (m.status === 'needs_review') weakConceptIds.push(m.conceptId);
    else if (m.status === 'consolidating') consolidatingConceptIds.push(m.conceptId);
    else if (m.status === 'mastered') masteredConceptIds.push(m.conceptId);
  }

  // Per-attempt check for concepts that had mistakes in THIS attempt (catches even single-question fails)
  const failedInThisAttempt = new Set<string>();
  for (const ans of params.attemptAnswers) {
    if (ans.correctness === 'incorrect' || ans.correctness === 'unanswered') {
      failedInThisAttempt.add(ans.conceptId);
    }
  }
  const effectiveWeakIds = Array.from(new Set([...weakConceptIds, ...failedInThisAttempt]));

  const evaluatedConceptsCount =
    weakConceptIds.length + consolidatingConceptIds.length + masteredConceptIds.length;

  // Clear failure: very low overall score OR strict majority of evaluated concepts are weak
  if (
    params.attempt.scorePercent < rules.resetScoreMax ||
    (evaluatedConceptsCount > 0 && weakConceptIds.length > evaluatedConceptsCount / 2)
  ) {
    return {
      shouldUpdateSchedule: true,
      recommendedRating: 'forgot',
      reasonCode: 'clear_failure_reset',
      weakConceptIds: effectiveWeakIds,
      consolidatingConceptIds,
      masteredConceptIds,
    };
  }

  // Weak concepts block advancement even if overall score looks good (e.g., 80%)
  if (rules.weakConceptBlocksAdvance && effectiveWeakIds.length > 0) {
    return {
      shouldUpdateSchedule: true,
      recommendedRating: 'hard',
      reasonCode: 'weak_concept_blocks_advance',
      weakConceptIds: effectiveWeakIds,
      consolidatingConceptIds,
      masteredConceptIds,
    };
  }

  // Consolidating concepts need reinforcement before advancing interval
  if (consolidatingConceptIds.length > 0) {
    return {
      shouldUpdateSchedule: true,
      recommendedRating: 'hard',
      reasonCode: 'consolidating_concepts',
      weakConceptIds: effectiveWeakIds,
      consolidatingConceptIds,
      masteredConceptIds,
    };
  }

  // Excellent overall score AND no weak or consolidating concepts
  if (params.attempt.scorePercent >= rules.advanceScoreMin) {
    return {
      shouldUpdateSchedule: true,
      recommendedRating: 'easy',
      reasonCode: 'all_mastered_advance',
      weakConceptIds: [],
      consolidatingConceptIds: [],
      masteredConceptIds,
    };
  }

  return {
    shouldUpdateSchedule: true,
    recommendedRating: 'hard',
    reasonCode: 'consolidating_concepts',
    weakConceptIds: effectiveWeakIds,
    consolidatingConceptIds,
    masteredConceptIds,
  };
}

/**
 * Builds the prioritized concept list for Smart Targeted Review:
 * 1. Weak concepts (`needs_review`)
 * 2. Consolidating concepts (`consolidating`)
 * 3. Insufficient-data concepts (not yet evaluated enough)
 * 4. Mastered concepts (periodic check)
 */
export function buildTargetedConceptPriority(
  concepts: readonly LessonConcept[],
  masteryRecords: readonly ConceptMasteryRecord[],
): string[] {
  const masteryMap = new Map(masteryRecords.map((m) => [m.conceptId, m]));
  const weight = (conceptId: string): number => {
    const m = masteryMap.get(conceptId);
    if (!m) return 2; // never tested
    switch (m.status) {
      case 'needs_review':
        return 0;
      case 'consolidating':
        return 1;
      case 'insufficient_data':
        return 2;
      case 'mastered':
      default:
        return 3;
    }
  };

  return concepts
    .filter((c) => c.active)
    .slice()
    .sort((a, b) => {
      const wa = weight(a.id);
      const wb = weight(b.id);
      if (wa !== wb) return wa - wb;
      const ma = masteryMap.get(a.id)?.successRate ?? 50;
      const mb = masteryMap.get(b.id)?.successRate ?? 50;
      if (ma !== mb) return ma - mb;
      return a.orderIndex - b.orderIndex;
    })
    .map((c) => c.id);
}
