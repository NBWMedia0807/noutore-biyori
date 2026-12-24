import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';

const source = readFileSync(
  join(dirname(fileURLToPath(import.meta.url)), '../src/lib/components/AdSense.svelte'),
  'utf8'
);

const match = source.match(/function pushAd\(\) \{[\s\S]*?return true;\n  \}/);
if (!match) {
  throw new Error('AdSense.svelte から pushAd() を取り出せませんでした');
}
const pushAdFn = match[0];

function runPushAd({ isConnected = true, adsbygoogleStatus = undefined, pushedPath = '', currentPath = '/quiz/a', destroyed = false, allowed = true } = {}) {
  let pushes = 0;
  let polls = 0;
  const adRef = {
    isConnected,
    hasAttribute: (name) => name === 'data-adsbygoogle-status' && adsbygoogleStatus != null && adsbygoogleStatus !== '',
    dataset: { adsbygoogleStatus }
  };
  const state = {
    adRef,
    destroyed,
    currentPath,
    pushedPath,
    adPushed: false,
    adsenseRequestsAllowed: () => allowed,
    startPolling: () => {
      polls += 1;
    },
    window: {
      adsbygoogle: {
        push: () => {
          pushes += 1;
        }
      }
    }
  };
  const result = runInNewContext(`${pushAdFn}\npushAd()`, state);
  return { result, pushes, polls, pushedPath: state.pushedPath, adPushed: state.adPushed };
}

test('未処理の ins は push してポーリングを始める', () => {
  const out = runPushAd();
  assert.equal(out.result, true);
  assert.equal(out.pushes, 1);
  assert.equal(out.polls, 1);
  assert.equal(out.adPushed, true);
  assert.equal(out.pushedPath, '/quiz/a');
});

test('他スロットの push で処理済みの ins は再 push せず、ポーリングだけ始める（枠を表示する）', () => {
  const out = runPushAd({ adsbygoogleStatus: 'done' });
  assert.equal(out.result, true);
  assert.equal(out.pushes, 0);
  assert.equal(out.polls, 1);
  assert.equal(out.adPushed, true);
  assert.equal(out.pushedPath, '/quiz/a');
});

test('DOM から外れた ins は何もしない', () => {
  const out = runPushAd({ isConnected: false, adsbygoogleStatus: 'done' });
  assert.equal(out.result, false);
  assert.equal(out.pushes, 0);
  assert.equal(out.polls, 0);
  assert.equal(out.adPushed, false);
  assert.equal(out.pushedPath, '');
});

test('同じパスでは二重 push も二重ポーリングもしない', () => {
  const out = runPushAd({ pushedPath: '/quiz/a' });
  assert.equal(out.result, false);
  assert.equal(out.pushes, 0);
  assert.equal(out.polls, 0);
});

test('未配信やタイムアウトでは枠を畳み、空の枠を表示しない', () => {
  assert.match(source, /function collapse\(/);
  assert.match(source, /COLLAPSE_AFTER_MS = 4000/);
  assert.doesNotMatch(source, /if \(attempts > 100\) \{\s*reveal\(\)/);
});

// ---- 4秒で畳んだ枠に、あとから広告が届いたときの表示し直し ----

function extractFn(name) {
  const re = new RegExp(`function ${name}\\(\\) \\{[\\s\\S]*?\\n  \\}\\n`);
  const m = source.match(re);
  if (!m) throw new Error(`AdSense.svelte から ${name}() を取り出せませんでした`);
  return m[0];
}

function makeLateFillContext({ status = undefined, iframeHeight = 0 } = {}) {
  const classes = new Set();
  const styles = new Map();
  const containerRef = {
    classList: {
      add: (...c) => c.forEach((x) => classes.add(x)),
      remove: (...c) => c.forEach((x) => classes.delete(x))
    },
    style: {
      setProperty: (k, v) => styles.set(k, v),
      removeProperty: (k) => styles.delete(k)
    }
  };
  let iframe = iframeHeight > 0 ? { getAttribute: () => String(iframeHeight), offsetHeight: iframeHeight } : null;
  const adRef = {
    dataset: { adStatus: status },
    querySelector: () => iframe
  };
  const observers = [];
  class FakeMutationObserver {
    constructor(cb) {
      this.cb = cb;
      this.connected = false;
      observers.push(this);
    }
    observe() {
      this.connected = true;
    }
    disconnect() {
      this.connected = false;
    }
  }
  const timers = [];
  const ctx = {
    adRef,
    containerRef,
    destroyed: false,
    lateFillObs: null,
    lateFillTimer: null,
    LATE_FILL_WATCH_MS: 30000,
    MutationObserver: FakeMutationObserver,
    setTimeout: (fn) => {
      timers.push(fn);
      return timers.length;
    },
    clearTimeout: () => {},
    Boolean,
    parseInt
  };
  const code = ['isFilled', 'reveal', 'collapse', 'watchLateFill', 'stopLateFillWatch']
    .map(extractFn)
    .join('\n');
  runInNewContext(code, ctx);
  return {
    ctx,
    classes,
    styles,
    observers,
    timers,
    fill: () => {
      adRef.dataset.adStatus = 'filled';
      iframe = { getAttribute: () => '250', offsetHeight: 250 };
    },
    unfill: () => {
      adRef.dataset.adStatus = 'unfilled';
    }
  };
}

test('畳んだあとに広告が届いたら、枠を表示し直して見張りをやめる', () => {
  const t = makeLateFillContext();
  runInNewContext('collapse(); watchLateFill();', t.ctx);
  assert.equal(t.styles.get('display'), 'none');
  assert.ok(t.classes.has('ad-collapsed'));
  assert.equal(t.observers.length, 1);
  assert.equal(t.observers[0].connected, true);

  t.fill();
  t.observers[0].cb();
  assert.equal(t.styles.has('display'), false);
  assert.ok(t.classes.has('revealed'));
  assert.equal(t.classes.has('ad-collapsed'), false);
  assert.equal(t.observers[0].connected, false);
});

test('畳んだあとに未配信と決まったら、畳んだまま見張りをやめる', () => {
  const t = makeLateFillContext();
  runInNewContext('collapse(); watchLateFill();', t.ctx);
  t.unfill();
  t.observers[0].cb();
  assert.equal(t.styles.get('display'), 'none');
  assert.equal(t.classes.has('revealed'), false);
  assert.equal(t.observers[0].connected, false);
});

test('30秒たっても届かなければ、見張りをやめる', () => {
  const t = makeLateFillContext();
  runInNewContext('collapse(); watchLateFill();', t.ctx);
  assert.equal(t.timers.length, 1);
  t.timers[0]();
  assert.equal(t.observers[0].connected, false);
  assert.equal(t.styles.get('display'), 'none');
});

test('見張り開始の時点で既に入っていれば、すぐ表示する', () => {
  const t = makeLateFillContext({ status: 'filled', iframeHeight: 250 });
  runInNewContext('collapse(); watchLateFill();', t.ctx);
  assert.equal(t.styles.has('display'), false);
  assert.ok(t.classes.has('revealed'));
  assert.equal(t.observers[0].connected, false);
});

test('遷移時と破棄時に遅延表示の見張りを止める', () => {
  assert.match(source, /async function resetForNavigation\(\) \{[\s\S]*?stopLateFillWatch\(\);/);
  assert.match(source, /onDestroy\(\(\) => \{[\s\S]*?stopLateFillWatch\(\);/);
});
