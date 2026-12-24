// AdSense の vignette ハッシュと、Google の全画面ゲートに使われる DOM を監視する。
// DOM の名前は Google の公開 API ではないため、可視でビューポートの大半を覆う
// fixed 要素（または fixed 内の要素）に限定する。通常広告、アンカー、サイドレール、
// googlefcPresent の信号用 iframe、サイトメニューはこの条件の対象外。
const OVERLAY_SELECTOR = [
  '#google_vignette',
  '#goog-content-pause-scrim',
  '#goog-continue-reading-wrapper',
  'iframe[src*="fundingchoicesmessages.google.com"]:not([name="googlefcPresent"])'
].join(',');
const VIGNETTE_HASH = '#google_vignette';

// 動画と閉じる操作の時間を確保しつつ、信号が残った場合も10分で背面を解放する。
const MAX_LOCK_MS = 10 * 60 * 1000;
// ロック中は、閉じるアニメーション（フェードやスライド）のあとに DOM の変化が
// 起きなくても解除できるよう、この間隔で全画面広告が残っているかを確かめ直す。
const RECHECK_MS = 500;
const SCROLL_STYLES = {
  'overflow-x': 'hidden',
  'overflow-y': 'hidden',
  'overscroll-behavior-x': 'none',
  'overscroll-behavior-y': 'none'
};

function applyStyles(style, properties) {
  const original = Object.entries(properties).map(([name, value]) => [
    name, value, style.getPropertyValue(name), style.getPropertyPriority(name)
  ]);
  for (const [name, value] of original) style.setProperty(name, value, 'important');
  return () => {
    for (const [name, value, previous, priority] of original) {
      // 広告側が表示中に同じプロパティを触り、閉じるときに「自分が見た値」
      // （＝こちらのロック値）を !important なしで書き戻すことがある。
      // 優先度だけ違っても値がロック値のままなら、こちらが元に戻す。
      if (style.getPropertyValue(name) === value) {
        if (previous) style.setProperty(name, previous, priority);
        else style.removeProperty(name);
      }
    }
  };
}

// #google_vignette は広告を閉じたあとも URL に残ることがある。ハッシュだけで
// 「表示中」とみなすと、閉じた後も背面が止まったままになるため、画面の中央に
// 広告（iframe か ins.adsbygoogle）が実際に全面表示されているときだけ数える。
function vignetteCoversCenter(win) {
  const hit = win.document.elementFromPoint?.(win.innerWidth / 2, win.innerHeight / 2);
  if (!hit || !(hit.tagName === 'IFRAME' || hit.closest?.('ins.adsbygoogle, iframe'))) return false;
  return isFullscreenOverlay(win, hit);
}

function isFullscreenOverlay(win, element) {
  if (!element.isConnected || element.closest('#site-menu, .menu-overlay')) return false;
  const { left, right, top, bottom } = element.getBoundingClientRect();
  const width = Math.min(right, win.innerWidth) - Math.max(left, 0);
  const height = Math.min(bottom, win.innerHeight) - Math.max(top, 0);
  if (width < win.innerWidth * 0.9 || height < win.innerHeight * 0.7) return false;

  let fixed = false;
  for (let node = element; node; node = node.parentElement) {
    const style = win.getComputedStyle(node);
    // 閉じたあとに透明・操作不可で残る要素は、画面をふさいでいないので数えない。
    if (
      style.display === 'none' ||
      style.visibility !== 'visible' ||
      Number(style.opacity ?? 1) < 0.05 ||
      style.pointerEvents === 'none'
    ) {
      return false;
    }
    // ロックで固定した body 自体を、広告の固定コンテナとして数えない。
    if (node === win.document.body || node === win.document.documentElement) continue;
    fixed ||= style.position === 'fixed';
  }
  return fixed;
}

