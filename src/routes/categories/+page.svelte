<script>
  import CategoryBrowse from '$lib/components/CategoryBrowse.svelte';
  import AdSense from '$lib/components/AdSense.svelte';
  import { createSanityImageSet } from '$lib/utils/images.js';

  export let data;

  // カード用の簡潔な1行説明（未定義のカテゴリは Sanity の description を使う）
  const SHORT_DESCRIPTIONS = {
    'matchstick-quiz': '1本動かして式を直す',
    'difficult-kanji': '難しい漢字の読みを当てる',
    'math-quiz': 'スピード計算で頭を鍛える',
    'formula-puzzle': '4つの数字で目標の数を作る',
    'mushikui-quiz': '式の□に入る数字を推理する',
    'yoji-quiz': '□を埋めて四字熟語を完成',
    'anagram-quiz': '文字を並べ替えて言葉に',
    'crossword-quiz': '共通の漢字で熟語を作る',
    'number-quiz': '鶴亀算など数字の推理問題',
    'geometry-quiz': '面積や角度を求める図形問題',
    'jukugo-anaume-quiz': '？の漢字で4つの熟語を作る',
    'kanji-spot-quiz': 'よく似た漢字の中の1字を探す',
  };

  const FALLBACK_IMAGE = '/logo.svg';
  const IMAGE_SIZES = '(min-width: 800px) 106px, (max-width: 373px) 30vw, 112px';

  const buildImage = (thumbnail) =>
    createSanityImageSet(thumbnail ?? FALLBACK_IMAGE, {
      // 高さは指定せず縦横比を保つ（16:9 以外の画像も切り取らずに contain で収める）
      width: 240,
      quality: 75,
      fallbackUrl: thumbnail?.asset?.url ?? FALLBACK_IMAGE,
    });

  $: cards = (Array.isArray(data?.categories) ? data.categories : []).map((category) => ({
    ...category,
    summary: SHORT_DESCRIPTIONS[category.slug] ?? category.description ?? '',
    image: buildImage(category.thumbnail),
  }));
</script>

<div class="home-page">
  <!-- カテゴリー一覧: 先頭の広告 -->
  <AdSense slot="5756190566" />

  <CategoryBrowse>
    <section class="home-section" aria-labelledby="cat-heading" id="category-list">
      <h1 class="article-section-heading" id="cat-heading">カテゴリー一覧</h1>

      {#if cards.length}
        <div class="cat-grid">
          {#each cards as card, index (card.slug)}
            <article class="cat-card">
              <a class="cat-card__link" href={`/category/${card.slug}`}>
                <div class="cat-card__image">
                  {#if card.image?.src}
                    <img
                      src={card.image.src}
                      srcset={card.image.srcset}
                      sizes={card.image.srcset ? IMAGE_SIZES : undefined}
                      alt=""
                      loading={index < 6 ? 'eager' : 'lazy'}
                      decoding="async"
                      width="240"
                      height="135"
                    />
                  {/if}
                </div>
                <div class="cat-card__body">
                  <h2 class="cat-card__name">{card.title}</h2>
                  {#if card.summary}
                    <p class="cat-card__desc">{card.summary}</p>
                  {/if}
                  <p class="cat-card__meta">
                    <span class="cat-card__count">全{card.quizCount}問</span>
                    <span class="cat-card__more">問題を見る ›</span>
                  </p>
                </div>
              </a>
            </article>
          {/each}
        </div>
      {:else}
        <p class="empty-message">
          カテゴリーを読み込めませんでした。時間をおいてもう一度お試しください。
        </p>
      {/if}
    </section>

    <!-- 下部の広告枠 -->
    <div class="corner-ad"><AdSense slot="1724332823" /></div>

    <div class="category-more">
      <a class="category-more__btn category-more__btn--primary" href="/articles">全記事一覧へ</a>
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

  .cat-grid {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 12px;
    margin-top: 16px;
  }

  .cat-card {
    min-width: 0;
    border: 1px solid #dce0e5;
    border-radius: 8px;
    background: #fff;
  }

  .cat-card__link {
    display: grid;
    grid-template-columns: min(30vw, 112px) minmax(0, 1fr);
    align-items: center;
    gap: 12px;
    height: 100%;
    padding: 12px;
    color: inherit;
    text-decoration: none;
  }

  .cat-card__link:hover .cat-card__name,
  .cat-card__link:focus-visible .cat-card__name {
    text-decoration: underline;
  }

  .cat-card__image {
    aspect-ratio: 16 / 9;
    background: #f5f6f8;
  }

  .cat-card__image img {
    width: 100%;
    height: 100%;
    object-fit: contain;
  }

  .cat-card__body {
    min-width: 0;
  }

  .cat-card__name {
    font-size: 1rem;
    font-weight: 700;
    line-height: 1.45;
  }

  .cat-card__desc {
    margin-top: 2px;
    color: #555f6e;
    font-size: 0.8125rem;
    line-height: 1.5;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .cat-card__meta {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 8px;
    margin-top: 4px;
    font-size: 0.8125rem;
    line-height: 1.5;
  }

  .cat-card__count {
    color: #6b7280;
  }

  .cat-card__more {
    color: #884000;
    font-weight: 700;
    white-space: nowrap;
  }

  @media (min-width: 800px) {
    .cat-grid {
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 16px;
    }

    .cat-card__link {
      grid-template-columns: 106px minmax(0, 1fr);
    }
  }
</style>
