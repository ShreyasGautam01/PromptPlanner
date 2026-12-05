/**
 * Domain policy for a single gap-analysis batch.
 *
 * The limit keeps one clarification pass small enough to review without
 * turning low-impact uncertainty into a blocking questionnaire.
 */
export const MAX_QUESTIONS_PER_GAP_ANALYSIS = 8;

const NON_DISTINCTIVE_QUESTION_WORDS = new Set([
  'a',
  'an',
  'and',
  'are',
  'as',
  'at',
  'be',
  'can',
  'could',
  'do',
  'does',
  'for',
  'from',
  'how',
  'in',
  'is',
  'it',
  'of',
  'on',
  'or',
  'should',
  'the',
  'their',
  'this',
  'to',
  'what',
  'when',
  'where',
  'which',
  'who',
  'why',
  'will',
  'would',
  'you',
  'your',
]);

/**
 * Removes punctuation, normalizes Unicode, and folds case/whitespace so
 * superficial wording differences do not create duplicate questions.
 */
export function normalizeQuestionPrompt(value: string): string {
  return value
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

function distinctiveQuestionTokens(value: string): Set<string> {
  return new Set(
    normalizeQuestionPrompt(value)
      .split(' ')
      .filter((token) => token.length > 0 && !NON_DISTINCTIVE_QUESTION_WORDS.has(token)),
  );
}

/**
 * Conservative lexical duplicate detector. It catches exact normalized
 * matches and near-identical prompts with only minor connective-word or
 * phrasing changes. It intentionally does not claim semantic equivalence.
 */
export function areDuplicateQuestionPrompts(left: string, right: string): boolean {
  if (normalizeQuestionPrompt(left) === normalizeQuestionPrompt(right)) {
    return true;
  }

  const leftTokens = distinctiveQuestionTokens(left);
  const rightTokens = distinctiveQuestionTokens(right);

  if (Math.min(leftTokens.size, rightTokens.size) < 3) {
    return false;
  }

  let sharedTokens = 0;

  for (const token of leftTokens) {
    if (rightTokens.has(token)) {
      sharedTokens += 1;
    }
  }

  const smallerSetSize = Math.min(leftTokens.size, rightTokens.size);
  const unionSize = leftTokens.size + rightTokens.size - sharedTokens;
  const smallerSetCoverage = sharedTokens / smallerSetSize;
  const jaccardSimilarity = sharedTokens / unionSize;

  return smallerSetCoverage >= 0.9 && jaccardSimilarity >= 0.7;
}
