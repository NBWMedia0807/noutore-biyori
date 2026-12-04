import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AD_RECENT_MS, createAdCloseTracker } from '../src/lib/ad-close-scroll-top.js';

function setup({ navigationRelated = true, followedOnStart = false } = {}) {
  const state = { time: 1000, locked: false, hash: false, closes: 0 };
  const tracker = createAdCloseTracker({
    now: () => state.time,
    isLocked: () => state.locked,
    hasVignetteHash: () => state.hash,
    isNavigationRelated: () => navigationRelated,
    onClosedAfterNavigation: () => { state.closes += 1; },
    followedOnStart
  });
  return { state, tracker };
}

test('closing is detected when the lock releases even if #google_vignette stays in the URL', () => {
  const { state, tracker } = setup();
  state.hash = true;
  state.locked = true;
  tracker.check();
  state.locked = false; // 閉じた。ハッシュは残ったまま
  tracker.check();
  assert.equal(state.closes, 1);
  // ハッシュが残っていても、閉じた広告を「表示中」と数え直さない
  tracker.check();
  assert.equal(state.closes, 1);
});

test('without a lock, the hash still drives open/close', () => {
  const { state, tracker } = setup();
  state.hash = true;
  tracker.check();
  state.hash = false;
  tracker.check();
  assert.equal(state.closes, 1);
});

test('an ad that did not follow a page move keeps the reading position', () => {
  const { state, tracker } = setup({ navigationRelated: false });
  state.locked = true;
  tracker.check();
  state.locked = false;
  tracker.check();
  assert.equal(state.closes, 0);
});

test('page moves during the ad or just after closing it count as ad-related', () => {
  const { state, tracker } = setup({ navigationRelated: false });
  assert.equal(tracker.isShowingOrRecent(), false);
  state.locked = true;
  assert.equal(tracker.isShowingOrRecent(), true);
  state.locked = false;
  tracker.check();
  state.time += AD_RECENT_MS - 1;
  assert.equal(tracker.isShowingOrRecent(), true);
  state.time += 2;
  assert.equal(tracker.isShowingOrRecent(), false);
});

test('a lingering hash alone does not keep the ad "recent" forever', () => {
  const { state, tracker } = setup();
  state.hash = true;
  state.locked = true;
  tracker.check();
  state.locked = false;
  tracker.check();
  state.time += AD_RECENT_MS + 1;
  assert.equal(tracker.isShowingOrRecent(), false);
});

test('a page loaded with the vignette open goes to top on close', () => {
  const { state, tracker } = setup({ navigationRelated: false, followedOnStart: true });
  state.hash = true;
  tracker.check();
  state.hash = false;
  tracker.check();
  assert.equal(state.closes, 1);
});
