// tests/trill-feed.test.mjs
//
// TRILL 向けフィード（/feed/trill）の配信遅延とカテゴリ枠のテスト。
// - 公開から48時間未満の記事は出さない（ちょうど48時間前は出す）
// - 日付だけ（YYYY-MM-DD）の publishedAt でも48時間を正しく判定する
// - 公開日時が読めない記事は出さない
// - カテゴリ枠: 数式6・虫食い算6・アナグラム6・数字4・四字熟語3・穴埋め熟語2・マッチ棒3
// - 対象外カテゴリ（難読漢字・計算・クロスワード・図形・漢字間違い探し）は出さない
// - 不足枠は主力4カテゴリの次に新しい記事で補う
// - XML の形（guid / UTM付き link / content:encoded / trill:image / trill:relatedItem）は従来どおり
// - 候補クエリは本文・関連サブクエリを持たず、選ばれた記事だけ本文を取る
// - Cache-Control はグノシーと同じ stale-while-revalidate / stale-if-error 付き
// 本番の Sanity・トークンは使わない（$lib/sanity.server.js のスタブ）。
//
//   node --import ./tests/helpers/register-kit-alias.mjs --test tests/trill-feed.test.mjs

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { GET } from '../src/routes/feed/trill/+server.ts';
import {
  RSS_TRILL_CANDIDATES_QUERY,
  RSS_TRILL_ITEMS_QUERY,
  TRILL_DELAY_FILTER,
} from '../src/lib/queries/rssTrill.groq.js';
import {
  TRILL_CACHE_CONTROL,
  TRILL_CATEGORY_SLOTS,
  TRILL_FEED_CANDIDATE_LIMIT,
  TRILL_FEED_DELAY_HOURS,
  TRILL_FEED_DELAY_SECONDS,
  TRILL_FEED_LIMIT,
  TRILL_RELATED_FETCH,
  TRILL_RELATED_LIMIT,
  allocateTrillSlots,
  attachTrillRelated,
  isTrillDeliverable,
  selectTrillDocs,
  trillCategorySlug,
} from '../src/lib/rss/trillFeed.js';
import {
  setTrillFixtureDocs,
  setTrillFixtureError,
  trillFetchLog,
} from './helpers/stubs/sanity-server.mjs';

const NOW = new Date('2026-11-30T05:32:00Z'); // 2026-11-30 14:32 JST
const HOUR = 3600_000;
const hoursAgo = (h) => new Date(NOW.getTime() - h * HOUR).toISOString();

const image = (name, width = 1280, height = 720) => ({
  alt: name,
  asset: {
    _id: 'image-' + name + '-' + width + 'x' + height + '-png',
    url:
      'https://cdn.sanity.io/images/quljge22/production/' +
      name +
      '-' +
      width +
      'x' +
      height +
      '.png',
    mimeType: 'image/png',
    extension: 'png',
    metadata: { dimensions: { width, height } },
  },
});

const block = (text) => [
  {
    _type: 'block',
    _key: 'k',
    style: 'normal',
    markDefs: [],
    children: [{ _type: 'span', _key: 's', text, marks: [] }],
  },
];

// 既定のカテゴリはマッチ棒（日時つき）。slug にカテゴリを含めないので、カテゴリは category.slug から判定される。
const makeDoc = (slug, publishedAt, category = 'matchstick-quiz') => ({
  _id: 'quiz-' + slug,
  _createdAt: publishedAt,
  _updatedAt: publishedAt,
  publishedAt,
  title: '【計算】' + slug,
  slug,
  category: { _id: 'cat-' + category, title: category, name: null, slug: category },
  problemDescription: block('問題文' + slug),
  hints: block('ヒント' + slug),
  answerExplanation: block('答え' + slug),
  closingMessage: block('また明日も挑戦してください。'),
  mainImage: image('main-' + slug),
  problemImage: image('problem-' + slug),
  answerImage: image('answer-' + slug),
  related: [
    { title: '関連1', slug: 'rel-1' },
    { title: '関連2', slug: 'rel-2' },
  ],
});

