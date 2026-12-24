<script>
  // 正解ページの解説の下と、厳選7問の第7問のあとに置く。問題ページには置かない（NOBU 12/25）。
  import { afterNavigate } from '$app/navigation';
  import { sendEvent } from '$lib/ga';
  import {
    GOOGLE_FAVORITE_HEAD_SCRIPT,
    GOOGLE_FAVORITE_HIDDEN_CLASS,
    GOOGLE_FAVORITE_URL,
    isGoogleFavoriteHidden,
    rememberGoogleFavorite
  } from '$lib/google-favorite.js';

  /** 計測用の置き場所の名前 */
  export let source = 'answer_page';

  let box;
  let dismissed = false;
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
    // 試験 Worker だけ: ?gfav=show を付けて開くと、押した記録を消してもう一度出す（見本の確認用）
    if (new URL(window.location.href).searchParams.get('gfav') === 'show') {
      storage()?.removeItem('noutore:google-favorite');
    }
    document.documentElement.classList.toggle(
      GOOGLE_FAVORITE_HIDDEN_CLASS,
      isGoogleFavoriteHidden(storage())
    );
  });

  const handleOpen = () => {
    rememberGoogleFavorite(storage(), 'opened');
    sendEvent('google_favorite_click', { source });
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
  aria-label="Googleのお気に入りに追加"
  bind:this={box}
  style={dismissed ? `min-height:${keepHeight}px` : null}
>
  {#if dismissed}
    <p class="done" role="status">今後は表示しません。</p>
  {:else}
    <a
      class="add"
      href={GOOGLE_FAVORITE_URL}
      target="_blank"
      rel="noopener"
      on:click={handleOpen}
    >
      <svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true">
        <path
          d="M12 3.2l2.7 5.6 6.1.8-4.5 4.3 1.1 6.1L12 17.1 6.6 20l1.1-6.1L3.2 9.6l6.1-.8z"
          fill="#ed9200"
        />
      </svg>
      <span>Googleのお気に入りに<br class="sp" />脳トレ日和を追加</span>
    </a>
    <p class="how">
      新しい問題をGoogleで見つけやすくなります。<br />次の画面で「脳トレ日和」にチェックを入れてください。
    </p>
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
    margin-block: 12px;
  }

  .add {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 12px;
    width: 100%;
    min-height: 64px;
    padding: 10px 20px;
    border: 2px solid #e8a33d;
    border-radius: 12px;
    background: #fff;
    color: #884000;
    font-size: 1.05rem;
    font-weight: 700;
    line-height: 1.5;
    text-decoration: none;
  }

  .add:hover {
    background: #fffaf0;
  }

  .add svg {
    flex: none;
  }

  .how {
    margin: 10px 0 0;
    color: #555f6e;
    font-size: 0.9rem;
    line-height: 1.7;
    text-align: center;
    text-wrap: balance;
  }

  .dismiss {
    min-height: 44px;
    margin-top: 4px;
    padding: 0 16px;
    border: 0;
    background: none;
    color: #555f6e;
    font: inherit;
    font-size: 0.9rem;
    text-decoration: underline;
    text-underline-offset: 0.2em;
    cursor: pointer;
  }

  .done {
    margin: 0;
    color: #555f6e;
    font-size: 0.95rem;
  }

  @media (min-width: 641px) {
    .sp {
      display: none;
    }

    .add {
      width: auto;
      min-width: 420px;
    }
  }
</style>
