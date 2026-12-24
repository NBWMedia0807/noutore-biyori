<svelte:options css="injected" />

<script>
  // お気に入りの案内の中身。GoogleFavorite.svelte が shadow DOM の中に描く。
  import { onDestroy, onMount } from 'svelte';
  import { sendEvent } from '$lib/ga';
  import { GOOGLE_FAVORITE_URL, rememberGoogleFavorite } from '$lib/google-favorite.js';

  /** 計測用の置き場所の名前 */
  export let source;
  export let storage;
  /** 公式ボタンを渡された場所に置く。描けなければ onFail を呼ぶ。戻り値は後片付け */
  export let placeButton;
  export let onDismiss;

  let slot;
  let cleanup;
  let dismissed = false;
  let useLink = false;

  onMount(() => {
    cleanup = placeButton(slot, () => (useLink = true));
  });
  onDestroy(() => cleanup?.());

  const remember = () => {
    rememberGoogleFavorite(storage, 'opened');
    sendEvent('google_favorite_click', { source });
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

<style>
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
