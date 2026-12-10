<script>
  import { createSanityImageSet } from '$lib/utils/images.js';
  import { resolvePublishedDate, formatPublishedDateLabel } from '$lib/utils/publishedDate.js';
  import RelatedQuizSection from '$lib/components/RelatedQuizSection.svelte';
  import InlineCta from '$lib/components/InlineCta.svelte';
  import AdSense from '$lib/components/AdSense.svelte';
  import { quizHref, quizAnswerHref } from '$lib/utils/quizLinks.js';

  export let data;

  let doc;
  let relatedQuizzes = [];
  let nextQuiz;
  let publishContext;
  let publishedAt;
  let publishedLabel;
  let fallbackQuizImage;
  let fallbackImageUrl;
  let problemImageSource;
  let problemImageSet;
  let problemImageDimensions;
  let category;
  let categoryUrl;
  let hasRelated;
  let nextQuizUrl;
  let nextQuizLabel;

  $: doc = data?.doc;
  $: relatedQuizzes = Array.isArray(data?.related) ? data.related : [];
  $: nextQuiz = data?.nextQuiz ?? null;
  $: publishContext = doc?._id ?? doc?.slug ?? 'quiz-detail';
  $: publishedAt = resolvePublishedDate(doc, publishContext) ?? null;
  $: publishedLabel = formatPublishedDateLabel(publishedAt, { context: publishContext });

  $: fallbackQuizImage = doc?.problemImage ?? doc?.mainImage;
  $: fallbackImageUrl = fallbackQuizImage?.asset?.url ?? '/logo.svg';

  $: problemImageSource = doc?.problemImage ?? doc?.mainImage ?? null;
  $: problemImageSet = problemImageSource
    ? createSanityImageSet(problemImageSource, {
        width: 960,
        quality: 80,
        fallbackUrl: fallbackImageUrl,
      })
    : null;
  $: problemImageDimensions = problemImageSource?.asset?.metadata?.dimensions ?? {
    width: 960,
    height: 540,
  };

  $: category = doc?.category?.title && doc?.category?.slug ? doc.category : null;
  $: categoryUrl = category ? `/category/${category.slug}` : null;

  $: hasRelated = relatedQuizzes.length > 0;
  $: nextQuizUrl = nextQuiz?.slug ? quizHref(nextQuiz) : '/';
  $: nextQuizLabel = nextQuiz?.title ? `${nextQuiz.title}に挑戦する` : '最新の問題に挑戦する';


  // Portable Text (blocks) をテキストに変換する関数
  const blocksToText = (blocks) => {
    if (!Array.isArray(blocks)) return '';
    return blocks
      .map((block) => {
        if (typeof block === 'string') return block;
        const children = Array.isArray(block?.children) ? block.children : [];
        return children
          .map((child) => (typeof child?.text === 'string' ? child.text : ''))
          .join('');
      })
      .filter((text) => typeof text === 'string' && text.trim().length > 0)
      .join('\n');
  };

  const escapeHtml = (value) =>
    value
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');

  // Portable Text を HTML に変換する関数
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


  let problemSentence;
  let categoryIntro;
  let introHtml;
  let bodyHtml;
  let bodyHtmlTop;
  let bodyHtmlBottom;
  let inlineCtaQuizzes;
  let hints = [];
  let hintsId;

  // 計算クイズ・虫食い算の式は、別の行ではなく問題文の最後の一文として出す。
  // 1行で収まる式だけが対象。魔方陣のような複数行の盤面は文章に入らないので出さない（盤面は問題画像で見せる）。
  const problemSentenceTemplates = {
    'math-quiz': (formula) => `${formula} の答えは？`,
    'mushikui-quiz': (formula) => `${formula} の□に入る数字は？`
  };
  $: problemSentence = (() => {
    const formula = typeof doc?.problemText === 'string' ? doc.problemText.trim() : '';
    if (!formula || /[\r\n]/.test(formula)) return '';
    const template = problemSentenceTemplates[doc?.category?.slug];
    return template ? template(formula) : '';
  })();

  // 問題文の頭に入れる、カテゴリの説明の一文（答えのヒントは入れない）。NOBU 12/5
  const categoryIntros = {
    'matchstick-quiz':
      'マッチ棒クイズは、マッチ棒で並べた式の棒を動かして、正しい式に直す問題です。棒を増やしたり減らしたりはせず、外した棒を別の場所に置き直します。',
    'difficult-kanji':
      '難読漢字クイズでは、ふだんの読み方では読みにくい言葉や地名を出題しています。読み方を思い浮かべてから、正解ページで確かめてみてください。',
    'math-quiz':
      '計算クイズは、算数の計算の決まりどおりに式を解いて、答えの数を1つ出す問題です。電卓を使わずに、頭の中か紙の上で解いてみてください。',
    'geometry-quiz':
      '図形クイズは、図の形や数、向きの決まりを見つけて答える問題です。図をよく見て、同じところや違うところを探してみてください。',
    'formula-puzzle':
      '数式パズルは、決められた数字を1回ずつ使い、たし算・ひき算・かけ算・わり算とかっこを組み合わせて、目標の数を作る問題です。数字の順番を入れかえながら試してみてください。',
    'number-quiz':
      '数字クイズは、数字の並びやマスの決まりを見つけて、空いているところに入る数を考える問題です。まずは数字どうしの決まりを探してみてください。',
    'anagram-quiz':
      'アナグラムは、バラバラに並べかえた文字を正しい順に戻して、元の言葉を当てる問題です。文字の順番を入れかえながら考えてみてください。',
    'crossword-quiz':
      'クロスワードは、4つの漢字のどれと組み合わせても二字熟語になる、真ん中の1文字を当てる問題です。それぞれの漢字を使った言葉を思い浮かべてみてください。',
    'mushikui-quiz':
      '虫食い算クイズは、式の一部が□で隠れている計算で、□に入る数字を見つける問題です。わかっている数から逆にたどって考えてみてください。',
    'yoji-quiz':
      '四字熟語穴埋めは、四字熟語の□になっている漢字を当てる問題です。問題文の意味を手がかりに、言葉全体を思い浮かべてみてください。',
    'reading-quiz':
      '読解クイズは、短い文章を読んで、空いているところに一番合う言葉を選ぶ問題です。前後の文のつながりに注目してみてください。',
    'business-manner':
      'ビジネスマナーのクイズは、仕事の場面で役立つマナーや知識を、選択肢から選んで答える問題です。ふだんの仕事の場面を思い浮かべてみてください。',
    'pc-skill-quiz':
      'PCスキルクイズは、パソコンやExcel、メールなどを手早く使うための機能を当てる問題です。ふだんの作業を思い出しながら考えてみてください。',
    'trivia-quiz':
      '○×雑学クイズは、身近な生き物や暮らしの話が本当かどうかを、○か×で答える問題です。思い込みに気をつけて考えてみてください。',
    'find-quiz':
      '文字探しクイズは、よく似た文字がたくさん並ぶ中から、1つだけ違う文字を見つける問題です。端から順に、1文字ずつ見比べてみてください。',
    'time-quiz':
      '時間・日付計算クイズは、時刻や曜日、日数を計算して答える問題です。時計やカレンダーを思い浮かべながら解いてみてください。',
    'money-quiz':
      'お金の計算クイズは、買い物やお会計の場面で、金額や支払い方を計算する問題です。お財布の中を思い浮かべながら考えてみてください。',
    'ai-quiz':
      'AIクイズは、ChatGPTなどのAIにまつわる言葉や仕組みを、どれだけ説明できるかを試す問題です。ニュースで見聞きした言葉を思い出してみてください。',
    'kanji-mistake':
      '漢字間違い探しは、同じ漢字が並ぶ中に1つだけまぎれた、形の似た別の漢字を見つける問題です。へんやつくりに注目して見比べてみてください。'
  };
  $: categoryIntro = categoryIntros[doc?.category?.slug] || '';

  $: bodyHtml = (() => {
    const fromBody = toHtml(doc?.body);
    const text = fromBody.trim().length ? fromBody : toHtml(doc?.problemDescription);
    return problemSentence ? `${text}<p>${escapeHtml(problemSentence)}</p>` : text;
  })();
  // カテゴリの一文は、関連問題リストを入れる位置を決める段落数に数えない（NOBU 12/5）
  $: introHtml = categoryIntro && bodyHtml.trim() ? `<p>${escapeHtml(categoryIntro)}</p>` : '';

  // 50〜60%地点でbodyHtmlをパラグラフ分割してインラインCTA用に上下2分割
  $: {
    const splitBodyHtml = (html) => {
      if (!html) return { top: '', bottom: '' };
      // </p> で分割してパラグラフ配列を作る
      const parts = html.split(/(?<=<\/p>)/);
      const total = parts.length;
      if (total <= 2) return { top: html, bottom: '' };
      // 50〜60%地点（切り上げ）を挿入点とする
      const insertIdx = Math.ceil(total * 0.55);
      return {
        top: parts.slice(0, insertIdx).join(''),
        bottom: parts.slice(insertIdx).join('')
      };
    };
    const { top, bottom } = splitBodyHtml(bodyHtml);
    bodyHtmlTop = introHtml + top;
    bodyHtmlBottom = bottom;
  }

  // インラインCTAに使う関連記事（最大3件）
  $: inlineCtaQuizzes = relatedQuizzes.slice(0, 3);

  // ヒントデータの正規化
  $: {
    const rawHints = [];
    if (doc?.hint) rawHints.push(doc.hint);
    if (doc?.hints) {
      if (Array.isArray(doc.hints)) {
        rawHints.push(...doc.hints);
      } else {
        rawHints.push(doc.hints);
      }
    }

    hints = rawHints
      .map((entry) => {
        let text = '';
        if (typeof entry === 'string') {
          text = entry;
        } else if (Array.isArray(entry)) {
          text = blocksToText(entry);
        } else {
          text = blocksToText([entry]);
        }
        return { text: text.trim() };
      })
      .filter((h) => h.text.length > 0);
  }

  $: hintsId = doc?.slug ? `hints-${doc.slug}` : 'hints';

  // 改行コードを <br> タグに変換する関数
  const formatText = (text) => {
    if (!text) return '';
    return text.replace(/\n/g, '<br>');
  };

  let answerPath;
  $: answerPath = quizAnswerHref(doc);