const runFeed = async (t, docs) => {
  t.mock.timers.enable({ apis: ['Date'], now: NOW });
  setTrillFixtureDocs(docs);
  const response = await GET({
    setHeaders: () => {},
    url: new URL('https://noutorebiyori.com/feed/trill'),
  });
  const xml = await response.text();
  const items = xml.match(/<item>[\s\S]*?<\/item>/g) ?? [];
  const slugs = items.map(
    (it) =>
      it.match(/<guid isPermaLink="true">https:\/\/noutorebiyori\.com\/quiz\/([^<]+)<\/guid>/)[1]
  );
  return { response, xml, items, slugs };
};

const countBy = (docs) => {
  const c = {};
  for (const d of docs) {
    const k = trillCategorySlug(d);
    c[k] = (c[k] ?? 0) + 1;
  }
  return c;
};

// 各カテゴリに十分な本数がある候補（1時間ずつ古くする）
const manyDocs = (counts, startHours = 50) => {
  const docs = [];
  let i = 0;
  for (const [cat, n] of Object.entries(counts)) {
    for (let k = 0; k < n; k++) {
      docs.push(makeDoc(cat + '-' + k, hoursAgo(startHours + i * 0.5), cat));
      i++;
    }
  }
  return docs;
};

test('遅延時間は48時間（定数）', () => {
  assert.equal(TRILL_FEED_DELAY_HOURS, 48);
  assert.equal(TRILL_FEED_DELAY_SECONDS, 172800);
  assert.equal(TRILL_FEED_LIMIT, 30);
});

test('判定: 48時間未満は出さない・ちょうど48時間前と古い記事は出す・日時不明は出さない', () => {
  assert.equal(isTrillDeliverable(makeDoc('a', hoursAgo(0)), NOW), false);
  assert.equal(isTrillDeliverable(makeDoc('a', hoursAgo(47.99)), NOW), false);
  assert.equal(
    isTrillDeliverable(makeDoc('a', new Date(NOW.getTime() - 48 * HOUR + 1).toISOString()), NOW),
    false
  );
  assert.equal(isTrillDeliverable(makeDoc('a', hoursAgo(48)), NOW), true);
  assert.equal(isTrillDeliverable(makeDoc('a', hoursAgo(100)), NOW), true);
  // 未来（予約公開）も出さない
  assert.equal(isTrillDeliverable(makeDoc('a', hoursAgo(-5)), NOW), false);
  // publishedAt が無ければ _createdAt を使う
  assert.equal(isTrillDeliverable({ _createdAt: hoursAgo(72) }, NOW), true);
  assert.equal(isTrillDeliverable({ publishedAt: '', _createdAt: hoursAgo(1) }, NOW), false);
  // 読めない日時
  assert.equal(isTrillDeliverable({ publishedAt: 'not-a-date' }, NOW), false);
  assert.equal(isTrillDeliverable({}, NOW), false);
  assert.equal(isTrillDeliverable(null, NOW), false);
});

test('判定: 日付だけ（YYYY-MM-DD）の publishedAt も 00:00:00Z として48時間を判定する', () => {
  // NOW = 2026-11-30T05:32Z。48時間前 = 2026-11-28T05:32Z。
  assert.equal(isTrillDeliverable(makeDoc('d1', '2026-11-28', 'anagram-quiz'), NOW), true); // 11-28 00:00Z ≦ 境界
  assert.equal(isTrillDeliverable(makeDoc('d2', '2026-11-27', 'anagram-quiz'), NOW), true);
  assert.equal(isTrillDeliverable(makeDoc('d3', '2026-11-29', 'anagram-quiz'), NOW), false); // 11-29 00:00Z は約29.5時間前
  assert.equal(isTrillDeliverable(makeDoc('d4', '2026-11-30', 'anagram-quiz'), NOW), false);
  // 境界ちょうど: 2026-11-28T00:00Z の48時間後 = 2026-11-30T00:00Z
  assert.equal(
    isTrillDeliverable(
      makeDoc('d5', '2026-11-28', 'anagram-quiz'),
      new Date('2026-11-30T00:00:00Z')
    ),
    true
  );
  assert.equal(
    isTrillDeliverable(
      makeDoc('d6', '2026-11-28', 'anagram-quiz'),
      new Date('2026-11-29T23:59:59Z')
    ),
    false
  );
  // 日時つきとの比較: 同じ時刻を表す2つの表記は同じ結果
  assert.equal(
    isTrillDeliverable(makeDoc('d7', '2026-11-28', 'anagram-quiz'), NOW),
    isTrillDeliverable(makeDoc('d8', '2026-11-28T00:00:00Z', 'anagram-quiz'), NOW)
  );
});

