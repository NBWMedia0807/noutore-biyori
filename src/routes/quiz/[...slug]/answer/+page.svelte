<script>
  import RelatedQuizSection from '$lib/components/RelatedQuizSection.svelte';
  import AdSense from '$lib/components/AdSense.svelte';
  import { createSanityImageSet } from '$lib/utils/images.js';
  import { sendEvent } from '$lib/ga';
  import { quizHref } from '$lib/utils/quizLinks.js';

  export let data;
  const { quiz } = data;
  $: nextChallenge = data.nextChallenge;
  const relatedQuizzes = Array.isArray(data?.related) ? data.related : [];
  const relatedFallback = quiz?.answerImage?.asset?.url ?? '/logo.svg';

  const nextChallengeImageSource = (challenge) =>
    challenge?.problemImage?.asset
      ? challenge.problemImage
      : challenge?.mainImage?.asset
        ? challenge.mainImage
        : challenge?.answerImage?.asset
          ? challenge.answerImage
          : null;

  $: nextChallengeThumb = (() => {
    const image = nextChallengeImageSource(nextChallenge);
    if (!image?.asset) return null;
    const set = createSanityImageSet(image, {
      width: 72,
      height: 72,
      quality: 70,
      fallbackUrl: image.asset.url || relatedFallback
    });
    return set?.src ? set : null;
  })();


  // 正解画像: 原寸URL直貼りをやめ、Sanity変換（リサイズ + auto format）に統一
  const answerImageSet = quiz?.answerImage?.asset
    ? createSanityImageSet(quiz.answerImage, {
        width: 960,
        quality: 80,
        fallbackUrl: quiz.answerImage.asset.url
      })
    : null;
  const answerImageDimensions =
    quiz?.answerImage?.asset?.metadata?.dimensions ?? { width: 960, height: 540 };

  const closingDefault =
    'このシリーズは毎日更新。明日も新作を公開します。ブックマークしてまた挑戦してください！';

  const escapeHtml = (value) =>
    value
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');

  const toHtml = (content) => {
    if (!content) return '';
    if (typeof content === 'string') return content;
    if (Array.isArray(content)) {
      const blocks = content
        .filter((block) => block?._type === 'block')
        .map((block) =>
          (block?.children ?? [])
            .filter((child) => child?._type === 'span' && typeof child.text === 'string')
            .map((child) => escapeHtml(child.text))
            .join('')
        )
        .filter((text) => typeof text === 'string' && text.trim().length > 0)
        .map((text) => `<p>${text.replace(/\n/g, '<br />')}</p>`);
      return blocks.join('');
    }
    if (content?._type === 'block') {
      return toHtml([content]);
    }
    return '';
  };

  const toPlainText = (content) => {
    if (!content) return '';
    if (typeof content === 'string') return content;
    if (Array.isArray(content)) {
      return content
        .filter((block) => block?._type === 'block')
        .map((block) =>
          (block?.children ?? [])
            .filter((child) => child?._type === 'span' && typeof child.text === 'string')
            .map((child) => child.text)
            .join('')
        )
        .filter((text) => typeof text === 'string' && text.trim().length > 0)
        .join('\n');
    }
    if (content?._type === 'block') {
      return toPlainText([content]);
    }
    return '';
  };

  const answerHtml = toHtml(quiz?.answerExplanation);
  const closingText = (() => {
    const text = toPlainText(quiz?.closingMessage);
    return text.trim().length ? text.trim() : closingDefault;
  })();
  // 問題ページへは canonical（/category/[cat]/[slug]）で直接戻り、308リダイレクトを回避する
  const questionPath = quizHref(quiz);
</script>

