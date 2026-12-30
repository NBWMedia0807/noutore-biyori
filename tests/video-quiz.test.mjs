import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {compile} from 'svelte/compiler';
import {render} from 'svelte/server';
import {youtubeId} from '../src/lib/utils/youtube.js';
import {youtubeId as studioYoutubeId} from '../studio/utils/youtube.js';
import {EXTERNAL_ALLOWED,QUIZ_FEED_SAFE_FILTER,QUIZ_PUBLISHED_FILTER,filterVisibleQuizzes} from '../src/lib/queries/quizVisibility.js';
import {quizHref} from '../src/lib/utils/quizLinks.js';
import {client} from '$lib/sanity.server.js';
import {GET} from '../src/routes/sitemap.xml/+server.js';
import {createSanityEdgeFetch} from '../src/lib/server/sanity-edge-cache.js';
import {FEED_CACHE_PATHS, FEED_CACHE_POLICY_PARAM, FEED_CACHE_POLICY_VALUE, feedCacheRequest, handleCloudflareEdge} from '../src/lib/server/edge-cache.js';

const read = name => readFileSync(new URL('../'+name,import.meta.url),'utf8');
const doc = {_id:'youtube-winter-quiz-7',slug:'youtube-winter-quiz-7',categorySlug:'number-quiz',quizType:'youtube',siteOnly:true,videoTimingConfirmed:true,publishedAt:'2026-01-01',title:'冬のひらめきクイズ'};
const testId = 'Test1234-_A';
const moduleFrom = code => import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
const util = new URL('../src/lib/utils/youtube.js',import.meta.url).href;
const studioUtil = new URL('../studio/utils/youtube.js',import.meta.url).href;

