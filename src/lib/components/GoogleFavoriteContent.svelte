<svelte:options css="injected" />

<script>
  // お気に入りの案内の中身。GoogleFavorite.svelte が shadow DOM の中に描く。
  // 公式ボタンが描けるまでは、代わりのリンクを最初から出しておく。
  import { onDestroy, onMount } from 'svelte';
  import { sendEvent } from '$lib/ga';
  import {
    GOOGLE_FAVORITE_URL,
    rememberGoogleFavorite,
    resolveGoogleFavoriteOpen
  } from '$lib/google-favorite.js';

  /** 計測用の置き場所の名前 */
  export let source;
  export let storage;
  /** 公式ボタンを渡された場所に置く。描けたら onReady を呼ぶ。戻り値は後片付け */
  export let placeButton = () => undefined;
  export let onDismiss = () => undefined;

  let slot;
  let cleanup;
  let dismissed = false;
  let officialReady = false;
  // サーバー HTML と通常ブラウザは従来どおり。判定は描画後にだけ行い、キャッシュを分けない。
  let openHref = GOOGLE_FAVORITE_URL;
  let inAppHint = '';
  let skipOfficialButton = false;
  let openInNewTab = true;

  const applyBrowserOpen = () => {
    if (typeof navigator === 'undefined' || typeof location === 'undefined') return;
    const next = resolveGoogleFavoriteOpen({
      userAgent: navigator.userAgent,
      search: location.search
    });
    openHref = next.href;
    inAppHint = next.hint;
    skipOfficialButton = next.skipOfficialButton;
    openInNewTab = next.openInNewTab;
  };

  onMount(() => {
    applyBrowserOpen();
    // アプリ内ブラウザでは publisher.js の WebView 内遷移に任せず、自前のリンクで開く
    if (!skipOfficialButton) {
      cleanup = placeButton?.(slot, () => (officialReady = true));
    }
  });
  onDestroy(() => cleanup?.());

  const remember = () => {
    rememberGoogleFavorite(storage, 'opened');
    sendEvent('google_favorite_click', { source });
  };

  const handleFavoriteClick = (event) => {
    remember();
    // Android の intent は同じ画面のタップ遷移にする。自動では飛ばさない。
    if (!openInNewTab && typeof openHref === 'string' && openHref.startsWith('intent:')) {
      event.preventDefault();
      window.location.href = openHref;
    }
  };

  const handleSlotClick = (event) => {
    if (event.target?.hasAttribute?.('google-favorites-btn')) remember();
  };

  const handleDismiss = () => {
    onDismiss();
    dismissed = true;
    rememberGoogleFavorite(storage, 'dismissed');
    sendEvent('google_favorite_dismiss', { source });
  };
</script>

<p class="heading">Googleのお気に入りに登録すると毎日届きます</p>
{#if dismissed}
  <p class="sub done" role="status">今後は表示しません。</p>
{:else}
  <p class="title"><span>脳トレ日和を</span><span>Googleのお気に入りに</span></p>
  <p class="sub">新しい問題を見つけやすくなります</p>
  {#if !officialReady}
    <a
      class="link"
      href={openHref}
      target={openInNewTab ? '_blank' : undefined}
      rel={openInNewTab ? 'noopener' : undefined}
      on:click={handleFavoriteClick}
    >
      お気に入りに追加
    </a>
  {/if}
  {#if !skipOfficialButton}
    <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
    <div
      class="button"
      class:waiting={!officialReady}
      bind:this={slot}
      on:click={handleSlotClick}
    ></div>
  {/if}
  {#if inAppHint}
    <p class="hint">{inAppHint}</p>
  {/if}
  <button type="button" class="dismiss" on:click={handleDismiss}>今後表示しない</button>
{/if}

<style>
  .heading {
    display: block;
    width: 100%;
    margin: 0 0 12px;
    color: #1f2937;
    font-size: clamp(0.875rem, 4.2cqw, 1.05rem);
    font-weight: 700;
    line-height: 1.5;
    letter-spacing: 0;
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

  /* 公式ボタンの場所（高さ60px）を先に空けておき、描かれた時に下がずれないようにする。
     形と色は変えず、全体を1.5倍に大きくするだけ */
  .button {
    display: flex;
    align-items: center;
    justify-content: center;
    min-height: 40px;
    margin-top: 8px;
    zoom: 1.5;
  }

  /* 公式ボタン待ちのあいだは場所だけ確保し、代わりのリンクを見せる */
  .button.waiting {
    position: absolute;
    width: 1px;
    height: 1px;
    margin: 0;
    overflow: hidden;
    zoom: 1;
    clip: rect(0, 0, 0, 0);
  }

  .link {
    display: flex;
    align-items: center;
    justify-content: center;
    min-height: 60px;
    margin-top: 12px;
    color: #884000;
    font-weight: 700;
    text-underline-offset: 0.2em;
  }

  .hint {
    display: block;
    margin: 8px 12px 0;
    color: #6b7280;
    font-size: 0.72rem;
    font-weight: 400;
    line-height: 1.5;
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