test('ルート: 48時間未満の記事は item に出ず、境界と古い記事は出る', async (t) => {
  const docs = [
    makeDoc('new-1h', hoursAgo(1)),
    makeDoc('new-47h', hoursAgo(47)),
    makeDoc('edge-48h', hoursAgo(48)),
    makeDoc('old-72h', hoursAgo(72)),
    { ...makeDoc('broken-date', hoursAgo(80)), publishedAt: 'bad', _createdAt: 'bad' },
  ];
  const { response, slugs } = await runFeed(t, docs);
  assert.equal(response.status, 200);
  assert.deepEqual(slugs, ['edge-48h', 'old-72h']);
});

test('ルート: 日付だけの記事も、48時間たっていれば item に出る', async (t) => {
  const docs = [
    makeDoc('ana-old', '2026-11-27', 'anagram-quiz'),
    makeDoc('ana-new', '2026-11-29', 'anagram-quiz'),
    makeDoc('formula-old', '2026-11-26', 'formula-puzzle'),
  ];
  const { slugs } = await runFeed(t, docs);
  assert.deepEqual(slugs.sort(), ['ana-old', 'formula-old']);
});

test('ルート: 新しい記事を除いても古い記事が残り、遅延後に最大30件', async (t) => {
  // 1時間おきに100本（直近48時間分の48本は除外される）。カテゴリ枠の補充でマッチ棒だけでも30件まで埋まる。
  const docs = Array.from({ length: 100 }, (_, i) => makeDoc('q' + i, hoursAgo(i)));
  const { slugs } = await runFeed(t, docs);
  assert.equal(slugs.length, 30);
  assert.equal(slugs[0], 'q48');
  assert.equal(slugs[29], 'q77');

  // 先に30件取ってから落とすと空になるケース：直近30本が全部48時間以内でも、古い記事があれば出る
  assert.equal(selectTrillDocs(docs, NOW).length, 30);
  assert.ok(selectTrillDocs(docs.slice(0, 30), NOW).length === 0, '前提: 先頭30件はすべて遅延中');
});

test('カテゴリ枠: 定数は承認された配分（合計30）', () => {
  assert.deepEqual(
    TRILL_CATEGORY_SLOTS.map((c) => [c.slug, c.slots]),
    [
      ['formula-puzzle', 6],
      ['mushikui-quiz', 6],
      ['anagram-quiz', 6],
      ['number-quiz', 4],
      ['yoji-quiz', 3],
      ['jukugo-anaume-quiz', 2],
      ['matchstick-quiz', 3],
    ]
  );
  assert.equal(
    TRILL_CATEGORY_SLOTS.reduce((a, c) => a + c.slots, 0),
    30
  );
});

test('カテゴリ枠: 全カテゴリに十分な記事があれば 6/6/6/4/3/2/3 になり、対象外カテゴリは0件', () => {
  const docs = manyDocs({
    'matchstick-quiz': 60,
    'formula-puzzle': 12,
    'mushikui-quiz': 12,
    'anagram-quiz': 12,
    'number-quiz': 12,
    'yoji-quiz': 12,
    'jukugo-anaume-quiz': 6,
    'difficult-kanji': 12,
    'math-quiz': 12,
    'crossword-quiz': 12,
    'geometry-quiz': 7,
    'kanji-spot-quiz': 5,
  });
  const selected = allocateTrillSlots(docs, NOW);
  assert.equal(selected.length, 30);
  assert.deepEqual(countBy(selected), {
    'formula-puzzle': 6,
    'mushikui-quiz': 6,
    'anagram-quiz': 6,
    'number-quiz': 4,
    'yoji-quiz': 3,
    'jukugo-anaume-quiz': 2,
    'matchstick-quiz': 3,
  });
  // 各カテゴリでは新しい記事から選ぶ
  const formula = selected
    .filter((d) => trillCategorySlug(d) === 'formula-puzzle')
    .map((d) => d.slug);
  assert.deepEqual(formula, [
    'formula-puzzle-0',
    'formula-puzzle-1',
    'formula-puzzle-2',
    'formula-puzzle-3',
    'formula-puzzle-4',
    'formula-puzzle-5',
  ]);
  // 出力は公開日の新しい順
  for (let i = 1; i < selected.length; i++) {
    assert.ok(new Date(selected[i - 1].publishedAt) >= new Date(selected[i].publishedAt));
  }
});

