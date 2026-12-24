<script>
  import ArticleCard from '$lib/components/ArticleCard.svelte';

  /** 表示する記事（クイズプレビュー）の配列 */
  export let quizzes = [];
  /** 先頭の記事をLCP優先で読み込むか（TOPの新着のみ true 推奨） */
  export let priorityFirst = false;
</script>

<div>
  {#each (Array.isArray(quizzes) ? quizzes : []) as quiz, index (quiz.slug)}
    <ArticleCard {quiz} priority={priorityFirst && index === 0} />
  {/each}
</div>
