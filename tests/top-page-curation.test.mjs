import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  DIFFICULTY_KEYS,
  DIFFICULTY_LEVELS,
  resolveQuizDifficulty,
} from '../src/lib/utils/quizDifficulty.js';
import {
  LEVEL_KEYS,
  MATCHSTICK_CATEGORY_SLUG,
  curateTopPageQuizzes,
  getJstDateKey,
} from '../src/lib/utils/topCuration.js';

const CATEGORY_SLUGS = [
  'matchstick-quiz',
  'difficult-kanji',
  'math-quiz',
  'formula-puzzle',
  'mushikui-quiz',
  'yoji-quiz',
  'anagram-quiz',
  'crossword-quiz',
  'number-quiz',
  'geometry-quiz',
  'jukugo-anaume-quiz',
  'kanji-spot-quiz',
];

/** 本番に近い形のプール（新しい順に count 件、マッチ棒が多め） */
const buildPool = (count = 180) => {
  const base = Date.parse('2026-12-22T12:00:00Z');
  return Array.from({ length: count }, (_, index) => {
    // 3件に1件はマッチ棒、それ以外は残りのカテゴリを順番に
    const category =
      index % 3 === 0
        ? MATCHSTICK_CATEGORY_SLUG
        : CATEGORY_SLUGS[1 + (index % (CATEGORY_SLUGS.length - 1))];
    return {
      _id: `quiz-${index}`,
      slug: `${category}-${index}`,
      title: `【テスト】問題 ${index}`,
      category: { title: category, slug: category },
      publishedAt: new Date(base - index * 60 * 60 * 1000).toISOString(),
    };
  });
};

const categoryOf = (quiz) => quiz.category.slug;
const allSlugs = (result) =>
  [
    ...result.recommended,
    ...result.levels.beginner,
    ...result.levels.intermediate,
    ...result.levels.advanced,
    ...result.newest,
  ].map((quiz) => quiz.slug);

test('DIFFICULTY_LEVELS は 初級★・中級★★・上級★★★ の3段階', () => {
  assert.deepEqual(DIFFICULTY_KEYS, ['easy', 'normal', 'hard']);
  assert.equal(DIFFICULTY_LEVELS.easy.label, '初級');
  assert.equal(DIFFICULTY_LEVELS.easy.stars, '★');
  assert.equal(DIFFICULTY_LEVELS.normal.label, '中級');
  assert.equal(DIFFICULTY_LEVELS.normal.stars, '★★');
  assert.equal(DIFFICULTY_LEVELS.hard.label, '上級');
  assert.equal(DIFFICULTY_LEVELS.hard.stars, '★★★');
});

test('resolveQuizDifficulty: Sanity で設定済みの difficulty を必ず優先する', () => {
  for (const difficulty of DIFFICULTY_KEYS) {
    // タイトルの難易度語やカテゴリ傾向と食い違っても Sanity の値が勝つ
    const result = resolveQuizDifficulty({
      _id: 'x',
      slug: 'x',
      title: difficulty === 'hard' ? '【初級】かんたん問題' : '【上級】難問',
      category: { slug: 'formula-puzzle' },
      difficulty,
    });
    assert.equal(result.difficulty, difficulty);
    assert.equal(result.source, 'sanity');
  }
});

test('resolveQuizDifficulty: 未設定・不正値はタイトルの難易度語で判定する', () => {
  const cases = [
    ['【初級】マッチ棒', 'easy'],
    ['入門編の計算', 'easy'],
    ['簡単な四字熟語', 'easy'],
    ['やさしい漢字', 'easy'],
    ['【上級】数式パズル', 'hard'],
    ['難問アナグラム', 'hard'],
    ['超難しい図形', 'hard'],
    ['激ムズ虫食い算', 'hard'],
    ['【中級】クロスワード', 'normal'],
  ];
  for (const [title, expected] of cases) {
    for (const difficulty of [undefined, null, '', 'expert']) {
      const result = resolveQuizDifficulty({ _id: title, slug: title, title, difficulty });
      assert.equal(result.difficulty, expected, `${title} / ${String(difficulty)}`);
      assert.equal(result.source, 'title');
    }
  }
});

