<script>
  import CategoryBrowse from '$lib/components/CategoryBrowse.svelte';
  import Pagination from '$lib/components/Pagination.svelte';
  import AdSense from '$lib/components/AdSense.svelte';
  import ArticleFeed from '$lib/components/ArticleFeed.svelte';

  export let data;

  let newestQuizzes = [];
  let categorySections = [];
  let pagination = null;
  let pageSize = 12;
  let hasNewest = false;

  $: categorySections = Array.isArray(data?.categories)
    ? data.categories.filter(
        (section) => Array.isArray(section?.quizzes) && section.quizzes.length > 0
      )
    : [];

  $: pagination = data?.pagination ?? null;

  // サーバー側ページングを尊重。未設定時は12件を既定値に。
  $: pageSize = (() => {
    const candidate = Number(pagination?.pageSize);
    if (!Number.isFinite(candidate)) return 12;
    const normalized = Math.max(1, Math.trunc(candidate));
    return normalized;
  })();

  // data.newestは「現在ページ分」を受け取り表示（クライアント側でのsliceはしない）
  $: newestQuizzes = Array.isArray(data?.newest) ? data.newest : [];
  $: hasNewest = newestQuizzes.length > 0;
</script>

<div class="home-page">
  <!-- TOPページ: 新着クイズ上の広告 -->
  <AdSense slot="5756190566" />

  <CategoryBrowse>
    {#if hasNewest}
      <section class="home-section" aria-labelledby="newest-heading" id="newest-quizzes">
        <h2 class="article-section-heading" id="newest-heading">新着クイズ</h2>
        <ArticleFeed quizzes={newestQuizzes} priorityFirst />

        {#if pagination?.totalPages > 1}
          <Pagination
            basePath={pagination?.basePath ?? '/'}
            currentPage={pagination?.currentPage ?? 1}
            totalPages={pagination?.totalPages ?? 1}
            totalCount={pagination?.totalCount ?? newestQuizzes.length}
            {pageSize}
          />
        {/if}
      </section>
    {/if}

    {#if categorySections.length}
      <section class="home-section" aria-labelledby="category-heading">
        <div class="section-header">
          <h2 class="article-section-heading" id="category-heading">カテゴリ別クイズ</h2>
          <p>得意なジャンルを選んで、レベルに合わせて問題を探しましょう。</p>
        </div>

        <div class="category-groups">
          {#each categorySections as section (section.slug)}
            <section class="category-group">
              <div class="category-group__header">
                <h3>{section.title}</h3>
                <p>{section.overview}</p>
                <p class="category-group__count">公開中 {section.quizCount}問</p>
              </div>

              <ArticleFeed quizzes={section.quizzes.slice(0, 2)} />

              <div class="category-group__footer">
                <a class="category-link" href={`/category/${section.slug}`}>
                  カテゴリのクイズをもっと見る
                  <span aria-hidden="true">→</span>
                </a>
              </div>
            </section>
          {/each}
        </div>
      </section>
    {/if}
  </CategoryBrowse>
</div>

<style>
  .home-page {
    grid-template-columns: minmax(0, 1fr);
    display: grid;
    gap: 32px;
    overflow-x: clip;
  }

  .home-section + .home-section {
    margin-top: 40px;
  }

  .section-header p {
    margin-top: 12px;
  }

  .category-group {
    margin-top: 28px;
  }

  .category-group__header p {
    color: #555f6e;
  }

  .category-link {
    display: inline-flex;
    align-items: center;
    gap: 0.5rem;
    min-height: 44px;
    color: #884000;
    font-weight: 700;
    text-underline-offset: 0.2em;
  }
</style>
