// src/lib/utils/quizDifficulty.js
// クイズの難易度（初級・中級・上級）を判定する共通ユーティリティ。
// ブラウザ／サーバー／Node スクリプト（scripts/backfill-difficulty.mjs）から
// 同じ判定を使えるよう、外部依存のない純粋な JS だけで書く。

/** 難易度の定義（Sanity の quiz.difficulty の値と一致させる） */
export const DIFFICULTY_LEVELS = Object.freeze({
  easy: Object.freeze({ key: 'easy', label: '初級', stars: '★', level: 'beginner' }),
  normal: Object.freeze({ key: 'normal', label: '中級', stars: '★★', level: 'intermediate' }),
  hard: Object.freeze({ key: 'hard', label: '上級', stars: '★★★', level: 'advanced' }),
});

/** 表示順（初級→中級→上級） */
export const DIFFICULTY_KEYS = Object.freeze(['easy', 'normal', 'hard']);

export const isValidDifficulty = (value) =>
  typeof value === 'string' && Object.prototype.hasOwnProperty.call(DIFFICULTY_LEVELS, value);

// タイトル内の難易度語。上級語を先に見る（「簡単？難問？」のような併記は安全側＝上級に倒す）。
const TITLE_KEYWORDS = [
  { difficulty: 'hard', words: ['上級', '難問', '超難', '激ムズ'] },
  { difficulty: 'easy', words: ['初級', '入門', '簡単', 'やさしい'] },
  { difficulty: 'normal', words: ['中級'] },
];

// カテゴリごとの自然な難易度傾向（easy / normal / hard の重み）。
// どの傾向でも最低15%は各段階に割り振り、どのカテゴリ・記事群でも
// 初級・中級・上級すべてに候補が集まるようにしている。
const EASY_LEANING = Object.freeze([0.55, 0.3, 0.15]);
const NORMAL_LEANING = Object.freeze([0.2, 0.6, 0.2]);
const HARD_LEANING = Object.freeze([0.15, 0.3, 0.55]);
const BALANCED = Object.freeze([1 / 3, 1 / 3, 1 / 3]);

export const CATEGORY_DIFFICULTY_TENDENCY = Object.freeze({
  // easy 寄り
  'kanji-spot-quiz': EASY_LEANING,
  'anagram-quiz': EASY_LEANING,
  'yoji-quiz': EASY_LEANING,
  // normal 寄り
  'mushikui-quiz': NORMAL_LEANING,
  'jukugo-anaume-quiz': NORMAL_LEANING,
  'crossword-quiz': NORMAL_LEANING,
  crossword: NORMAL_LEANING,
  // hard 寄り
  'formula-puzzle': HARD_LEANING,
  'difficult-kanji': HARD_LEANING,
  'kanji-quiz': HARD_LEANING,
  'nandoku-kanji': HARD_LEANING,
  'geometry-quiz': HARD_LEANING,
  // バランス配分
  'matchstick-quiz': BALANCED,
  'math-quiz': BALANCED,
  'arithmetic-quiz': BALANCED,
  'number-quiz': BALANCED,
});

/**
 * 文字列から 0 以上 2^32 未満の決定論的なハッシュ値を作る（FNV-1a ＋ 攪拌）。
 * 同じ入力なら環境を問わず同じ値になる。
 */
export const hashString = (input) => {
  const text = String(input ?? '');
  let hash = 0x811c9dc5;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  // murmur3 の fmix で下位ビットの偏りをならす
  hash ^= hash >>> 16;
  hash = Math.imul(hash, 0x85ebca6b);
  hash ^= hash >>> 13;
  hash = Math.imul(hash, 0xc2b2ae35);
  hash ^= hash >>> 16;
  return hash >>> 0;
};

/** quiz からカテゴリ slug を取り出す（参照展開済み・文字列・slug オブジェクトに対応） */
export const resolveQuizCategorySlug = (quiz) => {
  const category = quiz?.category;
  const candidate =
    (typeof category === 'string' ? category : null) ??
    (typeof category?.slug === 'string' ? category.slug : category?.slug?.current) ??
    quiz?.categorySlug ??
    '';
  return typeof candidate === 'string' ? candidate.trim() : '';
};

const resolveQuizKey = (quiz) => {
  const slug = typeof quiz?.slug === 'string' ? quiz.slug : quiz?.slug?.current;
  return (
    (typeof slug === 'string' && slug.trim()) ||
    (typeof quiz?._id === 'string' && quiz._id) ||
    quiz?.id ||
    ''
  );
};

const difficultyFromTitle = (title) => {
  if (typeof title !== 'string' || !title) return null;
  for (const { difficulty, words } of TITLE_KEYWORDS) {
    if (words.some((word) => title.includes(word))) return difficulty;
  }
  return null;
};

const difficultyFromHash = (quiz, categorySlug) => {
  const weights = CATEGORY_DIFFICULTY_TENDENCY[categorySlug] ?? BALANCED;
  const key = resolveQuizKey(quiz) || String(quiz?.title ?? '');
  const ratio = hashString(`difficulty:${key}`) / 0x100000000;
  let cumulative = 0;
  for (let index = 0; index < DIFFICULTY_KEYS.length; index += 1) {
    cumulative += weights[index];
    if (ratio < cumulative) return DIFFICULTY_KEYS[index];
  }
  return DIFFICULTY_KEYS[DIFFICULTY_KEYS.length - 1];
};

const pickMeta = (difficulty) => {
  const { label, stars, level } = DIFFICULTY_LEVELS[difficulty];
  return { label, stars, level };
};

/**
 * クイズの難易度を判定する。
 * 1. Sanity の quiz.difficulty が easy / normal / hard なら必ずそれを使う（source: 'sanity'）
 * 2. 未設定・不正値なら、タイトル内の難易度語（source: 'title'）
 * 3. それも無ければ、カテゴリ傾向＋slug/_id の決定論的ハッシュ（source: 'category'）
 *
 * @param {object} quiz
 * @returns {{ difficulty: 'easy'|'normal'|'hard', source: 'sanity'|'title'|'category', label: string, stars: string, level: string }}
 */
export const resolveQuizDifficulty = (quiz) => {
  const build = (difficulty, source) => ({ difficulty, source, ...pickMeta(difficulty) });

  const raw = typeof quiz?.difficulty === 'string' ? quiz.difficulty.trim() : quiz?.difficulty;
  if (isValidDifficulty(raw)) return build(raw, 'sanity');

  const fromTitle = difficultyFromTitle(quiz?.title);
  if (fromTitle) return build(fromTitle, 'title');

  return build(difficultyFromHash(quiz, resolveQuizCategorySlug(quiz)), 'category');
};
