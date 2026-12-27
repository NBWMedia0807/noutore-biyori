<script context="module">
  // 公式ボタンの入れ物はサイト内で1つだけ作り、ページを移っても使い回す。
  // publisher.js は読み込んだ時にしか描かないので、作り直すと次のページで空になるため。
  let host = null;
</script>

<script>
  // 正解ページは正解画像の下・解説の上、問題ページは「正解ページへ進む」の下、
  // 厳選7問は1ページ目の「4〜7問目にチャレンジ」の下と、2ページ目の第7問のあとに置く。
  //
  // 中身は shadow DOM に入れる。ふつうに置くと、AdSense の自動広告が見出しと
  // 案内文の間に差し込まれ、広告が案内に見えるため（12/25 の本番で2ページとも起きた）。
  // google-anno-skip は文中リンク（ad intents）だけの指定で、自動広告は止められない。
  //
  // 枠と見出し・代わりのリンクはサーバーの HTML から出す。
  // SmartNews などのアプリ内ブラウザでは JS や publisher.js が遅れたり失敗したりするので、
  // 読み込み完了を待たずに案内が見えるようにする。
  import { mount, onDestroy, onMount, unmount } from 'svelte';
  import { afterNavigate } from '$app/navigation';
  import GoogleFavoriteContent from '$lib/components/GoogleFavoriteContent.svelte';
  import {
    GOOGLE_FAVORITE_SCRIPT,
    isGoogleFavoriteHidden,
    syncGoogleFavoriteHiddenClass
  } from '$lib/google-favorite.js';

  /** 計測用の置き場所の名前 */
  export let source = 'answer_page';
  /** すぐ上に別のボタンがある時に、押し間違えないよう間を広げる */
  export let spaced = false;

  let box;
  let content;
  let keepHeight = 0;
  let inShadow = false;

  const storage = () => {
    try {
      return window.localStorage;
    } catch {
      return undefined;
    }
  };

  const syncHidden = () => {
    if (typeof document === 'undefined') return;
    syncGoogleFavoriteHiddenClass(document.documentElement, storage());
  };

  afterNavigate(syncHidden);

  const loadScript = (onFail) => {
    const existing = document.querySelector(`script[src="${GOOGLE_FAVORITE_SCRIPT}"]`);
    if (existing) {
      existing.addEventListener('error', onFail, { once: true });
      return;
    }
    const script = document.createElement('script');
    script.async = true;
    script.src = GOOGLE_FAVORITE_SCRIPT;
    script.onerror = onFail;
    document.head.appendChild(script);
  };

  const placeButton = (target, onReady) => {
    if (!box || !target) return undefined;
    if (!host) {
      host = document.createElement('div');
      host.setAttribute('google-favorites-btn', '');
      host.setAttribute('data-lang', 'ja');
      host.setAttribute('data-theme', 'light');
    }
    if (host.shadowRoot) {
      target.appendChild(host);
      onReady?.();
      return undefined;
    }
    // publisher.js は shadow DOM の中を探さないので、描かれるまでは外に置いて slot で見せ、
    // 描かれたら中へ移す。そのあいだも代わりのリンクは出したままにする。
    target.appendChild(document.createElement('slot'));
    box.appendChild(host);
    loadScript(() => {});
    const started = Date.now();
    const timer = setInterval(() => {
      if (host.shadowRoot) {
        clearInterval(timer);
        target.replaceChildren(host);
        onReady?.();
      } else if (Date.now() - started > 6000) {
        // アプリ内ブラウザなどで描かれない時は、代わりのリンクを残す
        clearInterval(timer);
        host.remove();
      }
    }, 100);
    return () => clearInterval(timer);
  };

  const contentProps = () => ({
    source,
    storage: storage(),
    placeButton,
    // 高さを残す。下の広告やボタンが指の位置へ動いてきて押し間違えるのを防ぐ
    onDismiss: () => (keepHeight = box?.offsetHeight ?? 0)
  });

  const showInShadow = () => {
    if (!box || content) return;
    if (!box.shadowRoot) box.attachShadow({ mode: 'open' });
    content = mount(GoogleFavoriteContent, {
      target: box.shadowRoot,
      props: contentProps()
    });
  };

  onMount(async () => {
    syncHidden();
    if (!box || isGoogleFavoriteHidden(storage())) return;
    // 先に shadow DOM を用意してから、サーバー側の中身を外して中へ移す。
    // 空の枠のまま置くと、その間に自動広告が差し込まれるおそれがあるため。
    if (!box.shadowRoot) box.attachShadow({ mode: 'open' });
    showInShadow();
    inShadow = true;
  });

  onDestroy(() => {
    if (content) unmount(content);
  });
</script>

<!-- google-anno-skip: 自動広告の文中リンク（ad intents）をこの枠の中に入れさせない AdSense 公式の指定 -->
<aside
  class="google-favorite google-anno-skip"
  class:spaced
  aria-label="Googleのお気に入りに追加"
  bind:this={box}
  style={keepHeight ? `min-height:${keepHeight}px` : null}
>
  {#if !inShadow}
    <GoogleFavoriteContent
      {source}
      storage={undefined}
      placeButton={() => undefined}
      onDismiss={() => undefined}
    />
  {/if}
</aside>

<style>
  :global(html.google-favorite-hidden) .google-favorite {
    display: none;
  }

  /* 中身が描かれる前から高さを空けておき、下がずれないようにする */
  .google-favorite {
    display: flex;
    flex-direction: column;
    align-items: center;
    box-sizing: border-box;
    width: 100%;
    min-height: 214px;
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
</style>
