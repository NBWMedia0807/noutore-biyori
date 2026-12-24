<script>
  // 「今日の厳選7問」見本ページ。見た目は本番の記事ページ（QuizDetailPage）に合わせる。
  // 広告は試験用サイトでは出ないため、位置だけを枠で示す。
  import RelatedQuizSection from '$lib/components/RelatedQuizSection.svelte';

  export let data;
  let open = {};
  const toggle = (no) => (open = { ...open, [no]: !open[no] });
</script>

<article class="d7">
  <div class="d7-head">
    <span class="d7-kicker">今日の厳選7問</span>
    <h1 class="d7-title">{data.title}</h1>
    <p class="d7-date">公開日: {data.dateLabel}</p>
    {#if data.page === 2}<p class="d7-pageinfo">4〜7問目</p>{/if}
  </div>

  {#if data.page === 1}
    <div class="d7-thumb">
      <img src="/daily7-sample/thumb.jpg" alt="今日の厳選7問" width="1280" height="720" />
    </div>
  {/if}

  <div class="ad-box"><span>広告</span></div>

  {#each data.questions as q, i (q.no)}
    <section class="d7-q">
      <h2 class="d7-qno">第{q.no}問<span class="d7-cat">{q.cat}</span></h2>
      {#if q.problemUrl}
        <img class="d7-img" src={q.problemUrl} alt={`第${q.no}問の問題`} width="1280" height="720" />
      {/if}
      <p class="d7-text">{q.text}</p>
      <button type="button" class="action-button d7-reveal" aria-expanded={!!open[q.no]} on:click={() => toggle(q.no)}>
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
      <!-- 2ページ目の7問目のあとは、すぐ下の記事下の広告と重ならないよう入れない -->
      <div class="ad-box"><span>広告</span></div>
    {/if}
  {/each}

  {#if data.page === 1}
    <nav class="d7-next">
      <a class="action-button primary" href="/daily7/sample/2">4〜7問目にチャレンジ <span aria-hidden="true">→</span></a>
    </nav>
  {/if}

  <!-- ここから下は本番の問題ページの記事下と同じ並び（余白線 → 広告 → 広告 → 関連記事 → 一覧へのリンク） -->
  <div class="cta-ad-spacer" aria-hidden="true"></div>
  <div class="ad-box"><span>広告</span></div>
  <div class="ad-box"><span>広告</span></div>

  <RelatedQuizSection quizzes={data.related} />

  <nav class="category-nav">
    <a class="category-link" href="/articles">すべての記事一覧へ <span aria-hidden="true">→</span></a>
  </nav>
</article>

<style>
  .d7 { max-width: 762px; margin: 16px auto 48px; padding: 0 16px 32px; display: flex; flex-direction: column; gap: 20px; }
  .d7-head { padding: 0; }
  .d7-kicker { display: inline-flex; align-items: center; min-height: 44px; color: #884000; font-weight: 700; font-size: 0.9rem; text-decoration: underline; text-underline-offset: 0.2em; }
  .d7-title { font-size: clamp(1.6rem, 4vw, 2.2rem); line-height: 1.45; margin: 4px 0 8px; overflow-wrap: anywhere; }
  .d7-date { margin: 0; color: #555f6e; font-size: 0.9rem; }
  .d7-pageinfo { margin: 6px 0 0; color: #884000; font-weight: 700; font-size: 0.95rem; }
  .d7-thumb img, .d7-img { display: block; width: 100%; height: auto; }
  .ad-box { display: flex; flex-direction: column; gap: 4px; }
  .ad-box span { font-size: 0.75rem; color: #8a929e; text-align: center; }
  .ad-box::after { content: ''; display: block; height: 250px; border: 1px dashed #d4d8de; background: #f7f8f9; }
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