test('resolveQuizDifficulty: フォールバックは決定論的で、どのカテゴリでも3段階すべてに振り分ける', () => {
  const quiz = {
    _id: 'quiz-1',
    slug: 'matchstick-quiz-1',
    title: '問題',
    category: { slug: 'matchstick-quiz' },
  };
  assert.deepEqual(resolveQuizDifficulty(quiz), resolveQuizDifficulty({ ...quiz }));
  assert.equal(resolveQuizDifficulty(quiz).source, 'category');

  for (const slug of [...CATEGORY_SLUGS, 'unknown-category']) {
    const counts = { easy: 0, normal: 0, hard: 0 };
    for (let index = 0; index < 300; index += 1) {
      const { difficulty } = resolveQuizDifficulty({
        _id: `${slug}-${index}`,
        slug: `${slug}-${index}`,
        title: '問題',
        category: { slug },
      });
      counts[difficulty] += 1;
    }
    for (const key of DIFFICULTY_KEYS) {
      // 最低15%の重みなので、300件なら各段階に十分（20件以上）集まる
      assert.ok(counts[key] >= 20, `${slug} の ${key} が少なすぎる: ${JSON.stringify(counts)}`);
    }
  }
});

test('resolveQuizDifficulty: カテゴリの傾向（easy 寄り／normal 寄り／hard 寄り）が出る', () => {
  const dominant = (slug) => {
    const counts = { easy: 0, normal: 0, hard: 0 };
    for (let index = 0; index < 600; index += 1) {
      counts[
        resolveQuizDifficulty({
          _id: `${slug}-${index}`,
          slug: `${slug}-${index}`,
          title: '問題',
          category: { slug },
        }).difficulty
      ] += 1;
    }
    return Object.entries(counts).sort((a, b) => b[1] - a[1])[0][0];
  };
  for (const slug of ['kanji-spot-quiz', 'anagram-quiz', 'yoji-quiz'])
    assert.equal(dominant(slug), 'easy', slug);
  for (const slug of ['mushikui-quiz', 'jukugo-anaume-quiz', 'crossword-quiz'])
    assert.equal(dominant(slug), 'normal', slug);
  for (const slug of ['formula-puzzle', 'difficult-kanji', 'geometry-quiz'])
    assert.equal(dominant(slug), 'hard', slug);
});

test('curateTopPageQuizzes: おすすめ5問＋難易度3×3＋新着8問＝22件で記事の重複ゼロ', () => {
  const pool = buildPool();
  for (const dateKey of ['2026-12-22', '2026-12-23', '2027-01-01', '2027-03-15']) {
    const result = curateTopPageQuizzes(pool, { dateKey });

    // おすすめ5問：1・2問目はマッチ棒、3〜5問目はマッチ棒以外でカテゴリ被りなし
    assert.equal(result.recommended.length, 5);
    assert.equal(categoryOf(result.recommended[0]), MATCHSTICK_CATEGORY_SLUG);
    assert.equal(categoryOf(result.recommended[1]), MATCHSTICK_CATEGORY_SLUG);
    const tailCategories = result.recommended.slice(2).map(categoryOf);
    assert.ok(tailCategories.every((slug) => slug !== MATCHSTICK_CATEGORY_SLUG));
    assert.equal(new Set(tailCategories).size, 3);

    // 難易度で選ぶ：各3問、判定どおりの難易度、同じ難易度内でカテゴリ被りゼロ
    for (const [level, difficulty] of Object.entries(LEVEL_KEYS)) {
      const quizzes = result.levels[level];
      assert.equal(quizzes.length, 3, level);
      assert.equal(new Set(quizzes.map(categoryOf)).size, 3, `${level} のカテゴリが被っている`);
      for (const quiz of quizzes) {
        assert.equal(resolveQuizDifficulty(quiz).difficulty, difficulty, `${level}: ${quiz.slug}`);
      }
    }

    // 新着8問：おすすめ・難易度の14件を除いた、公開日時の新しい順
    assert.equal(result.newest.length, 8);
    const excluded = new Set(
      [...result.recommended, ...Object.values(result.levels).flat()].map((quiz) => quiz.slug)
    );
    const expectedNewest = pool.filter((quiz) => !excluded.has(quiz.slug)).slice(0, 8);
    assert.deepEqual(
      result.newest.map((quiz) => quiz.slug),
      expectedNewest.map((quiz) => quiz.slug)
    );

    // TOP全体で22件・重複ゼロ
    const slugs = allSlugs(result);
    assert.equal(slugs.length, 22);
    assert.equal(new Set(slugs).size, 22, `${dateKey} で記事が重複している`);
  }
});

