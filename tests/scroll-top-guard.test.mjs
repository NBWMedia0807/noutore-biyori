import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SCROLL_JUMP_PX, SCROLL_TOP_GUARD_MS, createScrollTopGuard } from '../src/lib/scroll-top-guard.js';

// ブラウザの window を最小限まねる。scrollTo / scroll はプロトタイプ側に置き、
// 見張りが外れたときに元のメソッドへ戻ることも確かめられるようにする。
class FakeTarget {
  constructor() {
    this.listeners = new Map();
  }
  addEventListener(type, fn) {
    if (!this.listeners.has(type)) this.listeners.set(type, new Set());
    this.listeners.get(type).add(fn);
  }
  removeEventListener(type, fn) {
    this.listeners.get(type)?.delete(fn);
  }
  dispatch(type) {
    for (const fn of [...(this.listeners.get(type) ?? [])]) fn({ type });
  }
  count(type) {
    return this.listeners.get(type)?.size ?? 0;
  }
}

class FakeWindow extends FakeTarget {
  constructor(clock) {
    super();
    this.clock = clock;
    this.document = new FakeTarget();
    this.scrollX = 0;
    this.scrollY = 0;
    this.timers = [];
  }
  setTimeout(fn, ms) {
    const timer = { at: this.clock.time + ms, fn };
    this.timers.push(timer);
    return timer;
  }
  clearTimeout(timer) {
    this.timers = this.timers.filter((t) => t !== timer);
  }
  advance(ms) {
    this.clock.time += ms;
    const due = this.timers.filter((t) => t.at <= this.clock.time);
    this.timers = this.timers.filter((t) => t.at > this.clock.time);
    for (const t of due) t.fn();
  }
}
// 実ブラウザと同じく、スクロールすると scroll イベントが起きる
FakeWindow.prototype.scrollTo = function (a, b) {
  const target = typeof a === 'object' ? a : { left: a, top: b };
  if (Number.isFinite(target.left)) this.scrollX = target.left;
  if (Number.isFinite(target.top)) this.scrollY = target.top;
  this.dispatch('scroll');
};
FakeWindow.prototype.scroll = FakeWindow.prototype.scrollTo;

function setup() {
  const clock = { time: 1000 };
  const win = new FakeWindow(clock);
  const guard = createScrollTopGuard(win, { now: () => clock.time });
  return { win, guard };
}

test('the ad restoring the old position about 1s after the move is undone', () => {
  const { win, guard } = setup();
  guard.arm(); // リンクで新しいページへ移った直後（TOPを出したところ）
  win.advance(1000);
  win.scrollTo(0, 3190); // 広告側のロック解除が前のページの位置へ戻す
  assert.equal(win.scrollY, 0);
  win.scrollTo({ top: 3190, left: 0, behavior: 'instant' });
  assert.equal(win.scrollY, 0);
  win.scroll(0, 3190);
  assert.equal(win.scrollY, 0);
});

test('a scroll that bypasses window.scrollTo is pulled back to the top', () => {
  const { win, guard } = setup();
  guard.arm();
  win.advance(900);
  // 広告側が元の scrollTo を先に握っていた場合（差し替えを通らない）
  win.scrollY = 2400;
  win.dispatch('scroll');
  assert.equal(win.scrollY, 0);
});

test('the user touching or scrolling ends the guard right away', () => {
  for (const input of ['touchstart', 'touchmove', 'wheel', 'pointerdown', 'mousedown', 'keydown']) {
    const { win, guard } = setup();
    guard.arm();
    win.document.dispatch(input);
    assert.equal(guard.isActive(), false, input);
    win.scrollY = 500; // ユーザー自身のスクロール
    win.dispatch('scroll');
    assert.equal(win.scrollY, 500, input);
    win.scrollTo(0, 800);
    assert.equal(win.scrollY, 800, input);
  }
});

test('the guard ends on its own after a few seconds and restores scrollTo', () => {
  const { win, guard } = setup();
  guard.arm();
  assert.ok(Object.hasOwn(win, 'scrollTo'));
  win.advance(SCROLL_TOP_GUARD_MS + 100);
  assert.equal(guard.isActive(), false);
  assert.equal(Object.hasOwn(win, 'scrollTo'), false);
  assert.equal(Object.hasOwn(win, 'scroll'), false);
  assert.equal(win.count('scroll'), 0);
  assert.equal(win.document.count('touchstart'), 0);
  win.scrollTo(0, 700);
  assert.equal(win.scrollY, 700);
});

test('stopping (a new navigation such as Back) lets the router restore the reading position', () => {
  const { win, guard } = setup();
  guard.arm();
  guard.stop();
  win.scrollTo(0, 1200); // 「戻る」で前のページの読んでいた位置へ
  assert.equal(win.scrollY, 1200);
});

test('scrolling to the top or sideways still works while guarding', () => {
  const { win, guard } = setup();
  guard.arm();
  win.scrollTo({ top: 0, left: 0, behavior: 'instant' });
  assert.equal(win.scrollY, 0);
  win.scrollTo({ left: 30 });
  assert.equal(win.scrollX, 30);
});

test('arming again extends the guard without stacking listeners', () => {
  const { win, guard } = setup();
  guard.arm();
  win.advance(SCROLL_TOP_GUARD_MS - 500);
  guard.arm();
  win.advance(1000);
  assert.equal(guard.isActive(), true);
  assert.equal(win.count('scroll'), 1);
  win.scrollTo(0, 900);
  assert.equal(win.scrollY, 0);
  guard.stop();
  assert.equal(Object.hasOwn(win, 'scrollTo'), false);
});

test('a finger scroll that starts over an ad (no touch event reaches the page) is not pulled back', () => {
  const { win, guard } = setup();
  guard.arm(); // カテゴリの2ページ目へ移った直後
  win.advance(300);
  // 広告の上から指で下へ。touchstart は親ページに届かず、scroll だけが少しずつ来る
  for (const y of [40, 110, 210, 340, 500]) {
    win.scrollY = y;
    win.dispatch('scroll');
    assert.equal(win.scrollY, y);
  }
  assert.equal(guard.isActive(), false);
  win.scrollTo(0, 900); // 見張りが外れたあとは何も邪魔しない
  assert.equal(win.scrollY, 900);
});

test('a jump of a whole screen or more in one scroll event is still undone', () => {
  const { win, guard } = setup();
  guard.arm();
  win.advance(1000);
  win.scrollY = SCROLL_JUMP_PX + 10;
  win.dispatch('scroll');
  assert.equal(win.scrollY, 0);
  assert.equal(guard.isActive(), true);
});
