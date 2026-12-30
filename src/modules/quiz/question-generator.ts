import type { Language } from '../../shared/types/domain';
import type {
  LessonConcept,
  LessonSkill,
  QuizDifficulty,
  QuizQuestion,
  QuizQuestionType,
  SubjectCategory,
} from '../../shared/types/quiz';
import { createId } from '../../shared/utils/id';
import { normalizeDigits } from './concept-analyzer';

interface ExtractedPair {
  term: string;
  explanation: string;
}

interface ExtractedEquation {
  leftExpr: string;
  rightResult: string;
  raw: string;
}

function cleanText(text: string): string {
  return text.replace(/\s+/g, ' ').replace(/[.!?؟؛]+$/, '').trim();
}

function stripLeadingPrefix(text: string): string {
  return text
    .replace(
      /^\s*(?:définition|definition|propriété|propriete|property|règle|regle|rule|formule|formula|exemple|example|application|تعريف|خاصية|قاعدة|قانون|صيغة|مثال|تطبيق|تمرين|مسألة)\s*(?:\d+\s*)?[:\-–—]?\s*/i,
      '',
    )
    .trim();
}

/**
 * Extracts "Term : Definition/Value" or "Term est Definition" strictly from a source excerpt.
 */
function extractKeyValuePair(excerpt: string): ExtractedPair | null {
  const cleaned = cleanText(stripLeadingPrefix(excerpt));

  // Pattern 1: Colon separator (most reliable across FR/AR/EN)
  const colonIdx = cleaned.indexOf(':');
  if (colonIdx >= 2 && colonIdx <= 60) {
    const term = cleaned.slice(0, colonIdx).trim();
    const explanation = cleaned.slice(colonIdx + 1).trim();
    if (term.length >= 2 && explanation.length >= 3) {
      return { term, explanation };
    }
  }

  // Pattern 2: French "est" / "sont" / "signifie"
  const frMatch = /^([^.,;:!?]{2,45}?)\s+(?:est|sont|signifie|représente|permet de|désigne)\s+(.{4,})$/i.exec(cleaned);
  if (frMatch && frMatch[1] && frMatch[2]) {
    return { term: frMatch[1].trim(), explanation: frMatch[2].trim() };
  }

  // Pattern 3: English "is" / "are" / "means" / "equals"
  const enMatch = /^([^.,;:!?]{2,45}?)\s+(?:is|are|means|represents|equals)\s+(.{4,})$/i.exec(cleaned);
  if (enMatch && enMatch[1] && enMatch[2]) {
    return { term: enMatch[1].trim(), explanation: enMatch[2].trim() };
  }

  // Pattern 4: Arabic "هو / هي / يعني / يساوي"
  const arMatch = /^([^.،؛:!؟]{2,45}?)\s+(?:هو|هي|يعني|يمثل|يساوي|تساوي|تسمى|يسمى)\s+(.{3,})$/.exec(cleaned);
  if (arMatch && arMatch[1] && arMatch[2]) {
    return { term: arMatch[1].trim(), explanation: arMatch[2].trim() };
  }

  return null;
}

/**
 * Extracts explicit arithmetic equations present directly in lesson text (e.g. "3/4 = 0.75", "6 × 7 = 42").
 * Never invents math formulas that aren't grounded in the lesson text.
 */
function extractEquation(excerpt: string): ExtractedEquation | null {
  const normalized = normalizeDigits(excerpt);
  const match = /(-?\d+(?:[.,]\d+)?(?:\s*[+\-×x*÷/]\s*-?\d+(?:[.,]\d+)?)+)\s*=\s*(-?\d+(?:[.,]\d+)?(?:\s*\/\s*-?\d+(?:[.,]\d+)?)?%?)/.exec(normalized);
  if (!match || !match[1] || !match[2]) return null;
  return {
    leftExpr: match[1].trim(),
    rightResult: match[2].trim(),
    raw: match[0].trim(),
  };
}

/**
 * Picks a meaningful word from a source excerpt to mask for fill-in-the-blank questions.
 */
