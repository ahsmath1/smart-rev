import type { AnswerCorrectness, QuizQuestion } from '../../shared/types/quiz';
import { normalizeDigits } from './concept-analyzer';

export interface GradeResult {
  correctness: AnswerCorrectness;
  partialScore: number; // 1 = full credit, 0.5 = partial, 0 = none
  needsManualReview: boolean;
  confidence: number; // 0..1
  feedbackKey:
    | 'exact_match'
    | 'equivalent_match'
    | 'minor_typo_accepted'
    | 'partial_match'
    | 'incomplete_answer'
    | 'justification_required'
    | 'wrong_answer'
    | 'unanswered'
    | 'needs_manual_review';
}

/**
 * Strips French accents and Arabic diacritics/tashkeel and unifies common Arabic letter forms
 * so spelling/formatting variations never unfairly penalize a child.
 */
export function normalizeAnswerText(raw: string): string {
  return normalizeDigits(raw)
    .toLowerCase()
    .trim()
    // Strip French/Latin diacritics
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    // Strip Arabic tashkeel / tatweel
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    // Normalize Arabic letter variants
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    // Remove punctuation except math symbols
    .replace(/[.,;:!?؟،؛"'«»“”()[\]{}]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function stripLeadingArticles(text: string): string {
  return text
    .replace(/^(?:le|la|les|l|un|une|des|the|a|an|ال)\s+/i, '')
    .replace(/\bال([\u0600-\u06FF]+)/g, '$1')
    .trim();
}

/**
 * Classic Levenshtein distance for bounded minor spelling typo tolerance.
 */
export function levenshteinDistance(a: string, b: string): number {
  if (a === b) return 0;
  if (a.length === 0) return b.length;
  if (b.length === 0) return a.length;

  const prev = new Array<number>(b.length + 1);
  const curr = new Array<number>(b.length + 1);
  for (let j = 0; j <= b.length; j++) prev[j] = j;

  for (let i = 1; i <= a.length; i++) {
    curr[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(
        (curr[j - 1] ?? 0) + 1,
        (prev[j] ?? 0) + 1,
        (prev[j - 1] ?? 0) + cost,
      );
    }
    for (let j = 0; j <= b.length; j++) prev[j] = curr[j] ?? 0;
  }
  return prev[b.length] ?? Math.max(a.length, b.length);
}

/**
 * Safe recursive-descent arithmetic evaluator (ZERO eval / Function!).
 * Supports +, -, *, /, parentheses, decimals, comma decimals, fractions, and percentages.
 */
export function evaluateMathExpression(input: string): number | null {
  let expr = normalizeDigits(input)
    .replace(/×/g, '*')
    .replace(/÷/g, '/')
    .replace(/−/g, '-')
    .replace(/x/gi, '*')
    .replace(/,/g, '.')
    .replace(/=/g, ' ')
    .replace(/\s+/g, '');

  if (!expr) return null;

  // Handle percentage suffix e.g. 50% -> (50/100)
  expr = expr.replace(/(\d+(?:\.\d+)?)%/g, '($1/100)');

  // Reject any unexpected characters strictly
  if (!/^[0-9+\-*/().]+$/.test(expr)) {
    return null;
  }

  let pos = 0;

  const parseExpression = (): number | null => {
    let left = parseTerm();
    if (left === null) return null;
    while (pos < expr.length && (expr[pos] === '+' || expr[pos] === '-')) {
      const op = expr[pos];
      pos += 1;
      const right = parseTerm();
      if (right === null) return null;
      left = op === '+' ? left + right : left - right;
    }
    return left;
  };

  const parseTerm = (): number | null => {
    let left = parseFactor();
    if (left === null) return null;
    while (pos < expr.length && (expr[pos] === '*' || expr[pos] === '/')) {
      const op = expr[pos];
      pos += 1;
      const right = parseFactor();
      if (right === null) return null;
      if (op === '/') {
        if (Math.abs(right) < 1e-12) return null;
        left = left / right;
      } else {
        left = left * right;
      }
    }
    return left;
  };

  const parseFactor = (): number | null => {
    if (pos < expr.length && expr[pos] === '+') {
      pos += 1;
      return parseFactor();
    }
    if (pos < expr.length && expr[pos] === '-') {
      pos += 1;
      const val = parseFactor();
      return val === null ? null : -val;
    }
    if (pos < expr.length && expr[pos] === '(') {
      pos += 1;
      const inner = parseExpression();
      if (inner === null || expr[pos] !== ')') return null;
      pos += 1;
      return inner;
    }
    const start = pos;
    let hasDot = false;
    while (pos < expr.length) {
      const ch = expr[pos]!;
      if (ch >= '0' && ch <= '9') {
        pos += 1;
      } else if (ch === '.' && !hasDot) {
        hasDot = true;
        pos += 1;
      } else {
        break;
      }
    }
    if (pos === start) return null;
    const num = Number(expr.slice(start, pos));
    return Number.isFinite(num) ? num : null;
  };

  const value = parseExpression();
  if (value === null || pos !== expr.length || !Number.isFinite(value)) {
    return null;
  }
  return value;
}

function normalizeBooleanAnswer(raw: string): 'true' | 'false' | null {
  const norm = normalizeAnswerText(raw);
  if (['true', 'vrai', 'v', 't', 'oui', 'yes', 'صح', 'صحيح', 'نعم'].includes(norm)) {
    return 'true';
  }
  if (['false', 'faux', 'f', 'non', 'no', 'خطا', 'غلط', 'لا'].includes(norm)) {
    return 'false';
  }
  return null;
}

function tokenOverlapRatio(userNorm: string, expectedNorm: string): number {
  const userTokens = new Set(stripLeadingArticles(userNorm).split(' ').filter((t) => t.length >= 2));
  const expTokens = stripLeadingArticles(expectedNorm)
    .split(' ')
    .filter((t) => t.length >= 2);
  if (expTokens.length === 0) return 0;

  let hits = 0;
  for (const tok of expTokens) {
    if (userTokens.has(tok)) {
      hits += 1;
    }
  }
  return hits / expTokens.length;
}

/**
 * Pure, reliable auto-grader supporting all 8 question types.
 * Never falsely penalizes equivalent phrasing, minor typos, or mathematically equivalent forms,
 * and safely routes ambiguous free-text answers to manual parent review.
 */
export function gradeQuizAnswer(question: QuizQuestion, rawAnswer: string): GradeResult {
  const trimmed = rawAnswer.trim();
  if (!trimmed) {
    return {
      correctness: 'unanswered',
      partialScore: 0,
      needsManualReview: false,
      confidence: 1,
      feedbackKey: 'unanswered',
    };
  }

  // 1. Multiple choice
  if (question.type === 'multiple_choice') {
    const match = normalizeAnswerText(trimmed) === normalizeAnswerText(question.correctAnswer);
    return {
      correctness: match ? 'correct' : 'incorrect',
      partialScore: match ? 1 : 0,
      needsManualReview: false,
      confidence: 1,
      feedbackKey: match ? 'exact_match' : 'wrong_answer',
    };
  }

  // 2. True / False / Error detection
  if (question.type === 'true_false' || question.type === 'error_detection') {
    const userBool = normalizeBooleanAnswer(trimmed);
    const expectedBool = normalizeBooleanAnswer(question.correctAnswer);
    if (userBool === null || expectedBool === null) {
      return {
        correctness: 'pending_manual_review',
        partialScore: 0,
        needsManualReview: true,
        confidence: 0,
        feedbackKey: 'needs_manual_review',
      };
    }
    const match = userBool === expectedBool;
    return {
      correctness: match ? 'correct' : 'incorrect',
      partialScore: match ? 1 : 0,
      needsManualReview: false,
      confidence: 1,
      feedbackKey: match ? 'exact_match' : 'wrong_answer',
    };
  }

  // 3. Math problem (numeric & algebraic-expression equivalence, NO eval!)
  // Enforces rule: do NOT grant full credit for a bare number when justification is required!
  if (question.type === 'math_problem') {
    const parts = trimmed.split('=').map((p) => p.trim()).filter(Boolean);
    const userCandidate = parts[parts.length - 1] ?? trimmed;
    const userVal = evaluateMathExpression(userCandidate);
    const targets = [question.correctAnswer, ...question.acceptedAnswers];
    const hasJustificationText = /[a-zA-Z\u0600-\u06FF]{3,}/.test(trimmed) || trimmed.includes('=');

    if (userVal !== null) {
      for (const target of targets) {
        const expVal = evaluateMathExpression(target);
        if (expVal !== null && Math.abs(userVal - expVal) <= 1e-4) {
          if (question.requiresJustification && !hasJustificationText) {
            return {
              correctness: 'partial',
              partialScore: 0.5,
              needsManualReview: true,
              confidence: 0.7,
              feedbackKey: 'justification_required',
            };
          }
          const isExactText = normalizeDigits(trimmed) === normalizeDigits(target);
          return {
            correctness: 'correct',
            partialScore: 1,
            needsManualReview: false,
            confidence: 1,
            feedbackKey: isExactText ? 'exact_match' : 'equivalent_match',
          };
        }
      }
      return {
        correctness: 'incorrect',
        partialScore: 0,
        needsManualReview: false,
        confidence: 0.95,
        feedbackKey: 'wrong_answer',
      };
    }

    const normUser = normalizeAnswerText(trimmed);
    const normTargets = targets.map(normalizeAnswerText);
    if (normTargets.includes(normUser)) {
      return {
        correctness: 'correct',
        partialScore: 1,
        needsManualReview: false,
        confidence: 0.9,
        feedbackKey: 'equivalent_match',
      };
    }
    return {
      correctness: 'pending_manual_review',
      partialScore: 0,
      needsManualReview: true,
      confidence: 0.3,
      feedbackKey: 'needs_manual_review',
    };
  }

  // 4. Open-ended reasoning types => always route to parent manual review unless exact match
  if (
    question.type === 'explanation' ||
    question.type === 'application' ||
    question.type === 'concept_link' ||
    question.type === 'comparison' ||
    question.type === 'concept_understanding' ||
    question.type === 'direct_application' ||
    question.type === 'error_correction'
  ) {
    const userNorm = normalizeAnswerText(trimmed);
    const expNorm = normalizeAnswerText(question.correctAnswer);
    if (userNorm === expNorm && userNorm.length > 0) {
      return {
        correctness: 'correct',
        partialScore: 1,
        needsManualReview: false,
        confidence: 0.95,
        feedbackKey: 'exact_match',
      };
    }
    const wordCount = userNorm.split(' ').filter(Boolean).length;
    if (wordCount <= 1 && expNorm.split(' ').length >= 4) {
      return {
        correctness: 'incomplete',
        partialScore: 0,
        needsManualReview: true,
        confidence: 0.5,
        feedbackKey: 'incomplete_answer',
      };
    }
    return {
      correctness: 'pending_manual_review',
      partialScore: 0,
      needsManualReview: true,
      confidence: 0.2,
      feedbackKey: 'needs_manual_review',
    };
  }

  // 5. Short answer, fill-in-the-blank & definition recall (equivalent forms + minor typo tolerance)
  const userNorm = normalizeAnswerText(trimmed);
  const userBare = stripLeadingArticles(userNorm);
  const candidates = [question.correctAnswer, ...question.acceptedAnswers]
    .map((a) => a.trim())
    .filter((a) => a.length > 0);

  for (const cand of candidates) {
    const expNorm = normalizeAnswerText(cand);
    const expBare = stripLeadingArticles(expNorm);

    if (userNorm === expNorm) {
      return {
        correctness: 'correct',
        partialScore: 1,
        needsManualReview: false,
        confidence: 1,
        feedbackKey: 'exact_match',
      };
    }

    if (userBare.length > 0 && userBare === expBare) {
      return {
        correctness: 'correct',
        partialScore: 1,
        needsManualReview: false,
        confidence: 0.95,
        feedbackKey: 'equivalent_match',
      };
    }

    const uNum = evaluateMathExpression(trimmed);
    const eNum = evaluateMathExpression(cand);
    if (uNum !== null && eNum !== null && Math.abs(uNum - eNum) <= 1e-4) {
      return {
        correctness: 'correct',
        partialScore: 1,
        needsManualReview: false,
        confidence: 0.98,
        feedbackKey: 'equivalent_match',
      };
    }

    // Bounded typo tolerance (NEVER apply when digits differ!)
    const hasDigits = /\d/.test(userBare) || /\d/.test(expBare);
    if (!hasDigits && expBare.length >= 4 && userBare.length >= 3) {
      const maxAllowedDist = expBare.length >= 8 ? 2 : 1;
      const dist = levenshteinDistance(userBare, expBare);
      if (dist <= maxAllowedDist) {
        return {
          correctness: 'correct',
          partialScore: 1,
          needsManualReview: false,
          confidence: 0.85,
          feedbackKey: 'minor_typo_accepted',
        };
      }
    }

    if (expBare.split(' ').length >= 3) {
      const ratio = tokenOverlapRatio(userNorm, expNorm);
      if (ratio >= 0.8) {
        return {
          correctness: 'correct',
          partialScore: 1,
          needsManualReview: false,
          confidence: 0.82,
          feedbackKey: 'equivalent_match',
        };
      }
      if (ratio >= 0.45) {
        return {
          correctness: 'partial',
          partialScore: 0.5,
          needsManualReview: true,
          confidence: 0.55,
          feedbackKey: 'partial_match',
        };
      }
    }
  }

  return {
    correctness: 'incorrect',
    partialScore: 0,
    needsManualReview: false,
    confidence: 0.8,
    feedbackKey: 'wrong_answer',
  };
}