test('curateTopPageQuizzes: 同じ dateKey なら同じ結果、日付が変わると入れ替わる', () => {
  const pool = buildPool();
  const first = curateTopPageQuizzes(pool, { dateKey: '2026-12-22' });
  const again = curateTopPageQuizzes([...pool].reverse(), { dateKey: '2026-12-22' });
  assert.deepEqual(allSlugs(first), allSlugs(again));

  const days = ['2026-12-23', '2026-12-24', '2026-12-25', '2026-12-26'];
  const changed = days.some((dateKey) => {
    const next = curateTopPageQuizzes(pool, { dateKey });
    return (
      next.recommended.map((quiz) => quiz.slug).join() !==
      first.recommended.map((quiz) => quiz.slug).join()
    );
  });
  assert.ok(changed, 'おすすめが日替わりになっていない');
});

test('curateTopPageQuizzes: Sanity 設定済みの difficulty で難易度ブロックが決まる', () => {
  const pool = buildPool().map((quiz, index) => ({
    ...quiz,
    difficulty: DIFFICULTY_KEYS[index % 3],
  }));
  const result = curateTopPageQuizzes(pool, { dateKey: '2026-12-22' });
  for (const [level, difficulty] of Object.entries(LEVEL_KEYS)) {
    assert.equal(result.levels[level].length, 3);
    for (const quiz of result.levels[level]) assert.equal(quiz.difficulty, difficulty);
  }
});

test('curateTopPageQuizzes: 小さなプール・空・重複入りでも落ちず、記事の重複を出さない', () => {
  assert.deepEqual(curateTopPageQuizzes([], { dateKey: '2026-12-22' }).recommended, []);
  assert.deepEqual(curateTopPageQuizzes(undefined, { dateKey: '2026-12-22' }).newest, []);

  const small = buildPool(7);
  const withDuplicates = [...small, ...small.map((quiz) => ({ ...quiz }))];
  const result = curateTopPageQuizzes(withDuplicates, { dateKey: '2026-12-22' });
  const slugs = allSlugs(result);
  assert.equal(slugs.length, 7);
  assert.equal(new Set(slugs).size, 7);
  assert.equal(categoryOf(result.recommended[0]), MATCHSTICK_CATEGORY_SLUG);
  assert.equal(categoryOf(result.recommended[1]), MATCHSTICK_CATEGORY_SLUG);

  // スタブ相当（slug だけ・カテゴリなし混在）
  const stub = curateTopPageQuizzes(
    [
      {
        slug: 'sample-quiz-a',
        category: { slug: 'sample-category' },
        publishedAt: '2024-01-01T00:00:00Z',
      },
      {
        slug: 'sample-quiz-b',
        category: { slug: 'matchstick' },
        publishedAt: '2024-01-05T00:00:00Z',
      },
      { slug: 'no-category', publishedAt: '2024-01-03T00:00:00Z' },
    ],
    { dateKey: '2026-12-22' }
  );
  assert.equal(new Set(allSlugs(stub)).size, 3);
});

test('getJstDateKey は日本時間の日付を返す', () => {
  assert.equal(getJstDateKey(new Date('2026-12-22T14:59:59Z')), '2026-12-22');
  assert.equal(getJstDateKey(new Date('2026-12-22T15:00:00Z')), '2026-12-23');
});
