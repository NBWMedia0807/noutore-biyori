// src/lib/utils/topCuration.js
// TOPページの「本日のおすすめ5問」「難易度で選ぶ（3×3）」「新着記事（8件）」を
// 公開済み記事のプールから選ぶ純粋関数。SvelteKit に依存せず Node のテストから直接呼べる。
//
// 方針
// - dateKey（JST の YYYY-MM-DD）とプールが同じなら、何度呼んでも同じ結果（SSR キャッシュと整合）
// - 日付が変わると選ばれる記事が自然に入れ替わる（「毎日更新」）
// - TOP 全体（5＋9＋8＝22件）で記事の重複はゼロ

import { hashString, resolveQuizCategorySlug, resolveQuizDifficulty } from './quizDifficulty.js';

export const MATCHSTICK_CATEGORY_SLUG = 'matchstick-quiz';
export const RECOMMENDED_COUNT = 5;
export const RECOMMENDED_MATCHSTICK_COUNT = 2;
export const LEVEL_COUNT = 3;
export const NEWEST_COUNT = 8;

/** 難易度ブロックのキーと、判定結果（easy/normal/hard）の対応 */
export const LEVEL_KEYS = Object.freeze({
  beginner: 'easy',
  intermediate: 'normal',
  advanced: 'hard',
});

// おすすめは「今日のクイズから」選ぶため、新しい順の上位だけを候補にする
const RECOMMENDED_MATCHSTICK_WINDOW = 12;
const RECOMMENDED_OTHER_WINDOW = 48;

const JST_OFFSET_MS = 9 * 60 * 60 * 1000;

/** JST の日付キー（YYYY-MM-DD）を返す */
export const getJstDateKey = (date = new Date()) => {
  const time = date instanceof Date ? date.getTime() : new Date(date).getTime();
  const safe = Number.isFinite(time) ? time : Date.now();
  return new Date(safe + JST_OFFSET_MS).toISOString().slice(0, 10);
};

const quizKey = (quiz) => {
  const slug = typeof quiz?.slug === 'string' ? quiz.slug : quiz?.slug?.current;
  return (typeof slug === 'string' && slug.trim()) || quiz?._id || quiz?.id || '';
};

const publishedTime = (quiz) => {
  const value = quiz?.publishedAt ?? quiz?._createdAt ?? null;
  const time = value ? new Date(value).getTime() : NaN;
  return Number.isFinite(time) ? time : 0;
};

/** 公開日時の新しい順（同時刻は key で安定化） */
const byPublishedDesc = (a, b) =>
  publishedTime(b.quiz) - publishedTime(a.quiz) || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0);

/** dateKey と salt で決まる、日替わりの並び順 */
const dailyShuffle = (entries, dateKey, salt) =>
  entries
    .map((entry) => ({ entry, rank: hashString(`${dateKey}:${salt}:${entry.key}`) }))
    .sort((a, b) => a.rank - b.rank || (a.entry.key < b.entry.key ? -1 : 1))
    .map(({ entry }) => entry);

/**
 * 候補を順に見て、picked が count 件になるまで追加する（picked を直接ふやして返す）。
 * usedCategories を渡したときは、その中にあるカテゴリを飛ばす（カテゴリ被りなし）。
 * used に入っている記事は常に飛ばす（記事の重複なし）。
 */
const pickInto = (candidates, count, picked, used, usedCategories = null) => {
  for (const entry of candidates) {
    if (picked.length >= count) break;
    if (used.has(entry.key)) continue;
    if (usedCategories?.has(entry.category)) continue;
    picked.push(entry);
    used.add(entry.key);
    usedCategories?.add(entry.category);
  }
  return picked;
};

const normalizePool = (pool) => {
  const seen = new Set();
  const entries = [];
  for (const quiz of Array.isArray(pool) ? pool : []) {
    const key = quizKey(quiz);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    const category = resolveQuizCategorySlug(quiz) || `__uncategorized__:${key}`;
    entries.push({ key, quiz, category, difficulty: resolveQuizDifficulty(quiz) });
  }
  return entries.sort(byPublishedDesc);
};

