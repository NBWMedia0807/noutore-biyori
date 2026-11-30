<script>
  import ArticleCard from '$lib/components/ArticleCard.svelte';
  import ArticleGrid from '$lib/components/ArticleGrid.svelte';

  /** 表示する記事（クイズプレビュー）の配列 */
  export let quizzes = [];
  /** 先頭カードをLCP優先で読み込むか（TOPの新着のみ true 推奨） */
  export let priorityFirst = false;
</script>

<ArticleGrid gap={20}>
  {#each (Array.isArray(quizzes) ? quizzes : []) as quiz, index (quiz.slug)}
    <ArticleCard {quiz} priority={priorityFirst && index === 0} />
  {/each}
</ArticleGrid>
