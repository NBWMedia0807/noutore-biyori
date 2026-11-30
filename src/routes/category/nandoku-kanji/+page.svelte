<script>
  import CategoryBrowse from '$lib/components/CategoryBrowse.svelte';
  import ArticleFeed from '$lib/components/ArticleFeed.svelte';
  import Pagination from '$lib/components/Pagination.svelte';
  import AdSense from '$lib/components/AdSense.svelte';
  import { resolvePublishedTimestamp } from '$lib/utils/publishedDate.js';

  export let data;

  let category;
  let categoryTitle;
  let slug;
  let newestQuizzes;
  let totalCount;
  let emptyMessage;
  let pagination;
  let pageSize = 12;

  $: category = data?.category ?? null;
  $: categoryTitle = category?.title ?? 'カテゴリ';
  $: slug = category?.slug ?? '';
  $: pagination = data?.pagination ?? null;

  // サーバー側ページングを尊重。未設定時は12件を既定値に。
  $: pageSize = (() => {
    const candidate = Number(pagination?.pageSize);
    if (!Number.isFinite(candidate)) return 12;
    return Math.max(1, Math.trunc(candidate));
  })();

  // newestは現在ページ分をそのまま表示（スライスしない）
  $: newestQuizzes = Array.isArray(data?.newest) ? data.newest : [];
  $: totalCount = typeof data?.totalCount === 'number' ? data.totalCount : newestQuizzes.length;

  $: emptyMessage = categoryTitle
    ? `${categoryTitle}のクイズはまだ公開されていません。`
    : 'このカテゴリのクイズはまだありません。';

  const sortByPublishedAt = (list) =>
    (Array.isArray(list) ? list : [])
      .filter((item) => item?.slug)
      .slice()
      .sort((a, b) => {
        const aContext = a?.slug ?? a?.id ?? 'category';
        const bContext = b?.slug ?? b?.id ?? 'category';
        const aTime = resolvePublishedTimestamp(a, aContext);
        const bTime = resolvePublishedTimestamp(b, bContext);
        const safeA = Number.isFinite(aTime) ? aTime : 0;
        const safeB = Number.isFinite(bTime) ? bTime : 0;
        return safeB - safeA;
      });

  $: sortedNewest = sortByPublishedAt(newestQuizzes);
</script>

{#key slug}
  <section class="category-list-heading" aria-labelledby="category-heading">
    <h1 id="category-heading">{categoryTitle}</h1>
    <div aria-live="polite">公開中 {totalCount}問</div>
  </section>

  <!-- 難読漢字ページ: クイズ一覧上の広告 -->
  <div class="ad-wrapper">
    <AdSense slot="5756190566" />
  </div>

  <CategoryBrowse>
    <div>
      {#if !sortedNewest.length}
        <p class="empty-message">{emptyMessage}</p>
      {:else}
        <h2 class="article-section-heading">新着の{categoryTitle}</h2>
        <ArticleFeed quizzes={sortedNewest} />

        {#if pagination?.totalPages > 1}
          <Pagination
            basePath={pagination?.basePath ?? `/category/nandoku-kanji`}
            currentPage={pagination?.currentPage ?? 1}
            totalPages={pagination?.totalPages ?? 1}
            totalCount={pagination?.totalCount ?? totalCount}
            pageSize={pageSize}
          />
        {/if}
      {/if}
    </div>
  </CategoryBrowse>
{/key}
