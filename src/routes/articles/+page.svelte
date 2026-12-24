<script>
  import { goto } from '$app/navigation';
  import CategoryBrowse from '$lib/components/CategoryBrowse.svelte';
  import ArticleFeed from '$lib/components/ArticleFeed.svelte';
  import Pagination from '$lib/components/Pagination.svelte';
  import AdSense from '$lib/components/AdSense.svelte';

  export let data;

  const toList = (value) => (Array.isArray(value) ? value : []);
  const categoryHref = (slug) =>
    slug ? `/articles?category=${encodeURIComponent(slug)}` : '/articles';

  $: items = toList(data?.items);
  $: categories = toList(data?.categories);
  $: activeSlug = data?.activeCategory?.slug ?? '';
  $: totalCount = typeof data?.totalCount === 'number' ? data.totalCount : items.length;
  $: pagination = data?.pagination ?? null;
  $: paginationBasePath = pagination?.basePath ?? categoryHref(activeSlug);

  const handleCategoryChange = (event) => {
    goto(categoryHref(event.currentTarget.value));
  };
</script>

<div class="home-page">
  <!-- 全記事一覧: 先頭の広告 -->
  <AdSense slot="5756190566" />

  <CategoryBrowse>
    <section class="home-section" aria-labelledby="all-heading" id="all-articles">
      <div class="section-heading-row">
        <h1 class="article-section-heading" id="all-heading">全記事一覧</h1>
        <span class="list-count">全{totalCount}件</span>
      </div>

      {#if categories.length}
        <!-- PC（800px以上）：2行のピルで絞り込み -->
        <nav class="filter-pills" aria-label="カテゴリで絞り込む">
          <ul class="filter-pills__list">
            <li>
              <a class="filter-pill" href="/articles" aria-current={activeSlug ? undefined : 'page'}
                >すべて</a
              >
            </li>
            {#each categories as category (category.slug)}
              <li>
                <a
                  class="filter-pill"
                  href={categoryHref(category.slug)}
                  aria-current={activeSlug === category.slug ? 'page' : undefined}
                  >{category.title}</a
                >
              </li>
            {/each}
          </ul>
        </nav>

        <!-- スマホ（799px以下）：1行のセレクトで絞り込み -->
        <div class="filter-select">
          <label class="filter-select__label" for="filter-category">カテゴリで絞り込む</label>
          <select
            class="filter-select__control"
            id="filter-category"
            value={activeSlug}
            on:change={handleCategoryChange}
          >
            <option value="">すべて</option>
            {#each categories as category (category.slug)}
              <option value={category.slug}>{category.title}</option>
            {/each}
          </select>
        </div>
      {/if}

      {#if items.length}
        <ArticleFeed quizzes={items} priorityFirst />
      {:else}
        <p class="empty-message">記事が見つかりませんでした。</p>
      {/if}

      {#if pagination?.totalPages > 1}
        <Pagination
          basePath={paginationBasePath}
          currentPage={pagination?.currentPage ?? 1}
          totalPages={pagination?.totalPages ?? 1}
          totalCount={pagination?.totalCount ?? totalCount}
          pageSize={pagination?.pageSize ?? 12}
        />
      {/if}
    </section>

    <!-- 下部の広告枠 -->
    <div class="corner-ad"><AdSense slot="1724332823" /></div>

    <div class="category-more">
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

  .empty-message {
    margin-top: 16px;
    color: #555f6e;
  }

  .filter-pills {
    margin-top: 12px;
  }

  .filter-pills__list {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    list-style: none;
  }

  .filter-pills__list > li {
    flex: 0 0 auto;
  }

  .filter-pill {
    display: inline-flex;
    align-items: center;
    min-height: 32px;
    padding: 0 12px;
    border: 1px solid #dce0e5;
    border-radius: 999px;
    background: #fff;
    color: #1f2937;
    font-size: 0.8125rem;
    font-weight: 700;
    text-decoration: none;
    white-space: nowrap;
  }

  .filter-pill:hover {
    border-color: #ed9200;
    color: #884000;
  }

  .filter-pill[aria-current='page'] {
    border-color: #ed9200;
    background: #fff8e6;
    color: #884000;
  }

  .filter-select {
    display: flex;
    align-items: center;
    gap: 10px;
    margin-top: 14px;
  }

  .filter-select__label {
    flex: 0 0 auto;
    color: #555f6e;
    font-size: 0.875rem;
    font-weight: 700;
    white-space: nowrap;
  }

  .filter-select__control {
    flex: 1 1 auto;
    min-width: 0;
    width: 100%;
    height: 44px;
    padding: 0 40px 0 12px;
    border: 1px solid #dce0e5;
    border-radius: 8px;
    background: #fff
      url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='8' viewBox='0 0 12 8'%3E%3Cpath d='M1 1.5l5 5 5-5' fill='none' stroke='%23555f6e' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E")
      no-repeat right 14px center;
    color: #1f2937;
    font: inherit;
    font-size: 1rem;
    line-height: 1.4;
    -webkit-appearance: none;
    appearance: none;
    cursor: pointer;
  }

  .filter-select__control:hover {
    border-color: #ed9200;
  }

  .filter-select__control:focus-visible {
    outline: 2px solid var(--primary-yellow);
    outline-offset: 2px;
  }

  @media (max-width: 799px) {
    .filter-pills {
      display: none;
    }
  }

  @media (min-width: 800px) {
    .filter-select {
      display: none;
    }
  }
</style>