function pickClozeTarget(excerpt: string): { masked: string; answer: string } | null {
  const cleaned = cleanText(stripLeadingPrefix(excerpt));
  const words = cleaned.split(/\s+/).filter((w) => w.length > 0);
  if (words.length < 4) return null;

  const stopWords = new Set([
    'dans', 'avec', 'pour', 'sans', 'sous', 'plus', 'moins', 'tout', 'tous', 'elle', 'nous', 'vous', 'sont', 'être', 'avoir', 'mais', 'donc', 'alors', 'ainsi', 'cette', 'leur', 'entre', 'comme', 'quand', 'aussi',
    'the', 'and', 'for', 'with', 'that', 'this', 'from', 'have', 'are', 'was', 'were', 'been', 'will', 'can', 'into', 'than', 'then', 'when', 'also',
    'في', 'من', 'إلى', 'على', 'عن', 'مع', 'هذا', 'هذه', 'ذلك', 'تلك', 'التي', 'الذي', 'كان', 'يكون', 'بعد', 'قبل', 'عند', 'بين', 'لكن', 'أو', 'ثم', 'كما',
  ]);

  // Prefer numeric terms or longer content words near the middle/end
  let bestIdx = -1;
  let bestScore = -1;
  for (let i = 1; i < words.length; i++) {
    const raw = words[i] ?? '';
    const bare = raw.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
    if (bare.length < 3 && !/\d/.test(bare)) continue;
    if (stopWords.has(bare.toLowerCase())) continue;

    let score = bare.length;
    if (/\d/.test(bare)) score += 6;
    if (i >= Math.floor(words.length / 2)) score += 2;
    if (score > bestScore) {
      bestScore = score;
      bestIdx = i;
    }
  }

  if (bestIdx === -1) return null;
  const targetRaw = words[bestIdx] ?? '';
  const answer = targetRaw.replace(/^[^\p{L}\p{N}/.,%+\-×÷]+|[^\p{L}\p{N}/.,%+\-×÷]+$/gu, '');
  if (!answer) return null;

  const maskedWords = words.slice();
  maskedWords[bestIdx] = '_____';
  return { masked: maskedWords.join(' '), answer };
}

