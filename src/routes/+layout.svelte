<script>
  import '../lib/styles/global.css';
  import { page } from '$app/stores';
  import { createPageSeo } from '$lib/seo.js';
  import Breadcrumbs from '$lib/components/Breadcrumbs.svelte';
  import { onMount } from 'svelte';
  import { afterNavigate, beforeNavigate } from '$app/navigation';
  import { loadGtagOnce, sendPageView } from '$lib/ga';
  import SEO from '$lib/components/SEO.svelte';
  import { shouldNoindexForQuery } from '$lib/utils/trackingParams.js';
  import { isWorkersDevHost } from '$lib/staging-host.js';
  import { createAdCloseTracker } from '$lib/ad-close-scroll-top.js';
  import { startRewardedScrollLock } from '$lib/rewarded-scroll-lock.js';
  import { createScrollTopGuard } from '$lib/scroll-top-guard.js';
  import { SIDE_RAIL_SLOT } from '$lib/config/ads.js';
  import { env } from '$env/dynamic/public';
  const PUBLIC_PUBLISHER_CENTER_VERIFICATION = env.PUBLIC_PUBLISHER_CENTER_VERIFICATION ?? '';

  const informationLinks = [
    { href: '/about', label: '会社概要' },
    { href: '/author/editorial-team', label: '著者情報' },
    { href: '/privacy-policy', label: 'プライバシーポリシー' },
    { href: '/terms', label: '利用規約' },
    { href: '/disclaimer', label: '免責事項' },
    { href: '/contact', label: 'お問い合わせ' }
  ];

  const AD_CLIENT = 'ca-pub-2298313897414846';

  /** @type {HTMLDivElement|null} */
  let leftRailRef = null;
  /** @type {HTMLDivElement|null} */
  let rightRailRef = null;

  const ADSENSE_SCRIPT_SRC = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${AD_CLIENT}`;

  function adsenseRequestsAllowed() {
    return typeof window !== 'undefined' && !isWorkersDevHost(window.location.hostname);
  }

  function mountSideRailAd(container) {
    if (!container) return;
    const ins = document.createElement('ins');
    ins.className = 'adsbygoogle';
    ins.style.cssText = 'display:block;width:160px;height:600px;';
    ins.dataset.adClient = AD_CLIENT;
    ins.dataset.adSlot = SIDE_RAIL_SLOT;
    container.appendChild(ins);
    try {
      (window.adsbygoogle = window.adsbygoogle || []).push({});
    } catch (_) {}
    // 未配信なら 160x600 の予約を畳む（手動サイドレール）
    let attempts = 0;
    const timer = setInterval(() => {
      attempts += 1;
      if (ins.dataset.adStatus === 'unfilled' || attempts > 40) {
        clearInterval(timer);
        if (ins.dataset.adStatus === 'unfilled' || !ins.querySelector('iframe')) {
          container.style.display = 'none';
          container.style.height = '0';
          container.style.minHeight = '0';
          ins.style.height = '0';
          if (ins.dataset.adStatus !== 'unfilled') watchSideRailLateFill(container, ins);
        }
      }
    }, 100);
  }

  // 4秒で畳んだサイドレールに、あとから広告が届いたら元に戻す（30秒まで見張る）
  function watchSideRailLateFill(container, ins) {
    if (typeof MutationObserver === 'undefined') return;
    let timer = null;
    const obs = new MutationObserver(() => {
      if (ins.dataset.adStatus === 'unfilled' || !ins.isConnected) {
        stop();
        return;
      }
      if (ins.dataset.adStatus === 'filled' || ins.querySelector('iframe')) {
        container.style.removeProperty('display');
        container.style.removeProperty('height');
        container.style.removeProperty('min-height');
        ins.style.height = '600px';
        stop();
      }
    });
    function stop() {
      obs.disconnect();
      if (timer !== null) clearTimeout(timer);
    }
    obs.observe(ins, { attributes: true, attributeFilter: ['data-ad-status', 'height'], childList: true, subtree: true });
    timer = setTimeout(stop, 30000);
  }

  let sideRailPath = '';
  function refreshSideRails(path = window.location.pathname) {
    if (!/^\d{10}$/.test(SIDE_RAIL_SLOT) || !adsenseRequestsAllowed()) return;

    const pathChanged = path !== sideRailPath;
    sideRailPath = path;
    for (const container of [leftRailRef, rightRailRef]) {
      if (!container) continue;
      if (pathChanged) container.replaceChildren();
      // 表示する幅は CSS で判定。同じページで幅を戻したときは読み込み済みの枠を再利用する。
      if (!container.firstChild && getComputedStyle(container).display !== 'none') {
        mountSideRailAd(container);
      }
    }
  }

  export let data;

  $: currentPage = $page;
  // *.workers.dev ではスクリプトを実行しない。パブリッシャー ID は data-src に残す。
  $: adsenseLive = !isWorkersDevHost(currentPage?.url?.hostname);
  $: ui = currentPage?.data?.ui ?? {};

  // パンくずリスト
  $: breadcrumbs = Array.isArray(currentPage?.data?.breadcrumbs)
    ? currentPage.data.breadcrumbs
    : [];

  $: reviewMode = Boolean(data?.flags?.adsenseReviewMode);
  // クエリを理由に noindex にするかどうか。
  // UTM だけが付いたURL（ニュースアプリ配信からの流入に付ける予定）は index させる。
  // 検索・ページング・プレビューなど内容が変わりうるクエリは従来どおり noindex。
  $: hasIndexBlockingQuery = shouldNoindexForQuery(currentPage?.url?.search);
  $: mainClass = typeof ui?.mainClass === 'string' ? ui.mainClass : '';
  let shouldSkipNextPageView = true;
  let menuOpen = false;
  const toggleMenu = () => { menuOpen = !menuOpen; };
  const closeMenu = () => { menuOpen = false; };

  // vignette広告などでページが非表示→再表示された時にTOPへ戻すためのフラグ
  let navigatingPending = false;
  // 「前へ進む遷移」が最後に完了した時刻。
  // 全画面広告を閉じたあとにTOPへ戻すかどうかの判定に使う（下の isNavigationRelated）。
  let lastForwardNavigationAt = 0;
  // 遷移から何ms以内の全画面広告なら「遷移を挟んで表示された」とみなすか
  const FORWARD_NAVIGATION_RECENCY_MS = 10000;

  // 「戻る/進む」（popstate）かどうか。
  // popstate では読んでいた位置に戻すのが正しい挙動なので、強制TOP復帰の対象から外し、
  // SvelteKit 標準のスクロール復元に任せる。
  // （一覧を深くスクロール → 記事 → 戻る、で毎回リスト先頭に戻され、
  //   2本目以降のクリック＝広告インプレッションの源泉を自ら潰していた）
  const isForwardNavigation = (navigation) => navigation?.type !== 'popstate';

  // 全画面広告の開閉の見張りと、広告を閉じたあとにTOPへ戻す処理（onMount で用意する）
  /** @type {ReturnType<typeof createAdCloseTracker> | null} */
  let adCloseTracker = null;
  let forceScrollTop = () => {};
  // リンクで移った直後の数秒、広告側の「前の位置へ戻すスクロール」を打ち消す（onMount で用意する）
  /** @type {ReturnType<typeof createScrollTopGuard> | null} */
  let scrollTopGuard = null;
  // #google_vignette は広告の印で、ページ内の見出しへのリンクではない
  const anchorHash = (url) => {
    const hash = url?.hash ?? '';
    return hash && !hash.includes('google_vignette') ? hash : '';
  };
  const pageKey = (url) => (url ? `${url.pathname}${url.search}` : null);

  beforeNavigate((navigation) => {
    navigatingPending = isForwardNavigation(navigation);
    // 次の移動が始まったら見張りをやめる（「戻る」で読んでいた位置に戻すのを邪魔しない）
    scrollTopGuard?.stop();
  });

  afterNavigate((navigation) => {
    navigatingPending = false;
    menuOpen = false;
    const to = navigation?.to;
    // ページ遷移ごとにサイドレール広告を再描画（同一パスでは再実行しない）
    refreshSideRails(to?.url?.pathname ?? window.location.pathname);

    // 全画面広告の表示中や閉じた直後にページが変わったら、遷移の種類に関係なくTOPから出す。
    // 広告が履歴を操作して閉じると、ルーターがこの移動を「戻る」（popstate）と同じに扱い、
    // 前のページで読んでいた位置を新しいページに当ててしまうため。
    const fromKey = pageKey(navigation?.from?.url);
    const pageChanged = fromKey !== null && fromKey !== pageKey(to?.url);
    if (pageChanged && adCloseTracker?.isShowingOrRecent()) {
      forceScrollTop();
      scrollTopGuard?.arm();
    }

    // 戻る/進むはスクロール位置を復元させる（TOPへ戻さない）
    if (!isForwardNavigation(navigation)) return;

    // 初回読み込み（enter）は元々TOPから始まるので、
    // 全画面広告の位置ズレ対策（isNavigationRelated）の起点にはしない。
    if (navigation?.type !== 'enter') {
      lastForwardNavigationAt = Date.now();
    }

    // 通常の遷移はTOPから読み始める（ページ内アンカー遷移は除く）
    if (!anchorHash(to?.url)) {
      requestAnimationFrame(() => {
        window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
      });
      // 全画面広告を閉じて移った場合、約1秒後に広告側が前のページの位置へ
      // スクロールし直す。ユーザーが触るまでの数秒だけ、それを打ち消してTOPに保つ。
      if (pageChanged) scrollTopGuard?.arm();
    }
  });

  $: isErrorPage = !!currentPage.error;

  // SEO設定
  $: fallbackSeo = createPageSeo({
    path: currentPage?.url?.pathname ?? '/',
    appendSiteName: false,
  });
  $: providedSeo = currentPage?.data?.seo ?? {};
  $: seo = {
    ...fallbackSeo,
    ...providedSeo,
    title: isErrorPage ? 'エラー' : (providedSeo.title ?? fallbackSeo.title),
    description: isErrorPage
      ? 'ページが見つかりませんでした。'
      : (providedSeo.description ?? fallbackSeo.description),
    canonical: providedSeo.canonical ?? fallbackSeo.canonical,
    image: providedSeo.image ?? fallbackSeo.image,
    type: providedSeo.type ?? fallbackSeo.type,
    jsonld: Array.isArray(providedSeo.jsonld)
      ? providedSeo.jsonld.filter(Boolean)
      : fallbackSeo.jsonld,
  };

  // noindex判定
  $: isAnswerPage = (currentPage?.url?.pathname ?? '').endsWith('/answer');
  $: noindexPage = isErrorPage || hasIndexBlockingQuery || isAnswerPage || seo.noindex === true;

  const SITE_NAME = '脳トレ日和';

  $: if (typeof document !== 'undefined') {
    document.documentElement.dataset.reviewMode = reviewMode ? 'true' : 'false';
    document.body.dataset.reviewMode = reviewMode ? 'true' : 'false';
  }

  // ページ遷移後のGA計測
  afterNavigate((navigation) => {
    if (shouldSkipNextPageView) {
      shouldSkipNextPageView = false;
      return;
    }
    const path = navigation?.to?.url?.pathname ?? window.location.pathname;
    const search = navigation?.to?.url?.search ?? window.location.search;
    sendPageView(`${path}${search}`);
  });

  onMount(() => {
    // リロードや直リンクでの「初回読み込み」時に、ブラウザが前回のスクロール位置を
    // 復元しないようにし、必ずページのTOPから表示されるようにする。
    // SPA内の戻る/進むのスクロール復元は SvelteKit のルーターが担当するため、
    // この指定によって「戻る」で位置が復元されなくなることはない。
    if ('scrollRestoration' in history) {
      history.scrollRestoration = 'manual';
    }
    const scrollToTop = () => window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
    scrollToTop();
    const rewardedScrollLock = startRewardedScrollLock(window);
    scrollTopGuard = createScrollTopGuard(window);

    // 全画面広告（vignette/インタースティシャル/オファーウォール）は閉じる際に
    // スクロールロックを解除して「広告表示前の位置」へ復元するため、TOPに戻らない。
    // 復元処理に勝てるよう、複数回に分けてTOPへ戻す。
    forceScrollTop = () => {
      rewardedScrollLock.restoreToTop();
      scrollToTop();
      requestAnimationFrame(scrollToTop);
      setTimeout(scrollToTop, 60);
      setTimeout(scrollToTop, 200);
      setTimeout(scrollToTop, 500);
    };

    // TOPへ戻すのは「遷移を挟んで全画面広告が出た」場合だけに限定する。
    // AdSense の「全画面広告の追加のトリガー」（2026-02〜）により、
    // リンククリック以外（記事末尾までのスクロール、30秒無操作のあとの操作など）でも
    // vignette が出るようになったため、遷移していないのにTOPへ飛ばすと
    // 読んでいた位置をこちらから奪ってしまう。
    const isNavigationRelated = () =>
      navigatingPending ||
      (lastForwardNavigationAt > 0 &&
        Date.now() - lastForwardNavigationAt < FORWARD_NAVIGATION_RECENCY_MS);

    // サイドレール広告を初期化（十分な画面幅がある場合のみ）。
    // afterNavigate は初回ナビゲーションでも発火するが、
    // タイミング差異に備えてここでも冪等に呼んでおく。
    refreshSideRails();
    const handleRailResize = () => refreshSideRails();
    window.addEventListener('resize', handleRailResize);

    // GA4はga.tsのloadGtagOnce()に一本化（二重読み込み防止）
    loadGtagOnce();
    sendPageView(`${window.location.pathname}${window.location.search}`);

    // AdSenseのインタースティシャル(vignette)は表示時にURLへ #google_vignette を付与する。
    // ただし pushState による付与は hashchange/popstate を発火しないため、イベント監視に
    // 加えてポーリングでも状態を確認し、「開いていた→閉じた」でTOPへ戻す。
    // 閉じたかどうかは、ハッシュの消滅ではなく背面スクロールのロック解除で見る
    // （#google_vignette は閉じたあとも URL に残ることがあるため）。
    // 「遷移を挟んで出た広告か」は開いた瞬間に判定して覚えておく
    // （閉じた時点で判定すると、広告を長く開いたままにされただけで誤判定するため）。
    adCloseTracker = createAdCloseTracker({
      now: () => Date.now(),
      isLocked: () => rewardedScrollLock.isLocked(),
      hasVignetteHash: () => window.location.hash.includes('google_vignette'),
      isNavigationRelated,
      onClosedAfterNavigation: () => forceScrollTop(),
      // 読み込んだ時点で #google_vignette が付いていたら、移動を挟んで出た広告とみなす
      followedOnStart: window.location.hash.includes('google_vignette')
    });
    const checkVignette = () => {
      rewardedScrollLock.sync();
      adCloseTracker?.check();
    };
    window.addEventListener('hashchange', checkVignette);
    window.addEventListener('popstate', checkVignette);
    const vignettePoll = setInterval(checkVignette, 400);

    // オファーウォール等でフォーカスが外れて戻った場合や、タブ非表示→再表示時の補完。
    // 「前へ進む遷移」の途中だった場合のみ（＝広告を挟んだ遷移とみなして）TOPへ戻す。
    // navigatingPending は popstate では立たないので、戻る/進むはここでも影響を受けない。
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible' && navigatingPending) {
        navigatingPending = false;
        forceScrollTop();
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      adCloseTracker = null;
      scrollTopGuard?.stop();
      scrollTopGuard = null;
      forceScrollTop = () => {};
      rewardedScrollLock.stop();
      window.removeEventListener('resize', handleRailResize);
      window.removeEventListener('hashchange', checkVignette);
      window.removeEventListener('popstate', checkVignette);
      clearInterval(vignettePoll);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  });
</script>

<svelte:head>
  <!-- GA4スクリプトはga.tsのloadGtagOnce()で動的に読み込むため、ここには記載しない -->
  {#if adsenseLive}
    <script async src={ADSENSE_SCRIPT_SRC} crossorigin="anonymous"></script>
  {:else}
    <script
      type="text/plain"
      data-adsense-staging="withheld"
      data-ad-client={AD_CLIENT}
      data-src={ADSENSE_SCRIPT_SRC}
    ></script>
  {/if}
  <link rel="preconnect" href="https://cdn.sanity.io" crossorigin />
  <link rel="preload" href="/logo.svg" as="image" type="image/svg+xml" fetchpriority="high" />
  <!-- Google Publisher Center 所有権確認（環境変数 PUBLIC_PUBLISHER_CENTER_VERIFICATION に値を設定） -->
  {#if PUBLIC_PUBLISHER_CENTER_VERIFICATION}
    <meta name="google-site-verification" content={PUBLIC_PUBLISHER_CENTER_VERIFICATION} />
  {/if}
</svelte:head>

<SEO
  title={seo.title}
  description={seo.description}
  canonical={seo.canonical}
  image={seo.image}
  imageWidth={seo.imageWidth}
  imageHeight={seo.imageHeight}
  noindex={noindexPage}
  type={seo.type ?? 'website'}
  jsonld={seo.jsonld ?? null}
  article={seo.article ?? null}
/>

{#if ui.showHeader !== false}
  <header google-side-rail-overlap="false" data-review-mode={reviewMode}>
    <div class="header-content">
      <a href="/" class="logo-section" aria-label="脳トレ日和 トップページ">
        <img
          src="/logo.svg"
          alt="脳トレ日和"
          class="logo-image"
          width="80"
          height="80"
          decoding="async"
          fetchpriority="high"
        />
        <div class="title-section">
          {#if $page.url.pathname === '/'}
            <h1 class="site-title-text">脳トレ日和</h1>
          {:else}
            <span class="site-title-text">脳トレ日和</span>
          {/if}
        </div>
      </a>
      <button
        class="hamburger-btn"
        type="button"
        aria-label={menuOpen ? 'メニューを閉じる' : 'メニューを開く'}
        aria-expanded={menuOpen}
        aria-controls="site-menu"
        on:click={toggleMenu}
      >
        <span class="hamburger-bar" class:open={menuOpen}></span>
        <span class="hamburger-bar" class:open={menuOpen}></span>
        <span class="hamburger-bar" class:open={menuOpen}></span>
      </button>
    </div>
  </header>
{/if}

{#if menuOpen}
  <div class="menu-overlay" role="dialog" aria-modal="true" aria-label="サイトメニュー" id="site-menu">
    <div class="menu-panel">
      <button class="menu-close" type="button" aria-label="メニューを閉じる" on:click={closeMenu}>
        <span aria-hidden="true">✕</span>
      </button>

      <nav google-side-rail-overlap="false" class="menu-section" aria-label="カテゴリ">
        <p class="menu-section-heading">カテゴリ</p>
        <ul class="menu-list">
          {#if data?.categories?.length}
            {#each data.categories as c (c.slug)}
              <li><a href="/category/{c.slug}" on:click={closeMenu}>{c.title}</a></li>
            {/each}
          {/if}
        </ul>
      </nav>

      <nav google-side-rail-overlap="false" class="menu-section" aria-label="メニュー">
        <p class="menu-section-heading">メニュー</p>
        <ul class="menu-list">
          {#each informationLinks as { href, label } (href)}
            <li><a {href} on:click={closeMenu}>{label}</a></li>
          {/each}
        </ul>
      </nav>
    </div>
    <button class="menu-backdrop" type="button" aria-label="メニューを閉じる" on:click={closeMenu}></button>
  </div>
{/if}

{#if data?.globalNav?.length}
  <nav google-side-rail-overlap="false" class="main-nav" aria-label="主要カテゴリ">
    <div class="nav-container">
      <ul class="nav-menu">
        {#each data.globalNav as c (c.title)}
          <li>
            <a
              href={`/category/${c.slug}`}
              class="nav-link"
              aria-current={$page.url.pathname === `/category/${c.slug}` ? 'page' : undefined}
              data-sveltekit-preload-data
            >{c.title}</a>
          </li>
        {/each}
      </ul>
    </div>
  </nav>
{/if}

{#if !ui.hideBreadcrumbs && breadcrumbs.length}
  <div class="breadcrumbs-container">
    <Breadcrumbs items={breadcrumbs} />
  </div>
{/if}

<!-- サイドレール広告（PC幅が十分な場合のみ表示） -->
<div class="side-rail side-rail--left" google-side-rail-overlap="false" bind:this={leftRailRef}></div>
<div class="side-rail side-rail--right" google-side-rail-overlap="false" bind:this={rightRailRef}></div>

<main google-side-rail-overlap="false" class={mainClass}>
  <slot />
</main>

<footer google-side-rail-overlap="false" data-review-mode={reviewMode}>
  <div class="footer-content">
    <p class="footer-copy">&copy; 2025年9月 脳トレ日和</p>
    <p class="footer-tagline">毎日の脳トレで健康な生活を</p>
    <nav class="footer-links" aria-label="運営情報">
      {#each informationLinks as { href, label } (href)}
        <a {href}>{label}</a>
      {/each}
    </nav>
    <p class="footer-rights">合同会社NBWMedia All Rights Reserved.</p>
  </div>
</footer>

<style>
  .breadcrumbs-container {
    max-width: 1200px;
    margin: 0 auto;
    padding: 0 1rem;
  }

  .footer-copy,
  .footer-tagline {
    margin: 0.25rem 0;
  }

  .footer-links {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 0.5rem 1rem;
    margin: 0.75rem 0;
    font-size: 0.875rem;
  }

  .footer-links a {
    color: inherit;
    text-decoration: underline;
  }

  .footer-rights {
    margin: 0.5rem 0 0;
    font-size: 0.75rem;
    color: #9ca3af;
  }

  /* ── サイト名フォントサイズ ────────────── */
  :global(.title-section .site-title-text) {
    display: block;
    font-size: clamp(1.8rem, 5.5vw, 2.6rem);
    font-weight: 800;
    margin: 0;
  }

  /* ── ハンバーガーボタン ────────────── */
  .hamburger-btn {
    position: absolute;
    right: 1rem; /* header の padding と揃えて画面右端に寄せる */
    top: 50%;
    transform: translateY(-50%);
    display: flex;
    flex-direction: column;
    justify-content: center;
    gap: 5px;
    width: 40px;
    height: 40px;
    padding: 6px;
    background: rgba(255, 255, 255, 0.5);
    border: 1.5px solid rgba(120, 53, 15, 0.25);
    border-radius: 8px;
    cursor: pointer;
    transition: background 0.2s ease;
  }

  .hamburger-btn:hover {
    background: rgba(255, 255, 255, 0.75);
  }

  .hamburger-bar {
    display: block;
    width: 100%;
    height: 2px;
    background: #78350f;
    border-radius: 2px;
    transition: transform 0.25s ease, opacity 0.25s ease;
    transform-origin: center;
  }

  .hamburger-bar:nth-child(1).open {
    transform: translateY(7px) rotate(45deg);
  }
  .hamburger-bar:nth-child(2).open {
    opacity: 0;
  }
  .hamburger-bar:nth-child(3).open {
    transform: translateY(-7px) rotate(-45deg);
  }

  /* ── オーバーレイ ────────────── */
  .menu-overlay {
    position: fixed;
    inset: 0;
    z-index: 300;
    display: flex;
    justify-content: flex-end;
  }

  .menu-backdrop {
    position: absolute;
    inset: 0;
    background: rgba(15, 23, 42, 0.45);
    border: none;
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
  }

  .menu-panel {
    position: relative;
    z-index: 1;
    width: min(320px, 88vw);
    height: 100%;
    background: #fff;
    box-shadow: -4px 0 32px rgba(15, 23, 42, 0.2);
    overflow-y: auto;
    overscroll-behavior: contain;
    -webkit-overflow-scrolling: touch;
    touch-action: pan-y;
    padding: 1.5rem 1.25rem 2rem;
    display: flex;
    flex-direction: column;
    gap: 2rem;
    animation: slideInRight 0.25s ease;
  }

  @keyframes slideInRight {
    from { transform: translateX(100%); }
    to   { transform: translateX(0); }
  }

  .menu-close {
    align-self: flex-end;
    width: 36px;
    height: 36px;
    display: flex;
    align-items: center;
    justify-content: center;
    background: var(--light-amber);
    border: 1.5px solid rgba(245, 158, 11, 0.4);
    border-radius: 50%;
    font-size: 1rem;
    color: #78350f;
    cursor: pointer;
    transition: background 0.2s ease;
    flex-shrink: 0;
  }

  .menu-close:hover {
    background: var(--light-orange);
  }

  .menu-section {
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
  }

  .menu-section-heading {
    font-size: 0.72rem;
    font-weight: 800;
    letter-spacing: 0.1em;
    text-transform: uppercase;
    color: var(--medium-gray);
    margin: 0 0 0.25rem;
    padding-bottom: 0.4rem;
    border-bottom: 2px solid var(--light-amber);
  }

  .menu-list {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
  }

  .menu-list li {
    border-bottom: 1px solid rgba(0, 0, 0, 0.06);
  }

  .menu-list li:last-child {
    border-bottom: none;
  }

  .menu-list a {
    display: flex;
    align-items: center;
    padding: 0.7rem 0.25rem;
    font-size: 0.95rem;
    font-weight: 600;
    color: var(--dark-gray);
    text-decoration: none;
    transition: color 0.15s ease, padding-left 0.15s ease;
  }

  .menu-list a:hover {
    color: var(--primary-amber);
    padding-left: 0.5rem;
  }

  /* ── サイドレール広告 ────────────── */
  .side-rail {
    display: none;
    position: fixed;
    top: 168px; /* デスクトップのヘッダーとナビの下から表示 */
    width: 160px;
    height: 600px;
    z-index: 10; /* sticky nav (z-index:100) より下 */
  }

  @media (1280px <= width < 1540px) {
    main {
      width: min(1200px, calc(100% - 208px));
      margin-inline: auto 192px;
    }

    .side-rail--right {
      display: block;
      right: 16px;
    }
  }

  @media (min-width: 1540px) {
    main {
      width: 1200px;
    }

    .side-rail {
      display: block;
    }

    .side-rail--left {
      left: calc(50% - 600px - 160px - 8px);
    }

    .side-rail--right {
      right: calc(50% - 600px - 160px - 8px);
    }
  }
</style>
