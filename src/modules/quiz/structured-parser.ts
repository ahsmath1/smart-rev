import type {
  LessonConcept,
  LessonSkill,
  StructuredLessonMetadata,
  SubjectCategory,
} from '../../shared/types/quiz';
import { createId } from '../../shared/utils/id';

export type SectionCode = 'A' | 'B' | 'C' | 'D' | 'E' | 'F' | 'G' | 'H' | 'I' | 'J';

export interface ParsedSections {
  A: string[]; // Metadata
  B: string[]; // Core concepts
  C: string[]; // Rules, properties, relationships
  D: string[]; // Execution & application steps
  E: string[]; // Solved examples
  F: string[]; // Comparison & distinction
  G: string[]; // Common mistakes & corrections
  H: string[]; // Condensed summary for memorization
  I: string[]; // Assessable concepts & skills
  J: string[]; // Short reference answers
}

export interface StructuredParseResult {
  metadata: StructuredLessonMetadata;
  sections: ParsedSections;
  concepts: LessonConcept[];
  skills: LessonSkill[];
  referenceAnswersMap: Map<string, string>;
}

const SECTION_HEADERS: Array<{ code: SectionCode; pattern: RegExp }> = [
  {
    code: 'A',
    pattern: /^\s*(?:#{1,3}\s*)?(?:A[.)\-:]\s*)?(?:معلومات الدرس|بطاقة الدرس|informations? du cours|métadonnées|lesson info(?:rmation)?|metadata)\s*[:\-–—]?\s*$/i,
  },
  {
    code: 'B',
    pattern: /^\s*(?:#{1,3}\s*)?(?:B[.)\-:]\s*)?(?:المفاهيم الأساسية|المفاهيم الرئيسية|مفاهيم الدرس|concepts? clés?|notions? clés?|core concepts?|key concepts?)\s*[:\-–—]?\s*$/i,
  },
  {
    code: 'C',
    pattern: /^\s*(?:#{1,3}\s*)?(?:C[.)\-:]\s*)?(?:القواعد والخصائص والعلاقات|القواعد والخصائص|القواعد|règles?(?:\s+et\s+propriétés?)?|rules?(?:\s+and\s+properties)?)\s*[:\-–—]?\s*$/i,
  },
  {
    code: 'D',
    pattern: /^\s*(?:#{1,3}\s*)?(?:D[.)\-:]\s*)?(?:خطوات الإنجاز والتطبيق|خطوات التطبيق|خطوات الحل|طريقة الحل|étapes?(?:\s+d['’]application|\s+de\s+résolution)?|steps?(?:\s+to\s+apply|\s+to\s+solve)?)\s*[:\-–—]?\s*$/i,
  },
  {
    code: 'E',
    pattern: /^\s*(?:#{1,3}\s*)?(?:E[.)\-:]\s*)?(?:الأمثلة التطبيقية المحلولة|الأمثلة المحلولة|أمثلة محلولة|أمثلة تطبيقية|exemples?(?:\s+résolus|\s+corrigés|\s+d['’]application)?|solved examples?|worked examples?)\s*[:\-–—]?\s*$/i,
  },
  {
    code: 'F',
    pattern: /^\s*(?:#{1,3}\s*)?(?:F[.)\-:]\s*)?(?:المقارنة والتمييز بين المفاهيم|المقارنة والتمييز|مقارنة وتمييز|comparaison(?:s|\s+et\s+distinction)?|comparison(?:\s+and\s+distinction)?)\s*[:\-–—]?\s*$/i,
  },
  {
    code: 'G',
    pattern: /^\s*(?:#{1,3}\s*)?(?:G[.)\-:]\s*)?(?:الأخطاء الشائعة وتصحيحها|الأخطاء الشائعة|أخطاء شائعة|erreurs? fréquentes?(?:\s+et\s+corrections?)?|common mistakes?(?:\s+and\s+corrections?)?)\s*[:\-–—]?\s*$/i,
  },
  {
    code: 'H',
    pattern: /^\s*(?:#{1,3}\s*)?(?:H[.)\-:]\s*)?(?:خلاصة مركزة للحفظ|خلاصة للحفظ|خلاصة الدرس|ملخص مركز|résumé(?:\s+à\s+retenir|\s+essentiel)?|synthèse|summary(?:\s+to\s+remember)?)\s*[:\-–—]?\s*$/i,
  },
  {
    code: 'I',
    pattern: /^\s*(?:#{1,3}\s*)?(?:I[.)\-:]\s*)?(?:المفاهيم والمهارات القابلة للتقويم|المهارات القابلة للتقويم|مهارات التقويم|المهارات المستهدفة|compétences?(?:\s+à\s+évaluer|\s+évaluables)?|assessable skills?|skills? to assess)\s*[:\-–—]?\s*$/i,
  },
  {
    code: 'J',
    pattern: /^\s*(?:#{1,3}\s*)?(?:J[.)\-:]\s*)?(?:الأجوبة المرجعية المختصرة|الأجوبة المرجعية|الإجابات المرجعية|أجوبة مرجعية|réponses? de référence|corrigés? courts?|reference answers?)\s*[:\-–—]?\s*$/i,
  },
];

// Also support inline headings like "B. المفاهيم الأساسية: ..." or "A) معلومات الدرس"
function matchSectionHeader(line: string): { code: SectionCode; trailing: string } | null {
  const trimmed = line.trim();
  if (!trimmed) return null;

  for (const h of SECTION_HEADERS) {
    if (h.pattern.test(trimmed)) {
      return { code: h.code, trailing: '' };
    }
  }

  // Fallback: explicit letter prefix A. / B. / C. ... J. with colon or title
  const letterMatch = /^\s*(?:#{1,3}\s*)?([A-J])[.)\-:]\s+(.{3,})$/.exec(trimmed);
  if (letterMatch && letterMatch[1] && letterMatch[2]) {
    const code = letterMatch[1] as SectionCode;
    const body = letterMatch[2].trim();
    const bodyCheck = SECTION_HEADERS.find((h) => h.code === code);
    if (bodyCheck) {
      const colonIdx = body.indexOf(':');
      if (colonIdx > 0 && bodyCheck.pattern.test(body.slice(0, colonIdx).trim())) {
        return { code, trailing: body.slice(colonIdx + 1).trim() };
      }
      if (bodyCheck.pattern.test(body)) {
        return { code, trailing: '' };
      }
    }
  }

  return null;
}

function emptySections(): ParsedSections {
  return { A: [], B: [], C: [], D: [], E: [], F: [], G: [], H: [], I: [], J: [] };
}

function stripBullet(line: string): string {
  return line.replace(/^\s*(?:[-*•▪●–—]|\d+[.)])\s*/, '').trim();
}

function extractField(line: string, labels: readonly string[]): string | null {
  const clean = stripBullet(line);
  for (const label of labels) {
    const escaped = label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp(`^${escaped}\\s*[:\\-–—]\\s*(.+)$`, 'i');
    const m = re.exec(clean);
    if (m && m[1]) return m[1].trim();
  }
  return null;
}

/**
 * Generates a deterministic concept/skill slug so IDs remain stable across re-analysis
 * when the concept label doesn't change.
 */
function stableConceptKey(label: string): string {
  return label
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32);
}

/**
 * Parses the unified A–J lesson summary template (AR / FR / EN) into rich structured
 * LessonConcepts, LessonSkills, reference answers, and completeness diagnostics.
 * If the text is plain/unstructured, returns `metadata.isStructured = false` cleanly.
 */
export function parseStructuredLessonContent(params: {
  lessonId: string;
  contentVersionId: string;
  content: string;
  subjectCategory: SubjectCategory;
  createdAt?: string;
}): StructuredParseResult {
  const createdAt = params.createdAt ?? new Date().toISOString();
  const lines = params.content.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
  const sections = emptySections();
  const detectedSet = new Set<SectionCode>();

  let currentCode: SectionCode | null = null;
  for (const rawLine of lines) {
    const header = matchSectionHeader(rawLine);
    if (header) {
      currentCode = header.code;
      detectedSet.add(header.code);
      if (header.trailing) {
        sections[currentCode].push(header.trailing);
      }
      continue;
    }
    const clean = rawLine.trim();
    if (!clean) continue;
    if (currentCode) {
      sections[currentCode].push(clean);
    }
  }

  const detectedSections = Array.from(detectedSet).sort() as SectionCode[];
  const isStructured = detectedSections.length >= 2 || (detectedSections.length === 1 && (sections.B.length > 0 || sections.C.length > 0));

  const metadata: StructuredLessonMetadata = {
    keyTerms: [],
    detectedSections,
    isStructured,
    warnings: [],
  };

  if (!isStructured) {
    return {
      metadata,
      sections,
      concepts: [],
      skills: [],
      referenceAnswersMap: new Map(),
    };
  }

  // Parse Section A: Lesson metadata
  for (const line of sections.A) {
    const subj = extractField(line, ['المادة', 'matière', 'matiere', 'subject']);
    if (subj) metadata.subject = subj;
    const level = extractField(line, ['المستوى الدراسي', 'المستوى', 'niveau', 'grade', 'level']);
    if (level) metadata.gradeLevel = level;
    const title = extractField(line, ['عنوان الدرس', 'العنوان', 'titre du cours', 'titre', 'lesson title', 'title']);
    if (title) metadata.lessonTitle = title;
    const unit = extractField(line, ['المحور أو الوحدة', 'المحور', 'الوحدة', 'axe', 'unité', 'unite', 'unit', 'chapter']);
    if (unit) metadata.unit = unit;
    const terms = extractField(line, ['المصطلحات الأساسية', 'المصطلحات', 'termes clés', 'mots-clés', 'key terms', 'terms']);
    if (terms) {
      metadata.keyTerms.push(
        ...terms
          .split(/[,،;؛]+/)
          .map((t) => t.trim())
          .filter(Boolean),
      );
    }
  }

  // Parse Section J: Reference answers mapped by key -> answer
  const referenceAnswersMap = new Map<string, string>();
  for (const line of sections.J) {
    const clean = stripBullet(line);
    const sepIdx = clean.indexOf(':') !== -1 ? clean.indexOf(':') : clean.indexOf('=') !== -1 ? clean.indexOf('=') : -1;
    if (sepIdx > 1) {
      const k = clean.slice(0, sepIdx).trim();
      const v = clean.slice(sepIdx + 1).trim();
      if (k && v) {
        referenceAnswersMap.set(stableConceptKey(k), v);
      }
    }
  }

  const concepts: LessonConcept[] = [];
  const usedStableKeys = new Set<string>();
  const addConcept = (partial: Omit<LessonConcept, 'id' | 'lessonId' | 'contentVersionId' | 'orderIndex' | 'active' | 'createdAt'>) => {
    const slug = stableConceptKey(partial.label) || `item-${concepts.length + 1}`;
    const refAnswer =
      partial.referenceAnswer ||
      referenceAnswersMap.get(slug) ||
      Array.from(referenceAnswersMap.entries()).find(([rk]) => rk && (slug.includes(rk) || rk.includes(slug)))?.[1];

    let id = `cpt_${slug}`;
    if (usedStableKeys.has(id)) {
      id = createId(`cpt_${slug}`);
    }
    usedStableKeys.add(id);

    concepts.push({
      id: `${params.contentVersionId.slice(-6)}_${id}`,
      lessonId: params.lessonId,
      contentVersionId: params.contentVersionId,
      orderIndex: concepts.length,
      active: true,
      createdAt,
      ...partial,
      ...(refAnswer ? { referenceAnswer: refAnswer } : {}),
    });
  };

  // Parse Section B: Core Concepts (group multi-line attributes cleanly without merging distinct concepts!)
  const flushConceptDraft = (draft: {
    label: string;
    definition?: string;
    explanation?: string;
    properties: string[];
    conditions?: string;
    rememberPoint?: string;
    rawLines: string[];
  } | null) => {
    if (!draft || !draft.label) return;
    addConcept({
      label: draft.label,
      kind: 'definition',
      sourceExcerpt: draft.rawLines.join(' | '),
      definition: draft.definition,
      explanation: draft.explanation,
      properties: draft.properties.length > 0 ? draft.properties : undefined,
      conditions: draft.conditions,
      rememberPoint: draft.rememberPoint,
    });
  };

  let conceptDraft: {
    label: string;
    definition?: string;
    explanation?: string;
    properties: string[];
    conditions?: string;
    rememberPoint?: string;
    rawLines: string[];
  } | null = null;

  for (const line of sections.B) {
    const nameField = extractField(line, ['اسم المفهوم', 'المفهوم', 'nom du concept', 'concept', 'concept name']);
    if (nameField) {
      flushConceptDraft(conceptDraft);
      conceptDraft = { label: nameField, properties: [], rawLines: [stripBullet(line)] };
      continue;
    }

    const defField = extractField(line, ['التعريف', 'تعريف', 'définition', 'definition']);
    const expField = extractField(line, ['الشرح', 'شرح', 'explication', 'explanation']);
    const propField = extractField(line, ['الخصائص', 'خصائص', 'خاصية', 'propriétés', 'propriété', 'properties', 'property']);
    const condField = extractField(line, ['الشروط', 'شروط', 'الشرط', 'conditions', 'condition']);
    const remField = extractField(line, ['ما يجب تذكره', 'تذكر', 'à retenir', 'remember', 'key takeaway']);

    if (defField || expField || propField || condField || remField) {
      if (!conceptDraft) {
        conceptDraft = { label: (defField ?? expField ?? propField ?? condField ?? remField ?? '').slice(0, 40), properties: [], rawLines: [] };
      }
      if (defField) conceptDraft.definition = defField;
      if (expField) conceptDraft.explanation = expField;
      if (propField) conceptDraft.properties.push(propField);
      if (condField) conceptDraft.conditions = condField;
      if (remField) conceptDraft.rememberPoint = remField;
      conceptDraft.rawLines.push(stripBullet(line));
      continue;
    }

    // Standalone bullet item like "معامل التناسب: العدد الذي نضرب فيه..."
    const clean = stripBullet(line);
    const colonIdx = clean.indexOf(':');
    if (colonIdx >= 2 && colonIdx <= 48) {
      flushConceptDraft(conceptDraft);
      conceptDraft = null;
      const label = clean.slice(0, colonIdx).trim();
      const body = clean.slice(colonIdx + 1).trim();
      addConcept({
        label,
        kind: 'definition',
        sourceExcerpt: clean,
        definition: body,
      });
    } else if (clean.length >= 6) {
      if (conceptDraft) {
        conceptDraft.rawLines.push(clean);
        if (!conceptDraft.explanation) conceptDraft.explanation = clean;
      } else {
        addConcept({
          label: clean.slice(0, 42),
          kind: 'definition',
          sourceExcerpt: clean,
        });
      }
    }
  }
  flushConceptDraft(conceptDraft);

  // Parse Section C: Rules, Properties & Relationships
  const flushRuleDraft = (draft: {
    label: string;
    ruleText?: string;
    conditions?: string;
    howToApply?: string;
    exceptions?: string;
    commonMistake?: string;
    rawLines: string[];
  } | null) => {
    if (!draft || !draft.label) return;
    const isFormula = Boolean(draft.ruleText && /[=×÷+−]/.test(draft.ruleText));
    addConcept({
      label: draft.label,
      kind: isFormula ? 'formula' : 'rule',
      sourceExcerpt: draft.rawLines.join(' | '),
      definition: draft.ruleText,
      conditions: draft.conditions,
      explanation: draft.howToApply,
      exceptions: draft.exceptions,
      commonMistake: draft.commonMistake,
    });
  };

  let ruleDraft: {
    label: string;
    ruleText?: string;
    conditions?: string;
    howToApply?: string;
    exceptions?: string;
    commonMistake?: string;
    rawLines: string[];
  } | null = null;

  for (const line of sections.C) {
    const nameField = extractField(line, ['اسم القاعدة', 'القاعدة', 'nom de la règle', 'règle', 'rule name', 'rule']);
    if (nameField) {
      flushRuleDraft(ruleDraft);
      ruleDraft = { label: nameField, rawLines: [stripBullet(line)] };
      continue;
    }

    const textField = extractField(line, ['نص القاعدة', 'النص', 'énoncé', 'énoncé de la règle', 'rule text', 'formula', 'الصيغة']);
    const condField = extractField(line, ['شروط الاستعمال', 'الشروط', 'شروط التطبيق', 'conditions d’utilisation', 'conditions', 'when to use']);
    const applyField = extractField(line, ['طريقة التطبيق', 'التطبيق', 'application', 'how to apply', 'méthode']);
    const excField = extractField(line, ['الاستثناءات', 'استثناء', 'exceptions', 'exception']);
    const errField = extractField(line, ['الأخطاء الشائعة', 'خطأ شائع', 'erreurs fréquentes', 'common mistake', 'common mistakes']);

    if (textField || condField || applyField || excField || errField) {
      if (!ruleDraft) {
        ruleDraft = { label: (textField ?? applyField ?? '').slice(0, 40), rawLines: [] };
      }
      if (textField) ruleDraft.ruleText = textField;
      if (condField) ruleDraft.conditions = condField;
      if (applyField) ruleDraft.howToApply = applyField;
      if (excField) ruleDraft.exceptions = excField;
      if (errField) ruleDraft.commonMistake = errField;
      ruleDraft.rawLines.push(stripBullet(line));
      continue;
    }

    const clean = stripBullet(line);
    const colonIdx = clean.indexOf(':');
    if (colonIdx >= 2 && colonIdx <= 48) {
      flushRuleDraft(ruleDraft);
      ruleDraft = null;
      const label = clean.slice(0, colonIdx).trim();
      const body = clean.slice(colonIdx + 1).trim();
      addConcept({
        label,
        kind: /[=×÷+−]/.test(body) ? 'formula' : 'rule',
        sourceExcerpt: clean,
        definition: body,
      });
    } else if (clean.length >= 6) {
      flushRuleDraft(ruleDraft);
      ruleDraft = null;
      addConcept({
        label: clean.slice(0, 42),
        kind: /[=×÷+−]/.test(clean) ? 'formula' : 'rule',
        sourceExcerpt: clean,
        definition: clean,
      });
    }
  }
  flushRuleDraft(ruleDraft);

  // Parse Section D: Execution / Application Steps (attach to a dedicated step concept)
  if (sections.D.length > 0) {
    const steps = sections.D.map(stripBullet).filter(Boolean);
    if (steps.length > 0) {
      addConcept({
        label: params.subjectCategory === 'math' ? 'خطوات الحل والتطبيق' : 'خطوات التطبيق',
        kind: 'application',
        sourceExcerpt: steps.join(' → '),
        steps,
      });
    }
  }

  // Parse Section E: Solved Examples
  for (const line of sections.E) {
    const clean = stripBullet(line);
    if (clean.length < 5) continue;
    const colonIdx = clean.indexOf(':');
    const label = colonIdx >= 2 && colonIdx <= 44 ? clean.slice(0, colonIdx).trim() : clean.slice(0, 40);
    addConcept({
      label,
      kind: 'example',
      sourceExcerpt: clean,
      exampleText: clean,
      definition: colonIdx >= 2 ? clean.slice(colonIdx + 1).trim() : clean,
    });
  }

  // Parse Section F: Comparison & Distinction
  for (const line of sections.F) {
    const clean = stripBullet(line);
    if (clean.length < 8) continue;
    const colonIdx = clean.indexOf(':');
    const label = colonIdx >= 2 && colonIdx <= 48 ? clean.slice(0, colonIdx).trim() : clean.slice(0, 42);
    addConcept({
      label,
      kind: 'comparison',
      sourceExcerpt: clean,
      definition: colonIdx >= 2 ? clean.slice(colonIdx + 1).trim() : clean,
    });
  }

  // Parse Section G: Common Mistakes & Corrections
  let mistakeDraft: { mistake: string; correction?: string; rawLines: string[] } | null = null;
  const flushMistake = () => {
    if (!mistakeDraft) return;
    addConcept({
      label: mistakeDraft.mistake.slice(0, 44),
      kind: 'common_mistake',
      sourceExcerpt: mistakeDraft.rawLines.join(' | '),
      commonMistake: mistakeDraft.mistake,
      correction: mistakeDraft.correction,
    });
    mistakeDraft = null;
  };

  for (const line of sections.G) {
    const errField = extractField(line, ['الخطأ', 'خطأ', 'erreur', 'mistake']);
    const corrField = extractField(line, ['التصحيح', 'الصواب', 'correction', 'correct', 'fix']);
    if (errField) {
      flushMistake();
      mistakeDraft = { mistake: errField, rawLines: [stripBullet(line)] };
      continue;
    }
    if (corrField && mistakeDraft) {
      mistakeDraft.correction = corrField;
      mistakeDraft.rawLines.push(stripBullet(line));
      continue;
    }

    const clean = stripBullet(line);
    // Support inline arrow format: "خطأ -> تصحيح" or "خطأ => تصحيح" or "خطأ ← تصحيح"
    const arrowParts = clean.split(/\s*(?:→|=>|->|←)\s*/);
    if (arrowParts.length >= 2 && arrowParts[0] && arrowParts[1]) {
      flushMistake();
      addConcept({
        label: arrowParts[0].trim().slice(0, 44),
        kind: 'common_mistake',
        sourceExcerpt: clean,
        commonMistake: arrowParts[0].trim(),
        correction: arrowParts[1].trim(),
      });
    } else if (clean.length >= 8) {
      flushMistake();
      addConcept({
        label: clean.slice(0, 44),
        kind: 'common_mistake',
        sourceExcerpt: clean,
        commonMistake: clean,
      });
    }
  }
  flushMistake();

  // Parse Section H: Condensed Summary (only add if no concepts yet OR as distinct summary)
  if (sections.H.length > 0 && concepts.length === 0) {
    for (const line of sections.H) {
      const clean = stripBullet(line);
      if (clean.length < 8) continue;
      addConcept({
        label: clean.slice(0, 44),
        kind: 'summary',
        sourceExcerpt: clean,
        rememberPoint: clean,
      });
    }
  }

  // Parse Section I: Assessable Concepts & Skills
  const skills: LessonSkill[] = [];
  sections.I.forEach((line, idx) => {
    const clean = stripBullet(line);
    if (clean.length < 3) return;
    const cleanKey = stableConceptKey(clean);
    // Match to the closest extracted concept by keyword overlap (or null if standalone skill)
    const matchedConcept = concepts.find((c) => {
      const ck = stableConceptKey(c.label);
      return ck && (cleanKey.includes(ck) || ck.includes(cleanKey));
    });
    skills.push({
      id: `${params.contentVersionId.slice(-6)}_skl_${cleanKey || idx + 1}`,
      lessonId: params.lessonId,
      contentVersionId: params.contentVersionId,
      conceptId: matchedConcept?.id ?? null,
      name: clean,
      sourceExcerpt: clean,
      orderIndex: idx,
      active: true,
      createdAt,
    });
  });

  // Completeness & Quality Diagnostics (honest warnings — never invent missing data!)
  const totalWords = params.content.trim().split(/\s+/).filter(Boolean).length;
  if (totalWords < 12 || concepts.length === 0) {
    metadata.warnings.push('too_short');
  }
  const hasAnyDefinition = concepts.some((c) => Boolean(c.definition || c.explanation));
  if (!hasAnyDefinition && sections.B.length === 0 && sections.C.length === 0) {
    metadata.warnings.push('missing_definitions');
  }
  if (sections.J.length === 0 && referenceAnswersMap.size === 0) {
    metadata.warnings.push('missing_reference_answers');
  }
  if (params.subjectCategory === 'math' && sections.E.length === 0 && !concepts.some((c) => c.kind === 'formula')) {
    metadata.warnings.push('missing_examples');
  }

  return {
    metadata,
    sections,
    concepts,
    skills,
    referenceAnswersMap,
  };
}
