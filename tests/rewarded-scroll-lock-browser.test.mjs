import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { copyFile, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { test } from 'node:test';

async function debuggerUrl(profile, fixtureUrl, signal) {
  const deadline = Date.now() + 8000;
  while (Date.now() < deadline) {
    signal.throwIfAborted();
    try {
      // Chrome selects an available port for this profile.
      const [port] = (await readFile(join(profile, 'DevToolsActivePort'), 'utf8')).trim().split(/\r?\n/);
      if (port) {
        const response = await fetch(`http://127.0.0.1:${port}/json/list`, { signal });
        if (response.ok) {
          const targets = await response.json();
          const page = targets.find(({ type, url }) => type === 'page' && url === fixtureUrl);
          if (page?.webSocketDebuggerUrl) return page.webSocketDebuggerUrl;
        }
      }
    } catch (error) {
      signal.throwIfAborted();
      if (error.code !== 'ENOENT' && error.cause?.code !== 'ECONNREFUSED') throw error;
    }
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error('Chrome の fixture のページターゲットを取得できませんでした');
}

async function connectChrome(url, signal, t) {
  signal.throwIfAborted();
  const socket = new WebSocket(url);
  t.after(() => socket.close());
  const pending = new Map();
  const disconnect = () => {
    const error = signal.reason ?? new Error('Chrome の WebSocket が切断されました');
    for (const { reject } of pending.values()) reject(error);
    pending.clear();
  };
  socket.addEventListener('close', disconnect);
  signal.addEventListener('abort', disconnect, { once: true });
  await new Promise((resolve, reject) => {
    const fail = (event) => reject(event.error ?? new Error('Chrome の WebSocket を開けませんでした'));
    socket.addEventListener('open', resolve, { once: true });
    socket.addEventListener('error', fail, { once: true });
    socket.addEventListener('close', fail, { once: true });
    signal.addEventListener('abort', () => reject(signal.reason), { once: true });
  });
  socket.addEventListener('message', ({ data }) => {
    const { id, result, error } = JSON.parse(data);
    const request = pending.get(id);
    if (!request) return;
    pending.delete(id);
    if (error) request.reject(new Error(`${request.method}: ${error.message}`));
    else request.resolve(result);
  });
  let id = 0;
  return (method, params = {}) => new Promise((resolve, reject) => {
    signal.throwIfAborted();
    if (socket.readyState !== WebSocket.OPEN) throw new Error('Chrome の WebSocket が切断されました');
    const requestId = ++id;
    socket.send(JSON.stringify({ id: requestId, method, params }));
    pending.set(requestId, { method, resolve, reject });
  });
}

async function waitFor(send, expression) {
  for (let attempt = 0; attempt < 80; attempt++) {
    const { result, exceptionDetails } = await send('Runtime.evaluate', {
      expression,
      returnByValue: true
    });
    if (exceptionDetails) throw new Error(exceptionDetails.exception.description);
    if (result.value) return result.value;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  assert.fail(`ブラウザーで条件を満たしませんでした: ${expression}`);
}

const devices = [
  {
    name: 'iPhone 相当', width: 390, height: 844,
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1'
  },
  {
    name: 'Android 相当', width: 412, height: 915,
    userAgent: 'Mozilla/5.0 (Linux; Android 15; Pixel 8) AppleWebKit/537.36 Chrome/156.0.0.0 Mobile Safari/537.36'
  }
];

for (const { name, width, height, userAgent } of devices) {
  test(`${name}の Chromium で背景を固定し、閉じたら読んでいた位置に戻る`, {
    timeout: 25000
  }, async (t) => {
    // 実際のロックモジュールを静的フィクスチャから読み込む。
    const dir = await mkdtemp(join(tmpdir(), 'rewarded-scroll-lock-'));
    let chrome;
    let closed;
    t.after(async () => {
      try {
        if (chrome?.pid && chrome.exitCode === null && chrome.signalCode === null) {
          chrome.kill();
          const forceKill = setTimeout(() => chrome.kill('SIGKILL'), 2000);
          try {
            await closed;
          } finally {
            clearTimeout(forceKill);
          }
        }
      } finally {
        await rm(dir, { recursive: true, force: true });
      }
    });
    const html = join(dir, 'fixture.html');
    const fixtureUrl = pathToFileURL(html).href;
    await copyFile(new URL('../src/lib/rewarded-scroll-lock.js', import.meta.url),
      join(dir, 'rewarded-scroll-lock.js'));
    await writeFile(html, `<!doctype html>
<meta name="viewport" content="width=device-width,initial-scale=1">
<style>body { margin: 0; overflow-x: hidden; } main { height: 4000px; }</style>
<main>背景</main>
<script type="module">
  import { startRewardedScrollLock } from './rewarded-scroll-lock.js';

  const lock = startRewardedScrollLock(window);
  window.__runTest = () => {
    const ad = document.createElement('div');
    ad.id = 'goog-content-pause-scrim';
    ad.style.cssText = 'position: fixed; inset: 0';
    ad.innerHTML = '<button>閉じる</button>';
    window.adMarkup = ad.outerHTML;
    document.body.append(ad);
    lock.sync();
    return true;
  };
</script>`);

    const profile = join(dir, 'profile');
    const lifetime = new AbortController();
    const signal = AbortSignal.any([t.signal, lifetime.signal]);
    chrome = spawn(process.env.CHROME_BIN ?? '/usr/bin/google-chrome', [
      '--headless=new', '--no-sandbox',
      '--disable-gpu', '--disable-dev-shm-usage', '--disable-extensions',
      '--disable-background-networking', '--allow-file-access-from-files',
      '--remote-debugging-port=0', `--user-data-dir=${profile}`, fixtureUrl
    ], { stdio: ['ignore', 'ignore', 'pipe'] });
    let stderr = '';
    chrome.stderr.setEncoding('utf8').on('data', (chunk) => { stderr += chunk; });
    chrome.once('error', (error) => lifetime.abort(error));
    closed = new Promise((resolve) => chrome.once('close', (code, exitSignal) => {
      lifetime.abort(new Error(`Chrome が終了しました (${exitSignal ?? code})\n${stderr.trim()}`));
      resolve();
    }));
    const send = await connectChrome(await debuggerUrl(profile, fixtureUrl, signal), signal, t);
    await send('Runtime.enable');

    await send('Emulation.setDeviceMetricsOverride', {
      width, height, deviceScaleFactor: 2, mobile: true
    });
    await send('Emulation.setTouchEmulationEnabled', { enabled: true });
    await send('Emulation.setUserAgentOverride', { userAgent });
    await waitFor(send, `typeof window.__runTest === 'function' && innerWidth === ${width} &&
      innerHeight === ${height} && navigator.maxTouchPoints > 0 &&
      navigator.userAgent === ${JSON.stringify(userAgent)}`);
    await waitFor(send, `scrollTo(0, 640); scrollY === 640`);
    await waitFor(send, 'window.__runTest()');
    await waitFor(send, `document.body.style.top === '-640px' &&
      getComputedStyle(document.documentElement).overflowY === 'hidden'`);
    const stable = `adMarkup === document.querySelector('#goog-content-pause-scrim').outerHTML &&
      document.querySelector('main').getBoundingClientRect().top === -640`;
    await waitFor(send, `scrollTo(0, 1200); ${stable}`);
    await send('Input.synthesizeScrollGesture', {
      x: 150, y: 500, yDistance: -350, speed: 800, gestureSourceType: 'touch'
    });
    await waitFor(send, stable);
    await waitFor(send, `document.querySelector('#goog-content-pause-scrim').remove(); true`);
    await waitFor(send, `!document.body.style.position && scrollY === 640 &&
      getComputedStyle(document.body).overflowX === 'hidden'`);
    await waitFor(send, `scrollTo(0, 950); scrollY === 950`);
  });
}
