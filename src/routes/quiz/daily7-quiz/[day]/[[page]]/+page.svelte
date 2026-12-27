<script>
  // 今日の厳選7問。見た目は本番の問題ページ（QuizDetailPage）に合わせる（NOBU 12/24 の見本で確定）。
  // 並び: 題名 → サムネ → 広告 → [問題（見出し・画像・文・正解ボタン）→ 広告] × 3 or 4
  //       → 1ページ目は「4〜7問目にチャレンジ」→ 記事下（余白線・広告・広告・関連記事・一覧へ）。
  // 7問目のあとは記事下の広告と続くので、問題ごとの広告を入れない。
  import GoogleFavorite from '$lib/components/GoogleFavorite.svelte';
  import RelatedQuizSection from '$lib/components/RelatedQuizSection.svelte';
  import AdSense from '$lib/components/AdSense.svelte';
  import { afterNavigate } from '$app/navigation';

  export let data;
  let open = {};
  const toggle = (no) => (open = { ...open, [no]: !open[no] });
  $: if (data) open = {};

  // 正解画像の先読み（12/24 NOBU「正解を見るボタンを押した時の画像の読み込みが遅い！」）。
  // ページの読み込みが終わってから、問題が画面に近づいたものだけ正解画像を裏で取っておく。
  // 画面には何も足さないので、押すまで正解は見えない。押した時は取ってある画像をそのまま出す。
  // 最初の表示と広告の読み込みを邪魔しないよう、load の後・ブラウザが空いた時に始め、優先度は低くする。
  let sections = [];
  const fetched = new Map();
  const preload = (url) => {
    if (!url || fetched.has(url) || typeof Image === 'undefined') return;
    const im = new Image();
    im.fetchPriority = 'low';
    im.decoding = 'async';
    im.src = url;
    im.decode?.().catch(() => {});
    fetched.set(url, im);
  };
  const whenIdle = (fn) =>
    'requestIdleCallback' in window ? requestIdleCallback(fn, { timeout: 2000 }) : setTimeout(fn, 300);

  let io;
  afterNavigate(() => {
    io?.disconnect();
    if (navigator.connection?.saveData) return; // 通信を節約する設定の端末は、押した時だけ取る
    const byNo = Object.fromEntries(data.questions.map((q) => [String(q.no), q.answerUrl]));
    const start = () => {
      if (!('IntersectionObserver' in window)) {
        Object.values(byNo).forEach(preload);
        return;
      }
      io = new IntersectionObserver(
        (entries) => {
          for (const e of entries) {
            if (!e.isIntersecting) continue;
            preload(byNo[e.target.dataset.no]);
            io.unobserve(e.target);
          }
        },
        { rootMargin: '0px 0px 800px 0px' }
      );
      sections.filter(Boolean).forEach((s) => io.observe(s));
    };
    if (document.readyState === 'complete') whenIdle(start);
    else window.addEventListener('load', () => whenIdle(start), { once: true });
  });
</script>

