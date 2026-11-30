// tests/trill-feed.test.mjs
//
// TRILL 向けフィード（/feed/trill）の配信遅延のテスト。
// - 公開から48時間未満の記事は出さない（ちょうど48時間前は出す）
// - 公開日時が読めない記事は出さない
// - 新しい記事を除いても古い記事が残る（空にならない）。遅延で絞ったあとに30件
// - XML の形（guid / UTM付き link / content:encoded / trill:image / trill:relatedItem）は従来どおり
// - Cache-Control は変えていない
// - GROQ に遅延秒数が入っている
// 本番の Sanity・トークンは使わない（SanityClient.prototype.fetch をモック）。
//
//   node --import ./tests/helpers/register-kit-alias.mjs --test tests/trill-feed.test.mjs

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { SanityClient } from '@sanity/client';
import { GET } from '../src/routes/feed/trill/+server.ts';
import { RSS_TRILL_QUERY } from '../src/lib/queries/rssTrill.groq.js';
import {
  TRILL_FEED_DELAY_HOURS,
  TRILL_FEED_DELAY_SECONDS,
  TRILL_FEED_LIMIT,
  isTrillDeliverable,
  selectTrillDocs
} from '../src/lib/rss/trillFeed.js';

const NOW = new Date('2026-11-30T05:32:00Z'); // 2026-11-30 14:32 JST
const HOUR = 3600_000;
const hoursAgo = (h) => new Date(NOW.getTime() - h * HOUR).toISOString();

const image = (name, width = 1280, height = 720) => ({
  alt: name,
  asset: {
    _id: `image-${name}-${width}x${height}-png`,
    url: `https://cdn.sanity.io/images/quljge22/production/${name}-${width}x${height}.png`,
    mimeType: 'image/png',
    extension: 'png',
    metadata: { dimensions: { width, height } }
  }
});

const block = (text) => [
  { _type: 'block', _key: 'k', style: 'normal', markDefs: [], children: [{ _type: 'span', _key: 's', text, marks: [] }] }
];

const makeDoc = (slug, publishedAt) => ({
  _id: `quiz-${slug}`,
  _createdAt: publishedAt,
  _updatedAt: publishedAt,
  publishedAt,
  title: `【計算】${slug}`,
  slug,
  problemDescription: block(`問題文${slug}`),
  hints: block(`ヒント${slug}`),
  answerExplanation: block(`答え${slug}`),
  closingMessage: block('また明日も挑戦してください。'),
  mainImage: image(`main-${slug}`),
  problemImage: image(`problem-${slug}`),
  answerImage: image(`answer-${slug}`),
  related: [
    { title: '関連1', slug: 'rel-1' },
    { title: '関連2', slug: 'rel-2' }
  ]
});

const runFeed = async (t, docs) => {
  t.mock.timers.enable({ apis: ['Date'], now: NOW });
  t.mock.method(SanityClient.prototype, 'fetch', async () => docs);
  const response = await GET({ setHeaders: () => {} });
  const xml = await response.text();
  const items = xml.match(/<item>[\s\S]*?<\/item>/g) ?? [];
  const slugs = items.map((it) => it.match(/<guid isPermaLink="true">https:\/\/noutorebiyori\.com\/quiz\/([^<]+)<\/guid>/)[1]);
  return { response, xml, items, slugs };
};

test('遅延時間は48時間（定数）', () => {
  assert.equal(TRILL_FEED_DELAY_HOURS, 48);
  assert.equal(TRILL_FEED_DELAY_SECONDS, 172800);
  assert.equal(TRILL_FEED_LIMIT, 30);
});