test('カテゴリ枠: 48時間未満の記事は枠に入らない', () => {
  const docs = [
    ...manyDocs({ 'formula-puzzle': 6, 'anagram-quiz': 6 }, 50),
    makeDoc('formula-fresh', hoursAgo(3), 'formula-puzzle'),
    makeDoc('ana-fresh', '2026-11-29', 'anagram-quiz'),
  ];
  const slugs = allocateTrillSlots(docs, NOW).map((d) => d.slug);
  assert.ok(!slugs.includes('formula-fresh'));
  assert.ok(!slugs.includes('ana-fresh'));
  assert.equal(slugs.length, 12);
});

test('カテゴリ枠: 不足枠は主力4カテゴリの次に新しい記事で補う', () => {
  // 穴埋め熟語0本（2枠不足）、四字熟語1本（2枠不足）→ 4枠を主力4カテゴリで補う
  const docs = manyDocs({
    'formula-puzzle': 12,
    'mushikui-quiz': 12,
    'anagram-quiz': 12,
    'number-quiz': 12,
    'yoji-quiz': 1,
    'matchstick-quiz': 20,
    'difficult-kanji': 20,
  });
  const selected = allocateTrillSlots(docs, NOW);
  assert.equal(selected.length, 30);
  const c = countBy(selected);
  assert.equal(c['jukugo-anaume-quiz'] ?? 0, 0);
  assert.equal(c['yoji-quiz'], 1);
  assert.equal(c['matchstick-quiz'], 3, 'マッチ棒は補充に使わない（主力4カテゴリで足りるため）');
  assert.equal(c['difficult-kanji'] ?? 0, 0);
  const primary = ['formula-puzzle', 'mushikui-quiz', 'anagram-quiz', 'number-quiz'];
  assert.equal(
    primary.reduce((a, k) => a + c[k], 0),
    6 + 6 + 6 + 4 + 4
  );
});

test('カテゴリ枠: 主力4カテゴリでも足りなければ残りの対象カテゴリで補い、対象外では補わない', () => {
  const docs = manyDocs({
    'formula-puzzle': 2,
    'anagram-quiz': 1,
    'yoji-quiz': 3,
    'matchstick-quiz': 40,
    'math-quiz': 40,
  });
  const selected = allocateTrillSlots(docs, NOW);
  const c = countBy(selected);
  assert.equal(c['math-quiz'] ?? 0, 0);
  assert.equal(c['formula-puzzle'], 2);
  assert.equal(c['anagram-quiz'], 1);
  assert.equal(c['yoji-quiz'], 3);
  assert.equal(selected.length, 30);
  assert.equal(c['matchstick-quiz'], 24);
});

test('カテゴリ枠: 同じスラッグの重複は1件にする', () => {
  const a = makeDoc('dup', hoursAgo(60), 'formula-puzzle');
  const selected = allocateTrillSlots([a, { ...a, _id: 'other' }], NOW);
  assert.equal(selected.length, 1);
});

