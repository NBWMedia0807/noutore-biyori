import { createSlugQueryPayload } from '$lib/utils/slug.js';

const hasStructuredClone = typeof globalThis.structuredClone === 'function';
const clone = (value) => (hasStructuredClone ? structuredClone(value) : JSON.parse(JSON.stringify(value)));

const sanitizeText = (value) => (typeof value === 'string' ? value.trim() : '');
const fallbackTitleFromSlug = (value) => {
  const sanitized = sanitizeText(value);
  if (!sanitized) return '';
  return sanitized.replace(/[-_]+/g, ' ');
};

// ローカルのプレビューで画像と広告の順を確認するための仮画像。
const previewImage = { asset: { url: '/logo.svg' } };

const STUB_QUIZZES = [
  ...[
    ['duplicate', '何分後でしょう？', null, [
      { _type: 'block', children: [{ _type: 'span', text: '何分後でしょう？' }] }
    ]],
    ['preferred', '何分後でしょう？', '速さに注目。', '何分後でしょう？'],
    ['empty', '3 ＋ 4'],
    ['substring', '3 ＋ 4', '13 ＋ 40 の例です。'],
    ['formula', '3 ＋ 4', '<p>3 ＋ 4</p>']
  ].map(([id, problemText, body, problemDescription]) => ({
    _id: `stub-question-${id}`,
    slug: `arithmetic-quiz/question-${id}`,
    title: '問題文の表示テスト',
    category: { title: '計算クイズ', slug: 'math-quiz' },
    problemText, body, problemDescription,
    publishedAt: '2024-01-01T00:00:00Z'
  })),
  {
    _id: 'stub-quiz-a',
    slug: 'sample-quiz-a',
    title: 'サンプルクイズA',
    category: { title: 'サンプルカテゴリ', slug: 'sample-category' },
    mainImage: null,
    problemImage: previewImage,
    problemDescription: '図形の位置関係から隠れた規則を見つけてください。',
    hints: [
      { _type: 'block', children: [{ _type: 'span', text: 'ヒント1: 左右の並びに注目しましょう。' }] },
      { _type: 'block', children: [{ _type: 'span', text: 'ヒント2: 数字と図形の対応関係を確認してください。' }] }
    ],
    answerImage: previewImage,
    answerExplanation: [
      { _type: 'block', children: [{ _type: 'span', text: '図形の位置を数字に置き換えると答えが導けます。' }] }
    ],
    closingMessage: [
      { _type: 'block', children: [{ _type: 'span', text: '明日も新しい問題を公開予定です。ぜひ挑戦してください！' }] }
    ],
    publishedAt: '2024-01-01T00:00:00Z',
    _createdAt: '2024-01-01T00:00:00Z',
    _updatedAt: '2024-01-02T00:00:00Z'
  },
  {
    _id: 'stub-quiz-b',
    slug: 'sample-quiz-b',
    title: 'サンプルクイズB',
    category: { title: 'マッチ棒クイズ', slug: 'matchstick' },
    mainImage: null,
    problemImage: null,
    problemText: '2 < 3 & 4 > 1',
    problemDescription: 'マッチ棒を一本だけ動かして正しい式にしてください。',
    hints: [
      { _type: 'block', children: [{ _type: 'span', text: 'ヒント1: 記号を変化させると解決できるかも。' }] }
    ],
    answerImage: null,
    answerExplanation: [
      { _type: 'block', children: [{ _type: 'span', text: 'マッチ棒を+から-に変えて正しい式を作ります。' }] }
    ],
    closingMessage: [
      { _type: 'block', children: [{ _type: 'span', text: '他のマッチ棒クイズにも挑戦してみましょう！' }] }
    ],
    publishedAt: '2024-01-05T00:00:00Z',
    _createdAt: '2024-01-05T00:00:00Z',
    _updatedAt: '2024-01-06T00:00:00Z'
  },
  {
    _id: 'stub-quiz-focus',
    slug: 'sample-quiz-focus',
    title: 'サンプルクイズ 着眼点',
    category: { title: 'マッチ棒クイズ', slug: 'matchstick' },
    mainImage: null,
    problemImage: previewImage,
    problemDescription: 'マッチ棒を一本だけ動かして正しい式にしてください。',
    hints: [
      { _type: 'block', children: [{ _type: 'span', text: 'ヒント1: 左端の数字の形をよく見てください。' }] }
    ],
    solvingFocusPoint: '左端の「6」の縦棒をどこへ動かすかに注目します。',
    commonMistake: '記号だけを動かして、数字の形が変わらないと思い込むことです。',
    answerImage: previewImage,
    answerExplanation: [
      { _type: 'block', children: [{ _type: 'span', text: '左端の数字を変えると正しい式になります。' }] }
    ],
    publishedAt: '2024-01-07T00:00:00Z',
    _createdAt: '2024-01-07T00:00:00Z',
    _updatedAt: '2024-01-08T00:00:00Z'
  },
  {
    _id: 'stub-quiz-focus-partial',
    slug: 'sample-quiz-focus-partial',
    title: 'サンプルクイズ 着眼点のみ',
    category: { title: 'マッチ棒クイズ', slug: 'matchstick' },
    mainImage: null,
    problemImage: previewImage,
    problemDescription: 'マッチ棒を一本だけ動かして正しい式にしてください。',
    hints: [
      { _type: 'block', children: [{ _type: 'span', text: 'ヒント1: 記号の変化に注目してください。' }] }
    ],
    solvingFocusPoint: '記号の縦棒に注目します。',
    commonMistake: '   ',
    answerImage: previewImage,
    answerExplanation: [
      { _type: 'block', children: [{ _type: 'span', text: '記号を変えると正しい式になります。' }] }
    ],
    publishedAt: '2024-01-08T00:00:00Z',
    _createdAt: '2024-01-08T00:00:00Z',
    _updatedAt: '2024-01-09T00:00:00Z'
  },
  {
    _id: 'stub-quiz-next',
    slug: 'sample-quiz-next',
    title: 'サンプルクイズ 次の問題',
    category: { title: 'サンプルカテゴリ', slug: 'sample-category' },
    problemImage: previewImage,
    mainImage: null,
    answerImage: previewImage,
    problemDescription: '図形の並びから次に来る図形を考えてください。',
    answerExplanation: '同じ並びが繰り返されるので、次に来るのは最初の図形です。',
    publishedAt: '2024-01-02T00:00:00Z',
  },
  {
    _id: 'stub-quiz-c',
    slug: 'spot-the-difference-sample',
    title: 'サンプル間違い探し',
    category: { title: '間違い探し', slug: 'spot-the-difference' },
    mainImage: null,
    problemImage: null,
    problemDescription: '2枚のイラストから異なる部分を3つ見つけてください。',
    hints: [
      { _type: 'block', children: [{ _type: 'span', text: 'ヒント1: キャラクターの持ち物に注目。' }] },
      { _type: 'block', children: [{ _type: 'span', text: 'ヒント2: 背景の小物も確認しましょう。' }] }
    ],
    answerImage: null,
    answerExplanation: [
      {
        _type: 'block',
        children: [{ _type: 'span', text: '帽子の模様、テーブル上のカップ、壁の絵が異なっています。' }]
      }
    ],
    closingMessage: [
      {
        _type: 'block',
        children: [{ _type: 'span', text: '他の間違い探しにも挑戦して観察力を鍛えましょう！' }]
      }
    ],
    publishedAt: '2024-01-10T00:00:00Z',
    _createdAt: '2024-01-10T00:00:00Z',
    _updatedAt: '2024-01-11T00:00:00Z'
  },
  {
    _id: 'stub-quiz-d',
    slug: 'crossword-sample',
    title: 'サンプルクロスワード',
    category: { title: 'クロスワード', slug: 'crossword' },
    mainImage: null,
    problemImage: null,
    problemDescription:
      'タテとヨコのカギをヒントにマスを埋めて、中央の赤いマスに入る文字を完成させましょう。',
    hints: [
      {
        _type: 'block',
        children: [
          {
            _type: 'span',
            text: 'タテのカギ3番は「朝に飲む温かい飲み物」です。'
          }
        ]
      }
    ],
    answerImage: null,
    answerExplanation: [
      {
        _type: 'block',
        children: [
          {
            _type: 'span',
            text: '全てのマスを埋めると中央の赤いマスには「脳」という文字が入ります。'
          }
        ]
      }
    ],
    closingMessage: [
      {
        _type: 'block',
        children: [
          {
            _type: 'span',
            text: '次回のクロスワードもお楽しみに！'
          }
        ]
      }
    ],
    publishedAt: '2024-01-15T00:00:00Z',
    _createdAt: '2024-01-15T00:00:00Z',
    _updatedAt: '2024-01-16T00:00:00Z'
  },
  {
    _id: 'stub-quiz-e',
    slug: 'kanji-mistake-sample',
    title: 'サンプル漢字間違え探し',
    category: { title: '漢字間違え探し', slug: 'kanji-mistake' },
    mainImage: null,
    problemImage: null,
    problemDescription:
      '表示された9つの漢字の中に、1つだけ誤った漢字が紛れています。どれか探してください。',
    hints: [
      {
        _type: 'block',
        children: [
          {
            _type: 'span',
            text: '左下の漢字に注目すると間違いが見えてきます。'
          }
        ]
      }
    ],
    answerImage: null,
    answerExplanation: [
      {
        _type: 'block',
        children: [
          {
            _type: 'span',
            text: '「曜」という漢字の「日」が「田」になっているものが間違いです。'
          }
        ]
      }
    ],
    closingMessage: [
      {
        _type: 'block',
        children: [
          {
            _type: 'span',
            text: '他の漢字間違え探しにも挑戦してみましょう！'
          }
        ]
      }
    ],
    publishedAt: '2024-01-20T00:00:00Z',
    _createdAt: '2024-01-20T00:00:00Z',
    _updatedAt: '2024-01-21T00:00:00Z'
  },
  ...[
    ['order', '足し算と掛け算が混在、どれを先に計算する？'],
    ['brackets', 'かっこのある式を計算しよう'],
    ['priority', '計算の順番はわかる？'],
    ['parentheses', '括弧を含む式の答えは？'],
    ['addition', '暗算で足し算に挑戦']
  ].map(([id, title], index) => ({
    _id: `stub-arithmetic-${id}`,
    slug: `arithmetic-quiz/stub-${id}`,
    title,
    category: { title: '計算クイズ', slug: 'math-quiz' },
    quizType: 'arithmetic',
    problemText:
      id === 'order'
        ? '120 ÷ (9 − 3) × (7 − 2) − 8'
        : id === 'brackets'
          ? '18　1　□\n3　10　17\n□　19　2'
          : undefined,
    problemDescription: '式の答えを求めてください。',
    answerImage: id === 'order' ? { asset: { url: '/stub-calculation-solution.svg' } } : null,
    answerExplanation: '計算の順番に注意して式を解きます。',
    publishedAt: `2024-02-0${index + 1}T00:00:00Z`
  }))
];