</script>

<article class="quiz-detail hide-chrome">
  <header class="quiz-header">
    {#if category}
      <a class="category-chip" href={categoryUrl}>{category.title}</a>
    {/if}
    <h1 class="quiz-title">{doc.title}</h1>
    {#if publishedLabel}
      <p class="quiz-date">公開日: <time datetime={publishedAt}>{publishedLabel}</time></p>
    {/if}
  </header>

  {#if problemImageSet?.src}
    <div class="problem-image">
      <picture>
        {#if problemImageSet.avifSrcset}
          <source
            srcset={problemImageSet.avifSrcset}
            type="image/avif"
            sizes="(min-width: 768px) 720px, 100vw"
          />
        {/if}
        {#if problemImageSet.webpSrcset}
          <source
            srcset={problemImageSet.webpSrcset}
            type="image/webp"
            sizes="(min-width: 768px) 720px, 100vw"
          />
        {/if}
        <img
          src={problemImageSet.src}
          srcset={problemImageSet.srcset}
          sizes="(min-width: 768px) 720px, 100vw"
          alt={`${doc.title}の問題イメージ`}
          loading="eager"
          decoding="async"
          fetchpriority="high"
          width={Math.round(problemImageDimensions.width)}
          height={Math.round(problemImageDimensions.height)}
        />
      </picture>
    </div>
  {/if}

  <!-- 並び: 問題画像 → 広告（画像のすぐ下の枠はそのまま）→ 問題文 → 広告 → ヒント → 正解ページへのボタン（NOBU 12/5） -->
  <div class="image-ad">
    <!-- 必須配信枠は高さを予約し、広告読み込み時のレイアウトシフトを防ぐ -->
    <AdSense slot="4170928887" minHeight={250} showLabel />
  </div>

  {#if bodyHtml}
    <section class="body">
      <div class="section-header">
        <h2 class="article-section-heading">問題</h2>
      </div>
      {#if bodyHtmlBottom && inlineCtaQuizzes.length > 0}
        <div class="section-body">{@html bodyHtmlTop}</div>
        <InlineCta quizzes={inlineCtaQuizzes} />
        <div class="section-body">{@html bodyHtmlBottom}</div>
      {:else if bodyHtml}
        <div class="section-body">{@html introHtml + bodyHtml}</div>
      {/if}
    </section>
  {/if}

  {#if hints.length}
    <!-- 問題文とヒントの間の広告（NOBU 12/5）。正解ページで使っている既存の枠 5428887502 をここにも置く。
         ヒントがない問題では正解ボタンのすぐ上に来て誤タップを招くので出さない -->
    <div class="ad-buffer body-hint-ad">
      <AdSense slot="5428887502" showLabel />
    </div>
  {/if}

  <section class="solve" aria-labelledby={hints.length ? hintsId + '-heading' : 'solve-heading'}>
    {#if hints.length}
      <!-- ヒントはボタンで隠さず、最初から見せる -->
      <section class="hints" id={hintsId}>
        <div class="section-header">
          <h2 class="article-section-heading" id={hintsId + '-heading'}>ヒント</h2>
        </div>
        <ul>
          {#each hints as hint}
            <li>
              {@html formatText(hint.text)}
            </li>
          {/each}
        </ul>
      </section>
    {:else}
      <h2 class="sr-only" id="solve-heading">答え合わせ</h2>
    {/if}

    <nav class="to-answer">
      <a class="action-button primary" href={answerPath}>
        正解ページへ進む
        <span class="sr-only">次のページへ</span>
        <span aria-hidden="true">→</span>
      </a>
    </nav>
  </section>

  <!-- 誤クリック対策: ボタンと後続の広告の間に余白を確保 -->
  <div class="cta-ad-spacer" aria-hidden="true"></div>

  <div class="ad-buffer">
    <AdSense slot="3921249196" showLabel />
  </div>

  <!-- 記事下: 関連記事上の広告（前後に余白を確保してボタンと密着させない） -->
  <div class="ad-buffer">
    <AdSense slot="1724332823" />
  </div>

  {#if hasRelated}
    <RelatedQuizSection quizzes={relatedQuizzes} />
  {/if}

  {#if categoryUrl}
    <nav class="category-nav">
      <a class="category-link" href={categoryUrl}>
        {category.title}の問題一覧へ
        <span aria-hidden="true">→</span>
      </a>
    </nav>
  {/if}
</article>

<style>
  .quiz-detail {
    max-width: 762px;
    margin: 24px auto 48px;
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

  .quiz-date {
    margin: 0;
    color: #555f6e;
    font-size: 0.9rem;
  }

  /* 画像のすぐ下の広告枠。文字やボタンと密着させない */
  .image-ad {
    padding-block: 24px;
  }

  .problem-image + .image-ad {
    /* ページの gap（最小20px）と合わせ、画像から48px以上空ける */
    padding-top: 28px;
  }

  .problem-image {
    margin-inline: auto;
    width: 100%;
  }

  .problem-image picture,
  .problem-image img {
    display: block;
    width: 100%;
    height: auto;
  }

  .problem-image picture {
    overflow: hidden;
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

  /* 広告がまだ表示されていない（読み込み中／未配信）枠が
     上下それぞれの flex gap を確保して二重の余白になるのを防ぐ（トルツメ）。
     高さ予約済み（.ad-reserved）の枠は常にスペースを確保するため対象外 */
  .quiz-detail > :global(.adsense-container:not(.revealed):not(.ad-reserved)) {
    margin-top: -24px;
  }

  .cta-ad-spacer {
    min-height: 48px;
    border-top: 1px solid #dce0e5;
  }

  /* 行やボタンの近くの広告枠。上下に余白を確保し、未表示時の負マージン（トルツメ）も
     適用しない（表示後に広告がボタンへ寄るのを防ぐ）。未配信なら枠ごと畳む */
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

  /* カテゴリ一覧ボタンは直前の広告・関連記事と密着させない */
  .category-nav {
    margin-top: 24px;
  }

  .category-link {
    display: inline-flex;
    align-items: center;
    gap: 0.5rem;
    min-height: 44px;
    color: #884000;
    font-weight: 700;
    text-underline-offset: 0.2em;
  }

  .solve {
    display: grid;
    gap: 16px;
    margin-top: 12px;
  }

  .hints {
    border-bottom: 1px solid #dce0e5;
    padding-bottom: 16px;
  }

  .to-answer,
  .category-nav {
    display: flex;
    justify-content: center;
  }

  .to-answer .action-button {
    width: 100%;
  }


  .action-button {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 0.5rem;
    padding: 0.95rem 2.4rem;
    border-radius: 999px;
    border: none;
    text-decoration: none;
    font-weight: 700;
    letter-spacing: 0.02em;
    font-size: 1.05rem;
    background: linear-gradient(135deg, #facc15, #f97316);
    color: #78350f;
    transition: filter 0.2s ease;
    min-height: 48px;
  }

  .action-button:hover {
    filter: brightness(1.03);
  }

  .action-button span[aria-hidden='true'] {
    font-size: 1.2rem;
  }

  .primary {
    background: linear-gradient(135deg, #facc15, #f97316);
    color: #78350f;
  }

  /* 【修正】リストマーカーを消してスタイル調整 */
  .hints ul {
    margin: 0;
    padding-left: 0;
    list-style: none; /* ここで丸を消しています */
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
    font-size: 1.05rem;
    line-height: 1.7;
  }

  .hints li {
    position: relative;
    padding-left: 0;
  }

  .hints li + li {
    margin-top: 0.75rem;
  }

  /* 以前あった .hints li::marker ブロックは削除しました */

  .sr-only {
    position: absolute;
    width: 1px;
    height: 1px;
    padding: 0;
    margin: -1px;
    overflow: hidden;
    clip: rect(0, 0, 0, 0);
    white-space: nowrap;
    border: 0;
  }

  @media (max-width: 640px) {
    .quiz-detail {
      margin-top: 16px;
      gap: 20px;
    }

    .quiz-detail > :global(.adsense-container:not(.revealed):not(.ad-reserved)) {
      margin-top: -20px;
    }

    .action-button {
      width: 100%;
      padding-inline: 1.8rem;
    }

    .section-header {
      margin-bottom: 14px;
    }
  }

</style>