test('Studio とサイト本体の youtube.js が一致し、Studio が外部パスを参照しない', () => {
  const schemaSrc = read('studio/schemas/quiz.js');
  assert.doesNotMatch(schemaSrc, /\.\.\/\.\.\/src\//, 'studio/schemas/quiz.js が studio 外の src/ を参照していない');
  assert.match(schemaSrc, /from ['"]\.\.\/utils\/youtube\.js['"]/);
  assert.equal(read('studio/utils/youtube.js'), read('src/lib/utils/youtube.js'));
  for (const input of ['', null, undefined, 'abc', testId, 'https://youtu.be/'+testId, 'https://www.youtube.com/watch?v='+testId, 'https://youtube.com.example/watch?v='+testId]) {
    assert.equal(studioYoutubeId(input), youtubeId(input));
  }
});

test('Studio の公開判定と動画の SSR 表示・CSS', async()=>{
  const schema = await moduleFrom(read('studio/schemas/quiz.js')
    .replace(/import .* from 'sanity'/,'const defineField=x=>x,defineArrayMember=x=>x,defineType=x=>x')
    .replace('../utils/youtube.js',studioUtil));
  const check = schema.default.validation({custom:fn=>fn});
  const compiled = compile(read('src/lib/components/VideoQuiz.svelte'),{generate:'server'});
  const code = compiled.js.code
    .replace('../utils/youtube.js',util).replaceAll(/(['"])(svelte\/[^'"]*)\1/g,(_,q,path)=>q+import.meta.resolve(path)+q);
  const component = (await moduleFrom(code)).default;
  const css = compiled.css?.code ?? '';
  // bare span セレクタで記事中の span 全体が赤にならないこと
  assert.doesNotMatch(css, /(^|[},\s])span(\.svelte-[\w-]+)?\s*[,{]/);
  assert.match(css, /\.video-answer[^{]*\{[^}]*color:\s*#b51e24/);
  assert.match(css, /\.video-placeholder[^{]*\{[^}]*aspect-ratio:\s*16\s*\/\s*9/);

  const videoQuestions = Array.from({length:7},(_,i)=>({label:`問${i+1}`,start:`0${i}:10`,question:`問題${i+1}`,answer:'解答例'}));
  const page = (youtubeUrl, extra = {}) => ({
    ...doc,
    videoQuestions,
    youtubeUrl,
    videoDuration: '約8分（7分58秒）',
    videoInternalNote: '【仮時間・非公開メモ】v7反映前',
    ...extra
  });
  const html = (url, extra) => render(component,{props:{doc:page(url, extra)}}).body;

  for(const url of ['',undefined,'abc','https://youtube.com.example/watch?v='+testId,'https://youtu.be/'+testId+'/extra','javascript:alert(1)']){
    assert.equal(youtubeId(url),null);
    assert.notEqual(check(page(url)),true);
    const out = html(url);
    assert.match(out,/class="video-placeholder[^"]*"[^>]*role="alert"|role="alert"[^>]*class="video-placeholder/);
    assert.match(out,/16:9/);
    assert.doesNotMatch(out,/<iframe/);
    assert.doesNotMatch(out,/非公開メモ/);
  }
  for(const url of [testId,'https://youtu.be/'+testId+'?si=x','https://www.youtube.com/watch?v='+testId]){
    assert.equal(check(page(url)),true);
    const out = html(url);
    assert.match(out,new RegExp('youtube-nocookie.com/embed/'+testId));
    assert.match(out,/loading="lazy"/);
    assert.match(out,/約8分（7分58秒）/);
    assert.match(out,/<details[^>]*>.*<span class="video-answer[^"]*">解答例<\/span>/s);
    assert.doesNotMatch(out,/非公開メモ/);
  }
  // videoDuration 未設定なら再生時間行を出さない
  assert.doesNotMatch(html(testId, {videoDuration: ''}), /動画の再生時間/);
  // v7 反映前の仮時間（videoTimingConfirmed !== true）では公開不可
  assert.notEqual(check(page(testId, {videoTimingConfirmed: false})), true);
  assert.notEqual(check(page(testId, {videoTimingConfirmed: undefined})), true);
  assert.notEqual(check(page(testId, {siteOnly: false})), true);
  assert.equal(check({quizType:'matchstick'}),true);
});

test('カテゴリ詳細の SEO は既存記事を従来どおり維持し、動画記事だけ専用SEOを使う', async t => {
  const routeSrc = read('src/routes/category/[categorySlug]/[quizSlug]/+page.server.js');
  assert.match(routeSrc, /quizType == "youtube" => \{[^}]*videoDuration/);
  assert.doesNotMatch(routeSrc, /videoInternalNote|videoTimingConfirmed/);

  const routeMod = await moduleFrom(
    routeSrc
      .replace("import { env } from '$env/dynamic/private';", 'const env = {};')
      .replace("import { error, redirect } from '@sveltejs/kit';", 'const error=(s,m)=>{throw Object.assign(new Error(m),{status:s})}; const redirect=(s,l)=>{throw Object.assign(new Error(l),{status:s,location:l})};')
      .replace("import { fetchRelatedQuizzes } from '$lib/server/related-quizzes.js';", 'const fetchRelatedQuizzes = async () => [];')
  );
  const loadCategoryQuiz = routeMod.load;

  const normalDoc = {
    _id: 'normal-1',
    title: '通常クイズのタイトル',
    seoTitle: '通常記事で無視されるべきSEOタイトル',
    seoDescription: '通常記事で無視されるべきSEO説明文',
    slug: 'normal-1',
    quizType: 'arithmetic',
    category: { _id: 'cat-1', title: '数字クイズ', slug: 'number-quiz' },
    problemDescription: [{ _type: 'block', children: [{ _type: 'span', text: '通常記事の問題文です。' }] }],
    publishedAt: '2026-01-01'
  };
  const videoDoc = {
    _id: 'youtube-winter-quiz-7',
    title: '動画クイズのタイトル',
    seoTitle: '動画記事専用のSEOタイトル',
    seoDescription: '動画記事専用のSEO説明文',
    slug: 'youtube-winter-quiz-7',
    quizType: 'youtube',
    videoDuration: '約8分（7分58秒）',
    category: { _id: 'cat-1', title: '数字クイズ', slug: 'number-quiz' },
    problemDescription: [{ _type: 'block', children: [{ _type: 'span', text: '動画記事の導入文です。' }] }],
    publishedAt: '2026-01-01'
  };

  let current = normalDoc;
  const origSkip = process.env.SKIP_SANITY;
  process.env.SKIP_SANITY = '0';
  t.after(() => {
    if (origSkip === undefined) delete process.env.SKIP_SANITY;
    else process.env.SKIP_SANITY = origSkip;
  });
  t.mock.method(client, 'fetch', async () => current);

  const normalRes = await loadCategoryQuiz({
    params: { categorySlug: 'number-quiz', quizSlug: 'normal-1' },
    url: new URL('https://noutorebiyori.com/category/number-quiz/normal-1'),
    setHeaders: () => {}
  });
  assert.match(normalRes.seo.title, /通常クイズのタイトル/);
  assert.doesNotMatch(normalRes.seo.title, /無視されるべき/);
  assert.match(normalRes.seo.description, /通常記事の問題文です。/);
  assert.doesNotMatch(normalRes.seo.description, /無視されるべき/);

  current = videoDoc;
  const videoRes = await loadCategoryQuiz({
    params: { categorySlug: 'number-quiz', quizSlug: 'youtube-winter-quiz-7' },
    url: new URL('https://noutorebiyori.com/category/number-quiz/youtube-winter-quiz-7'),
    setHeaders: () => {}
  });
  assert.match(videoRes.seo.title, /動画記事専用のSEOタイトル/);
  assert.match(videoRes.seo.description, /動画記事専用のSEO説明文/);
});

test('5系統の実クエリで本文・回遊・手動関連・取り下げ・再取得を検査',async()=>{
  assert.equal(EXTERNAL_ALLOWED,'coalesce(siteOnly, false) != true && coalesce(quizType, "") != "youtube"');
  assert.ok(QUIZ_FEED_SAFE_FILTER.includes(EXTERNAL_ALLOWED));
  for(const [name,count] of Object.entries({Smartnews:2,Gunosy:5,Merkystyle:2,Trill:3,Pinterest:1})){
    const queries=await import('../src/lib/queries/rss'+name+'.groq.js');
    const unique=[...new Set(Object.entries(queries).filter(([k])=>k.startsWith('RSS_')).map(([,v])=>v))];
    const hits=unique.map(q=>q.split(EXTERNAL_ALLOWED).length-1);
    assert.equal(name==='Smartnews'?Math.min(...hits):hits.reduce((a,b)=>a+b),count,name);
  }
  const smart=read('src/routes/feed/smartnews/+server.js');
  assert.equal(smart.split('${QUIZ_FEED_SAFE_FILTER}').length-1,2);
  assert.match(smart,/quizType == "daily7"\s+&& \$\{EXTERNAL_ALLOWED\}/);
});

test('一覧と sitemap は公開済みの動画を通常の canonical URL で扱う',async t=>{
  assert.ok(!QUIZ_PUBLISHED_FILTER.includes('siteOnly'));
  assert.match(QUIZ_PUBLISHED_FILTER,/drafts/);
  for(const route of ['','articles/','category/number-quiz/']){
    const source=read('src/routes/'+route+'+page.server.js');
    assert.match(source,/\$\{QUIZ_PUBLISHED_FILTER\}/);
    assert.doesNotMatch(source,/siteOnly|EXTERNAL_ALLOWED/);
  }
  const [visible]=filterVisibleQuizzes([doc]);
  assert.equal(quizHref(visible),'/category/number-quiz/youtube-winter-quiz-7');
  t.mock.method(client,'fetch',async query=>{
    assert.ok(!query.includes('siteOnly'));
    return {quizzes:[doc]};
  });
  assert.ok((await (await GET()).text()).includes(quizHref(doc)));
});

test('旧条件のSanityキャッシュが残っても新条件で再利用しない',async()=>{
  const entries=new Map();
  const cache={match:r=>entries.get(r.url)?.clone(),put:(r,v)=>entries.set(r.url,v)};
  let calls=0;
  const fetch=createSanityEdgeFetch({config:()=>({perspective:'published'}),getCache:()=>cache,fetch:async()=>++calls===1?[doc]:[{slug:'ordinary'}]});
  const {RSS_TRILL_ITEMS_QUERY:q}=await import('../src/lib/queries/rssTrill.groq.js');
  await fetch(q.replace(EXTERNAL_ALLOWED,'true'));
  for(let i=0;i<2;i++) assert.deepEqual(await fetch(q),[{slug:'ordinary'}]);
  assert.equal(calls,2);
});

test('CloudflareのfeedCacheRequestは5本のみ対象にし、リダイレクトへ内部パラメータを漏らさない',async()=>{
  const expectedPaths = ['/feed/smartnews','/feed/trill','/feed/gunosy','/feed/pinterest.xml','/rss/merkystyle.xml'];
  assert.deepEqual([...FEED_CACHE_PATHS].sort(), [...expectedPaths].sort());

  for(const path of expectedPaths){
    const old=new Request('https://noutorebiyori.com'+path+'?a=1');
    const cache=new Map([[old.url,doc.slug]]);
    const next=feedCacheRequest(old);
    assert.equal(cache.has(next.url),false);
    const nextUrl = new URL(next.url);
    assert.equal(nextUrl.searchParams.get('a'),'1');
    assert.equal(nextUrl.searchParams.get(FEED_CACHE_POLICY_PARAM), FEED_CACHE_POLICY_VALUE);
    assert.equal(feedCacheRequest(next).url,next.url);

    // 外部からの偽装パラメータは常に現行ポリシーで上書きする
    const spoofed = feedCacheRequest(new Request(`https://noutorebiyori.com${path}?${FEED_CACHE_POLICY_PARAM}=old`));
    assert.equal(new URL(spoofed.url).searchParams.get(FEED_CACHE_POLICY_PARAM), FEED_CACHE_POLICY_VALUE);

    // 末尾スラッシュはリダイレクト先への内部パラメータ漏洩を防ぐため書き換えない
    const trailing = new Request(`https://noutorebiyori.com${path}/`);
    assert.equal(feedCacheRequest(trailing), trailing);

    // www ホストは 308 リダイレクト先へ内部パラメータが漏れないよう書き換えない
    const wwwReq = new Request(`https://www.noutorebiyori.com${path}`);
    const afterFeedCache = feedCacheRequest(wwwReq);
    assert.equal(afterFeedCache, wwwReq);
    const redirectRes = await handleCloudflareEdge({
      event: { url: new URL(afterFeedCache.url), request: afterFeedCache, platform: { caches: { default: { match: async () => undefined } } }, isDataRequest: false },
      resolve: async () => assert.fail('www must redirect before resolve')
    });
    assert.equal(redirectRes.status, 308);
    assert.equal(redirectRes.headers.get('location'), `https://noutorebiyori.com${path}`);
  }

  // 存在しないパス・POST・sitemap は書き換えない
  for (const req of [
    new Request('https://noutorebiyori.com/sitemap.xml'),
    new Request('https://noutorebiyori.com/feed/unknown'),
    new Request('https://noutorebiyori.com/rss/unknown.xml'),
    new Request('https://noutorebiyori.com/feed/smartnews', { method: 'POST' })
  ]) {
    assert.equal(feedCacheRequest(req), req);
  }
});
