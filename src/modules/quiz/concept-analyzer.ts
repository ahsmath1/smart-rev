import type {
  ConceptKind,
  LessonConcept,
  LessonSkill,
  StructuredLessonMetadata,
  SubjectCategory,
} from '../../shared/types/quiz';
import { createId } from '../../shared/utils/id';
import { parseStructuredLessonContent } from './structured-parser';

const MATH_SUBJECT_KEYWORDS = [
  'math',
  'mathématique',
  'mathematique',
  'algèbre',
  'algebre',
  'géométrie',
  'geometrie',
  'arithmétique',
  'fraction',
  'calcul',
  'رياضيات',
  'حساب',
  'جبر',
  'هندسة',
  'كسور',
  'معادلة',
  'mathematics',
  'algebra',
  'geometry',
  'arithmetic',
];

const LANGUAGE_SUBJECT_KEYWORDS = [
  'français',
  'francais',
  'anglais',
  'arabe',
  'langue',
  'grammaire',
  'conjugaison',
  'vocabulaire',
  'orthographe',
  'lecture',
  'عربية',
  'لغة',
  'نحو',
  'صرف',
  'إملاء',
  'مفردات',
  'قراءة',
  'english',
  'french',
  'arabic',
  'grammar',
  'vocabulary',
  'language',
  'spelling',
];

const SCIENCE_SUBJECT_KEYWORDS = [
  'science',
  'physique',
  'chimie',
  'biologie',
  'svt',
  'nature',
  'علوم',
  'فيزياء',
  'كيمياء',
  'أحياء',
  'طبيعة',
  'بيئة',
  'physics',
  'chemistry',
  'biology',
  'ecology',
];

const WORD_END = '(?=$|[\\s:.,;!?؟،؛\\-–—(])';

const KIND_PATTERNS: Array<{ kind: ConceptKind; regex: RegExp }> = [
  {
    kind: 'definition',
    regex: new RegExp(
      `^\\s*(?:définition|definition|تعريف|تعاريف|مفهوم|qu['’]est-ce que|is defined as|est un|est une|هو|هي)${WORD_END}`,
      'i',
    ),
  },
  {
    kind: 'property',
    regex: new RegExp(
      `^\\s*(?:propriété|propriete|property|properties|خاصية|خصائص|مميزات|caractéristique|caracteristique)${WORD_END}`,
      'i',
    ),
  },
  {
    kind: 'formula',
    regex: new RegExp(
      `(?:^\\s*(?:formule|formula|صيغة|قانون)${WORD_END}|[=×÷+−]\\s*\\d|\\b\\d+\\s*[+\\-×*/÷]\\s*\\d+\\s*=\\s*-?\\d+)`,
      'i',
    ),
  },
  {
    kind: 'rule',
    regex: new RegExp(
      `^\\s*(?:règle|regle|rule|قاعدة|قواعد|méthode|methode|طريقة|خطوة|step|toujours|ne jamais|il faut|يجب|دائماً|دائما)${WORD_END}`,
      'i',
    ),
  },
  {
    kind: 'example',
    regex: new RegExp(
      `^\\s*(?:exemple|example|ex\\s*[:.]|مثال|أمثلة|مثل|par exemple|for example)${WORD_END}`,
      'i',
    ),
  },
  {
    kind: 'application',
    regex: new RegExp(
      `^\\s*(?:application|exercice|exercise|problème|probleme|تطبيق|تمرين|مسألة|احسب|calculez?|calculate|solve|أوجد)${WORD_END}`,
      'i',
    ),
  },
  {
    kind: 'vocabulary',
    regex: new RegExp(
      `^\\s*(?:vocabulaire|vocabulary|mot|word|مفردة|مفردات|كلمة|معنى|synonyme|antonyme|مرادف|ضد)${WORD_END}`,
      'i',
    ),
  },
  {
    kind: 'grammar',
    regex: new RegExp(
      `^\\s*(?:grammaire|grammar|conjugaison|verbe|accord|نحو|إعراب|صرف|فعل|فاعل|اسم|مبتدأ|خبر)${WORD_END}`,
      'i',
    ),
  },
  {
    kind: 'relationship',
    regex: /(?:parce que|car|donc|ainsi|provoque|entraîne|سبب|نتيجة|لأن|بسبب|يؤدي إلى|ينتج عنه|because|therefore|causes|results in|leads to)/i,
  },
];

/**
 * Classifies subject nature from its name/description to prioritize suitable question types.
 */
export function detectSubjectCategory(subjectName: string, content = ''): SubjectCategory {
  const haystack = `${subjectName} ${content.slice(0, 240)}`.toLowerCase();
  if (MATH_SUBJECT_KEYWORDS.some((kw) => haystack.includes(kw))) return 'math';
  if (LANGUAGE_SUBJECT_KEYWORDS.some((kw) => haystack.includes(kw))) return 'language';
  if (SCIENCE_SUBJECT_KEYWORDS.some((kw) => haystack.includes(kw))) return 'science';
  return 'general';
}

/**
 * Normalizes Arabic-Indic digits to Western ASCII digits for analysis/grading.
 */
export function normalizeDigits(text: string): string {
  const arabicIndic = '٠١٢٣٤٥٦٧٨٩';
  const extendedArabic = '۰۱۲۳۴۵۶۷۸۹';
  return text
    .replace(/[٠-٩]/g, (ch) => String(arabicIndic.indexOf(ch)))
    .replace(/[۰-۹]/g, (ch) => String(extendedArabic.indexOf(ch)));
}

/**
 * Splits raw lesson notes strictly into small, self-contained educational segments.
 * Never invents content outside the provided source text.
 */
