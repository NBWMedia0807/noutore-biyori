<script>
  import { page } from '$app/stores';

  $: categories = $page.data.globalNav ?? [];
</script>

<div class="category-browse" class:has-categories={categories.length > 0}>
  <div class="category-browse__content"><slot /></div>

  {#if categories.length}
    <aside class="category-browse__sidebar">
      <nav aria-label="カテゴリ一覧">
        <h2 class="article-section-heading">カテゴリ一覧</h2>
        <ul>
          {#each categories as category (category.slug)}
            {@const href = `/category/${category.slug}`}
            <li>
              <a {href} aria-current={$page.url.pathname === href ? 'page' : undefined}>
                {category.title}
              </a>
            </li>
          {/each}
        </ul>
      </nav>
    </aside>
  {/if}
</div>

<style>
  .category-browse__content {
    min-width: 0;
  }

  .category-browse__sidebar {
    display: none;
  }

  @media (min-width: 900px) {
    .has-categories {
      display: grid;
      grid-template-columns: minmax(0, 1fr) 220px;
      gap: 38px;
    }

    .category-browse__sidebar {
      display: block;
    }

    .category-browse__sidebar ul {
      list-style: none;
    }

    .category-browse__sidebar a {
      display: flex;
      align-items: center;
      min-height: 44px;
      border-bottom: 1px solid #dce0e5;
      text-decoration: none;
    }

    .category-browse__sidebar a:hover,
    .category-browse__sidebar a[aria-current='page'] {
      color: #884000;
      text-decoration: underline;
    }
  }
</style>