export const isQuizStubEnabled = () => {
  const flag = (process.env.ENABLE_QUIZ_STUB || '').toLowerCase();
  return flag === '1' || flag === 'true';
};

export const getQuizStubCatalog = () =>
  STUB_QUIZZES.map((doc) => ({
    _id: doc._id,
    slug: doc.slug,
    // 本番のQUIZ_PREVIEW_PROJECTIONと同様にcategoryを含める
    // （内部リンクの canonical URL 生成に必要）
    category: doc.category ? clone(doc.category) : null,
    publishedAt: doc.publishedAt,
    _createdAt: doc._createdAt,
    _updatedAt: doc._updatedAt
  }));

export const getQuizStubDocument = (slug) => {
  const doc = STUB_QUIZZES.find((entry) => entry.slug === slug);
  return doc ? clone(doc) : null;
};

export const getQuizStubCategories = () => {
  const map = new Map();
  for (const doc of STUB_QUIZZES) {
    const category = doc?.category;
    if (!category || typeof category.slug !== 'string' || typeof category.title !== 'string') {
      continue;
    }
    const slug = sanitizeText(category.slug);
    const title = sanitizeText(category.title);
    if (!slug || !title || map.has(slug)) continue;
    map.set(slug, { slug, title });
  }

  return Array.from(map.values()).sort((a, b) => a.title.localeCompare(b.title, 'ja'));
};