test('判定: 48時間未満は出さない・ちょうど48時間前と古い記事は出す・日時不明は出さない', () => {
  assert.equal(isTrillDeliverable(makeDoc('a', hoursAgo(0)), NOW), false);
  assert.equal(isTrillDeliverable(makeDoc('a', hoursAgo(47.99)), NOW), false);
  assert.equal(isTrillDeliverable(makeDoc('a', new Date(NOW.getTime() - 48 * HOUR + 1).toISOString()), NOW), false);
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

test('ルート: 48時間未満の記事は item に出ず、境界と古い記事は出る', async (t) => {
  const docs = [
    makeDoc('new-1h', hoursAgo(1)),
    makeDoc('new-47h', hoursAgo(47)),
    makeDoc('edge-48h', hoursAgo(48)),
    makeDoc('old-72h', hoursAgo(72)),
    { ...makeDoc('broken-date', hoursAgo(80)), publishedAt: 'bad', _createdAt: 'bad' }
  ];
  const { response, slugs } = await runFeed(t, docs);
  assert.equal(response.status, 200);
  assert.deepEqual(slugs, ['edge-48h', 'old-72h']);
});

test('ルート: 新しい記事を除いても古い記事が残り、遅延後に最大30件', async (t) => {
  // 1時間おきに100本（直近48時間分の48本は除外される）
  const docs = Array.from({ length: 100 }, (_, i) => makeDoc(`q${i}`, hoursAgo(i)));
  const { slugs } = await runFeed(t, docs);
  assert.equal(slugs.length, 30);
  assert.equal(slugs[0], 'q48');
  assert.equal(slugs[29], 'q77');

  // 先に30件取ってから落とすと空になるケース：直近30本が全部48時間以内でも、古い記事があれば出る
  assert.equal(selectTrillDocs(docs, NOW).length, 30);
  assert.ok(selectTrillDocs(docs.slice(0, 30), NOW).length === 0, '前提: 先頭30件はすべて遅延中');
});

test('ルート: XML の形は従来どおり（guid は UTM なし、link は utm_source=trill、全文、trill:image、関連）', async (t) => {
  const { xml, items } = await runFeed(t, [makeDoc('fresh', hoursAgo(2)), makeDoc('old', hoursAgo(50))]);
  assert.match(xml, /^<\?xml version="1.0" encoding="UTF-8"\?>\n<rss version="2.0"/);
  assert.match(xml, /xmlns:trill="https:\/\/trilltrill\.jp\/rss-module\/"/);
  assert.equal(items.length, 1);
  const item = items[0];
  assert.match(item, /<guid isPermaLink="true">https:\/\/noutorebiyori\.com\/quiz\/old<\/guid>/);
  assert.doesNotMatch(item.match(/<guid[\s\S]*?<\/guid>/)[0], /utm_/);
  assert.match(item, /<link>https:\/\/noutorebiyori\.com\/quiz\/old\?utm_source=trill[^<]*<\/link>/);
  const content = item.match(/<content:encoded>([\s\S]*?)<\/content:encoded>/)[1];
  assert.match(content, /<h2>問題<\/h2>/);
  assert.match(content, /問題文old/);
  assert.match(content, /<h2>ヒント<\/h2>/);
  assert.match(content, /ヒントold/);
  assert.match(content, /<h2>解答<\/h2>/);
  assert.match(content, /答えold/);
  assert.match(item, /<pubDate>[^<]+<\/pubDate>/);
  assert.match(item, /<trill:image url="https:\/\/cdn\.sanity\.io\/images\/quljge22\/production\/main-old-1280x720\.png[^"]*">/);
  assert.match(item, /<trill:copyright url="https:\/\/noutorebiyori\.com">脳トレ日和<\/trill:copyright>/);
  assert.equal((item.match(/<trill:relatedItem>/g) ?? []).length, 2);
  assert.match(item, /<trill:link>https:\/\/noutorebiyori\.com\/quiz\/rel-1\?utm_source=trill/);
});

test('ルート: Cache-Control は従来どおり（正常時 public, max-age=300, s-maxage=3600 / 失敗時 no-store）', async (t) => {
  const { response } = await runFeed(t, [makeDoc('old', hoursAgo(50))]);
  assert.equal(response.headers.get('cache-control'), 'public, max-age=300, s-maxage=3600');
  assert.equal(response.headers.get('content-type'), 'application/xml; charset=utf-8');

  t.mock.method(SanityClient.prototype, 'fetch', async () => {
    throw new Error('simulated sanity failure');
  });
  const original = console.error;
  console.error = () => {};
  try {
    const failed = await GET({ setHeaders: () => {} });
    assert.equal(failed.status, 503);
    assert.equal(failed.headers.get('cache-control'), 'no-store');
    assert.doesNotMatch(await failed.text(), /<item>/);
  } finally {
    console.error = original;
  }

  const source = readFileSync(new URL('../src/routes/feed/trill/+server.ts', import.meta.url), 'utf8');
  assert.ok(source.includes("'Cache-Control': 'public, max-age=300, s-maxage=3600'"));
});

test('GROQ: 遅延秒数で先に絞ってから30件取る（関連記事には遅延を掛けない）', () => {
  const delayCondition = `dateTime(coalesce(publishedAt, _createdAt)) <= dateTime(now()) - ${TRILL_FEED_DELAY_SECONDS}`;
  assert.ok(RSS_TRILL_QUERY.includes('172800'));
  assert.ok(RSS_TRILL_QUERY.includes(delayCondition));
  // 遅延条件はトップレベルのフィルタ内（[0...30] より前）にある
  const sliceAt = RSS_TRILL_QUERY.indexOf('[0...30]');
  assert.ok(sliceAt > 0);
  assert.ok(RSS_TRILL_QUERY.indexOf(delayCondition) < sliceAt);
  // 遅延条件は1回だけ（関連記事のサブクエリには入れない）
  assert.equal(RSS_TRILL_QUERY.split(delayCondition).length - 1, 1);
});
