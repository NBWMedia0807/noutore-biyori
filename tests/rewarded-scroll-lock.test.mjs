import assert from 'node:assert/strict';
import { test } from 'node:test';
import { startRewardedScrollLock } from '../src/lib/rewarded-scroll-lock.js';

function style() {
  const values = new Map();
  return {
    getPropertyValue: (name) => values.get(name)?.[0] ?? '',
    getPropertyPriority: (name) => values.get(name)?.[1] ?? '',
    setProperty: (name, value, priority) => values.set(name, [value, priority]),
    removeProperty: (name) => values.delete(name)
  };
}

function fixture() {
  const root = { style: style() };
  const body = { style: style(), parentElement: root };
  const doc = Object.assign(new EventTarget(), {
    documentElement: root,
    body,
    visibilityState: 'visible'
  });
  let overlay;
  let mutate;
  let runFrame;
  let expire;
  let tick;
  const restored = [];
  const win = Object.assign(new EventTarget(), {
    document: doc,
    location: { hash: '', pathname: '/quiz/a', search: '' },
    innerWidth: 400,
    innerHeight: 800,
    scrollY: 480,
    scrollTo: ({ top }) => restored.push(top),
    getComputedStyle: (node) => node.computed ?? { visibility: 'visible' },
    setTimeout: (callback, ms) => {
      assert.equal(ms, 5);
      expire = callback;
    },
    clearTimeout: () => { expire = undefined; },
    setInterval: (callback, ms) => {
      assert.equal(ms, 7);
      tick = callback;
      return 2;
    },
    clearInterval: () => { tick = undefined; },
    requestAnimationFrame: (callback) => {
      runFrame = callback;
      return 1;
    },
    cancelAnimationFrame: () => { runFrame = undefined; },
    MutationObserver: class {
      constructor(callback) { mutate = callback; }
      observe() {}
      disconnect() { mutate = undefined; }
    }
  });
  // 画面中央にある要素（vignette 表示中は広告の iframe）
  let centerHit = null;
  const vignetteFrame = {
    tagName: 'IFRAME',
    isConnected: true,
    closest: (selector) => (selector.includes('#site-menu') ? null : vignetteFrame),
    parentElement: body,
    computed: { visibility: 'visible', position: 'fixed' },
    getBoundingClientRect: () => ({ left: 0, right: 400, top: 0, bottom: 800 })
  };
  doc.elementFromPoint = () => centerHit;
  doc.querySelectorAll = (selector) => {
    if (!overlay) return [];
    assert.match(selector, /#goog-content-pause-scrim/);
    assert.match(selector, /:not\(\[name="googlefcPresent"\]\)/);
    return overlay.name === 'googlefcPresent' ? [] : [overlay];
  };
  const lock = startRewardedScrollLock(win, { timeoutMs: 5, recheckMs: 7 });
  return {
    body, root, win, doc, restored, lock,
    update(next) {
      overlay = next && Object.freeze({
        isConnected: true,
        closest: () => null,
        parentElement: body,
        computed: { visibility: 'visible', position: 'fixed' },
        getBoundingClientRect: () => ({ left: 0, right: 400, top: 0, bottom: 800 }),
        ...next
      });
      mutate();
      runFrame();
    },
    showVignette(shown) { centerHit = shown ? vignetteFrame : { tagName: 'P', closest: () => null }; },
    expire: () => expire(),
    tick: () => tick?.(),
    runFrame: () => runFrame?.(),
    hasTick: () => tick !== undefined,
    isLocked: () => body.style.getPropertyValue('position') === 'fixed'
  };
}

test('全面広告を監視してロックし、消えたら元の位置とインラインスタイルを復元する', (t) => {
  const f = fixture();
  t.after(f.lock.stop);
  f.root.style.setProperty('overflow-x', 'clip', 'important');
  f.body.style.setProperty('top', '7px');
  const adStyle = Object.freeze({ position: 'fixed', height: '100%' });

  f.update({ style: adStyle });
  assert.equal(f.body.style.getPropertyValue('top'), '-480px');
  f.win.scrollY = 0;
  f.lock.sync();
  f.body.style.setProperty('width', '98%');
  f.update(null);

  assert.equal(f.isLocked(), false);
  assert.deepEqual(f.restored, [480]);
  assert.equal(f.body.style.getPropertyValue('top'), '7px');
  assert.equal(f.body.style.getPropertyValue('width'), '98%');
  assert.equal(f.root.style.getPropertyValue('overflow-x'), 'clip');
  assert.equal(f.root.style.getPropertyPriority('overflow-x'), 'important');
});

test('下部アンカー、信号用 iframe、不可視広告、サイトメニューはロックしない', (t) => {
  const f = fixture();
  t.after(f.lock.stop);
  for (const overlay of [
    { getBoundingClientRect: () => ({ left: 0, right: 400, top: 740, bottom: 800 }) },
    { name: 'googlefcPresent' },
    { computed: { visibility: 'hidden', position: 'fixed' } },
    { closest: () => ({}) }
  ]) {
    f.update(overlay);
    assert.equal(f.isLocked(), false);
  }
  assert.deepEqual(f.restored, []);
});

test('タイムアウトした広告は再ロックせず、新しい広告はロックする', (t) => {
  const f = fixture();
  t.after(f.lock.stop);
  f.update({});
  f.expire();
  f.lock.sync();
  assert.equal(f.isLocked(), false);
  f.update({});
  assert.equal(f.isLocked(), true);
  f.win.dispatchEvent(new Event('pagehide'));
  f.lock.sync();
  assert.equal(f.isLocked(), false);
  f.win.dispatchEvent(new Event('pageshow'));
  assert.equal(f.isLocked(), true);
});

test('タブ非表示で解除し、復帰と vignette の TOP 指定を処理する', (t) => {
  const f = fixture();
  t.after(f.lock.stop);
  f.win.location.hash = '#google_vignette';
  f.showVignette(true);
  f.lock.sync();
  assert.equal(f.isLocked(), true);
  f.doc.visibilityState = 'hidden';
  f.doc.dispatchEvent(new Event('visibilitychange'));
  assert.deepEqual(f.restored, [480]);
  f.doc.visibilityState = 'visible';
  f.doc.dispatchEvent(new Event('visibilitychange'));
  assert.equal(f.isLocked(), true);
  f.lock.restoreToTop();
  f.win.location.hash = '';
  f.lock.sync();
  assert.deepEqual(f.restored, [480, 0]);
});

test('閉じるアニメーションのあと DOM が変わらなくても、確かめ直して解除する', (t) => {
  const f = fixture();
  t.after(f.lock.stop);
  const computed = { visibility: 'visible', position: 'fixed', opacity: '1' };
  f.update({ computed });
  assert.equal(f.isLocked(), true);
  assert.equal(f.hasTick(), true);

  // フェードアウトが終わって透明になっただけ（DOM の変化なし）
  computed.opacity = '0.01';
  f.tick();
  assert.equal(f.isLocked(), false);
  assert.deepEqual(f.restored, [480]);
  assert.equal(f.hasTick(), false);
});

test('操作できない（pointer-events:none）全面要素ではロックしない', (t) => {
  const f = fixture();
  t.after(f.lock.stop);
  f.update({ computed: { visibility: 'visible', position: 'fixed', pointerEvents: 'none' } });
  assert.equal(f.isLocked(), false);
});

test('閉じたあとの操作（ホイール等）でもすぐ確かめ直す', (t) => {
  const f = fixture();
  t.after(f.lock.stop);
  const computed = { visibility: 'visible', position: 'fixed' };
  f.update({ computed });
  assert.equal(f.isLocked(), true);
  computed.visibility = 'hidden';
  f.doc.dispatchEvent(new Event('wheel'));
  f.runFrame();
  assert.equal(f.isLocked(), false);
});

test('閉じたあと #google_vignette が URL に残っても、広告が画面にいなければ解除する', (t) => {
  const f = fixture();
  t.after(f.lock.stop);
  f.win.location.hash = '#google_vignette';
  f.showVignette(true);
  f.lock.sync();
  assert.equal(f.isLocked(), true);

  // 閉じた: ハッシュは残ったまま、画面中央は本文に戻った
  f.showVignette(false);
  f.tick();
  assert.equal(f.isLocked(), false);
  assert.deepEqual(f.restored, [480]);

  // ハッシュだけでは、もう一度ロックしない
  f.lock.sync();
  assert.equal(f.isLocked(), false);
});

test('広告が閉じるときロック値を !important なしで書き戻しても、元に戻す', (t) => {
  const f = fixture();
  t.after(f.lock.stop);
  f.win.location.hash = '#google_vignette';
  f.showVignette(true);
  f.lock.sync();
  assert.equal(f.isLocked(), true);

  // 広告側が表示前に「見た値」（ロック値）を優先度なしで戻した
  f.body.style.setProperty('overflow-y', 'hidden', '');
  f.body.style.setProperty('position', 'fixed', '');
  f.win.location.hash = '';
  f.showVignette(false);
  f.win.dispatchEvent(new Event('hashchange'));
  assert.equal(f.isLocked(), false);
  assert.equal(f.body.style.getPropertyValue('overflow-y'), '');
  assert.equal(f.root.style.getPropertyValue('overflow-y'), '');
});

test('広告の表示中に別のページへ移っていたら、閉じたあとは移った先の一番上を出す', (t) => {
  const f = fixture();
  t.after(f.lock.stop);
  f.update({});
  assert.equal(f.isLocked(), true);

  // 全画面広告の裏で正解ページへ移った
  f.win.location.pathname = '/quiz/a/answer';
  f.update(null);
  assert.equal(f.isLocked(), false);
  assert.deepEqual(f.restored, [0]);
});

test('同じページで閉じたときは、読んでいた位置に戻す（クエリが同じなら）', (t) => {
  const f = fixture();
  t.after(f.lock.stop);
  f.win.location.search = '?page=2';
  f.update({});
  f.update(null);
  assert.deepEqual(f.restored, [480]);

  // ?page=2 → ?page=3 は別のページとして一番上へ
  f.update({});
  f.win.location.search = '?page=3';
  f.update(null);
  assert.deepEqual(f.restored, [480, 0]);
});
