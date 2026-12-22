const arithmeticCategorySlugs = new Set(['math-quiz', 'arithmetic-quiz']);
const calculationOrderTitle =
  /計算の順[番序]|かっこ|カッコ|括弧|ど(?:れ|ちら|っち)を先に計算|(?:何|どこ)から計算/;

/** 計算クイズの正解ページ下に出す、同じ計算クイズの本数。 */
export const ARITHMETIC_RELATED_LIMIT = 3;

export function isArithmeticQuiz({ category, quizType }) {
  return (
    arithmeticCategorySlugs.has(category?.slug) && (quizType == null || quizType === 'arithmetic')
  );
}

export function selectArithmeticLinks(
  quiz,
  candidates,
  { limit = ARITHMETIC_RELATED_LIMIT, excludeSlugs = [] } = {}
) {
  if (!isArithmeticQuiz(quiz)) return [];
  const max = Number.isInteger(limit) && limit > 0 ? limit : ARITHMETIC_RELATED_LIMIT;
  const excluded = new Set([quiz?.slug, ...excludeSlugs].filter(Boolean));

  const links = (Array.isArray(candidates) ? candidates : [])
    .filter((candidate) => candidate?.slug && !excluded.has(candidate.slug))
    .map((candidate) => ({
      ...candidate,
      title: candidate.title,
      slug: candidate.slug,
      category: quiz.category,
    }));

  if (calculationOrderTitle.test(quiz?.title || '')) {
    const sameType = links.filter(({ title }) => calculationOrderTitle.test(title));
    if (sameType.length >= ARITHMETIC_RELATED_LIMIT) return sameType.slice(0, max);
    const fallback = links.filter(({ title }) => !calculationOrderTitle.test(title));
    return [...sameType, ...fallback].slice(0, max);
  }

  return links.slice(0, max);
}