function getPromptStrings(language: Language) {
  if (language === 'ar') {
    return {
      mathSolve: (expr: string) => `احسب قيمة: ${expr} = ؟`,
      mathSkill: 'الحساب والاستدلال الرياضي',
      mathExplain: (raw: string) => `حسب ملاحظات الدرس: ${raw}`,
      mcDef: (term: string) => `بحسب الدرس، ما الصحيح بخصوص «${term}»؟`,
      mcSkill: 'فهم المفاهيم',
      shortDef: (term: string) => `ماذا يعني «${term}» حسب الدرس؟`,
      fillBlank: (masked: string) => `أكمل العبارة التالية من الدرس:\n${masked}`,
      fillSkill: 'استرجاع القاعدة والمصطلح',
      tfTrue: (stmt: string) => `صح أم خطأ: ${stmt}`,
      tfSkill: 'التحقق من صحة المعلومة',
      tfTrueVal: 'true',
      tfFalseVal: 'false',
      tfExplainTrue: (src: string) => `صحيح — وارد في الدرس: «${src}»`,
      tfExplainFalse: (src: string) => `خطأ — الصحيح حسب الدرس: «${src}»`,
      explainPrompt: (label: string) => `اشرح بكلماتك معنى أو سبب ما يلي حسب الدرس: «${label}»`,
      explainSkill: 'التفسير والتعليل',
      applyPrompt: (rule: string) => `اذكر كيف نطبق هذه القاعدة/الفكرة من الدرس في مثال بسيط:\n«${rule}»`,
      applySkill: 'التطبيق العملي',
      linkPrompt: (a: string, b: string) => `كيف يرتبط المفهومان التاليان داخل الدرس: «${a}» و«${b}»؟`,
      linkSkill: 'الربط بين المفاهيم',
      fromLesson: (src: string) => `المرجع من الدرس: «${src}»`,
      tfSwapTemplate: (term: string, wrong: string) => `بحسب الدرس، «${term}» هو/هي: ${wrong}`,
      defRecall: (label: string) => `ما تعريف «${label}» كما ورد في الدرس؟`,
      defRecallSkill: 'استرجاع التعريف',
      understand: (label: string) => `اشرح مفهوم «${label}» ومتى نستخدمه حسب الدرس:`,
      understandSkill: 'فهم المفهوم وشروطه',
      conditionsQ: (label: string) => `ما شروط تطبيق «${label}» كما وردت في الدرس؟`,
      directApp: (label: string) => `طبّق القاعدة أو الخطوات الخاصة بـ «${label}» كما ورد في الدرس:`,
      directAppSkill: 'التطبيق المباشر',
      compareQ: (label: string) => `قارن وميّز في ما يلي حسب الدرس: «${label}»`,
      compareSkill: 'المقارنة والتمييز',
      errDetectQ: (mistake: string) => `صح أم خطأ (اكتشف الخطأ): هل العبارة التالية صحيحة؟ «${mistake}»`,
      errDetectSkill: 'اكتشاف الخطأ',
      errCorrectQ: (mistake: string) => `اكتشف الخطأ وصحّحه في العبارة التالية: «${mistake}»`,
      errCorrectSkill: 'تصحيح الخطأ',
      mathJustify: (expr: string) => `احسب مع ذكر التبرير أو الخطوة الأساسية: ${expr} = ؟`,
    };
  }

  if (language === 'en') {
    return {
      mathSolve: (expr: string) => `Calculate: ${expr} = ?`,
      mathSkill: 'Math calculation & reasoning',
      mathExplain: (raw: string) => `From the lesson notes: ${raw}`,
      mcDef: (term: string) => `According to the lesson, what matches "${term}"?`,
      mcSkill: 'Concept comprehension',
      shortDef: (term: string) => `According to the lesson, what is "${term}"?`,
      fillBlank: (masked: string) => `Complete the following statement from the lesson:\n${masked}`,
      fillSkill: 'Rule & term recall',
      tfTrue: (stmt: string) => `True or False: ${stmt}`,
      tfSkill: 'Statement verification',
      tfTrueVal: 'true',
      tfFalseVal: 'false',
      tfExplainTrue: (src: string) => `True — stated in the lesson: "${src}"`,
      tfExplainFalse: (src: string) => `False — according to the lesson: "${src}"`,
      explainPrompt: (label: string) => `Explain in your own words according to the lesson: "${label}"`,
      explainSkill: 'Explanation & reasoning',
      applyPrompt: (rule: string) => `Give a short example showing how to apply this rule from the lesson:\n"${rule}"`,
      applySkill: 'Practical application',
      linkPrompt: (a: string, b: string) => `How are "${a}" and "${b}" connected in this lesson?`,
      linkSkill: 'Linking concepts',
      fromLesson: (src: string) => `Lesson source: "${src}"`,
      tfSwapTemplate: (term: string, wrong: string) => `According to the lesson, "${term}" is: ${wrong}`,
      defRecall: (label: string) => `What is the definition of "${label}" according to the lesson?`,
      defRecallSkill: 'Definition recall',
      understand: (label: string) => `Explain "${label}" and its conditions according to the lesson:`,
      understandSkill: 'Concept understanding',
      conditionsQ: (label: string) => `Under what conditions do we apply "${label}"?`,
      directApp: (label: string) => `Apply the steps or rule for "${label}" from the lesson:`,
      directAppSkill: 'Direct application',
      compareQ: (label: string) => `Compare and distinguish according to the lesson: "${label}"`,
      compareSkill: 'Comparison & distinction',
      errDetectQ: (mistake: string) => `True or False (spot the mistake): "${mistake}"`,
      errDetectSkill: 'Error detection',
      errCorrectQ: (mistake: string) => `Identify and correct the mistake: "${mistake}"`,
      errCorrectSkill: 'Error correction',
      mathJustify: (expr: string) => `Solve and justify the main step: ${expr} = ?`,
    };
  }

  return {
    mathSolve: (expr: string) => `Calcule : ${expr} = ?`,
    mathSkill: 'Calcul et raisonnement mathématique',
    mathExplain: (raw: string) => `D’après les notes du cours : ${raw}`,
    mcDef: (term: string) => `D’après le cours, qu’est-ce qui correspond à « ${term} » ?`,
    mcSkill: 'Compréhension du concept',
    shortDef: (term: string) => `D’après le cours, que signifie « ${term} » ?`,
    fillBlank: (masked: string) => `Complète cette phrase du cours :\n${masked}`,
    fillSkill: 'Rappel de règle et vocabulaire',
    tfTrue: (stmt: string) => `Vrai ou faux : ${stmt}`,
    tfSkill: 'Vérification d’information',
    tfTrueVal: 'true',
    tfFalseVal: 'false',
    tfExplainTrue: (src: string) => `Vrai — présent dans le cours : « ${src} »`,
    tfExplainFalse: (src: string) => `Faux — d’après le cours : « ${src} »`,
    explainPrompt: (label: string) => `Explique avec tes mots selon le cours : « ${label} »`,
    explainSkill: 'Explication et justification',
    applyPrompt: (rule: string) => `Montre comment appliquer cette règle du cours sur un exemple simple :\n« ${rule} »`,
    applySkill: 'Application pratique',
    linkPrompt: (a: string, b: string) => `Quel est le lien entre « ${a} » et « ${b} » dans ce cours ?`,
    linkSkill: 'Lien entre deux concepts',
    fromLesson: (src: string) => `Source du cours : « ${src} »`,
    tfSwapTemplate: (term: string, wrong: string) => `D’après le cours, « ${term} » correspond à : ${wrong}`,
    defRecall: (label: string) => `Quelle est la définition de « ${label} » selon le cours ?`,
    defRecallSkill: 'Rappel de définition',
    understand: (label: string) => `Explique « ${label} » et ses conditions d’après le cours :`,
    understandSkill: 'Compréhension du concept',
    conditionsQ: (label: string) => `Quelles sont les conditions d’application de « ${label} » ?`,
    directApp: (label: string) => `Applique les étapes ou la règle de « ${label} » selon le cours :`,
    directAppSkill: 'Application directe',
    compareQ: (label: string) => `Compare et distingue d’après le cours : « ${label} »`,
    compareSkill: 'Comparaison et distinction',
    errDetectQ: (mistake: string) => `Vrai ou faux (repère l’erreur) : « ${mistake} »`,
    errDetectSkill: 'Détection d’erreur',
    errCorrectQ: (mistake: string) => `Corrige l’erreur suivante d’après le cours : « ${mistake} »`,
    errCorrectSkill: 'Correction d’erreur',
    mathJustify: (expr: string) => `Calcule en justifiant l’étape principale : ${expr} = ?`,
  };
}

