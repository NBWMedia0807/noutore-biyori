// リンクで移った直後のページを、しばらくのあいだ一番上に保つ。
//
// AdSense の全画面広告（vignette）は、サイト内リンクのクリックを横取りして広告を出し、
// 閉じるとそのリンクをもう一度クリックする（ここでルーターが新しいページへ移り、TOPを出す）。
// ところが約1秒後、広告側のスクロールロック解除が「広告を出す前の位置」へ
// window.scrollTo(0, 前の位置) を呼ぶため、新しいページが途中から表示される。
// 広告ブロック時や広告が出なかったときは起きない。
// 参考: https://github.com/Esdeveniments/esdeveniments-frontend/pull/646
// （同じ現象を実広告で再現し、Chromium で y≈3190、WebKit で y≈3185 に着地と報告）
//
// 全画面広告そのものは止めない（data-google-vignette="false" で止めると稼ぎ頭の枠を失う）。
// 代わりに、移動の直後だけ「ユーザーが操作していないのに下へ飛ぶスクロール」を打ち消す。
// ユーザーが触れたり、ホイールやキーを使ったら、すぐに見張りをやめる。
//
// 広告（iframe）の上から指でスクロールすると、touchstart などが親ページに届かない。
// そのため scroll イベントで見えた動きは、一度に大きく飛んだとき（広告側の位置戻し）だけ
// 打ち消し、少しずつ動くスクロールはユーザーの操作とみなして見張りをやめる
// （以前はこれも引き戻していたため、スマホでスクロールが「ガガガ」と引っかかった。NOBU 12/5）。

export const SCROLL_TOP_GUARD_MS = 3000;

// 1回の scroll イベントでこれ以上一気に下へ飛んだら、広告側の位置戻しとみなす
export const SCROLL_JUMP_PX = 600;

const USER_INPUT_EVENTS = ['wheel', 'touchstart', 'touchmove', 'pointerdown', 'mousedown', 'keydown'];

function verticalTarget(args) {
  const [first, second] = args;
  if (first !== null && typeof first === 'object') {
    return { left: first.left, top: first.top };
  }
  return { left: first, top: second };
}

export function createScrollTopGuard(
  win,
  { durationMs = SCROLL_TOP_GUARD_MS, now = () => Date.now() } = {}
) {
  const doc = win.document;
  let until = 0;
  let active = false;
  let timer;
  let lastY = 0;
  const patched = new Map();

  const originalOf = (name) => patched.get(name)?.original ?? win[name];
  const toTop = (left) =>
    originalOf('scrollTo').call(win, {
      left: Number.isFinite(left) ? left : win.scrollX ?? 0,
      top: 0,
      behavior: 'instant'
    });

  function onScroll() {
    if (!active) return;
    if (now() > until) {
      stop();
      return;
    }
    const y = win.scrollY ?? 0;
    if (y <= 0) {
      lastY = 0;
      return;
    }
    if (y - lastY >= SCROLL_JUMP_PX) {
      // 一気に飛んだ＝広告側の位置戻し。TOPへ戻す
      toTop();
      lastY = 0;
      return;
    }
    // 少しずつの動き＝ユーザーのスクロール（広告の上からでイベントが届かなかった場合）
    stop();
  }

  function onUserInput() {
    stop();
  }

  // 広告側が呼ぶ window.scrollTo / window.scroll を、見張りのあいだだけ
  // 「下へ動かす分」を0に置き換える（横方向やTOPへの移動はそのまま通す）。
  function patch(name) {
    const original = win[name];
    if (typeof original !== 'function') return;
    const wrapper = function (...args) {
      if (active && now() <= until) {
        const { left, top } = verticalTarget(args);
        if (Number.isFinite(top) && top > 0) {
          toTop(left);
          return;
        }
      }
      return original.apply(win, args);
    };
    patched.set(name, { original, wrapper });
    win[name] = wrapper;
  }

  function unpatch() {
    for (const [name, { original, wrapper }] of patched) {
      if (win[name] !== wrapper) continue; // ほかの誰かが差し替えていたら触らない
      if (Object.prototype.hasOwnProperty.call(win, name)) delete win[name];
      if (win[name] !== original) win[name] = original;
    }
    patched.clear();
  }

  function stop() {
    if (!active) return;
    active = false;
    until = 0;
    win.clearTimeout(timer);
    timer = undefined;
    win.removeEventListener('scroll', onScroll);
    for (const type of USER_INPUT_EVENTS) {
      doc.removeEventListener(type, onUserInput, { capture: true });
    }
    unpatch();
  }

  function arm() {
    until = now() + durationMs;
    win.clearTimeout(timer);
    timer = win.setTimeout(stop, durationMs + 50);
    if (active) return;
    active = true;
    lastY = win.scrollY ?? 0;
    win.addEventListener('scroll', onScroll, { passive: true });
    for (const type of USER_INPUT_EVENTS) {
      doc.addEventListener(type, onUserInput, { capture: true, passive: true });
    }
    patch('scrollTo');
    patch('scroll');
  }

  return {
    arm,
    stop,
    isActive() {
      return active && now() <= until;
    }
  };
}
