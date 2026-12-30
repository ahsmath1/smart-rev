export type QuizQuestionType =
  | 'multiple_choice'
  | 'true_false'
  | 'short_answer'
  | 'fill_blank'
  | 'math_problem'
  | 'explanation'
  | 'application'
  | 'concept_link'
  | 'definition_recall'
  | 'concept_understanding'
  | 'direct_application'
  | 'comparison'
  | 'error_detection'
  | 'error_correction';

export type QuizDifficulty = 'easy' | 'medium' | 'hard';

export type QuizLengthPreset = 5 | 8 | 12;

export type SubjectCategory = 'math' | 'language' | 'science' | 'general';

export type ConceptKind =
  | 'definition'
  | 'property'
  | 'rule'
  | 'formula'
  | 'example'
  | 'application'
  | 'vocabulary'
  | 'grammar'
  | 'relationship'
  | 'comparison'
  | 'common_mistake'
  | 'summary'
  | 'fact'
  | 'general';

export type MasteryStatus =
  | 'mastered'
  | 'consolidating'
  | 'needs_review'
  | 'insufficient_data';

export type AnswerCorrectness =
  | 'correct'
  | 'incorrect'
  | 'partial'
  | 'incomplete'
  | 'unanswered'
  | 'pending_manual_review';

export type AIProviderType = 'disabled' | 'openrouter' | 'openai_compatible';

export interface StructuredLessonMetadata {
  subject?: string;
  gradeLevel?: string;
  lessonTitle?: string;
  unit?: string;
  keyTerms: string[];
  detectedSections: Array<'A' | 'B' | 'C' | 'D' | 'E' | 'F' | 'G' | 'H' | 'I' | 'J'>;
  isStructured: boolean;
  warnings: Array<
    | 'too_short'
    | 'missing_definitions'
    | 'missing_reference_answers'
    | 'missing_examples'
    | 'ambiguous_content'
  >;
}

export interface LessonContentVersion {
  id: string;
  lessonId: string;
  versionNumber: number;
  contentHash: string;
  contentSnapshot: string;
  descriptionSnapshot: string;
  titleSnapshot: string;
  structuredMeta?: StructuredLessonMetadata;
  createdAt: string;
}

export interface LessonConcept {
  id: string;
  lessonId: string;
  contentVersionId: string;
  label: string;
  kind: ConceptKind;
  sourceExcerpt: string;
  orderIndex: number;
  active: boolean;
  createdAt: string;
  /** Optional rich fields populated by structured lesson analysis (Sections A–J) */
  definition?: string;
  explanation?: string;
  properties?: string[];
  conditions?: string;
  exceptions?: string;
  steps?: string[];
  commonMistake?: string;
  correction?: string;
  exampleText?: string;
  referenceAnswer?: string;
  rememberPoint?: string;
}

export interface LessonSkill {
  id: string;
  lessonId: string;
  contentVersionId: string;
  conceptId: string | null;
  name: string;
  sourceExcerpt: string;
  orderIndex: number;
  active: boolean;
  createdAt: string;
}

export interface QuizQuestionBank {
  id: string;
  lessonId: string;
  childId: string;
  contentVersionId: string;
  subjectCategory: SubjectCategory;
  status: 'active' | 'outdated';
  generatedBy: 'local' | 'ai' | 'hybrid';
  targetQuestionCount: number;
  approvalStatus?: 'draft' | 'approved';
  approvedAt?: string | null;
  parsedMeta?: StructuredLessonMetadata;
  createdAt: string;
  updatedAt: string;
}

export interface QuizQuestion {
  id: string;
  bankId: string;
  lessonId: string;
  conceptId: string;
  contentVersionId: string;
  type: QuizQuestionType;
  prompt: string;
  options?: string[];
  correctAnswer: string;
  acceptedAnswers: string[];
  explanation: string;
  difficulty: QuizDifficulty;
  skillTested: string;
  skillId?: string;
  /** Exact excerpt inside the lesson notes backing this question */
  sourceExcerpt?: string;
  /** True when a bare numeric answer alone is NOT sufficient (requires justification) */
  requiresJustification?: boolean;
  /** Parent review/approval flag (defaults true for legacy questions) */
  approved?: boolean;
  /** Optional hint for step-by-step math problems */
  expectedSteps?: string[];
  source: 'local' | 'ai';
  active: boolean;
  createdAt: string;
}