function deterministicShuffle<T>(items: T[], seed: number): T[] {
  const arr = items.slice();
  let s = seed >>> 0;
  for (let i = arr.length - 1; i > 0; i--) {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    const j = s % (i + 1);
    const tmp = arr[i]!;
    arr[i] = arr[j]!;
    arr[j] = tmp;
  }
  return arr;
}

export interface LocalGeneratorParams {
  bankId: string;
  lessonId: string;
  contentVersionId: string;
  concepts: readonly LessonConcept[];
  skills?: readonly LessonSkill[];
  subjectCategory: SubjectCategory;
  targetCount: number;
  language: Language;
  /** Restrict generation to specific weak/target concept IDs when doing targeted review */
  targetConceptIds?: readonly string[];
  /** Exclude exact prompts already asked previously to avoid verbatim repeats */
  excludePrompts?: ReadonlySet<string>;
  seed?: number;
}

function makeQuestion(
  params: {
    bankId: string;
    lessonId: string;
    conceptId: string;
    contentVersionId: string;
    type: QuizQuestionType;
    prompt: string;
    options?: string[];
    correctAnswer: string;
    acceptedAnswers?: string[];
    explanation: string;
    difficulty: QuizDifficulty;
    skillTested: string;
    skillId?: string;
    sourceExcerpt?: string;
    requiresJustification?: boolean;
    expectedSteps?: string[];
    now: string;
  },
): QuizQuestion {
  return {
    id: createId('qq'),
    bankId: params.bankId,
    lessonId: params.lessonId,
    conceptId: params.conceptId,
    contentVersionId: params.contentVersionId,
    type: params.type,
    prompt: params.prompt,
    options: params.options,
    correctAnswer: params.correctAnswer,
    acceptedAnswers: params.acceptedAnswers ?? [params.correctAnswer],
    explanation: params.explanation,
    difficulty: params.difficulty,
    skillTested: params.skillTested,
    skillId: params.skillId,
    sourceExcerpt: params.sourceExcerpt,
    requiresJustification: params.requiresJustification,
    expectedSteps: params.expectedSteps,
    approved: false,
    source: 'local',
    active: true,
    createdAt: params.now,
  };
}