const selectRecommended = (entries, dateKey, used) => {
  const matchstick = entries.filter((entry) => entry.category === MATCHSTICK_CATEGORY_SLUG);
  const others = entries.filter((entry) => entry.category !== MATCHSTICK_CATEGORY_SLUG);

  // 1・2問目：マッチ棒（新しい順の上位から日替わりで2問。足りなければ古い記事からも）
  const head = [];
  pickInto(
    dailyShuffle(
      matchstick.slice(0, RECOMMENDED_MATCHSTICK_WINDOW),
      dateKey,
      'recommend-matchstick'
    ),
    RECOMMENDED_MATCHSTICK_COUNT,
    head,
    used
  );
  pickInto(matchstick, RECOMMENDED_MATCHSTICK_COUNT, head, used);

  // 3〜5問目：マッチ棒以外からカテゴリ被りなく（新しい記事の窓 → 全体 → 残りで補完）
  const restCount = RECOMMENDED_COUNT - head.length;
  const tail = [];
  const usedCategories = new Set([MATCHSTICK_CATEGORY_SLUG]);
  pickInto(
    dailyShuffle(others.slice(0, RECOMMENDED_OTHER_WINDOW), dateKey, 'recommend-other'),
    restCount,
    tail,
    used,
    usedCategories
  );
  pickInto(
    dailyShuffle(others, dateKey, 'recommend-other-all'),
    restCount,
    tail,
    used,
    usedCategories
  );
  pickInto(dailyShuffle(entries, dateKey, 'recommend-fill'), restCount, tail, used);

  return [...head, ...tail];
};

const selectLevels = (entries, dateKey, used) => {
  const levelNames = Object.keys(LEVEL_KEYS);
  const picked = Object.fromEntries(levelNames.map((name) => [name, []]));
  const usedCategories = Object.fromEntries(levelNames.map((name) => [name, new Set()]));

  // 1段目：判定どおりの難易度から、同じ難易度内でカテゴリ被りなし
  for (const name of levelNames) {
    const difficulty = LEVEL_KEYS[name];
    const candidates = dailyShuffle(
      entries.filter((entry) => entry.difficulty.difficulty === difficulty),
      dateKey,
      `level-${name}`
    );
    pickInto(candidates, LEVEL_COUNT, picked[name], used, usedCategories[name]);
  }

  // 2段目（小さなプール向け）：Sanity で難易度が決まっていない記事を、
  // まだ使っていないカテゴリから借りる
  for (const name of levelNames) {
    if (picked[name].length >= LEVEL_COUNT) continue;
    const candidates = dailyShuffle(
      entries.filter((entry) => entry.difficulty.source !== 'sanity'),
      dateKey,
      `level-${name}-borrow`
    );
    pickInto(candidates, LEVEL_COUNT, picked[name], used, usedCategories[name]);
  }

  // 3段目：それでも足りなければ、残りの記事で埋める（記事の重複は出さない）
  for (const name of levelNames) {
    if (picked[name].length >= LEVEL_COUNT) continue;
    pickInto(dailyShuffle(entries, dateKey, `level-${name}-fill`), LEVEL_COUNT, picked[name], used);
  }

  return picked;
};

/**
 * TOPページ用に記事を選ぶ。
 *
 * @param {Array<object>} pool 公開済み記事（新しい順でなくてもよい）
 * @param {{ dateKey?: string }} [options] dateKey は JST の YYYY-MM-DD
 * @returns {{
 *   recommended: object[],
 *   levels: { beginner: object[], intermediate: object[], advanced: object[] },
 *   newest: object[],
 *   dateKey: string
 * }}
 */
export const curateTopPageQuizzes = (pool, { dateKey } = {}) => {
  const key = typeof dateKey === 'string' && dateKey ? dateKey : getJstDateKey();
  const entries = normalizePool(pool);
  const used = new Set();

  const recommended = selectRecommended(entries, key, used);
  const levels = selectLevels(entries, key, used);
  const newest = pickInto(entries, NEWEST_COUNT, [], used);

  const unwrap = (list) => list.map((entry) => entry.quiz);
  return {
    recommended: unwrap(recommended),
    levels: {
      beginner: unwrap(levels.beginner),
      intermediate: unwrap(levels.intermediate),
      advanced: unwrap(levels.advanced),
    },
    newest: unwrap(newest),
    dateKey: key,
  };
};
