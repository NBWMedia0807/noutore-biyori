<script>
  import CategoryBrowse from '$lib/components/CategoryBrowse.svelte';
  import AdSense from '$lib/components/AdSense.svelte';
  import ArticleFeed from '$lib/components/ArticleFeed.svelte';

  export let data;

  const LEVEL_BLOCKS = [
    { key: 'beginner', name: '初級', stars: '★' },
    { key: 'intermediate', name: '中級', stars: '★★' },
    { key: 'advanced', name: '上級', stars: '★★★' },
  ];

  const toList = (value) => (Array.isArray(value) ? value : []);

  $: recommendedQuizzes = toList(data?.recommended);
  $: newestQuizzes = toList(data?.newest);
  $: levelBlocks = LEVEL_BLOCKS.map((block) => ({
    ...block,
    quizzes: toList(data?.levels?.[block.key]),
  })).filter((block) => block.quizzes.length > 0);
</script>

<div class="home-page">
  <!-- TOPページ: 先頭の広告 -->
  <AdSense slot="5756190566" />

  <CategoryBrowse>
    {#if recommendedQuizzes.length}
      <section class="home-section" aria-labelledby="recommend-heading" id="today-recommend">
        <div class="section-heading-row">
          <h2 class="article-section-heading" id="recommend-heading">本日のおすすめ5問</h2>
          <span class="section-label">毎日更新</span>
        </div>
        <p class="section-lead">今日のクイズから5問を選びました。気になる問題からどうぞ。</p>
        <ArticleFeed quizzes={recommendedQuizzes} priorityFirst />
      </section>

      <!-- 広告枠1: おすすめ5問 と 難易度で選ぶ の間 -->
      <div class="corner-ad"><AdSense slot="5428887502" /></div>
    {/if}

    {#if levelBlocks.length}
      <section class="home-section" aria-labelledby="levels-heading" id="levels">
        <div class="section-heading-row">
          <h2 class="article-section-heading" id="levels-heading">難易度で選ぶ</h2>
          <span class="section-label">初級・中級・上級</span>
        </div>
        <div class="levels__grid">
          {#each levelBlocks as block (block.key)}
            <section
              class="level-block level-block--{block.key}"
              aria-labelledby="level-{block.key}"
            >
              <div class="level-block__head">
                <h3 class="level-block__name" id="level-{block.key}">{block.name}</h3>
                <span class="level-block__stars" aria-hidden="true">{block.stars}</span>
              </div>
              <ArticleFeed quizzes={block.quizzes} />
            </section>
          {/each}
        </div>
      </section>

      <!-- 広告枠2: 難易度で選ぶ と 新着 の間 -->
      <div class="corner-ad"><AdSense slot="3921249196" /></div>
    {/if}

    {#if newestQuizzes.length}
      <section class="home-section" aria-labelledby="newest-heading" id="newest-quizzes">
        <h2 class="article-section-heading" id="newest-heading">新着記事</h2>
        <ArticleFeed quizzes={newestQuizzes} />
      </section>
    {/if}

    <!-- 広告枠3: 新着 と 下部ボタンの間 -->
    <div class="corner-ad"><AdSense slot="1724332823" /></div>

    <div class="category-more">
      <a class="category-more__btn category-more__btn--primary" href="/articles">全記事一覧へ</a>
      <a class="category-more__btn" href="/categories">カテゴリー一覧を見る</a>
    </div>
  </CategoryBrowse>
</div>

<style>
  .home-page {
    grid-template-columns: minmax(0, 1fr);
    display: grid;
    gap: 24px;
    overflow-x: clip;
  }

  /* 初級・中級・上級：PC・スマホとも現行の記事カードのまま、縦に3ブロック */
  .levels__grid {
    display: grid;
    gap: 16px;
  }

  .level-block__head {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 4px 0 6px;
    border-bottom: 2px solid #f3d9a4;
  }

  .level-block__name {
    font-size: 1.125rem;
    font-weight: 800;
    line-height: 1.4;
  }

  .level-block__stars {
    color: #ed9200;
    font-size: 0.8125rem;
    letter-spacing: 1px;
  }

  .level-block--beginner .level-block__head {
    border-bottom-color: #f6dfa8;
  }

  .level-block--intermediate .level-block__head {
    border-bottom-color: #f3c377;
  }

  .level-block--advanced .level-block__head {
    border-bottom-color: #e9a25a;
  }
</style>
