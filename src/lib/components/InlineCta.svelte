<script>
  import ArticleFeed from '$lib/components/ArticleFeed.svelte';

  export let quizzes = [];

  const MAX_ITEMS = 3;

  $: items = Array.isArray(quizzes)
    ? quizzes.filter((q) => q?.slug).slice(0, MAX_ITEMS)
    : [];
</script>

{#if items.length > 0}
  <aside class="inline-cta" aria-label="同カテゴリの関連記事">
    <h3 class="article-section-heading">こちらの問題もどうぞ</h3>
    <ArticleFeed quizzes={items} />
  </aside>
{/if}

<style>
  .inline-cta {
    margin-block: 24px;
  }
</style>
