<script>
  import { createSanityImageSet } from '$lib/utils/images.js';
  import { resolvePublishedDate, formatPublishedDateLabel } from '$lib/utils/publishedDate.js';
  import { quizHref } from '$lib/utils/quizLinks.js';

  export let quiz = {};
  export let fallbackImageUrl = '/logo.svg';
  export let priority = false;
  export let compactThumbnail = false;

  const imageSizes = '(min-width: 800px) 160px, (max-width: 389px) 30vw, 117px';

  const FALLBACK_IMAGE = '/logo.svg';

  // 一覧と次の問題で返る Sanity の画像参照形式を扱う。
  const pickImageSource = (item) =>
    [item?.image, item?.problemImage, item?.mainImage, item?.answerImage]
      .find((image) => image?.asset?._ref || image?.asset?._id) ?? null;

  // URLフォールバック（どれかのasset.url or 手動URL）
  const pickFallbackUrl = (item) =>
    item?.image?.asset?.url ||
    item?.problemImage?.asset?.url ||
    item?.mainImage?.asset?.url ||
    item?.answerImage?.asset?.url ||
    item?.thumbnailUrl ||
    fallbackImageUrl ||
    FALLBACK_IMAGE;

  const buildImageSet = (item, compact) => {
    if (!item) return null;
    const fallback = pickFallbackUrl(item);
    const source = pickImageSource(item);
    const builderSource = source ?? fallback;
    if (!builderSource && !fallback) return null;
    return createSanityImageSet(builderSource, {
      width: compact ? 160 : 320,
      height: compact ? 90 : undefined,
      quality: compact ? 70 : 80,
      fallbackUrl: fallback,
    });
  };

  const pickDimensions = (item) => {
    const source = pickImageSource(item);
    return source?.asset?.metadata?.dimensions ?? { width: 600, height: 360 };
  };

  $: imageSet = buildImageSet(quiz, compactThumbnail);
  $: dimensions = compactThumbnail ? { width: 160, height: 90 } : pickDimensions(quiz);
  // canonical（/category/[cat]/[slug]）へ直接リンクし、308リダイレクトを回避する
  $: href = quizHref(quiz);
  $: title = quiz?.title ?? '脳トレ問題';
  $: categoryTitle = quiz?.category?.title ?? quiz?.categoryTitle ?? '';
  $: publishContext = quiz?.slug ?? quiz?.id ?? 'article-card';
  $: publishedDate = resolvePublishedDate(quiz, publishContext) ?? '';
  $: formattedDate = formatPublishedDateLabel(publishedDate, { context: publishContext });

</script>

<article class="article-card">
  <a class="article-card__link" {href} on:click>
    {#if imageSet?.src}
      <div class="article-card__image">
        <picture>
          {#if !compactThumbnail && imageSet.avifSrcset}
            <source
              srcset={imageSet.avifSrcset}
              type="image/avif"
              sizes={imageSizes}
            />
          {/if}
          {#if !compactThumbnail && imageSet.webpSrcset}
            <source
              srcset={imageSet.webpSrcset}
              type="image/webp"
              sizes={imageSizes}
            />
          {/if}
          <img
            src={imageSet.src}
            srcset={imageSet.srcset}
            sizes={imageSizes}
            alt=""
            loading={priority ? 'eager' : 'lazy'}
            fetchpriority={priority ? 'high' : 'auto'}
            decoding={priority ? 'sync' : 'async'}
            width={Math.round(dimensions.width)}
            height={Math.round(dimensions.height)}
          />
        </picture>
      </div>
    {/if}
    <div class="article-card__content">
      {#if categoryTitle}
        <p class="article-card__category">{categoryTitle}</p>
      {/if}
      <h3 class="article-card__title">{title}</h3>
      {#if formattedDate}
        <time datetime={publishedDate}>{formattedDate}</time>
      {/if}
    </div>
  </a>
</article>

<style>
  .article-card {
    min-width: 0;
    border-bottom: 1px solid #dce0e5;
  }

  .article-card__link {
    display: grid;
    grid-template-columns: min(30vw, 117px) minmax(0, 1fr);
    align-items: start;
    gap: 13px;
    padding-block: 16px;
    color: inherit;
    text-decoration: none;
  }

  .article-card__link:hover h3,
  .article-card__link:focus-visible h3 {
    text-decoration: underline;
  }

  .article-card__image picture {
    display: block;
    aspect-ratio: 16 / 9;
  }

  .article-card__image img {
    width: 100%;
    height: 100%;
    object-fit: contain;
    background: #f5f6f8;
  }

  .article-card__content {
    grid-column: 2;
    min-width: 0;
    overflow-wrap: anywhere;
  }

  .article-card__category {
    color: #884000;
    font-size: 0.85rem;
    font-weight: 700;
  }

  /* タイトルは最大2行（3行以上は2行目末尾を「…」）。1行でも2行分の高さを確保し、
     全カードの高さを統一する（PC の font-size 変更にも em 指定でそのまま追従） */
  .article-card__title {
    margin-block: 3px;
    font-size: 1rem;
    font-weight: 700;
    line-height: 1.45;
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    overflow: hidden;
    height: calc(1.45em * 2);
  }

  time {
    color: #555f6e;
    font-size: 0.85rem;
  }

  @media (min-width: 800px) {
    .article-card__link {
      grid-template-columns: 160px minmax(0, 1fr);
    }

    .article-card__title {
      font-size: 1.125rem;
    }
  }
</style>
