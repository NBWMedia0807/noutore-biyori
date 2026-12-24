<script context="module">
  // 公式ボタンの入れ物はサイト内で1つだけ作り、ページを移っても使い回す。
  // publisher.js は読み込んだ時にしか描かないので、作り直すと次のページで空になるため。
  let host = null;

  // 自動広告が枠の中に入らないか本番で確かめる間だけ true。読者には何も出さず、
  // アドレスに ?gfav=check を付けた時だけ出す。確かめたら、この切り替えごと消す。
  const CHECK_ONLY = true;
</script>

<script>
  // 正解ページの解説の下と、厳選7問の第7問のあとに置く。問題ページには置かない（NOBU 12/25）。
  //
  // 中身は shadow DOM に入れる。ふつうに置くと、AdSense の自動広告が「お知らせ」の見出しと
  // 案内文の間に差し込まれ、広告がお知らせに見えるため（12/25 の本番で2ページとも起きた）。
  // google-anno-skip は文中リンク（ad intents）だけの指定で、自動広告は止められない。
  import { mount, onDestroy, onMount, tick, unmount } from 'svelte';
  import { afterNavigate } from '$app/navigation';
  import GoogleFavoriteContent from '$lib/components/GoogleFavoriteContent.svelte';
  import {
    GOOGLE_FAVORITE_HEAD_SCRIPT,
    GOOGLE_FAVORITE_HIDDEN_CLASS,
    GOOGLE_FAVORITE_SCRIPT,
    isGoogleFavoriteHidden
  } from '$lib/google-favorite.js';

  /** 計測用の置き場所の名前 */
  export let source = 'answer_page';
  /** すぐ上に別のボタンがある時に、押し間違えないよう間を広げる */
  export let spaced = false;

  let box;
  let content;
  let observer;
  let keepHeight = 0;
  let show = !CHECK_ONLY;

  const storage = () => {
    try {
      return window.localStorage;
    } catch {
      return undefined;
    }
  };

  // 押した・断ったあとは、次に開いたページから出さない
  afterNavigate(() => {
    if (CHECK_ONLY) return;
    document.documentElement.classList.toggle(
      GOOGLE_FAVORITE_HIDDEN_CLASS,
      isGoogleFavoriteHidden(storage())
    );
  });

  const loadScript = (onFail) => {
    document.querySelector(`script[src="${GOOGLE_FAVORITE_SCRIPT}"]`)?.remove();
    const script = document.createElement('script');
    script.async = true;
    script.src = GOOGLE_FAVORITE_SCRIPT;
    script.onerror = onFail;
    document.head.appendChild(script);
  };

  const placeButton = (target, onFail) => {
    if (!host) {
      host = document.createElement('div');
      host.setAttribute('google-favorites-btn', '');
      host.setAttribute('data-lang', 'ja');
      host.setAttribute('data-theme', 'light');
    }
    if (host.shadowRoot) {
      target.appendChild(host);
      return undefined;
    }
    // publisher.js は shadow DOM の中を探さないので、描かれるまでは外に置いて slot で見せ、
    // 描かれたら中へ移す
    target.appendChild(document.createElement('slot'));
    box.appendChild(host);
    loadScript(onFail);
    const started = Date.now();
    const timer = setInterval(() => {
      if (host.shadowRoot) {
        clearInterval(timer);
        target.replaceChildren(host);
      } else if (Date.now() - started > 6000) {
        // アプリ内ブラウザなどで描かれない時は、ふつうのリンクに替える
        clearInterval(timer);
        host.remove();
        onFail();
      }
    }, 100);
    return () => clearInterval(timer);
  };

  const showContent = () => {
    if (!box || content) return;
    content = mount(GoogleFavoriteContent, {
      target: box.shadowRoot ?? box.attachShadow({ mode: 'open' }),
      props: {
        source,
        storage: storage(),
        placeButton,
        // 高さを残す。下の広告やボタンが指の位置へ動いてきて押し間違えるのを防ぐ
        onDismiss: () => (keepHeight = box?.offsetHeight ?? 0)
      }
    });
  };

  onMount(async () => {
    if (CHECK_ONLY) {
      if (new URLSearchParams(window.location.search).get('gfav') !== 'check') return;
      show = true;
      await tick();
      document.documentElement.classList.remove(GOOGLE_FAVORITE_HIDDEN_CLASS);
    } else if (isGoogleFavoriteHidden(storage())) {
      return;
    }
    if (host?.shadowRoot || !('IntersectionObserver' in window)) {
      showContent();
      return;
    }
    // 最初の表示と広告を邪魔しないよう、近づくまで読み込まない
    observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        observer.disconnect();
        showContent();
      },
      { rootMargin: '600px 0px' }
    );
    observer.observe(box);
  });

  onDestroy(() => {
    observer?.disconnect();
    if (content) unmount(content);
  });
</script>

<svelte:head>
  {@html `<script>${GOOGLE_FAVORITE_HEAD_SCRIPT}</script>`}
</svelte:head>

{#if show}
  <!-- google-anno-skip: 自動広告の文中リンク（ad intents）をこの枠の中に入れさせない AdSense 公式の指定 -->
  <aside
    class="google-favorite google-anno-skip"
    class:spaced
    aria-label="Googleのお気に入りに追加"
    bind:this={box}
    style={keepHeight ? `min-height:${keepHeight}px` : null}
  ></aside>
{/if}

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
    min-height: 197px;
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