function splitIntoSegments(rawContent: string): string[] {
  const cleaned = rawContent
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .trim();
  if (!cleaned) return [];

  // Split by blank lines, bullet lines, numbered lines, or explicit newline-separated facts
  const rawLines = cleaned
    .split(/\n+/)
    .map((line) => line.replace(/^\s*(?:[-*•▪●–—]|\d+[.)])\s*/, '').trim())
    .filter((line) => line.length >= 6);

  const segments: string[] = [];
  for (const line of rawLines) {
    // If a single line is very long prose, split cleanly on sentence boundaries
    if (line.length > 220) {
      const parts = line
        .split(/(?<=[.!?؟؛;])\s+/)
        .map((p) => p.trim())
        .filter((p) => p.length >= 8);
      if (parts.length > 1) {
        segments.push(...parts);
        continue;
      }
    }
    segments.push(line);
  }

  // Deduplicate exact repeated segments while preserving order
  const seen = new Set<string>();
  const unique: string[] = [];
  for (const seg of segments) {
    const key = seg.toLowerCase().replace(/\s+/g, ' ');
    if (!seen.has(key)) {
      seen.add(key);
      unique.push(seg);
    }
  }
  return unique;
}

function classifyKind(segment: string): ConceptKind {
  const normalized = normalizeDigits(segment);
  for (const pattern of KIND_PATTERNS) {
    if (pattern.regex.test(normalized)) {
      return pattern.kind;
    }
  }
  return 'fact';
}

function buildConceptLabel(segment: string, kind: ConceptKind, index: number): string {
  // If segment has a clear heading/prefix before ":" or "=" keep it crisp
  const colonIdx = segment.indexOf(':');
  const eqIdx = segment.indexOf('=');
  if (colonIdx > 2 && colonIdx <= 48) {
    return segment.slice(0, colonIdx).trim();
  }
  if (eqIdx > 2 && eqIdx <= 36 && kind === 'formula') {
    return segment.slice(0, eqIdx).trim();
  }

  const trimmed = segment.replace(/[.!?؟؛]+$/, '').trim();
  if (trimmed.length <= 44) return trimmed;
  const words = trimmed.split(/\s+/);
  let label = '';
  for (const w of words) {
    if ((label + ' ' + w).trim().length > 42) break;
    label = (label + ' ' + w).trim();
  }
  return label ? `${label}…` : `#${index + 1}`;
}

export interface AnalyzeLessonResult {
  hasSufficientContent: boolean;
  subjectCategory: SubjectCategory;
  concepts: LessonConcept[];
  skills: LessonSkill[];
  structuredMeta: StructuredLessonMetadata;
}

/**
 * Pure lesson analyzer:
 * 1. Detects and parses unified structured summaries (Sections A–J) in AR/FR/EN.
 * 2. Falls back cleanly to unstructured line-by-line analysis for plain notes.
 * Never invents facts outside the provided source text.
 */
export function analyzeLessonContent(params: {
  lessonId: string;
  contentVersionId: string;
  subjectName: string;
  content: string;
  createdAt?: string;
}): AnalyzeLessonResult {
  const createdAt = params.createdAt ?? new Date().toISOString();
  const initialCategory = detectSubjectCategory(params.subjectName, params.content);

  // Too short / empty content => do NOT invent concepts or fake questions
  const totalWords = params.content
    .trim()
    .split(/\s+/)
    .filter((w) => w.length > 0).length;

  if (totalWords < 3 || params.content.trim().length < 12) {
    return {
      hasSufficientContent: false,
      subjectCategory: initialCategory,
      concepts: [],
      skills: [],
      structuredMeta: {
        keyTerms: [],
        detectedSections: [],
        isStructured: false,
        warnings: ['too_short'],
      },
    };
  }

  // First try structured A–J lesson summary parsing
  const structured = parseStructuredLessonContent({
    lessonId: params.lessonId,
    contentVersionId: params.contentVersionId,
    content: params.content,
    subjectCategory: initialCategory,
    createdAt,
  });

  if (structured.metadata.isStructured) {
    const resolvedCategory = structured.metadata.subject
      ? detectSubjectCategory(`${params.subjectName} ${structured.metadata.subject}`, params.content)
      : initialCategory;
    return {
      hasSufficientContent: structured.concepts.length > 0,
      subjectCategory: resolvedCategory,
      concepts: structured.concepts,
      skills: structured.skills,
      structuredMeta: structured.metadata,
    };
  }

  // Plain / unstructured fallback (100% backward compatible!)
  const segments = splitIntoSegments(params.content);
  if (segments.length === 0) {
    return {
      hasSufficientContent: false,
      subjectCategory: initialCategory,
      concepts: [],
      skills: [],
      structuredMeta: {
        keyTerms: [],
        detectedSections: [],
        isStructured: false,
        warnings: ['too_short'],
      },
    };
  }

  const concepts: LessonConcept[] = segments.map((segment, index) => {
    const kind = classifyKind(segment);
    return {
      id: createId('cpt'),
      lessonId: params.lessonId,
      contentVersionId: params.contentVersionId,
      label: buildConceptLabel(segment, kind, index),
      kind,
      sourceExcerpt: segment,
      orderIndex: index,
      active: true,
      createdAt,
    };
  });

  const warnings: StructuredLessonMetadata['warnings'] = [];
  if (totalWords < 10) warnings.push('ambiguous_content');
  if (!concepts.some((c) => c.kind === 'definition' || c.kind === 'rule' || c.kind === 'formula')) {
    warnings.push('missing_definitions');
  }
  warnings.push('missing_reference_answers');

  return {
    hasSufficientContent: concepts.length > 0,
    subjectCategory: initialCategory,
    concepts,
    skills: [],
    structuredMeta: {
      keyTerms: [],
      detectedSections: [],
      isStructured: false,
      warnings,
    },
  };
}
