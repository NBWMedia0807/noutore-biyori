// tests/smartnews-feed.test.mjs
//
// SmartNews / ママテナ / イチオシ 共通フィード（/feed/smartnews）の配信テスト。
// `src/routes/feed/smartnews/+server.js` を本番と同じコードのまま実行し、
// 出来上がった XML を検証する（Sanity だけ tests/helpers/stubs/ で差し替え）。
//
//   pnpm run test:smartnews
//
// ここでの主眼は2つ。
//   1. 30枠の配分（マッチ棒22 + デイリー生成の8カテゴリ各1）が意図どおりであること
//   2. 配信仕様（link / guid / 本文 / 画像 / 回遊枠 / 計測タグ）が壊れていないこと

import test from 'node:test';
import assert from 'node:assert/strict';

import { GET } from '../src/routes/feed/smartnews/+server.js';
import {
  ACTIVE_CATEGORIES,
  DORMANT_CATEGORIES,
  createSmartnewsFixtureArticles,
  createSmartnewsFixtureLatestQuizzes,
} from '../scripts/fixtures/smartnews-feed-docs.mjs';
import { LEAD_MATCHSTICK_ITEMS, MAX_CATEGORY_SLOTS, MAX_ITEMS } from '../src/lib/rss/feedSlots.js';

const GA_ID = 'G-855Y7S6M95';
const SITE = 'https://noutorebiyori.com/';

const fetchFeed = async () => {
  const response = await GET({
    request: new Request('https://noutorebiyori.com/feed/smartnews'),
  });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('Content-Type'), 'application/xml');
  return response.text();
};