export interface QuizAttempt {
  id: string;
  childId: string;
  subjectId: string;
  lessonId: string;
  contentVersionId: string;
  contentVersionNumber: number;
  bankId: string;
  questionIds: string[];
  status: 'in_progress' | 'completed';
  startedAt: string;
  completedAt: string | null;
  elapsedSeconds: number;
  correctCount: number;
  incorrectCount: number;
  partialCount?: number;
  incompleteCount?: number;
  unansweredCount: number;
  pendingReviewCount: number;
  totalQuestions: number;
  scorePercent: number | null;
  isTargetedReview: boolean;
  appliedToSpacedRepetition: boolean;
  recommendedRating: 'easy' | 'hard' | 'forgot' | null;
}

export interface QuizAnswer {
  id: string;
  attemptId: string;
  questionId: string;
  conceptId: string;
  lessonId: string;
  contentVersionId: string;
  childAnswer: string;
  correctness: AnswerCorrectness;
  /** Numeric credit in [0, 1] (1 = correct, 0.5 = partial, 0 = incorrect/unanswered) */
  partialScore?: number;
  needsManualReview: boolean;
  manuallyReviewed: boolean;
  feedbackNote: string;
  answeredAt: string;
}

export interface ConceptMasteryRecord {
  id: string;
  childId: string;
  lessonId: string;
  conceptId: string;
  contentVersionId: string;
  conceptLabelSnapshot: string;
  answeredCount: number;
  correctCount: number;
  partialCount?: number;
  incorrectCount: number;
  unansweredCount: number;
  successRate: number | null;
  status: MasteryStatus;
  lastTestedAt: string | null;
  history: Array<{
    attemptId: string;
    testedAt: string;
    correctCount: number;
    totalCount: number;
    successRate: number;
  }>;
  updatedAt: string;
}

export interface QuizThresholds {
  masteredMin: number; // default 85
  consolidatingMin: number; // default 60
  minQuestionsForJudgement: number; // default 2
}

export interface QuizSpacedRepetitionRules {
  /** Minimum overall score required alongside mastered concepts to advance ('easy') */
  advanceScoreMin: number; // default 85
  /** Below this score (or majority weak concepts), reset lesson cycle ('forgot') */
  resetScoreMax: number; // default 40
  /** Whether a single weak concept forces 'hard' even when overall score >= 85% */
  weakConceptBlocksAdvance: boolean; // default true
}

export interface AIProviderSettings {
  id: 'default';
  provider: AIProviderType;
  enabled: boolean;
  baseUrl: string;
  model: string;
  apiKey: string;
  defaultQuizLength: QuizLengthPreset;
  thresholds: QuizThresholds;
  srRules: QuizSpacedRepetitionRules;
  updatedAt: string;
}

export const DEFAULT_QUIZ_THRESHOLDS: QuizThresholds = {
  masteredMin: 85,
  consolidatingMin: 60,
  minQuestionsForJudgement: 2,
};

export const DEFAULT_QUIZ_SR_RULES: QuizSpacedRepetitionRules = {
  advanceScoreMin: 85,
  resetScoreMax: 40,
  weakConceptBlocksAdvance: true,
};

export const DEFAULT_AI_PROVIDER_SETTINGS: AIProviderSettings = {
  id: 'default',
  provider: 'disabled',
  enabled: false,
  baseUrl: 'https://openrouter.ai/api/v1/chat/completions',
  model: 'openai/gpt-4o-mini',
  apiKey: '',
  defaultQuizLength: 5,
  thresholds: { ...DEFAULT_QUIZ_THRESHOLDS },
  srRules: { ...DEFAULT_QUIZ_SR_RULES },
  updatedAt: '1970-01-01T00:00:00.000Z',
};

export interface BackupQuizData {
  lessonContentVersions: LessonContentVersion[];
  lessonConcepts: LessonConcept[];
  lessonSkills?: LessonSkill[];
  quizQuestionBanks: QuizQuestionBank[];
  quizQuestions: QuizQuestion[];
  quizAttempts: QuizAttempt[];
  quizAnswers: QuizAnswer[];
  conceptMastery: ConceptMasteryRecord[];
  aiProviderSettings: AIProviderSettings[];
}