test('ルート: XML の形は従来どおり（guid は UTM なし、link は utm_source=trill、全文、trill:image、関連）', async (t) => {
  const { xml, items } = await runFeed(t, [
    makeDoc('fresh', hoursAgo(2)),
    makeDoc('old', hoursAgo(50)),
  ]);
  assert.match(xml, /^<\?xml version="1.0" encoding="UTF-8"\?>\n<rss version="2.0"/);
  assert.match(xml, /xmlns:trill="https:\/\/trilltrill\.jp\/rss-module\/"/);
  assert.equal(items.length, 1);
  const item = items[0];
  assert.match(item, /<guid isPermaLink="true">https:\/\/noutorebiyori\.com\/quiz\/old<\/guid>/);
  assert.doesNotMatch(item.match(/<guid[\s\S]*?<\/guid>/)[0], /utm_/);
  assert.match(
    item,
    /<link>https:\/\/noutorebiyori\.com\/quiz\/old\?utm_source=trill[^<]*<\/link>/
  );
  const content = item.match(/<content:encoded>([\s\S]*?)<\/content:encoded>/)[1];
  assert.match(content, /<h2>問題<\/h2>/);
  assert.match(content, /問題文old/);
  assert.match(content, /<h2>ヒント<\/h2>/);
  assert.match(content, /ヒントold/);
  assert.match(content, /<h2>解答<\/h2>/);
  assert.match(content, /答えold/);
  assert.match(item, /<pubDate>[^<]+<\/pubDate>/);
  assert.match(
    item,
    /<trill:image url="https:\/\/cdn\.sanity\.io\/images\/quljge22\/production\/main-old-1280x720\.png[^"]*">/
  );
  assert.match(
    item,
    /<trill:copyright url="https:\/\/noutorebiyori\.com">脳トレ日和<\/trill:copyright>/
  );
  assert.equal((item.match(/<trill:relatedItem>/g) ?? []).length, 2);
  assert.match(item, /<trill:link>https:\/\/noutorebiyori\.com\/quiz\/rel-1\?utm_source=trill/);
});

test('ルート: Cache-Control はグノシーと同じ stale-while-revalidate / stale-if-error 付き', async (t) => {
  const { response } = await runFeed(t, [makeDoc('old', hoursAgo(50))]);
  assert.equal(response.headers.get('cache-control'), TRILL_CACHE_CONTROL);
  assert.equal(
    TRILL_CACHE_CONTROL,
    'public, max-age=60, s-maxage=900, stale-while-revalidate=86400, stale-if-error=86400'
  );
  assert.equal(response.headers.get('content-type'), 'application/xml; charset=utf-8');
  assert.deepEqual(
    trillFetchLog.map((entry) => entry.query),
    ['candidates', 'items']
  );
  assert.ok(trillFetchLog[1].params.ids.length <= TRILL_FEED_LIMIT);

  const original = console.error;
  console.error = () => {};
  try {
    setTrillFixtureError(new Error('simulated sanity failure'));
    const failed = await GET({
      setHeaders: () => {},
      url: new URL('https://noutorebiyori.com/feed/trill'),
    });
    assert.equal(failed.status, 503);
    assert.equal(failed.headers.get('cache-control'), 'no-store');
    const body = await failed.text();
    assert.doesNotMatch(body, /<rss[\s>]/);
    assert.doesNotMatch(body, /<item>/);
  } finally {
    console.error = original;
  }

  const source = readFileSync(
    new URL('../src/routes/feed/trill/+server.ts', import.meta.url),
    'utf8'
  );
  assert.ok(source.includes('TRILL_CACHE_CONTROL'));
  assert.ok(source.includes("from '$lib/sanity.server.js'"));
  assert.ok(!source.includes('useCdn: false'));
  assert.ok(source.includes('allocateTrillSlots(docs, nowDate)'));
  assert.ok(source.includes('attachTrillRelated'));
});

test('ルート: Sanity 失敗時はキャッシュ済みフィードがあればそれを返し、0件RSSは返さない', async (t) => {
  const staleXml =
    '<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0"><channel><item><title>cached</title></item></channel></rss>';
  const original = console.error;
  console.error = () => {};
  try {
    setTrillFixtureError(new Error('simulated sanity failure'));
    const failed = await GET({
      url: new URL('https://noutorebiyori.com/feed/trill'),
      platform: {
        caches: {
          default: {
            match: async () =>
              new Response(staleXml, {
                status: 200,
                headers: { 'content-type': 'application/xml; charset=utf-8' },
              }),
          },
        },
      },
    });
    assert.equal(failed.status, 200);
    assert.equal(failed.headers.get('x-trill-feed-stale'), '1');
    assert.equal(await failed.text(), staleXml);
  } finally {
    console.error = original;
  }
});

