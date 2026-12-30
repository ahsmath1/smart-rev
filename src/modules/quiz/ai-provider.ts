import type { Language } from '../../shared/types/domain';
import type {
  AIProviderSettings,
  LessonConcept,
  QuizDifficulty,
  QuizQuestion,
  QuizQuestionType,
  SubjectCategory,
} from '../../shared/types/quiz';
import { createId } from '../../shared/utils/id';

export interface AIQuestionGenerationRequest {
  bankId: string;
  lessonId: string;
  contentVersionId: string;
  subjectName: string;
  subjectCategory: SubjectCategory;
  lessonTitle: string;
  /** Strictly ONLY lesson notes concepts — NEVER child personal data! */
  concepts: readonly LessonConcept[];
  targetCount: number;
  language: Language;
  excludePrompts?: readonly string[];
}

export interface AIQuestionGenerationResult {
  ok: boolean;
  questions: QuizQuestion[];
  errorCode?:
    | 'AI_DISABLED'
    | 'MISSING_API_KEY'
    | 'OFFLINE'
    | 'HTTP_ERROR'
    | 'INVALID_RESPONSE'
    | 'NETWORK_ERROR';
  message?: string;
}

export interface QuizAIProvider {
  readonly id: string;
  generateQuestions(
    request: AIQuestionGenerationRequest,
    settings: AIProviderSettings,
  ): Promise<AIQuestionGenerationResult>;
}

const VALID_TYPES: readonly QuizQuestionType[] = [
  'multiple_choice',
  'true_false',
  'short_answer',
  'fill_blank',
  'math_problem',
  'explanation',
  'application',
  'concept_link',
  'definition_recall',
  'concept_understanding',
  'direct_application',
  'comparison',
  'error_detection',
  'error_correction',
];

const VALID_DIFFICULTIES: readonly QuizDifficulty[] = ['easy', 'medium', 'hard'];

function buildSystemPrompt(language: Language, subjectCategory: SubjectCategory): string {
  const langName = language === 'ar' ? 'Arabic' : language === 'en' ? 'English' : 'French';
  const focusHint =
    subjectCategory === 'math'
      ? 'Prioritize math_problem, application, and calculation/reasoning over pure memorization.'
      : subjectCategory === 'language'
        ? 'Prioritize fill_blank, short_answer, multiple_choice for vocabulary, grammar, and comprehension.'
        : subjectCategory === 'science'
          ? 'Prioritize explanation, concept_link, application, and accurate concept understanding.'
          : 'Choose the most pedagogically appropriate question types for the source notes.';

  return [
    `You are an educational quiz generator writing in ${langName}.`,
    'STRICT SOURCE RULE: Create questions ONLY from the provided lesson concepts. NEVER invent facts outside the provided excerpts.',
    'If the text only supports fewer questions than requested, return fewer questions rather than fabricating information.',
    'Distribute questions evenly across all provided conceptId values.',
    focusHint,
    'Return ONLY valid JSON matching this schema:',
    '{"questions":[{"conceptId":"string","type":"multiple_choice|true_false|short_answer|fill_blank|math_problem|explanation|application|concept_link","prompt":"string","options":["optional"],"correctAnswer":"string","acceptedAnswers":["optional"],"explanation":"string","difficulty":"easy|medium|hard","skillTested":"string"}]}',
    'For true_false questions, set correctAnswer to "true" or "false".',
  ].join('\n');
}

function buildUserPayload(request: AIQuestionGenerationRequest): string {
  // Privacy-by-design: ZERO child name, ID, age, parent info, or review history is included.
  const payload = {
    subject: request.subjectName,
    lessonTitle: request.lessonTitle,
    targetQuestionCount: request.targetCount,
    concepts: request.concepts.map((c) => ({
      conceptId: c.id,
      kind: c.kind,
      label: c.label,
      excerpt: c.sourceExcerpt,
    })),
    avoidExactPrompts: request.excludePrompts?.slice(0, 20) ?? [],
  };
  return JSON.stringify(payload);
}

function extractJsonObject(rawText: string): unknown {
  const trimmed = rawText.trim();
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(trimmed);
  const candidate = fenced?.[1]?.trim() ?? trimmed;
  return JSON.parse(candidate);
}

