<script>
  import ArticleFeed from '$lib/components/ArticleFeed.svelte';

  export let quizzes = [];
  export let headingId = 'related-heading';
  export let headingText = '関連記事';

  const MAX_ITEMS = 12;

  $: items = Array.isArray(quizzes)
    ? quizzes.filter((quiz) => quiz?.slug).slice(0, MAX_ITEMS)
    : [];
  $: hasItems = items.length > 0;
</script>

{#if hasItems}
  <section class="related-section" aria-labelledby={headingId}>
    <h2 class="article-section-heading" id={headingId}>{headingText}</h2>
    <ArticleFeed quizzes={items} />
  </section>
{/if}