test('GROQ: 遅延秒数で先に絞ってから候補を取る（関連記事には遅延を掛けない）・日付だけにも対応', () => {
  assert.ok(RSS_TRILL_CANDIDATES_QUERY.includes('172800'));
  assert.ok(RSS_TRILL_CANDIDATES_QUERY.includes(TRILL_DELAY_FILTER));
  // 日付だけの publishedAt は "T00:00:00Z" を足してから dateTime() に渡す
  assert.ok(TRILL_DELAY_FILTER.includes('length(coalesce(publishedAt, _createdAt)) == 10'));
  assert.ok(TRILL_DELAY_FILTER.includes('+ "T00:00:00Z"'));
  const sliceAt = RSS_TRILL_CANDIDATES_QUERY.indexOf('[0...' + TRILL_FEED_CANDIDATE_LIMIT + ']');
  assert.ok(sliceAt > 0);
  assert.ok(TRILL_FEED_CANDIDATE_LIMIT > TRILL_FEED_LIMIT);
  assert.ok(RSS_TRILL_CANDIDATES_QUERY.indexOf(TRILL_DELAY_FILTER) < sliceAt);
  assert.equal(RSS_TRILL_CANDIDATES_QUERY.split(TRILL_DELAY_FILTER).length - 1, 1);
  // カテゴリ枠の判定用にカテゴリのスラッグを取る
  assert.ok(RSS_TRILL_CANDIDATES_QUERY.includes('"slug": slug.current }'));
});

test('GROQ: 候補は軽量投影、関連はカテゴリごと、本文は選ばれた ID だけ', () => {
  const candidateSlice = RSS_TRILL_CANDIDATES_QUERY.indexOf(
    '[0...' + TRILL_FEED_CANDIDATE_LIMIT + ']'
  );
  const relatedSlice = RSS_TRILL_CANDIDATES_QUERY.indexOf('"relatedByCategory"');
  const candidateProjection = RSS_TRILL_CANDIDATES_QUERY.slice(candidateSlice, relatedSlice);
  assert.doesNotMatch(candidateProjection, /problemDescription/);
  assert.doesNotMatch(candidateProjection, /answerExplanation/);
  assert.doesNotMatch(candidateProjection, /hints/);
  assert.doesNotMatch(candidateProjection, /mainImage/);
  assert.doesNotMatch(RSS_TRILL_CANDIDATES_QUERY, /"related":/);
  assert.match(RSS_TRILL_CANDIDATES_QUERY, /"relatedByCategory"/);
  assert.match(RSS_TRILL_CANDIDATES_QUERY, new RegExp(`\\[0\\.\\.\\.${TRILL_RELATED_FETCH}\\]`));
  // 候補記事ごとの関連サブクエリ（^.category._ref）は使わない
  assert.doesNotMatch(RSS_TRILL_CANDIDATES_QUERY, /\^\.category\._ref/);
  assert.equal(RSS_TRILL_CANDIDATES_QUERY.split('references(^._id)').length - 1, 1);

  assert.match(RSS_TRILL_ITEMS_QUERY, /_id in \$ids/);
  assert.match(RSS_TRILL_ITEMS_QUERY, /problemDescription/);
  assert.match(RSS_TRILL_ITEMS_QUERY, /answerImage/);
  assert.doesNotMatch(RSS_TRILL_ITEMS_QUERY, /relatedByCategory/);
  assert.equal(TRILL_RELATED_LIMIT, 3);
  assert.equal(TRILL_RELATED_FETCH, 4);
});

test('関連記事: カテゴリごとの新着から自分を除いて最大3件', () => {
  const docs = [
    makeDoc('a', hoursAgo(50), 'formula-puzzle'),
    makeDoc('b', hoursAgo(51), 'formula-puzzle'),
    makeDoc('c', hoursAgo(52), 'formula-puzzle'),
    makeDoc('d', hoursAgo(53), 'formula-puzzle'),
    makeDoc('e', hoursAgo(54), 'anagram-quiz'),
  ];
  const relatedByCategory = [
    {
      _id: 'cat-formula-puzzle',
      items: docs
        .filter((doc) => doc.category.slug === 'formula-puzzle')
        .map((doc) => ({ title: doc.title, slug: doc.slug })),
    },
  ];
  const attached = attachTrillRelated([docs[0], docs[4]], relatedByCategory);
  assert.deepEqual(
    attached[0].related.map((rel) => rel.slug),
    ['b', 'c', 'd']
  );
  assert.deepEqual(attached[1].related, []);
});
