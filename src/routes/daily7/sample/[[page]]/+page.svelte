<script>
  // 「今日の厳選7問」見本ページ。広告は見本では位置だけを枠で示す。
  export let data;
  let open = {};
  const toggle = (no) => (open = { ...open, [no]: !open[no] });
</script>

<main class="daily7 hide-chrome">
  <header class="d7-header">
    <p class="d7-chip">今日の厳選7問</p>
    <h1 class="d7-title">{data.title}</h1>
    <p class="d7-date">公開日: {data.dateLabel}</p>
    {#if data.page === 2}
      <p class="d7-pageinfo">4〜7問目</p>
    {/if}
  </header>

  {#if data.page === 1}
    <div class="d7-thumb">
      <img src="/daily7-sample/thumb.jpg" alt="今日の厳選7問のサムネイル" width="1280" height="720" />
    </div>
  {/if}

  <div class="ad-box">広告</div>

  {#each data.questions as q (q.no)}
    <section class="d7-q">
      <h2 class="d7-qno">第{q.no}問 <span class="d7-cat">{q.cat}</span></h2>
      {#if q.problemUrl}
        <img class="d7-img" src={q.problemUrl} alt={`第${q.no}問の問題`} width="1280" height="720" loading={q.no <= 2 ? 'eager' : 'lazy'} />
      {/if}
      <p class="d7-text">{q.text}</p>
      <button type="button" class="d7-btn" aria-expanded={!!open[q.no]} on:click={() => toggle(q.no)}>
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
    <div class="ad-box">広告</div>
  {/each}

  {#if data.page === 1}
    <nav class="d7-next">
      <a class="d7-next-btn" href="/daily7/sample/2">4〜7問目にチャレンジ <span aria-hidden="true">→</span></a>
    </nav>
  {/if}
</main>

<style>
  .daily7 { max-width: 760px; margin: 0 auto; padding: 16px 16px 40px; }
  .d7-header { margin: 8px 0 16px; }
  .d7-chip { display: inline-block; margin: 0 0 8px; padding: 4px 12px; border-radius: 999px; background: #fff3cd; color: #b45309; font-weight: 700; font-size: 0.85rem; }
  .d7-title { font-size: 1.45rem; line-height: 1.45; margin: 0 0 6px; color: #1f2937; }
  .d7-date, .d7-pageinfo { margin: 0; color: #6b7280; font-size: 0.9rem; }
  .d7-pageinfo { margin-top: 4px; font-weight: 700; color: #b45309; }
  .d7-thumb img, .d7-img { display: block; width: 100%; height: auto; border-radius: 12px; }
  .ad-box { margin: 20px 0; height: 250px; border: 2px dashed #d1d5db; border-radius: 8px; display: flex; align-items: center; justify-content: center; color: #9ca3af; font-size: 0.9rem; background: #fafafa; }
  .d7-q { margin: 8px 0; }
  .d7-qno { font-size: 1.2rem; margin: 0 0 10px; color: #1f2937; display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
  .d7-cat { font-size: 0.8rem; font-weight: 700; color: #b45309; background: #fff3cd; padding: 2px 10px; border-radius: 999px; }
  .d7-text { margin: 12px 2px; font-size: 1rem; line-height: 1.7; color: #374151; }
  .d7-btn { display: block; width: 100%; padding: 14px; border: none; border-radius: 12px; background: linear-gradient(135deg, #ffc107 0%, #f59e0b 100%); color: #1f2937; font-size: 1.05rem; font-weight: 700; cursor: pointer; }
  .d7-answer { margin-top: 14px; }
  .d7-exp { margin-top: 10px; padding: 12px 14px; background: #fffbeb; border-radius: 10px; color: #374151; line-height: 1.7; }
  .d7-exp p { margin: 0; }
  .d7-next { margin: 24px 0 8px; }
  .d7-next-btn { display: block; text-align: center; padding: 16px; border-radius: 12px; background: #ea580c; color: #fff; font-weight: 700; font-size: 1.1rem; text-decoration: none; }
</style>
