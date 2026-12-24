<script>
  import CategoryBrowse from '$lib/components/CategoryBrowse.svelte';
  export let data;
  import ArticleFeed from '$lib/components/ArticleFeed.svelte';
  import Pagination from '$lib/components/Pagination.svelte';

  // ページング遷移（?page=）でも一覧が更新されるようリアクティブに参照する
  $: quizzes = Array.isArray(data?.quizzes) ? data.quizzes : [];
  $: pagination = data?.pagination ?? null;

</script>

<div class="quiz-index">
  <div class="section-header">
    <h1 class="article-section-heading">クイズ一覧</h1>
  </div>

  <CategoryBrowse>
    {#if !quizzes || quizzes.length === 0}
      <p>まだクイズが投稿されていません。</p>
    {:else}
      <ArticleFeed {quizzes} />

      {#if pagination?.totalPages > 1}
        <Pagination
          basePath={pagination?.basePath ?? '/quiz'}
          currentPage={pagination?.currentPage ?? 1}
          totalPages={pagination?.totalPages ?? 1}
          totalCount={pagination?.totalCount ?? quizzes.length}
          pageSize={pagination?.pageSize ?? 12}
        />
      {/if}
    {/if}
  </CategoryBrowse>
</div>

<style>
  .section-header {
    margin-bottom: 24px;
  }
</style>
