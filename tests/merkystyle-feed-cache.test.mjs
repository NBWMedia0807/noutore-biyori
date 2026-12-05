// tests/merkystyle-feed-cache.test.mjs
//
// メルキー向け RSS（/rss/merkystyle.xml）の速さに関わる部分のテスト。
// - Cache-Control に s-maxage と stale-while-revalidate があり、エッジキャッシュ（noutore-page タグ）の対象になる
// - エラー時は no-store
// - 関連クイズはカテゴリごとに1回だけ取り、記事ごとのサブクエリを持たない
// - 関連クイズの選び方（同じカテゴリの新しい順3件・自分を除く）は従来どおり
//
//   node --test tests/merkystyle-feed-cache.test.mjs

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import {
  MERKYSTYLE_CACHE_CONTROL,
  MERKYSTYLE_MAX_ITEMS,
  MERKYSTYLE_RELATED_LIMIT,
  attachMerkystyleRelated
} from '../src/lib/rss/merkystyleFeed.js';
import { applyEdgeCacheHeaders, parseSharedMaxAge, PAGE_TAG } from '../src/lib/server/edge-cache.js';

const routeSource = readFileSync(
  new URL('../src/routes/rss/merkystyle.xml/+server.ts', import.meta.url),
  'utf8'
);
const querySource = readFileSync(
  new URL('../src/lib/queries/rssMerkystyle.groq.js', import.meta.url),
  'utf8'
);

const directive = (cacheControl, name) => {
  const m = cacheControl.match(new RegExp(`(?:^|[\\s,])${name}=(\\d+)`));
  return m ? Number(m[1]) : null;
};

test('Cache-Control: s-maxage=900（15分）と stale-while-revalidate / stale-if-error を持つ', () => {
  assert.match(MERKYSTYLE_CACHE_CONTROL, /(^|,\s*)public(,|$)/);
  assert.equal(directive(MERKYSTYLE_CACHE_CONTROL, 's-maxage'), 900);
  assert.ok(directive(MERKYSTYLE_CACHE_CONTROL, 'stale-while-revalidate') > 0);
  assert.ok(directive(MERKYSTYLE_CACHE_CONTROL, 'stale-if-error') > 0);
  // ブラウザの max-age は長くしない（従来の300秒以下）
  const maxAge = directive(MERKYSTYLE_CACHE_CONTROL, 'max-age');
  assert.ok(maxAge !== null && maxAge <= 300);
  assert.doesNotMatch(MERKYSTYLE_CACHE_CONTROL, /no-store|no-cache|private/);
});

test('s-maxage があるので applyEdgeCacheHeaders が noutore-page タグを付ける（公開時のパージ対象）', () => {
  assert.equal(parseSharedMaxAge(MERKYSTYLE_CACHE_CONTROL), 900);
  const res = new Response('<rss/>', {
    status: 200,
    headers: { 'content-type': 'application/xml; charset=utf-8', 'cache-control': MERKYSTYLE_CACHE_CONTROL }
  });
  const out = applyEdgeCacheHeaders(res, {
    method: 'GET',
    url: new URL('https://noutorebiyori.com/rss/merkystyle.xml'),
    isDataRequest: false,
    articleTtl: 86400
  });
  assert.equal(out.headers.get('cache-tag'), PAGE_TAG);
  // フィードは記事ページ扱いにならない（Cache-Control を書き換えない）
  assert.equal(out.headers.get('cache-control'), MERKYSTYLE_CACHE_CONTROL);
});

test('以前の max-age=300 だけの値はタグ対象外だった（回帰の確認）', () => {
  assert.equal(parseSharedMaxAge('public, max-age=300'), null);
});

