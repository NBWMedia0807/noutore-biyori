<script>
  export let as = 'div';
  export let gap = 16;
  export let compact = false;
</script>

<div class="article-grid-container">
  <svelte:element this={as} class="article-grid" class:compact style:gap={`${gap}px`}>
    <slot />
  </svelte:element>
</div>

<style>
  .article-grid-container {
    container: article-grid / inline-size;
  }

  .article-grid {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
  }

  @container article-grid (min-width: 416px) {
    .article-grid.compact {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }

    .compact > :global(:only-child) {
      grid-column: 1 / -1;
    }
  }

  @container article-grid (min-width: 500px) {
    .article-grid:not(.compact) {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }

  @container article-grid (min-width: 1020px) {
    .article-grid:not(.compact) {
      grid-template-columns: repeat(4, minmax(0, 1fr));
    }
  }
</style>