const itemBlocks = (xml) => [...xml.matchAll(/<item>[\s\S]*?<\/item>/g)].map((m) => m[0]);
const tagValues = (xml, tag) =>
  [...xml.matchAll(new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`, 'g'))].map((m) => m[1]);
const analyticsSnippets = (xml) =>
  [...xml.matchAll(/<snf:analytics><!\[CDATA\[([\s\S]*?)\]\]><\/snf:analytics>/g)].map((m) => m[1]);

const linkOf = (item) => item.match(/<link>([^<]+)<\/link>/)?.[1];

/** 記事の canonical URL（+server.js の buildQuizUrl と同じ規則） */
const canonicalUrl = (article) => {
  if (article._type !== 'quiz') return `${SITE}${article.slug}`;
  return article.category?.slug && !article.slug.includes('/')
    ? `${SITE}category/${article.category.slug}/${article.slug}`
    : `${SITE}quiz/${article.slug}`;
};

const feed = await fetchFeed();

test('SmartNews の記事・関連・広告の Sanity サムネイルは幅1200px', () => {
  for (const pattern of [
    /<media:thumbnail url="([^"]+)"/g,
    /<snf:relatedLink [^>]* thumbnail="([^"]+)"/g,
    /<snf:sponsoredLink [^>]* thumbnail="([^"]+)"/g,
  ]) {
    const urls = [...feed.matchAll(pattern)].map(([, url]) => new URL(url.replaceAll('&amp;', '&')));
    assert.ok(urls.some((url) => url.hostname === 'cdn.sanity.io'));
    for (const url of urls) {
      if (url.href === `${SITE}logo.png`) continue;
      assert.equal(url.searchParams.get('w'), '1200');
      assert.equal(url.searchParams.has('h'), false);
      assert.equal(url.searchParams.has('rect'), false);
    }
  }
  assert.match(feed, /<snf:logo>\s*<url>https:\/\/noutorebiyori\.com\/logo\.png<\/url>/);
});

const articles = createSmartnewsFixtureArticles();

// フィードは候補から30件を選ぶので、サンプル記事の並びとは一致しない。
// item の link から元の記事を引いて突き合わせる。
const byUrl = new Map(articles.map((article) => [canonicalUrl(article), article]));
const feedArticles = itemBlocks(feed).map((item) => byUrl.get(linkOf(item)));
const isMatchstick = (article) => Boolean(article?.slug?.startsWith('matchstick-quiz/'));

// ── XML としての健全性 ─────────────────────────────────────

test('XML 宣言と4名前空間が揃っている', () => {
  assert.ok(feed.startsWith('<?xml version="1.0" encoding="UTF-8"?>'));
  for (const ns of [
    'xmlns:content="http://purl.org/rss/1.0/modules/content/"',
    'xmlns:dc="http://purl.org/dc/elements/1.1/"',
    'xmlns:media="http://search.yahoo.com/mrss/"',
    'xmlns:snf="http://www.smartnews.be/snf"',
  ]) {
    assert.ok(feed.includes(ns), `名前空間が無い: ${ns}`);
  }
  assert.ok(feed.trimEnd().endsWith('</rss>'));
});

test('タグの開閉が対応している（item / channel / rss）', () => {
  for (const tag of ['rss', 'channel', 'item', 'snf:advertisement']) {
    const open = (feed.match(new RegExp(`<${tag}(?:\\s[^>]*)?>`, 'g')) ?? []).length;
    const close = (feed.match(new RegExp(`</${tag}>`, 'g')) ?? []).length;
    assert.equal(open, close, `${tag} の開閉数が合わない`);
  }
});

test('CDATA が途中で閉じていない', () => {
  const cdataBlocks = [...feed.matchAll(/<!\[CDATA\[([\s\S]*?)\]\]>/g)].map((m) => m[1]);
  assert.ok(cdataBlocks.length > 0);
  for (const body of cdataBlocks) {
    assert.ok(!body.includes(']]>'), 'CDATA の中に ]]> が残っている');
  }
  // 開始と終了の数が一致する（= どこかで壊れていない）
  assert.equal((feed.match(/<!\[CDATA\[/g) ?? []).length, (feed.match(/\]\]>/g) ?? []).length);
});

test('CDATA の外に未エスケープの & < > が無い', () => {
  const withoutCdata = feed.replace(/<!\[CDATA\[[\s\S]*?\]\]>/g, '');
  const text = withoutCdata.replace(/<[^>]*>/g, '');
  assert.ok(!/&(?!(amp|lt|gt|quot|apos|#\d+);)/.test(text), '未エスケープの & がある');
});

// ── 配信仕様（今回の計測修正で変えてはいけない部分）────────

test('30件を配信する', () => {
  const items = itemBlocks(feed);
  assert.equal(items.length, MAX_ITEMS);
  assert.equal(tagValues(feed, 'title').slice(1).length, MAX_ITEMS); // 先頭は channel/title
  assert.ok(
    feedArticles.every(Boolean),
    'サンプルに無い記事が入っている（link の組み立てが変わった可能性）'
  );
});

test('1〜10位はマッチ棒、11〜18位は他カテゴリ、19〜30位はマッチ棒', () => {
  const lead = feedArticles.slice(0, LEAD_MATCHSTICK_ITEMS);
  const explore = feedArticles.slice(
    LEAD_MATCHSTICK_ITEMS,
    LEAD_MATCHSTICK_ITEMS + MAX_CATEGORY_SLOTS
  );
  const tail = feedArticles.slice(LEAD_MATCHSTICK_ITEMS + MAX_CATEGORY_SLOTS);
  assert.ok(lead.every(isMatchstick), '先頭10件にマッチ棒以外が入っている');
  assert.ok(!explore.some(isMatchstick), '探索枠にマッチ棒が混ざっている');
  assert.ok(tail.every(isMatchstick), '末尾にマッチ棒以外が入っている');
  assert.equal(feedArticles.filter(isMatchstick).length, 22);
});

test('デイリー生成の8カテゴリが1本ずつ入る', () => {
  const explore = feedArticles.slice(
    LEAD_MATCHSTICK_ITEMS,
    LEAD_MATCHSTICK_ITEMS + MAX_CATEGORY_SLOTS
  );
  const slugs = explore.map((article) => article.category.slug);
  assert.equal(new Set(slugs).size, slugs.length, '同じカテゴリが2本入っている');
  assert.deepEqual([...slugs].sort(), ACTIVE_CATEGORIES.map(([slug]) => slug).sort());
});

test('生成が止まったカテゴリとカテゴリ無しの記事は配信しない', () => {
  for (const [slug] of DORMANT_CATEGORIES) {
    assert.ok(!feed.includes(`/${slug}/`), `休止カテゴリが配信されている: ${slug}`);
  }
  // コラム（_type: 'post'）はカテゴリ枠を取らない。枠配分の前も
  // マッチ棒が30枠を占めていたため、従来から配信されていなかった。
  assert.ok(!feed.includes('column-001'), 'カテゴリ無しのコラムが配信されている');
});

test('link と guid は canonical URL で一致し、UTM が付いていない', () => {
  itemBlocks(feed).forEach((item, index) => {
    const link = linkOf(item);
    const guid = item.match(/<guid isPermaLink="true">([^<]+)<\/guid>/)?.[1];
    assert.equal(link, canonicalUrl(feedArticles[index]), 'item.link が canonical URL と違う');
    assert.equal(guid, link, 'item.guid が link と一致しない');
    // SmartFormat 仕様: canonical 相当のURLに計測パラメータを付けない
    assert.ok(!link.includes('utm_'), `link に UTM が付いている: ${link}`);
  });
});

test('本文・画像・関連記事・広告枠の構造が維持されている', () => {
  const items = itemBlocks(feed);

  // 画像がある記事は本文冒頭に img、無い記事は img を出さない
  const withImage = items[0];
  assert.ok(/<content:encoded><!\[CDATA\[<img src="https:\/\/cdn\.sanity\.io\//.test(withImage));
  const noImageIndex = feedArticles.findIndex((a) => a.category?.slug === 'mushikui-quiz');
  assert.ok(noImageIndex >= 0, '画像なしカテゴリの記事が配信されていない');
  assert.ok(
    !items[noImageIndex].includes('<img src="https://cdn.sanity.io/'),
    '画像が無い記事に img が出ている'
  );

  // クイズは【問題】【解説】の見出しを持つ
  assert.ok(withImage.includes('<h2>【問題】</h2>'));
  assert.ok(withImage.includes('<h2>【解説】</h2>'));

  // 関連記事は本文末尾のテキストリンク + snf:relatedLink
  const withRelated = items.find((item) => item.includes('<snf:relatedLink '));
  assert.ok(withRelated, 'snf:relatedLink が1件も無い');
  assert.ok(withRelated.includes('<h3>関連記事</h3>'));
  assert.ok(withRelated.includes('<snf:relatedLink link="https://noutorebiyori.com/'));
  // snf:relatedLink は記事ごとに最大3件（マッチ棒の推し枠）。
  // 以前は article.relatedLinks の件数と一致していたが、本文末リンクと枠を分けたため
  // 「同カテゴリの関連記事の件数」とは独立になった。
  for (const item of items) {
    const related = (item.match(/<snf:relatedLink /g) ?? []).length;
    assert.ok(related <= 3, 'snf:relatedLink が4件以上ある');
  }

  // 広告枠は1記事あたり最大2件
  for (const item of items) {
    const sponsored = (item.match(/<snf:sponsoredLink /g) ?? []).length;
    assert.ok(sponsored <= 2, 'snf:sponsoredLink が3件以上ある');
  }
  assert.ok(createSmartnewsFixtureLatestQuizzes().length >= 2);

  // media:thumbnail は全 item にある
  assert.equal((feed.match(/<media:thumbnail url="/g) ?? []).length, items.length);
});

test('本文末の回遊リンクは本体サイト宛で、枠を識別する UTM が付く', () => {
  // SmartFormat 仕様で UTM を外すのは canonical 相当の <link> / <guid>（上のテストで固定）。
  // 本文末リンクは SmartView から本体サイトへ出ていく外向きリンクなので、
  // どの枠のクリックかを GA4 で見分けられるよう utm_content を付けている。
  const hrefs = [...feed.matchAll(/<a href="([^"]+)"/g)].map((m) => m[1]);
  assert.ok(hrefs.length > 0, '本文末の回遊リンクが1本も出ていない');

  for (const href of hrefs) {
    assert.ok(href.startsWith('https://noutorebiyori.com/'), href);
    assert.ok(href.includes('utm_source=smartnews'), href);
    assert.ok(href.includes('utm_medium=recirculation'), href);
    assert.ok(href.includes('utm_content=bodylink'), href);
    // CDATA 内の HTML なので & は &amp; になっていること
    assert.ok(!/&(?!amp;)/.test(href), `未エスケープの & が残っている: ${href}`);
  }
});

// ── SmartView 計測 ────────────────────────────────────────

test('snf:analytics が全 item にあり、JavaScript は1つ', () => {
  const snippets = analyticsSnippets(feed);
  assert.equal(snippets.length, itemBlocks(feed).length);
  for (const snippet of snippets) {
    assert.equal((snippet.match(/<script\b/g) ?? []).length, 1);
    assert.equal((snippet.match(/<\/script>/g) ?? []).length, 1);
    assert.ok(snippet.includes(GA_ID), '測定IDが違う');
    assert.ok(!snippet.includes('http://'));
  }
});

test('SmartView の閲覧は page_view ではなく smartview_page_view で送る', () => {
  for (const snippet of analyticsSnippets(feed)) {
    assert.ok(snippet.includes('send_page_view:false'), 'page_view の自動送信が止まっていない');
    assert.ok(!/gtag\('event',"page_view"/.test(snippet), 'page_view を送っている');
    assert.ok(snippet.includes(`gtag('event',"smartview_page_view"`));
    assert.ok(snippet.includes('content_surface:"smartview"'));
    assert.ok(snippet.includes('distribution_platform:"smartnews"'));
    assert.ok(snippet.includes('campaign_source:"smartnews"'));
    assert.ok(snippet.includes('campaign_medium:"smartview"'));
  }
});

test('SmartView イベントに記事の識別情報が入っている', () => {
  const snippets = analyticsSnippets(feed);
  snippets.forEach((snippet, index) => {
    const article = feedArticles[index];
    const path = snippet.match(/article_path:"([^"]+)"/)?.[1];
    const slug = snippet.match(/article_slug:"([^"]+)"/)?.[1];
    assert.ok(path?.startsWith('/'), 'article_path がパスになっていない');
    assert.equal(slug, article.slug);
    assert.ok(snippet.includes('article_title:'), 'article_title が無い');
    const pageLocation = snippet.match(/page_location:"([^"]+)"/)?.[1];
    assert.ok(pageLocation?.startsWith('https://noutorebiyori.com/'));
    assert.ok(!pageLocation.includes('utm_'), 'page_location に UTM が付いている');
  });
});

test('タイトルに特殊文字がある記事でも計測タグが壊れない', () => {
  const index = feedArticles.findIndex((article) => article.title.includes('<'));
  assert.ok(index >= 0, '特殊文字入りの記事が配信されていない');
  const snippet = analyticsSnippets(feed)[index];
  assert.ok(!snippet.includes(']]>'));
  assert.ok(snippet.includes('\\u003c'), '< がエスケープされていない');
  const js = snippet.replace(/^<script>/, '').replace(/<\/script>$/, '');
  assert.doesNotThrow(() => new Function(js), 'JavaScript の構文が壊れている');
});

// ── 記事下の回遊枠（8枠ユニーク8記事）─────────────────────

/** item から枠ごとのリンク先パスを取り出す */
const slotPaths = (item) => {
  const paths = (regex) =>
    [...item.matchAll(regex)].map((m) => new URL(m[1].replace(/&amp;/g, '&')).pathname);
  return {
    ad: paths(/<snf:sponsoredLink link="([^"]+)"/g),
    body: paths(/<a href="([^"]+)"/g),
    related: paths(/<snf:relatedLink link="([^"]+)"/g),
  };
};

test('回遊枠は8枠すべて別々の記事を指す（自記事も含めて重複しない）', () => {
  itemBlocks(feed).forEach((item, index) => {
    const { ad, body, related } = slotPaths(item);
    const all = [...ad, ...body, ...related];
    assert.equal(new Set(all).size, all.length, `item[${index}] の枠が重複している`);

    const selfPath = new URL(item.match(/<link>([^<]+)<\/link>/)[1]).pathname;
    assert.ok(!all.includes(selfPath), `item[${index}] が自分自身をレコメンドしている`);
  });
});

test('マッチ棒以外の記事は関連記事枠がマッチ棒の推し枠になる', () => {
  itemBlocks(feed).forEach((item, index) => {
    const selfPath = new URL(item.match(/<link>([^<]+)<\/link>/)[1]).pathname;
    if (selfPath.startsWith('/quiz/matchstick-quiz/')) return;

    const { related } = slotPaths(item);
    assert.ok(related.length > 0, `item[${index}] の関連記事枠が空`);
    for (const path of related) {
      assert.ok(
        path.startsWith('/quiz/matchstick-quiz/'),
        `item[${index}] の関連記事枠にマッチ棒以外が入っている: ${path}`
      );
    }
  });
});

test('マッチ棒記事は8枠すべてマッチ棒から 1-2 / 3-5 / 6-8 の順で埋まる', () => {
  const item = itemBlocks(feed).find((block) =>
    block.includes('<link>https://noutorebiyori.com/quiz/matchstick-quiz/')
  );
  assert.ok(item, 'マッチ棒記事の item が無い');

  const { ad, body, related } = slotPaths(item);
  for (const path of [...ad, ...body, ...related]) {
    assert.ok(path.startsWith('/quiz/matchstick-quiz/'), `マッチ棒以外が入っている: ${path}`);
  }
  // プールの並び順どおりに 広告枠 → 本文末 → 関連記事枠 の順で取られる
  const order = [...ad, ...body, ...related];
  assert.deepEqual([...order].sort(), order, 'プールの順序どおりに割り当てられていない');
});

test('枠ごとに utm_content が分かれている', () => {
  const item = itemBlocks(feed)[0];
  const utmOf = (regex) =>
    [...item.matchAll(regex)].map((m) =>
      new URL(m[1].replace(/&amp;/g, '&')).searchParams.get('utm_content')
    );

  assert.deepEqual(
    new Set(utmOf(/<snf:sponsoredLink link="([^"]+)"/g)),
    new Set(['sponsoredlink'])
  );
  assert.deepEqual(new Set(utmOf(/<a href="([^"]+)"/g)), new Set(['bodylink']));
  assert.deepEqual(new Set(utmOf(/<snf:relatedLink link="([^"]+)"/g)), new Set(['relatedlink']));
});

test('XML 属性の UTM は & がエスケープされている', () => {
  for (const attr of [...feed.matchAll(/<snf:(?:sponsoredLink|relatedLink) link="([^"]+)"/g)]) {
    const link = attr[1];
    assert.ok(link.includes('&amp;utm_'), `& がエスケープされていない: ${link}`);
    assert.ok(!/&(?!amp;)/.test(link), `未エスケープの & が残っている: ${link}`);
  }
});

test('同カテゴリのプールが浅い記事でも回遊枠が8枠埋まる', () => {
  // コラム（_type: 'post'）はカテゴリ枠を取らないため配信されない。
  // 同じ経路（relatedLinks が空で globalPool へフォールバックする）を通るのは
  // カテゴリ枠で入った記事なので、そちらで検証する。
  // post 固有の分岐は tests/smartnews-recirculation.test.mjs が単体で押さえている。
  const index = feedArticles.findIndex(
    (article) => !isMatchstick(article) && (article.relatedLinks?.length ?? 0) === 0
  );
  assert.ok(index >= 0, '関連記事プールが空の記事が配信されていない');
  const item = itemBlocks(feed)[index];

  const { ad, body, related } = slotPaths(item);
  assert.equal(body.length, 3, 'post の本文末リンクが3本出ていない');
  assert.equal(ad.length + body.length + related.length, 8, 'post の回遊枠が8枠になっていない');
  assert.ok(item.includes('<h3>関連記事</h3>'));
});


// ── 今日の厳選7問を広告枠の1つ目に（2026-12-25 NOBU 相談） ──────────
test('公開ずみの厳選7問があると、広告枠の1つ目が厳選7問になる（記事としては配信しない）', async () => {
  const stub = await import('$lib/sanity.server.js');
  stub.setSmartnewsDaily7Fixture({
    _type: 'quiz',
    title: '【12月26日】今日の厳選7問、全問正解できる？',
    slug: 'daily7-quiz/2026-12-26',
    categorySlug: 'daily7-quiz',
    thumbUrl: 'https://cdn.sanity.io/images/quljge22/production/abc-1280x720.png',
    thumbDimensions: { width: 1280, height: 720 },
  });
  try {
    const xml = await fetchFeed();
    const items = itemBlocks(xml);
    assert.ok(items.length > 0);
    for (const [index, item] of items.entries()) {
      assert.ok(!linkOf(item).includes('/daily7-quiz/'), `item[${index}] に厳選7問の記事が入っている`);
      const ads = [...item.matchAll(/<snf:sponsoredLink link="([^"]+)" thumbnail="([^"]+)" title="([^"]+)"/g)];
      assert.equal(ads.length, 2, `item[${index}] の広告枠が2つでない`);
      const first = new URL(ads[0][1].replaceAll('&amp;', '&'));
      assert.equal(first.pathname, '/quiz/daily7-quiz/2026-12-26');
      assert.equal(first.searchParams.get('utm_content'), 'sponsoredlink-daily7');
      const { body, ad, related } = slotPaths(item);
      assert.equal(body.length, 3);
      assert.equal(body[2], first.pathname);
      assert.equal(new Set([...body, ad[1], ...related]).size, 7);
      assert.ok(!body.includes(new URL(linkOf(item)).pathname));
      const contents = [...item.matchAll(/<a href="([^"]+)"/g)].map(([, href]) =>
        new URL(href.replaceAll('&amp;', '&')).searchParams.get('utm_content'));
      assert.deepEqual(contents, ['bodylink', 'bodylink', 'bodylink-daily7']);
      const thumb = new URL(ads[0][2].replaceAll('&amp;', '&'));
      assert.equal(thumb.searchParams.get('rect'), '160,0,960,720');
      assert.equal(thumb.searchParams.get('w'), '640');
      assert.equal(thumb.searchParams.get('h'), '480');
      assert.equal(ads[0][3], '【12月26日】今日の厳選7問、全問正解できる？');
      const second = new URL(ads[1][1].replaceAll('&amp;', '&'));
      assert.ok(!second.pathname.includes('daily7'), `item[${index}] の2つ目も厳選7問になっている`);
      assert.equal(second.searchParams.get('utm_content'), 'sponsoredlink');
    }
  } finally {
    stub.setSmartnewsDaily7Fixture(null);
  }
});