test('ルート: 正常時は MERKYSTYLE_CACHE_CONTROL、エラー時は 503 + no-store、setHeaders は使わない', () => {
  assert.match(routeSource, /'Cache-Control': MERKYSTYLE_CACHE_CONTROL/);
  // setHeaders は Response のヘッダーを上書きするため、エラー時の no-store が消えてしまう
  assert.doesNotMatch(routeSource, /setHeaders\s*\(/);
  assert.match(routeSource, /status: 503,[\s\S]*?'Cache-Control': 'no-store'/);
  assert.doesNotMatch(routeSource, /max-age=300/);
  // #614 の失敗（打ち切って 503）を繰り返さない: タイムアウトや AbortController を入れない
  assert.doesNotMatch(routeSource, /AbortController|setTimeout|timeout/i);
  assert.match(routeSource, /\.slice\(0, MERKYSTYLE_MAX_ITEMS\)/);
  assert.equal(MERKYSTYLE_MAX_ITEMS, 30);
});

test('クエリ: 記事ごとの関連サブクエリを持たず、カテゴリごとに1回だけ取る', () => {
  // 以前の重い形（記事ごとに ^.category._ref で全クイズを引く）が残っていない
  assert.doesNotMatch(querySource, /references\(\^\.category\._ref\)/);
  assert.doesNotMatch(querySource, /slug\.current != \^\.slug\.current/);
  assert.match(querySource, /"relatedByCategory": \*\[_type == "category"\]/);
  assert.match(querySource, /references\(\^\._id\)/);
  // 自分を除いて3件残るよう4件取る
  assert.match(querySource, /\| order\(\$\{PUBLISHED_DATETIME_FIELD\} desc\)\[0\.\.\.4\]/);
  assert.equal(MERKYSTYLE_RELATED_LIMIT, 3);
  // 記事は配信30件に対して40件取る（並び順は従来どおり）
  assert.match(
    querySource,
    /\| order\(\$\{PUBLISHED_DATETIME_FIELD\} desc, _updatedAt desc\)\[0\.\.\.40\]/
  );
  // 文書全体の展開はしない
  assert.doesNotMatch(querySource, /^\s*\.\.\.,\s*$/m);
});

test('クエリ: フィード組み立てで使うフィールドを取っている', () => {
  const itemsBlock = querySource.slice(querySource.indexOf('"items"'), querySource.indexOf('"relatedByCategory"'));
  for (const field of [
    '_id',
    '_createdAt',
    '_updatedAt',
    'publishedAt',
    'title',
    '"slug": slug.current',
    '"categoryRef": category._ref',
    'body',
    'problemDescription',
    'hints',
    'answerExplanation',
    'closingMessage',
    '${MAIN_IMAGE}',
    '"problemImage"',
    '"answerImage"',
    'questionImage',
    'thumbnailUrl'
  ]) {
    assert.ok(itemsBlock.includes(field), `items に ${field} がない`);
  }
  assert.match(querySource, /const MAIN_IMAGE = `"mainImage": select\(/);
  // 公開判定（是正対象・null 文字列の除外）は記事と関連の両方に掛かっている
  assert.equal((querySource.match(/\$\{PUBLISHED_FILTER\}/g) || []).length, 2);
});

const rel = (slug) => ({ title: `題 ${slug}`, slug, thumbnailUrl: `https://cdn.sanity.io/${slug}.jpg` });

test('関連: 同じカテゴリの新しい順3件、自分自身は除く', () => {
  const byCategory = [
    { _id: 'cat-a', items: [rel('a1'), rel('a2'), rel('a3'), rel('a4')] },
    { _id: 'cat-b', items: [rel('b1'), rel('b2')] }
  ];
  const docs = attachMerkystyleRelated(
    [
      { slug: 'a1', categoryRef: 'cat-a' },
      { slug: 'a3', categoryRef: 'cat-a' },
      { slug: 'x9', categoryRef: 'cat-a' },
      { slug: 'b1', categoryRef: 'cat-b' }
    ],
    byCategory
  );
  assert.deepEqual(docs[0].related.map((r) => r.slug), ['a2', 'a3', 'a4']);
  assert.deepEqual(docs[1].related.map((r) => r.slug), ['a1', 'a2', 'a4']);
  // 自分が候補に入っていない記事は先頭3件
  assert.deepEqual(docs[2].related.map((r) => r.slug), ['a1', 'a2', 'a3']);
  assert.deepEqual(docs[3].related.map((r) => r.slug), ['b2']);
  // 関連の中身（title / slug / 画像）はそのまま渡す
  assert.deepEqual(docs[0].related[0], rel('a2'));
});

test('関連: カテゴリ参照なし・未知のカテゴリは従来どおり空', () => {
  const docs = attachMerkystyleRelated(
    [{ slug: 'n1' }, { slug: 'n2', categoryRef: 'cat-missing' }],
    [{ _id: 'cat-a', items: [rel('a1')] }]
  );
  assert.deepEqual(docs[0].related, []);
  assert.deepEqual(docs[1].related, []);
});

test('関連: 入力が壊れていても落ちない・元の記事を書き換えない', () => {
  assert.deepEqual(attachMerkystyleRelated(null, null), []);
  const doc = { slug: 'a1', categoryRef: 'cat-a', title: 't' };
  const [out] = attachMerkystyleRelated([doc], [{ _id: 'cat-a', items: [null, rel('a2')] }]);
  assert.deepEqual(out.related.map((r) => r.slug), ['a2']);
  assert.equal(doc.related, undefined);
  assert.equal(out.title, 't');
});
