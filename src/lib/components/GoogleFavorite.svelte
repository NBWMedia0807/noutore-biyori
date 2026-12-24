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

  // 試験 Worker だけ（本番のブランチには入れない）: ?gfav=show は見本2、a は低くした形、b は横長の形。
  // 押した記録も消す。gfw=数字 は、その幅のスマホでの枠の幅を確かめるため。
  let variant = 'show';
  let trialWidth = '';
  const readTrial = () => {
    const params = new URL(window.location.href).searchParams;
    const value = params.get('gfav');
    if (!['show', 'a', 'b'].includes(value)) return;
    variant = value;
    trialWidth = params.get('gfw') ?? '';
    storage()?.removeItem('noutore:google-favorite');
  };

  // 押した・断ったあとは、次に開いたページから出さない
  afterNavigate(() => {
    dismissed = false;
    readTrial();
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
    readTrial();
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
  class:compact={variant === 'a'}
  class:banner={variant === 'b'}
  aria-label="Googleのお気に入りに追加"
  bind:this={box}
  style={[dismissed && `min-height:${keepHeight}px`, trialWidth && `width:${Number(trialWidth)}px`]
    .filter(Boolean)
    .join(';') || null}
>
  {#if dismissed}
    <p class="note" role="status">今後は表示しません。</p>
  {:else}
    {#if variant === 'b'}
      <p class="lead"><span>Googleで</span><span>脳トレ日和を</span></p>
    {:else}
      <p class="lead">Googleで脳トレ日和をお気に入りに</p>
    {/if}
    {#if variant === 'show'}
      <p class="note">新しい問題を見つけやすくなります。</p>
    {/if}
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
    justify-content: center;
    box-sizing: border-box;
    width: 100%;
    margin-block: 12px;
    padding: 20px 16px 8px;
    border: 1px solid #f0c36d;
    border-radius: 8px;
    background: #fffaf0;
    text-align: center;
  }

  .spaced {
    margin-top: 52px;
  }

  .lead {
    margin: 0;
    color: #884000;
    font-size: 1.05rem;
    font-weight: 700;
    line-height: 1.6;
  }

  .note {
    margin: 0;
    color: #555f6e;
    font-size: 0.9rem;
    line-height: 1.7;
  }

  /* 公式ボタンの場所を先に空けておき、描かれた時に下がずれないようにする */
  .button {
    display: flex;
    align-items: center;
    justify-content: center;
    min-height: 48px;
    margin-top: 14px;
  }

  /* 形と色は変えず、押しやすい高さ（48px）まで全体を大きくするだけ */
  .button :global([google-favorites-btn]) {
    zoom: 1.2;
  }

  .link {
    display: inline-flex;
    align-items: center;
    min-height: 48px;
    margin-top: 14px;
    color: #884000;
    font-weight: 700;
    text-underline-offset: 0.2em;
  }

  .dismiss {
    min-height: 44px;
    margin-top: 6px;
    padding: 0 16px;
    border: 0;
    background: none;
    color: #555f6e;
    font: inherit;
    font-size: 0.85rem;
    text-decoration: underline;
    text-underline-offset: 0.2em;
    cursor: pointer;
  }

  /* 案A: 見本2のまま低くする */
  .compact {
    padding: 10px 12px 2px;
  }

  .compact .lead {
    font-size: 0.95rem;
    line-height: 1.5;
  }

  .compact .button,
  .compact .link {
    min-height: 44px;
    margin-top: 6px;
  }

  .compact .button :global([google-favorites-btn]) {
    zoom: 1.1;
  }

  .compact .dismiss,
  .banner .dismiss {
    min-height: 32px;
    margin-top: 2px;
    font-size: 0.75rem;
  }

  /* 案B: 左に短い文、右に公式ボタンの横長 */
  .banner {
    flex-flow: row wrap;
    column-gap: 14px;
    padding: 10px 10px 0;
  }

  .banner .lead {
    font-size: 0.9rem;
    line-height: 1.4;
    text-align: left;
  }

  .banner .lead span {
    display: block;
  }

  .banner .button,
  .banner .link {
    min-height: 40px;
    margin-top: 0;
  }

  .banner .button :global([google-favorites-btn]) {
    zoom: 1;
  }

  .banner .dismiss {
    flex-basis: 100%;
  }
</style>
