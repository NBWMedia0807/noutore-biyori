// tests/merkystyle-feed-route.test.mjs
//
// /rss/merkystyle.xml の GET を Sanity の fetch をモックして実行するテスト。
// - 正常時: 200 + s-maxage / stale-while-revalidate 付きの Cache-Control
// - Sanity 失敗時: 503 + no-store（打ち切りはしない。#614 の失敗を繰り返さない）
// - item は最大30件、guid は UTM なし・link は UTM 付き、関連は同じカテゴリ3件（自分を除く）
// - ローカルでの XML 組み立て時間（Sanity 応答後の処理）を測って表示する
//
//   node --import ./tests/helpers/register-kit-alias.mjs --test tests/merkystyle-feed-route.test.mjs

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SanityClient } from '@sanity/client';
import { GET } from '../src/routes/rss/merkystyle.xml/+server.ts';
import { MERKYSTYLE_CACHE_CONTROL } from '../src/lib/rss/merkystyleFeed.js';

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

const CATEGORIES = ['cat-a', 'cat-b', 'cat-c'];

const makeDoc = (i) => {
  const at = new Date(Date.UTC(2026, 10, 30, 0, 0, 0) - i * 3600_000).toISOString();
  return {
    _id: `quiz-${i}`,
    _createdAt: at,
    _updatedAt: at,
    publishedAt: at,
    title: `【計算】問題${i}`,
    slug: `quiz-${i}`,
    categoryRef: CATEGORIES[i % CATEGORIES.length],
    body: block(`本文${i}。`.repeat(20)),
    problemDescription: block(`問題文${i}です。次の計算をしてください。`.repeat(5)),
    hints: block(`ヒント${i}。かけ算から先に計算します。`.repeat(5)),
    answerExplanation: block(`答えは${i}です。`.repeat(5)),
    closingMessage: block('また明日も挑戦してください。'),
    mainImage: image(`main${i}`),
    problemImage: image(`problem${i}`),
    answerImage: image(`answer${i}`)
  };
};

const makeResult = (count = 40) => {
  const items = Array.from({ length: count }, (_, i) => makeDoc(i));
  const relatedByCategory = CATEGORIES.map((id) => ({
    _id: id,
    items: items
      .filter((d) => d.categoryRef === id)
      .slice(0, 4)
      .map((d) => ({ title: d.title, slug: d.slug, mainImage: d.mainImage }))
  }));
  return { items, relatedByCategory };
};

test('正常時: 200 と s-maxage / stale-while-revalidate 付きの Cache-Control', async (t) => {
  t.mock.method(SanityClient.prototype, 'fetch', async () => makeResult());
  const response = await GET({});
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), MERKYSTYLE_CACHE_CONTROL);
  assert.match(response.headers.get('cache-control'), /s-maxage=900/);
  assert.match(response.headers.get('cache-control'), /stale-while-revalidate=\d+/);
  assert.equal(response.headers.get('content-type'), 'application/xml; charset=utf-8');
});

test('Sanity 失敗時: 503 + no-store（キャッシュさせない）', async (t) => {
  t.mock.method(SanityClient.prototype, 'fetch', async () => {
    throw new Error('simulated sanity failure');
  });
  const response = await GET({});
  assert.equal(response.status, 503);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  const xml = await response.text();
  assert.match(xml, /<channel>/);
  assert.doesNotMatch(xml, /<item>/);
});

test('XML の中身: 最大30件・guid/link・必須要素・関連3件（自分を除く）', async (t) => {
  t.mock.method(SanityClient.prototype, 'fetch', async () => makeResult(40));
  const xml = await (await GET({})).text();
  const items = xml.match(/<item>[\s\S]*?<\/item>/g) ?? [];
  assert.equal(items.length, 30);
  // 新しい順のまま
  assert.match(items[0], /<title>【計算】問題0<\/title>/);
  assert.match(items[29], /<title>【計算】問題29<\/title>/);

  const first = items[0];
  assert.match(first, /<guid isPermaLink="true">https:\/\/noutorebiyori\.com\/quiz\/quiz-0<\/guid>/);
  assert.match(first, /<link>https:\/\/noutorebiyori\.com\/quiz\/quiz-0\?utm_source=merkystyle/);
  for (const tag of ['<description>', '<content:encoded>', '<pubDate>', '<modifiedDate>', '<delete>0</delete>', '<enclosure ', '<media:thumbnail ']) {
    assert.ok(first.includes(tag), `${tag} がない`);
  }
  // 紹介文に答えを入れない
  assert.doesNotMatch(first.match(/<description>[\s\S]*?<\/description>/)[0], /答えは/);

  // quiz-0 は cat-a: 同じカテゴリの新着 quiz-0,3,6,9 から自分を除いた 3,6,9
  const relatedSlugs = [...first.matchAll(/<relatedlink [^>]*link="https:\/\/noutorebiyori\.com\/quiz\/([^?"]+)\?utm_source=merkystyle/g)].map((m) => m[1]);
  assert.deepEqual(relatedSlugs, ['quiz-3', 'quiz-6', 'quiz-9']);
  assert.equal((first.match(/<atom:link rel="related"/g) ?? []).length, 3);
  assert.match(first, /<h3>さらにもう一問！<\/h3>/);
});

test('ローカルの XML 組み立て時間（Sanity 応答後）を測る', async (t) => {
  const result = makeResult(40);
  t.mock.method(SanityClient.prototype, 'fetch', async () => result);
  const runs = [];
  let bytes = 0;
  for (let i = 0; i < 5; i++) {
    const started = performance.now();
    const res = await GET({});
    bytes = (await res.text()).length;
    runs.push(performance.now() - started);
  }
  const best = Math.min(...runs);
  console.log(`[measure] merkystyle XML build: best=${best.toFixed(1)}ms runs=${runs.map((r) => r.toFixed(1)).join(',')} chars=${bytes}`);
  // 組み立て自体は Sanity の待ち時間に比べて十分小さいこと（目安 1 秒未満）
  assert.ok(best < 1000);
});