<main class="answer-page hide-chrome">
  <header class="quiz-header">
    <p class="quiz-meta" aria-hidden="true">答え合わせ</p>
    {#if quiz.category?.title && quiz.category?.slug}
      <a class="category-chip" href={`/category/${quiz.category.slug}`}>{quiz.category.title}</a>
    {/if}
    <h1 class="quiz-title">{quiz.title}｜正解</h1>
  </header>

  {#if answerImageSet?.src}
    <div class="answer-image">
      <img
        src={answerImageSet.src}
        srcset={answerImageSet.srcset}
        sizes="(min-width: 768px) 720px, 100vw"
        alt="正解画像"
        loading="lazy"
        decoding="async"
        width={Math.round(answerImageDimensions.width)}
        height={Math.round(answerImageDimensions.height)}
      />
    </div>
  {/if}

  <div class="image-ad">
    <!-- 必須配信枠は高さを予約し、広告読み込み時のレイアウトシフトを防ぐ -->
    <AdSense slot="4170928887" minHeight={250} showLabel />
  </div>

  {#if answerHtml}
    <section class="answer-explanation content-card">
      <div class="section-header">
        <h2>解説</h2>
      </div>
      <div class="section-body">{@html answerHtml}</div>
    </section>
  {/if}

  <p class="answer-note">※複数の正解を持つ場合もございます。あくまでも一例のご紹介に留まることを、ご了承ください。</p>

  {#if nextChallenge}
    <section class="next-challenge">
      <h2 class="next-challenge__title">さらにもう一問！</h2>
      <a
        href={quizHref(nextChallenge)}
        class="action-button next-challenge__button"
        on:click={() =>
          sendEvent('next_challenge_click', {
            next_quiz_slug: nextChallenge.slug,
            category_slug: nextChallenge.category.slug,
            source: 'answer_page',
          })}
      >
        {#if nextChallengeThumb}
          <img
            class="next-challenge__thumb"
            src={nextChallengeThumb.src}
            srcset={nextChallengeThumb.srcset}
            sizes="72px"
            alt=""
            width="72"
            height="72"
            loading="lazy"
            decoding="async"
          />
        {/if}
        <span class="next-challenge__label">
          {nextChallenge.title}
          <span aria-hidden="true">→</span>
        </span>
      </a>
    </section>
  {/if}

  <nav class="back-nav">
    <a class="action-button secondary" href={questionPath}>
      <span aria-hidden="true">←</span>
      問題ページに戻る
    </a>
  </nav>

  <!-- 誤クリック対策: ボタンと後続の広告の間に余白を確保 -->
  <div class="cta-ad-spacer" aria-hidden="true"></div>

  <div class="ad-buffer">
    <AdSense slot="3921249196" showLabel />
  </div>

  <section class="closing">
    <div class="closing-card">
      <p>{closingText || closingDefault}</p>
    </div>
  </section>

  <!-- 正解ページ: 締めの後の広告（ボタン・次問カードから離す） -->
  <div class="ad-buffer">
    <AdSense slot="5428887502" />
  </div>

  <RelatedQuizSection
    quizzes={relatedQuizzes}
    fallbackImageUrl={relatedFallback}
    headingId="related-answer-heading"
  />

  <!-- 正解ページ: 関連記事の後の広告 -->
  <div class="ad-buffer">
    <AdSense slot="1724332823" />
  </div>

  {#if data.arithmeticLinks?.length}
    <section class="arithmetic-links" aria-labelledby="arithmetic-links-heading">
      <h2 id="arithmetic-links-heading">ほかの計算クイズに挑戦</h2>
      <ul>
        {#each data.arithmeticLinks as link}
          <li><a href={quizHref(link)}>{link.title}</a></li>
        {/each}
      </ul>
    </section>
  {/if}
</main>

<style>
  .arithmetic-links {
    margin-top: 24px;
  }

  .arithmetic-links li + li {
    margin-top: 8px;
  }

  .answer-page {
    max-width: 820px;
    margin: 24px auto 56px;
    padding: 0 16px 32px;
    display: flex;
    flex-direction: column;
    gap: 24px;
    overflow-x: clip; /* フルブリード広告のはみ出しを許容 */
  }

  .quiz-header {
    text-align: center;
    background: linear-gradient(135deg, rgba(255, 237, 213, 0.72), rgba(255, 255, 255, 0.94));
    border-radius: 24px;
    padding: 28px 24px 32px;
    box-shadow: 0 18px 45px rgba(251, 146, 60, 0.18);
    border: 1px solid rgba(253, 186, 116, 0.35);
    backdrop-filter: blur(4px);
  }

  .quiz-meta {
    font-size: 0.85rem;
    letter-spacing: 0.08em;
    color: #9a3412;
    font-weight: 700;
    margin-bottom: 8px;
  }

  .category-chip {
    display: inline-flex;
    align-items: center;
    min-height: 44px;
    margin-bottom: 8px;
    padding: 0.3rem 1rem;
    border: 1px solid #f59e0b;
    border-radius: 999px;
    background: #fef3c7;
    color: #78350f;
    font-size: 1rem;
    font-weight: 800;
    text-decoration: none;
  }

  .category-chip:hover,
  .category-chip:focus-visible {
    text-decoration: underline;
  }

  .quiz-title {
    font-size: clamp(1.7rem, 3.8vw, 2.35rem);
    line-height: 1.4;
    margin-bottom: 12px;
    color: #7c2d12;
    font-weight: 800;
  }

  .answer-image + .image-ad {
    /* ページの gap（最小20px）と合わせ、画像から48px以上空ける */
    padding-top: 28px;
  }

  .answer-image {
    margin: 0 auto;
    text-align: center;
    background: linear-gradient(135deg, rgba(255, 255, 255, 0.7), rgba(255, 247, 237, 0.92));
    padding: 18px;
    border-radius: 24px;
    box-shadow: 0 12px 32px rgba(251, 191, 36, 0.18);
    border: 1px solid rgba(254, 215, 170, 0.45);
  }

  .answer-image img {
    display: block;
    width: 100%;
    height: auto;
    border-radius: 18px;
    box-shadow: 0 10px 25px rgba(248, 113, 113, 0.16);
  }

  .content-card {
    background: var(--white);
    border-radius: 24px;
    padding: 28px 24px;
    box-shadow: 0 18px 45px rgba(15, 23, 42, 0.08);
    border: 1px solid rgba(248, 196, 113, 0.28);
  }

  .section-header {
    margin-bottom: 16px;
  }

  .section-header h2 {
    font-size: 1.25rem;
    color: #b91c1c;
    font-weight: 700;
    margin: 0;
  }

  .section-body :global(p) {
    margin-bottom: 1em;
    line-height: 1.85;
    font-size: 1.05rem;
  }

  .section-body :global(p:last-child) {
    margin-bottom: 0;
  }

  .answer-note {
    font-size: 0.85rem;
    color: #6b7280;
    line-height: 1.7;
    text-align: center;
    margin: 0;
  }

  .action-button {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 0.6rem;
    padding: 0.85rem 2.4rem;
    border-radius: 999px;
    border: none;
    text-decoration: none;
    font-weight: 700;
    letter-spacing: 0.02em;
    font-size: 1.05rem;
    background: linear-gradient(135deg, #facc15, #f97316);
    color: #78350f;
    box-shadow: 0 18px 32px rgba(249, 115, 22, 0.28);
    transition:
      transform 0.2s ease,
      box-shadow 0.2s ease,
      filter 0.2s ease;
  }

  .action-button:hover {
    transform: translateY(-2px);
    box-shadow: 0 22px 36px rgba(234, 88, 12, 0.32);
    filter: brightness(1.03);
  }

  .action-button:active {
    transform: translateY(0);
    box-shadow: 0 12px 24px rgba(234, 88, 12, 0.24);
  }

  .secondary {
    background: linear-gradient(135deg, #fde68a, #fbbf24);
    color: #92400e;
    box-shadow: 0 16px 28px rgba(250, 204, 21, 0.26);
  }

  .back-nav {
    display: flex;
    justify-content: center;
  }

  .back-nav .action-button {
    width: 100%;
  }

  .closing {
    margin: 0;
  }

  .closing-card {
    background: linear-gradient(135deg, rgba(255, 255, 255, 0.88), rgba(255, 248, 227, 0.94));
    border-radius: 22px;
    padding: 24px 22px;
    text-align: center;
    box-shadow: 0 16px 36px rgba(15, 23, 42, 0.08);
    border: 1px solid rgba(254, 215, 170, 0.35);
    color: #92400e;
    line-height: 1.8;
    white-space: pre-line;
  }

  /* ── さらにもう一問 ─────────────────── */
  .next-challenge {
    background: #fffef6;
    border-radius: 24px;
    padding: 28px 24px 32px;
    box-shadow: 0 18px 45px rgba(249, 115, 22, 0.14);
    border: 1px solid rgba(248, 196, 113, 0.35);
    /* 画像下広告・解説が空でも「さらにもう一問」が広告に密着しないよう余白 */
    margin-top: 24px;
  }

  .next-challenge__title {
    text-align: center;
    font-size: 1.35rem;
    font-weight: 800;
    margin: 0 0 20px;
    color: #9a3412;
  }

  .next-challenge__button {
    width: 100%;
    min-height: 72px;
    font-size: 1.125rem;
    white-space: normal;
    text-align: left;
    background: linear-gradient(135deg, #facc15, #f97316);
    color: #78350f;
    gap: 12px;
    padding: 8px 16px 8px 8px;
  }

  .next-challenge__thumb {
    width: 72px;
    height: 72px;
    flex-shrink: 0;
    border-radius: 12px;
    object-fit: cover;
    background: #fff;
  }

  .next-challenge__label {
    flex: 1;
    min-width: 0;
  }

  /* 広告がまだ表示されていない（読み込み中／未配信）枠が
     上下それぞれの flex gap を確保して二重の余白になるのを防ぐ（トルツメ）。
     高さ予約済み（.ad-reserved）の枠は常にスペースを確保するため対象外 */
  .answer-page > :global(.adsense-container:not(.revealed):not(.ad-reserved)) {
    margin-top: -24px;
  }

  .cta-ad-spacer {
    min-height: 48px;
  }

  /* ボタン・カード近くの広告枠。上下に余白を確保し、未表示時の負マージン（トルツメ）も
     適用しない（表示後に広告がボタンやカードへ寄るのを防ぐ）。未配信なら枠ごと畳む */
  .ad-buffer {
    padding-block: 24px;
  }

  .ad-buffer:has(:global(ins.adsbygoogle[data-ad-status='unfilled'])),
  .ad-buffer:has(:global(.adsense-container.ad-collapsed)),
  .image-ad:has(:global(ins.adsbygoogle[data-ad-status='unfilled'])),
  .image-ad:has(:global(.adsense-container.ad-collapsed)) {
    display: none;
    padding: 0;
    margin: 0;
  }


  @media (max-width: 640px) {
    .answer-page {
      margin-top: 16px;
      gap: 20px;
    }

    .answer-page > :global(.adsense-container:not(.revealed):not(.ad-reserved)) {
      margin-top: -20px;
    }

    .quiz-header {
      padding: 24px 18px 28px;
    }

    .content-card {
      padding: 24px 18px;
    }

    .action-button {
      width: 100%;
      padding-inline: 1.8rem;
    }
  }

</style>