/**
 * Generates grounded, non-hallucinated questions strictly from extracted LessonConcepts.
 *
 * Guarantees:
 * - Zero outside facts invented.
 * - Produces fewer questions rather than fabricating fluff when notes are short.
 * - Distributes questions evenly across ALL concepts (round-robin).
 * - Adapts question type priority to subjectCategory (math / language / science / general).
 * - Supports targeted regeneration for weak concepts while excluding prior prompts.
 */
export function generateLocalQuestions(params: LocalGeneratorParams): QuizQuestion[] {
  const activeConcepts = params.concepts.filter((c) => c.active);
  if (activeConcepts.length === 0 || params.targetCount <= 0) {
    return [];
  }

  const targetPool =
    params.targetConceptIds && params.targetConceptIds.length > 0
      ? activeConcepts.filter((c) => params.targetConceptIds!.includes(c.id))
      : activeConcepts;

  if (targetPool.length === 0) return [];

  const str = getPromptStrings(params.language);
  const now = new Date().toISOString();
  const excluded = new Set<string>(
    Array.from(params.excludePrompts ?? []).map((p) => p.trim().toLowerCase()),
  );
  const usedPrompts = new Set<string>(excluded);

  // Collect all key-value pairs across the whole lesson ONLY to build truthful intra-lesson distractors
  const allPairs = activeConcepts
    .map((c) => ({ conceptId: c.id, pair: extractKeyValuePair(c.sourceExcerpt) }))
    .filter((entry): entry is { conceptId: string; pair: ExtractedPair } => entry.pair !== null);

  // Build candidate questions grouped per concept
  const perConceptCandidates = new Map<string, QuizQuestion[]>();

  targetPool.forEach((concept, cIdx) => {
    const candidates: QuizQuestion[] = [];
    const matchedSkill = (params.skills ?? []).find((s) => s.conceptId === concept.id);
    const eq = extractEquation(concept.sourceExcerpt) ?? (concept.definition ? extractEquation(concept.definition) : null);
    const pair = extractKeyValuePair(concept.sourceExcerpt);
    const cloze = pickClozeTarget(concept.definition ?? concept.sourceExcerpt);
    const sourceExcerpt = concept.sourceExcerpt;
    const refAns = concept.referenceAnswer;

    // 0. Structured Rich Questions (Comparison, Common Mistake / Error Detection & Correction, Definition Recall, Conditions, Steps)
    if (concept.kind === 'common_mistake' || concept.commonMistake) {
      const mistakeText = concept.commonMistake ?? cleanText(concept.sourceExcerpt);
      candidates.push(
        makeQuestion({
          bankId: params.bankId,
          lessonId: params.lessonId,
          conceptId: concept.id,
          contentVersionId: params.contentVersionId,
          type: 'error_detection',
          prompt: str.errDetectQ(mistakeText),
          correctAnswer: 'false',
          acceptedAnswers: ['false', 'faux', 'خطأ'],
          explanation: concept.correction
            ? `${concept.correction} (${str.fromLesson(sourceExcerpt)})`
            : str.tfExplainFalse(sourceExcerpt),
          difficulty: 'medium',
          skillTested: matchedSkill?.name ?? str.errDetectSkill,
          skillId: matchedSkill?.id,
          sourceExcerpt,
          now,
        }),
      );
      if (concept.correction) {
        candidates.push(
          makeQuestion({
            bankId: params.bankId,
            lessonId: params.lessonId,
            conceptId: concept.id,
            contentVersionId: params.contentVersionId,
            type: 'error_correction',
            prompt: str.errCorrectQ(mistakeText),
            correctAnswer: concept.correction,
            acceptedAnswers: [concept.correction, ...(refAns ? [refAns] : [])],
            explanation: str.fromLesson(sourceExcerpt),
            difficulty: 'hard',
            skillTested: matchedSkill?.name ?? str.errCorrectSkill,
            skillId: matchedSkill?.id,
            sourceExcerpt,
            now,
          }),
        );
      }
    }

    if (concept.kind === 'comparison') {
      candidates.push(
        makeQuestion({
          bankId: params.bankId,
          lessonId: params.lessonId,
          conceptId: concept.id,
          contentVersionId: params.contentVersionId,
          type: 'comparison',
          prompt: str.compareQ(concept.label),
          correctAnswer: refAns ?? concept.definition ?? cleanText(sourceExcerpt),
          acceptedAnswers: refAns ? [refAns] : [],
          explanation: str.fromLesson(sourceExcerpt),
          difficulty: 'hard',
          skillTested: matchedSkill?.name ?? str.compareSkill,
          skillId: matchedSkill?.id,
          sourceExcerpt,
          now,
        }),
      );
    }

    if (concept.definition && concept.kind === 'definition') {
      candidates.push(
        makeQuestion({
          bankId: params.bankId,
          lessonId: params.lessonId,
          conceptId: concept.id,
          contentVersionId: params.contentVersionId,
          type: 'definition_recall',
          prompt: str.defRecall(concept.label),
          correctAnswer: refAns ?? concept.definition,
          acceptedAnswers: [concept.definition, ...(refAns ? [refAns] : [])],
          explanation: str.fromLesson(sourceExcerpt),
          difficulty: 'easy',
          skillTested: matchedSkill?.name ?? str.defRecallSkill,
          skillId: matchedSkill?.id,
          sourceExcerpt,
          now,
        }),
      );
    }

    if (concept.conditions) {
      candidates.push(
        makeQuestion({
          bankId: params.bankId,
          lessonId: params.lessonId,
          conceptId: concept.id,
          contentVersionId: params.contentVersionId,
          type: 'concept_understanding',
          prompt: str.conditionsQ(concept.label),
          correctAnswer: concept.conditions,
          acceptedAnswers: [concept.conditions],
          explanation: str.fromLesson(sourceExcerpt),
          difficulty: 'medium',
          skillTested: matchedSkill?.name ?? str.understandSkill,
          skillId: matchedSkill?.id,
          sourceExcerpt,
          now,
        }),
      );
    }

    if (concept.steps && concept.steps.length > 0) {
      candidates.push(
        makeQuestion({
          bankId: params.bankId,
          lessonId: params.lessonId,
          conceptId: concept.id,
          contentVersionId: params.contentVersionId,
          type: 'direct_application',
          prompt: str.directApp(concept.label),
          correctAnswer: concept.steps.join(' → '),
          acceptedAnswers: [],
          expectedSteps: concept.steps,
          explanation: str.fromLesson(sourceExcerpt),
          difficulty: 'hard',
          skillTested: matchedSkill?.name ?? str.directAppSkill,
          skillId: matchedSkill?.id,
          sourceExcerpt,
          now,
        }),
      );
    }

    // 1. Math equation problem (highest priority in math lessons)
    if (eq) {
      candidates.push(
        makeQuestion({
          bankId: params.bankId,
          lessonId: params.lessonId,
          conceptId: concept.id,
          contentVersionId: params.contentVersionId,
          type: 'math_problem',
          prompt: str.mathSolve(eq.leftExpr),
          correctAnswer: eq.rightResult,
          acceptedAnswers: [eq.rightResult, ...(refAns ? [refAns] : [])],
          explanation: str.mathExplain(eq.raw),
          difficulty: 'medium',
          skillTested: matchedSkill?.name ?? str.mathSkill,
          skillId: matchedSkill?.id,
          sourceExcerpt,
          expectedSteps: concept.steps,
          now,
        }),
      );
      if (params.subjectCategory === 'math' && (concept.steps?.length || concept.conditions)) {
        candidates.push(
          makeQuestion({
            bankId: params.bankId,
            lessonId: params.lessonId,
            conceptId: concept.id,
            contentVersionId: params.contentVersionId,
            type: 'math_problem',
            prompt: str.mathJustify(eq.leftExpr),
            correctAnswer: eq.rightResult,
            acceptedAnswers: [eq.rightResult],
            explanation: str.mathExplain(sourceExcerpt),
            difficulty: 'hard',
            skillTested: matchedSkill?.name ?? str.mathSkill,
            skillId: matchedSkill?.id,
            sourceExcerpt,
            requiresJustification: true,
            expectedSteps: concept.steps,
            now,
          }),
        );
      }
    }

    // 2. Multiple choice (ONLY when real sibling distractors exist in the SAME lesson — zero fake facts!)
    if (pair && allPairs.length >= 2) {
      const distractors = allPairs
        .filter((p) => p.conceptId !== concept.id && p.pair.explanation.toLowerCase() !== pair.explanation.toLowerCase())
        .map((p) => p.pair.explanation);
      const uniqueDistractors = Array.from(new Set(distractors)).slice(0, 3);
      if (uniqueDistractors.length >= 1) {
        const options = deterministicShuffle([pair.explanation, ...uniqueDistractors], (params.seed ?? 42) + cIdx * 17);
        candidates.push(
          makeQuestion({
            bankId: params.bankId,
            lessonId: params.lessonId,
            conceptId: concept.id,
            contentVersionId: params.contentVersionId,
            type: 'multiple_choice',
            prompt: str.mcDef(pair.term),
            options,
            correctAnswer: pair.explanation,
            explanation: str.fromLesson(concept.sourceExcerpt),
            difficulty: 'easy',
            skillTested: str.mcSkill,
            now,
          }),
        );
      }
    }

    // 3. Fill in the blank (strict cloze from source text)
    if (cloze) {
      candidates.push(
        makeQuestion({
          bankId: params.bankId,
          lessonId: params.lessonId,
          conceptId: concept.id,
          contentVersionId: params.contentVersionId,
          type: 'fill_blank',
          prompt: str.fillBlank(cloze.masked),
          correctAnswer: cloze.answer,
          acceptedAnswers: [cloze.answer],
          explanation: str.fromLesson(concept.sourceExcerpt),
          difficulty: params.subjectCategory === 'math' ? 'medium' : 'easy',
          skillTested: str.fillSkill,
          now,
        }),
      );
    }

    // 4. Short answer from key-value pair
    if (pair) {
      candidates.push(
        makeQuestion({
          bankId: params.bankId,
          lessonId: params.lessonId,
          conceptId: concept.id,
          contentVersionId: params.contentVersionId,
          type: 'short_answer',
          prompt: str.shortDef(pair.term),
          correctAnswer: pair.explanation,
          acceptedAnswers: [pair.explanation],
          explanation: str.fromLesson(concept.sourceExcerpt),
          difficulty: 'medium',
          skillTested: str.mcSkill,
          now,
        }),
      );
    }

    // 5. True / False strictly grounded in lesson text
    // Create a swapped FALSE statement only when another sibling pair exists in the same lesson.
    const swapSibling = pair
      ? allPairs.find((p) => p.conceptId !== concept.id && p.pair.explanation.toLowerCase() !== pair.explanation.toLowerCase())
      : undefined;
    if (swapSibling && pair && cIdx % 2 === 1) {
      candidates.push(
        makeQuestion({
          bankId: params.bankId,
          lessonId: params.lessonId,
          conceptId: concept.id,
          contentVersionId: params.contentVersionId,
          type: 'true_false',
          prompt: str.tfSwapTemplate(pair.term, swapSibling.pair.explanation),
          correctAnswer: str.tfFalseVal,
          acceptedAnswers: [str.tfFalseVal, 'faux', 'false', 'خطأ'],
          explanation: str.tfExplainFalse(concept.sourceExcerpt),
          difficulty: 'easy',
          skillTested: str.tfSkill,
          now,
        }),
      );
    } else if (concept.sourceExcerpt.length >= 16) {
      candidates.push(
        makeQuestion({
          bankId: params.bankId,
          lessonId: params.lessonId,
          conceptId: concept.id,
          contentVersionId: params.contentVersionId,
          type: 'true_false',
          prompt: str.tfTrue(cleanText(stripLeadingPrefix(concept.sourceExcerpt))),
          correctAnswer: str.tfTrueVal,
          acceptedAnswers: [str.tfTrueVal, 'vrai', 'true', 'صح', 'صحيح'],
          explanation: str.tfExplainTrue(concept.sourceExcerpt),
          difficulty: 'easy',
          skillTested: str.tfSkill,
          now,
        }),
      );
    }

    // 6. Application / Explanation for rules, relationships, properties, sciences
    if (concept.kind === 'rule' || concept.kind === 'application' || concept.kind === 'formula') {
      candidates.push(
        makeQuestion({
          bankId: params.bankId,
          lessonId: params.lessonId,
          conceptId: concept.id,
          contentVersionId: params.contentVersionId,
          type: 'application',
          prompt: str.applyPrompt(cleanText(concept.sourceExcerpt)),
          correctAnswer: cleanText(concept.sourceExcerpt),
          acceptedAnswers: [],
          explanation: str.fromLesson(concept.sourceExcerpt),
          difficulty: 'hard',
          skillTested: str.applySkill,
          now,
        }),
      );
    } else if (concept.kind === 'relationship' || params.subjectCategory === 'science') {
      candidates.push(
        makeQuestion({
          bankId: params.bankId,
          lessonId: params.lessonId,
          conceptId: concept.id,
          contentVersionId: params.contentVersionId,
          type: 'explanation',
          prompt: str.explainPrompt(concept.label),
          correctAnswer: cleanText(concept.sourceExcerpt),
          acceptedAnswers: [],
          explanation: str.fromLesson(concept.sourceExcerpt),
          difficulty: 'hard',
          skillTested: str.explainSkill,
          now,
        }),
      );
    }

    // 7. Concept link question when another concept exists (prioritized in science/general)
    const partner = activeConcepts[(cIdx + 1) % activeConcepts.length];
    if (activeConcepts.length >= 2 && partner && partner.id !== concept.id) {
      candidates.push(
        makeQuestion({
          bankId: params.bankId,
          lessonId: params.lessonId,
          conceptId: concept.id,
          contentVersionId: params.contentVersionId,
          type: 'concept_link',
          prompt: str.linkPrompt(concept.label, partner.label),
          correctAnswer: `${cleanText(concept.sourceExcerpt)} / ${cleanText(partner.sourceExcerpt)}`,
          acceptedAnswers: [],
          explanation: str.fromLesson(`${concept.sourceExcerpt} | ${partner.sourceExcerpt}`),
          difficulty: 'hard',
          skillTested: str.linkSkill,
          now,
        }),
      );
    }

    // Subject-aware ordering so most pedagogically fitting types come first
    const priorityScore = (type: QuizQuestionType): number => {
      if (params.subjectCategory === 'math') {
        const order: Record<QuizQuestionType, number> = {
          math_problem: 1,
          direct_application: 2,
          error_correction: 3,
          error_detection: 4,
          concept_understanding: 5,
          application: 6,
          fill_blank: 7,
          comparison: 8,
          multiple_choice: 9,
          short_answer: 10,
          definition_recall: 11,
          true_false: 12,
          explanation: 13,
          concept_link: 14,
        };
        return order[type];
      }
      if (params.subjectCategory === 'language') {
        const order: Record<QuizQuestionType, number> = {
          fill_blank: 1,
          short_answer: 2,
          error_correction: 3,
          error_detection: 4,
          multiple_choice: 5,
          comparison: 6,
          direct_application: 7,
          definition_recall: 8,
          concept_understanding: 9,
          application: 10,
          true_false: 11,
          explanation: 12,
          concept_link: 13,
          math_problem: 14,
        };
        return order[type];
      }
      if (params.subjectCategory === 'science') {
        const order: Record<QuizQuestionType, number> = {
          explanation: 1,
          concept_understanding: 2,
          comparison: 3,
          concept_link: 4,
          error_detection: 5,
          error_correction: 6,
          direct_application: 7,
          multiple_choice: 8,
          definition_recall: 9,
          true_false: 10,
          fill_blank: 11,
          short_answer: 12,
          application: 13,
          math_problem: 14,
        };
        return order[type];
      }
      const order: Record<QuizQuestionType, number> = {
        multiple_choice: 1,
        definition_recall: 2,
        concept_understanding: 3,
        fill_blank: 4,
        error_detection: 5,
        error_correction: 6,
        comparison: 7,
        direct_application: 8,
        short_answer: 9,
        true_false: 10,
        math_problem: 11,
        application: 12,
        explanation: 13,
        concept_link: 14,
      };
      return order[type];
    };

    candidates.sort((a, b) => priorityScore(a.type) - priorityScore(b.type));
    perConceptCandidates.set(concept.id, candidates);
  });

  // Round-robin distribution across ALL concepts so no single paragraph dominates
  const selected: QuizQuestion[] = [];
  let addedInPass = true;
  let pass = 0;

  while (selected.length < params.targetCount && addedInPass) {
    addedInPass = false;
    for (const concept of targetPool) {
      if (selected.length >= params.targetCount) break;
      const list = perConceptCandidates.get(concept.id) ?? [];
      while (list.length > 0) {
        const candidate = list.shift()!;
        const pKey = candidate.prompt.trim().toLowerCase();
        if (usedPrompts.has(pKey)) continue;
        // On first pass, avoid picking identical types back-to-back where avoidable
        usedPrompts.add(pKey);
        selected.push(candidate);
        addedInPass = true;
        break;
      }
    }
    pass += 1;
    if (pass > 10) break;
  }

  return selected;
}