export function startRewardedScrollLock(
  win,
  { timeoutMs = MAX_LOCK_MS, recheckMs = RECHECK_MS } = {}
) {
  const doc = win.document;
  const root = doc.documentElement;
  let lock;
  let timer;
  let recheck;
  let frame;
  let suspended = false;
  let timedOut = new Set();

  function unlock() {
    if (!lock) return;
    win.clearTimeout(timer);
    if (recheck !== undefined) win.clearInterval?.(recheck);
    recheck = undefined;
    const { restoreBody, restoreRoot, top, path } = lock;
    lock = undefined;
    restoreBody();
    restoreRoot();
    // 広告の表示中に別のページへ移っていたら（リンクを押して出た全画面広告を
    // 閉じた場合など）、前のページの位置ではなく、移った先のページの一番上を出す。
    win.scrollTo({ top: currentPath() === path ? top : 0, left: 0, behavior: 'instant' });
  }

  function currentPath() {
    return `${win.location.pathname ?? ''}${win.location.search ?? ''}`;
  }

  function activeOverlays() {
    const active = [...doc.querySelectorAll(OVERLAY_SELECTOR)].filter((element) =>
      isFullscreenOverlay(win, element)
    );
    if (win.location.hash === VIGNETTE_HASH && vignetteCoversCenter(win)) active.push(VIGNETTE_HASH);
    return active;
  }

  function sync() {
    if (suspended || doc.visibilityState === 'hidden') return;
    const active = activeOverlays();
    for (const signal of timedOut) {
      if (!active.includes(signal)) timedOut.delete(signal);
    }
    if (active.every((signal) => timedOut.has(signal))) {
      unlock();
      return;
    }
    if (lock) return;

    const top = win.scrollY;
    const restoreRoot = applyStyles(root.style, SCROLL_STYLES);
    const restoreBody = applyStyles(doc.body.style, {
      ...SCROLL_STYLES,
      position: 'fixed',
      top: `${-top}px`,
      left: '0px',
      right: '0px',
      width: '100%'
    });
    lock = { top, path: currentPath(), restoreRoot, restoreBody };
    timer = win.setTimeout(() => {
      timedOut = new Set(activeOverlays());
      unlock();
    }, timeoutMs);
    recheck = win.setInterval?.(sync, recheckMs);
  }

  // 閉じるアニメーションの終わりや、ユーザーの操作でもすぐ確かめ直す。
  const onSettled = () => {
    if (lock) schedule();
  };

  function schedule() {
    if (frame !== undefined) return;
    frame = win.requestAnimationFrame(() => {
      frame = undefined;
      sync();
    });
  }

  const observer = new win.MutationObserver(schedule);
  const SETTLE_EVENTS = ['transitionend', 'animationend', 'wheel', 'touchstart', 'keydown', 'pointerdown'];
  const onPageHide = () => {
    suspended = true;
    unlock();
  };
  const onPageShow = () => {
    suspended = false;
    sync();
  };
  const onVisibilityChange = () => {
    if (doc.visibilityState === 'hidden') unlock();
    else sync();
  };

  observer.observe(root, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ['style', 'class', 'hidden', 'id', 'src', 'name']
  });
  win.addEventListener('resize', sync);
  win.addEventListener('hashchange', sync);
  win.addEventListener('popstate', sync);
  win.addEventListener('pagehide', onPageHide);
  win.addEventListener('pageshow', onPageShow);
  doc.addEventListener('visibilitychange', onVisibilityChange);
  for (const type of SETTLE_EVENTS) {
    doc.addEventListener(type, onSettled, { capture: true, passive: true });
  }
  sync();

  return {
    sync,
    isLocked() {
      return lock !== undefined;
    },
    restoreToTop() {
      if (lock) lock.top = 0;
    },
    stop() {
      observer.disconnect();
      if (frame !== undefined) win.cancelAnimationFrame(frame);
      win.removeEventListener('resize', sync);
      win.removeEventListener('hashchange', sync);
      win.removeEventListener('popstate', sync);
      win.removeEventListener('pagehide', onPageHide);
      win.removeEventListener('pageshow', onPageShow);
      doc.removeEventListener('visibilitychange', onVisibilityChange);
      for (const type of SETTLE_EVENTS) {
        doc.removeEventListener(type, onSettled, { capture: true });
      }
      unlock();
    }
  };
}