<article class="d7">
  <div class="d7-head">
    {#if data.categoryUrl}
      <a class="d7-kicker" href={data.categoryUrl}>{data.categoryTitle}</a>
    {:else}
      <span class="d7-kicker">{data.categoryTitle}</span>
    {/if}
    <h1 class="d7-title">{data.title}</h1>
    <p class="d7-date">公開日: {data.dateLabel}</p>
    {#if data.page === 2}<p class="d7-pageinfo">4〜7問目</p>{/if}
  </div>

  {#if data.page === 1 && data.thumbUrl}
    <div class="d7-thumb">
      <img src={data.thumbUrl} alt={data.title} width="1280" height="720" loading="eager" fetchpriority="high" />
    </div>
  {/if}

  <div class="image-ad">
    <AdSense slot="4170928887" minHeight={250} showLabel />
  </div>

  {#each data.questions as q, i (q.no)}
    <section class="d7-q" data-no={q.no} bind:this={sections[i]}>
      <h2 class="d7-qno">第{q.no}問<span class="d7-cat">{q.cat}</span></h2>
      {#if q.problemUrl}
        <img class="d7-img" src={q.problemUrl} alt={`第${q.no}問の問題`} width="1280" height="720"
             loading={i === 0 ? 'eager' : 'lazy'} decoding="async" />
      {/if}
      <p class="d7-text">{q.text}</p>
      <button type="button" class="action-button d7-reveal" aria-expanded={!!open[q.no]}
              on:pointerdown={() => preload(q.answerUrl)} on:click={() => toggle(q.no)}>
        {open[q.no] ? '正解を閉じる' : '正解を見る'}
      </button>
      {#if open[q.no]}
        <div class="d7-answer">
          {#if q.answerUrl}
            <img class="d7-img" src={q.answerUrl} alt={`第${q.no}問の正解`} width="1280" height="720" />
          {/if}
          <div class="d7-exp">
            {#each q.lines as line}<p>{line}</p>{/each}
          </div>
        </div>
      {/if}
    </section>
    {#if !(data.page === 2 && i === data.questions.length - 1)}
      <div class="ad-buffer">
        <AdSense slot="5428887502" showLabel />
      </div>
    {/if}
  {/each}

  {#if data.page === 1}
    <nav class="d7-next">
      <a class="action-button primary" href={`${data.basePath}/2`}>4〜7問目にチャレンジ <span aria-hidden="true">→</span></a>
    </nav>
    <!-- 1ページ目のCTA直下。通常の問題ページと同じく、下の広告とは余白で離す -->
    <GoogleFavorite source="daily7_page1" spaced />
  {/if}

  {#if data.page === 2}
    <GoogleFavorite source="daily7_page2" spaced />
  {/if}

  <div class="cta-ad-spacer" aria-hidden="true"></div>
  <div class="ad-buffer">
    <AdSense slot="3921249196" showLabel />
  </div>
  <div class="ad-buffer">
    <AdSense slot="1724332823" />
  </div>

  {#if data.related?.length}
    <RelatedQuizSection quizzes={data.related} />
  {/if}

  <nav class="category-nav">
    <a class="category-link" href="/articles">すべての記事一覧へ <span aria-hidden="true">→</span></a>
  </nav>
</article>

<style>
  .d7 { max-width: 762px; margin: 16px auto 48px; padding: 0 16px 32px; display: flex; flex-direction: column; gap: 20px; }
  .d7-kicker { display: inline-flex; align-items: center; min-height: 44px; color: #884000; font-weight: 700; font-size: 0.9rem; text-decoration: underline; text-underline-offset: 0.2em; }
  .d7-title { font-size: clamp(1.6rem, 4vw, 2.2rem); line-height: 1.45; margin: 4px 0 8px; overflow-wrap: anywhere; }
  .d7-date { margin: 0; color: #555f6e; font-size: 0.9rem; }
  .d7-pageinfo { margin: 6px 0 0; color: #884000; font-weight: 700; font-size: 0.95rem; }
  .d7-thumb img, .d7-img { display: block; width: 100%; height: auto; }
  .image-ad, .ad-buffer { width: 100%; }
  .d7-q { display: flex; flex-direction: column; gap: 16px; }
  .d7-qno { margin: 0; padding-bottom: 8px; border-bottom: 3px solid #e8a33d; font-size: 1.25rem; display: flex; align-items: baseline; gap: 10px; flex-wrap: wrap; }
  .d7-cat { font-size: 0.9rem; font-weight: 700; color: #884000; }
  .d7-text { margin: 0; line-height: 1.85; font-size: 1.05rem; }
  .action-button { display: inline-flex; align-items: center; justify-content: center; gap: 0.5rem; width: 100%; padding: 0.95rem 1.8rem; border-radius: 999px; border: none; text-decoration: none; font-weight: 700; letter-spacing: 0.02em; font-size: 1.05rem; background: linear-gradient(135deg, #facc15, #f97316); color: #78350f; min-height: 48px; cursor: pointer; }
  .d7-reveal { background: #fff; color: #884000; border: 2px solid #e8a33d; }
  .d7-reveal[aria-expanded='true'] { background: #fffaf0; }
  .d7-answer { display: flex; flex-direction: column; gap: 12px; }
  .d7-exp { border-top: 1px solid #dce0e5; padding-top: 12px; }
  .d7-exp p { margin: 0; line-height: 1.85; font-size: 1.05rem; }
  .d7-next { display: flex; justify-content: center; margin-top: 4px; }
  .cta-ad-spacer { min-height: 48px; border-top: 1px solid #dce0e5; }
  .category-nav { display: flex; justify-content: center; margin-top: 24px; }
  .category-link { display: inline-flex; align-items: center; gap: 0.5rem; min-height: 44px; color: #884000; font-weight: 700; text-underline-offset: 0.2em; }
</style>
