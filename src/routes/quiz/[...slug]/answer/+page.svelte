<script>
  import ArticleCard from '$lib/components/ArticleCard.svelte';
  import { resolvePublishedDate, formatPublishedDateLabel } from '$lib/utils/publishedDate.js';
  import RelatedQuizSection from '$lib/components/RelatedQuizSection.svelte';
  import AdSense from '$lib/components/AdSense.svelte';
  import GoogleFavorite from '$lib/components/GoogleFavorite.svelte';
  import { createSanityImageSet } from '$lib/utils/images.js';
  import { sendEvent } from '$lib/ga';
  import { quizHref } from '$lib/utils/quizLinks.js';

  export let data;
  const { quiz } = data;
  $: nextChallenge = data.nextChallenge;
  const relatedQuizzes = Array.isArray(data?.related) ? data.related : [];
  const publishedDate = resolvePublishedDate(quiz, quiz.slug);
  const publishedLabel = formatPublishedDateLabel(publishedDate, { context: quiz.slug });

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

  // 締めの一言（closingMessage）は単独のブロックにせず、解説の最後の段落として続ける。
  // 解説にすでに同じ文が入っている記事では二重にしない。解説がない記事では出さない。
  const explanationHtml = toHtml(quiz?.answerExplanation);
  const closingHtml = toHtml(quiz?.closingMessage);
  const closingPlain = toPlainText(quiz?.closingMessage).trim();
  const explanationPlain = toPlainText(quiz?.answerExplanation);
  const answerHtml =
    explanationHtml && closingHtml && !explanationPlain.includes(closingPlain)
      ? explanationHtml + closingHtml
      : explanationHtml;
  // 問題ページへは canonical（/category/[cat]/[slug]）で直接戻り、308リダイレクトを回避する
  const questionPath = quizHref(quiz);
</script>

<article class="answer-page hide-chrome">
  <header class="quiz-header">
    {#if quiz.category?.title && quiz.category?.slug}
      <a class="category-chip" href={`/category/${quiz.category.slug}`}>{quiz.category.title}</a>
    {/if}
    <h1 class="quiz-title">{quiz.title}｜正解</h1>
    {#if publishedLabel}
      <p class="quiz-date">公開日: <time datetime={publishedDate}>{publishedLabel}</time></p>
    {/if}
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

  <!-- 正解画像と広告枠の下、解説の上。広告とは favorite-slot の余白で離す -->
  <div class="favorite-slot">
    <GoogleFavorite source="answer_page" />
  </div>

  {#if answerHtml}
    <section class="answer-explanation">
      <div class="section-header">
        <h2 class="article-section-heading">解説</h2>
      </div>
      <div class="section-body">{@html answerHtml}</div>
    </section>
  {/if}

  {#if quiz?.answerUniquenessVerified !== true}
    <p class="answer-note">※複数の正解を持つ場合もございます。あくまでも一例のご紹介に留まることを、ご了承ください。</p>
  {/if}

  {#if nextChallenge}
    <section class="next-challenge">
      <h2 class="article-section-heading">さらにもう一問！</h2>
      <ArticleCard
        quiz={nextChallenge}
        compactThumbnail
        on:click={() =>
          sendEvent('next_challenge_click', {
            next_quiz_slug: nextChallenge.slug,
            category_slug: nextChallenge.category.slug,
            source: 'answer_page',
          })}
      />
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

  <!-- 正解ページ: 次問リンク・ボタンから離した広告 -->
  <div class="ad-buffer">
    <AdSense slot="5428887502" />
  </div>

  <RelatedQuizSection
    quizzes={relatedQuizzes}
    headingId="related-answer-heading"
  />

  <!-- 正解ページ: 関連記事の後の広告 -->
  <div class="ad-buffer">
    <AdSense slot="1724332823" />
  </div>

  {#if data.arithmeticLinks?.length}
    <section class="arithmetic-links" aria-labelledby="arithmetic-links-heading">
      <h2 class="article-section-heading" id="arithmetic-links-heading">ほかの計算クイズに挑戦</h2>
      <ul>
        {#each data.arithmeticLinks as link}
          <li><a href={quizHref(link)}>{link.title}</a></li>
        {/each}
      </ul>
    </section>
  {/if}
</article>

<style>
  .arithmetic-links {
    margin-top: 24px;
  }

  .arithmetic-links ul {
    list-style: none;
  }

  .arithmetic-links a {
    display: flex;
    align-items: center;
    min-height: 48px;
    padding-block: 8px;
    border-bottom: 1px solid #dce0e5;
    font-weight: 700;
  }

  .answer-page {
    max-width: 762px;
    margin: 24px auto 56px;
    padding: 0 16px 32px;
    display: flex;
    flex-direction: column;
    gap: 24px;
    overflow-x: clip; /* フルブリード広告のはみ出しを許容 */
  }

  .quiz-header {
    padding: 0;
    background: none;
    box-shadow: none;
  }

  .quiz-date {
    color: #555f6e;
    font-size: 0.9rem;
  }

  .category-chip {
    display: inline-flex;
    align-items: center;
    min-height: 44px;
    color: #884000;
    font-weight: 700;
    font-size: 0.9rem;
    text-underline-offset: 0.2em;
  }

  .quiz-title {
    font-size: clamp(1.6rem, 4vw, 2.2rem);
    line-height: 1.45;
    margin: 4px 0 8px;
    overflow-wrap: anywhere;
  }

  .answer-image + .image-ad {
    /* ページの gap（最小20px）と合わせ、画像から48px以上空ける */
    padding-top: 28px;
  }

  /* 広告枠と解説のあいだ。自動広告が案内の箱に寄らないよう、上下に余白を足す */
  .favorite-slot {
    padding-block: 8px;
  }

  .favorite-slot:not(:has(:global(.google-favorite))),
  :global(html.google-favorite-hidden) .favorite-slot {
    display: none;
    padding: 0;
  }

  .answer-image {
    margin-inline: auto;
    width: 100%;
  }

  .answer-image img {
    display: block;
    width: 100%;
    height: auto;
  }

  .section-header {
    margin-bottom: 16px;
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
    min-height: 48px;
    background: linear-gradient(135deg, #facc15, #f97316);
    color: #78350f;
    transition: filter 0.2s ease;
  }

  .action-button:hover {
    filter: brightness(1.03);
  }

  .secondary {
    background: linear-gradient(135deg, #fde68a, #fbbf24);
    color: #92400e;
  }

  .back-nav {
    border-top: 1px solid #dce0e5;
    padding-top: 12px;
    display: flex;
    justify-content: center;
  }

  .back-nav .action-button {
    width: 100%;
  }

  /* ── さらにもう一問 ─────────────────── */
  .next-challenge {
    margin-top: 24px;
  }

  /* 広告がまだ表示されていない（読み込み中／未配信）枠が
     上下それぞれの flex gap を確保して二重の余白になるのを防ぐ（トルツメ）。
     高さ予約済み（.ad-reserved）の枠は常にスペースを確保するため対象外 */
  .answer-page > :global(.adsense-container:not(.revealed):not(.ad-reserved)) {
    margin-top: -24px;
  }

  .cta-ad-spacer {
    min-height: 48px;
    border-top: 1px solid #dce0e5;
  }

  /* 行やボタンの近くの広告枠。上下に余白を確保し、未表示時の負マージン（トルツメ）も
     適用しない（表示後に広告が行やボタンへ寄るのを防ぐ）。未配信なら枠ごと畳む */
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

    .action-button {
      width: 100%;
      padding-inline: 1.8rem;
    }
  }

</style>
