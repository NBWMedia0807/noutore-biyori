<script context="module">
  // 公式ボタンの入れ物はサイト内で1つだけ作り、ページを移っても使い回す。
  // publisher.js は読み込んだ時にしか描かないので、作り直すと次のページで空になるため。
  let host = null;
</script>

<script>
  // 正解ページの解説の下と、厳選7問の第7問のあとに置く。問題ページには置かない（NOBU 12/25）。
  import { onDestroy, onMount } from 'svelte';
  import { afterNavigate } from '$app/navigation';
  import { sendEvent } from '$lib/ga';
  import {
    GOOGLE_FAVORITE_HEAD_SCRIPT,
    GOOGLE_FAVORITE_HIDDEN_CLASS,
    GOOGLE_FAVORITE_SCRIPT,
    GOOGLE_FAVORITE_URL,
    isGoogleFavoriteHidden,
    rememberGoogleFavorite
  } from '$lib/google-favorite.js';

  /** 計測用の置き場所の名前 */
  export let source = 'answer_page';
  /** すぐ上に別のボタンがある時に、押し間違えないよう間を広げる */
  export let spaced = false;

  let box;
  let slot;
  let observer;
  let fallbackTimer;
  let dismissed = false;
  let useLink = false;
  let keepHeight = 0;

  const storage = () => {
    try {
      return window.localStorage;
    } catch {
      return undefined;
    }
  };

  // 押した・断ったあとは、次に開いたページから出さない
  afterNavigate(() => {
    dismissed = false;
    document.documentElement.classList.toggle(
      GOOGLE_FAVORITE_HIDDEN_CLASS,
      isGoogleFavoriteHidden(storage())
    );
  });

  const loadScript = () => {
    document.querySelector(`script[src="${GOOGLE_FAVORITE_SCRIPT}"]`)?.remove();
    const script = document.createElement('script');
    script.async = true;
    script.src = GOOGLE_FAVORITE_SCRIPT;
    script.onerror = () => (useLink = true);
    document.head.appendChild(script);
  };

  const showButton = () => {
    if (!slot) return;
    if (!host) {
      host = document.createElement('div');
      host.setAttribute('google-favorites-btn', '');
      host.setAttribute('data-lang', 'ja');
      host.setAttribute('data-theme', 'light');
    }
    slot.appendChild(host);
    if (host.shadowRoot) return;
    loadScript();
    // アプリ内ブラウザなどで描かれない時は、ふつうのリンクに替える
    fallbackTimer = setTimeout(() => (useLink = !host.shadowRoot), 6000);
  };

  onMount(() => {
    if (isGoogleFavoriteHidden(storage())) return;
    if (host?.shadowRoot || !('IntersectionObserver' in window)) {
      showButton();
      return;
    }
    // 最初の表示と広告を邪魔しないよう、近づくまで読み込まない
    observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        observer.disconnect();
        showButton();
      },
      { rootMargin: '600px 0px' }
    );
    observer.observe(box);
  });

  onDestroy(() => {
    observer?.disconnect();
    clearTimeout(fallbackTimer);
  });

  const remember = () => {
    rememberGoogleFavorite(storage(), 'opened');
    sendEvent('google_favorite_click', { source });
  };

  const handleSlotClick = (event) => {
    if (host && event.target === host) remember();
  };

  const handleDismiss = () => {
    // 高さを残す。下の広告やボタンが指の位置へ動いてきて押し間違えるのを防ぐ
    keepHeight = box?.offsetHeight ?? 0;
    dismissed = true;
    rememberGoogleFavorite(storage(), 'dismissed');
    sendEvent('google_favorite_dismiss', { source });
  };
</script>

<svelte:head>
  {@html `<script>${GOOGLE_FAVORITE_HEAD_SCRIPT}</script>`}
</svelte:head>

<!-- google-anno-skip: 自動広告の文中リンク（ad intents）をこの枠の中に入れさせない AdSense 公式の指定 -->
<aside
  class="google-favorite google-anno-skip"
  class:spaced
  aria-label="Googleのお気に入りに追加"
  bind:this={box}
  style={dismissed ? `min-height:${keepHeight}px` : null}
>
  <p class="heading"><span>お知らせ</span></p>
  {#if dismissed}
    <p class="sub done" role="status">今後は表示しません。</p>
  {:else}
    <p class="title"><span>脳トレ日和を</span><span>Googleのお気に入りに</span></p>
    <p class="sub">新しい問題を見つけやすくなります</p>
    {#if useLink}
      <a class="link" href={GOOGLE_FAVORITE_URL} target="_blank" rel="noopener" on:click={remember}>
        お気に入りに追加
      </a>
    {:else}
      <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
      <div class="button" bind:this={slot} on:click={handleSlotClick}></div>
    {/if}
    <button type="button" class="dismiss" on:click={handleDismiss}>今後表示しない</button>
  {/if}
</aside>

<style>
  :global(html.google-favorite-hidden) .google-favorite {
    display: none;
  }

  .google-favorite {
    display: flex;
    flex-direction: column;
    align-items: center;
    box-sizing: border-box;
    width: 100%;
    margin-block: 12px;
    border-bottom: 1px solid #e2e5ea;
    text-align: center;
    container-type: inline-size;
  }

  /* 厳選7問はすぐ下にページの線があるので、自分の下線は引かない */
  .spaced {
    margin-top: 40px;
    margin-bottom: 0;
    border-bottom: 0;
  }

  .heading {
    display: flex;
    align-items: center;
    gap: 14px;
    width: 100%;
    margin: 0 0 16px;
    color: #6b7280;
    font-size: 0.75rem;
    font-weight: 700;
    letter-spacing: 0.1em;
  }

  .heading::before,
  .heading::after {
    content: '';
    flex: 1;
    height: 1px;
    background: #e2e5ea;
  }

  .title {
    display: block;
    margin: 0;
    color: #1f2937;
    font-size: clamp(0.8125rem, 4cqw, 1rem);
    font-weight: 700;
    line-height: 1.45;
  }

  /* 狭いスマホでは、言葉の切れ目で2行にする */
  .title span {
    display: inline-block;
  }

  .sub {
    display: block;
    margin: 0;
    color: #555f6e;
    font-size: 0.78rem;
    line-height: 1.6;
  }

  .done {
    margin-block: auto;
    font-size: 0.9rem;
  }

  /* 公式ボタンの場所を先に空けておき、描かれた時に下がずれないようにする */
  .button,
  .link {
    display: flex;
    align-items: center;
    justify-content: center;
    min-height: 60px;
    margin-top: 12px;
  }

  /* 形と色は変えず、高さ60pxまで全体を大きくするだけ */
  .button :global([google-favorites-btn]) {
    zoom: 1.5;
  }

  .link {
    color: #884000;
    font-weight: 700;
    text-underline-offset: 0.2em;
  }

  .dismiss {
    min-height: 40px;
    margin-block: 4px;
    padding: 0 16px;
    border: 0;
    background: none;
    color: #6b7280;
    font: inherit;
    font-size: 0.75rem;
    font-weight: 700;
    letter-spacing: 0.06em;
    cursor: pointer;
  }
</style>