export const getQuizStubCategory = (slug) => {
  const normalizedSlug = sanitizeText(slug);
  if (!normalizedSlug) return null;

  for (const doc of STUB_QUIZZES) {
    const categorySlug = sanitizeText(doc?.category?.slug);
    if (!categorySlug || categorySlug !== normalizedSlug) continue;
    const title = sanitizeText(doc.category.title) || fallbackTitleFromSlug(normalizedSlug) || normalizedSlug;
    return { slug: categorySlug, title };
  }

  return null;
};

export const getQuizStubQuizzesByCategory = (slug) => {
  const normalizedSlug = sanitizeText(slug);
  if (!normalizedSlug) return [];

  return STUB_QUIZZES.filter((doc) => sanitizeText(doc?.category?.slug) === normalizedSlug).map((doc) =>
    clone({
      ...doc,
      category: doc?.category
        ? {
            slug: sanitizeText(doc.category.slug) || normalizedSlug,
            title:
              sanitizeText(doc.category.title) || fallbackTitleFromSlug(normalizedSlug) || normalizedSlug
          }
        : null
    })
  );
};

export const resolveQuizStubSlug = (slugCandidates, lowerSlugCandidates) => {
  const slugCandidateSet = new Set(slugCandidates);
  const lowerCandidateSet = new Set(lowerSlugCandidates);

  for (const doc of STUB_QUIZZES) {
    if (slugCandidateSet.has(doc.slug) || slugCandidateSet.has(doc._id)) {
      return doc.slug;
    }

    const { candidates, lowerCandidates } = createSlugQueryPayload(doc.slug);
    if (
      candidates.some((value) => slugCandidateSet.has(value)) ||
      lowerCandidates.some((value) => lowerCandidateSet.has(value))
    ) {
      return doc.slug;
    }
  }

  return null;
};