function validateAndMapAIQuestions(
  rawJson: unknown,
  request: AIQuestionGenerationRequest,
): QuizQuestion[] {
  if (typeof rawJson !== 'object' || rawJson === null) return [];
  const list = (rawJson as { questions?: unknown }).questions;
  if (!Array.isArray(list)) return [];

  const validConceptIds = new Set(request.concepts.map((c) => c.id));
  const now = new Date().toISOString();
  const seenPrompts = new Set<string>(
    (request.excludePrompts ?? []).map((p) => p.trim().toLowerCase()),
  );
  const result: QuizQuestion[] = [];

  for (const item of list) {
    if (typeof item !== 'object' || item === null) continue;
    const obj = item as Record<string, unknown>;

    const conceptId = typeof obj.conceptId === 'string' ? obj.conceptId : '';
    if (!validConceptIds.has(conceptId)) continue;

    const type = obj.type as QuizQuestionType;
    if (!VALID_TYPES.includes(type)) continue;

    const prompt = typeof obj.prompt === 'string' ? obj.prompt.trim() : '';
    const correctAnswer = typeof obj.correctAnswer === 'string' ? obj.correctAnswer.trim() : '';
    if (prompt.length < 4 || correctAnswer.length === 0) continue;

    const pKey = prompt.toLowerCase();
    if (seenPrompts.has(pKey)) continue;
    seenPrompts.add(pKey);

    let options: string[] | undefined;
    if (type === 'multiple_choice') {
      if (!Array.isArray(obj.options)) continue;
      options = obj.options
        .filter((o): o is string => typeof o === 'string' && o.trim().length > 0)
        .map((o) => o.trim());
      if (options.length < 2) continue;
      if (!options.some((o) => o.toLowerCase() === correctAnswer.toLowerCase())) {
        options.push(correctAnswer);
      }
    }

    const acceptedAnswers = Array.isArray(obj.acceptedAnswers)
      ? obj.acceptedAnswers
          .filter((a): a is string => typeof a === 'string' && a.trim().length > 0)
          .map((a) => a.trim())
      : [correctAnswer];
    if (!acceptedAnswers.includes(correctAnswer)) {
      acceptedAnswers.unshift(correctAnswer);
    }

    const difficulty: QuizDifficulty = VALID_DIFFICULTIES.includes(obj.difficulty as QuizDifficulty)
      ? (obj.difficulty as QuizDifficulty)
      : 'medium';

    const explanation =
      typeof obj.explanation === 'string' && obj.explanation.trim().length > 0
        ? obj.explanation.trim()
        : request.concepts.find((c) => c.id === conceptId)?.sourceExcerpt ?? '';

    const skillTested =
      typeof obj.skillTested === 'string' && obj.skillTested.trim().length > 0
        ? obj.skillTested.trim()
        : type;

    result.push({
      id: createId('qq'),
      bankId: request.bankId,
      lessonId: request.lessonId,
      conceptId,
      contentVersionId: request.contentVersionId,
      type,
      prompt,
      options,
      correctAnswer,
      acceptedAnswers,
      explanation,
      difficulty,
      skillTested,
      source: 'ai',
      active: true,
      createdAt: now,
    });
  }

  return result.slice(0, request.targetCount);
}

/**
 * Unified OpenRouter & OpenAI-compatible provider implementation.
 * Zero hardcoded keys — uses ONLY parent-configured runtime settings.
 */
export class OpenAICompatibleQuizProvider implements QuizAIProvider {
  readonly id = 'openai_compatible';

  async generateQuestions(
    request: AIQuestionGenerationRequest,
    settings: AIProviderSettings,
  ): Promise<AIQuestionGenerationResult> {
    if (!settings.enabled || settings.provider === 'disabled') {
      return { ok: false, questions: [], errorCode: 'AI_DISABLED' };
    }
    if (!settings.apiKey.trim()) {
      return { ok: false, questions: [], errorCode: 'MISSING_API_KEY' };
    }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      return { ok: false, questions: [], errorCode: 'OFFLINE' };
    }

    const endpoint =
      settings.provider === 'openrouter'
        ? settings.baseUrl.trim() || 'https://openrouter.ai/api/v1/chat/completions'
        : settings.baseUrl.trim();

    if (!endpoint) {
      return { ok: false, questions: [], errorCode: 'INVALID_RESPONSE', message: 'Missing endpoint URL' };
    }

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${settings.apiKey.trim()}`,
    };
    if (settings.provider === 'openrouter') {
      headers['X-Title'] = 'SMART REVISION';
    }

    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          model: settings.model.trim() || 'openai/gpt-4o-mini',
          temperature: 0.25,
          messages: [
            { role: 'system', content: buildSystemPrompt(request.language, request.subjectCategory) },
            { role: 'user', content: buildUserPayload(request) },
          ],
        }),
      });

      if (!response.ok) {
        return {
          ok: false,
          questions: [],
          errorCode: 'HTTP_ERROR',
          message: `HTTP ${response.status}`,
        };
      }

      const data = (await response.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      const rawContent = data.choices?.[0]?.message?.content;
      if (!rawContent) {
        return { ok: false, questions: [], errorCode: 'INVALID_RESPONSE' };
      }

      const parsed = extractJsonObject(rawContent);
      const questions = validateAndMapAIQuestions(parsed, request);
      if (questions.length === 0) {
        return { ok: false, questions: [], errorCode: 'INVALID_RESPONSE' };
      }

      return { ok: true, questions };
    } catch (err) {
      return {
        ok: false,
        questions: [],
        errorCode: 'NETWORK_ERROR',
        message: err instanceof Error ? err.message : 'Network error',
      };
    }
  }
}

export const defaultAIQuizProvider: QuizAIProvider = new OpenAICompatibleQuizProvider();
