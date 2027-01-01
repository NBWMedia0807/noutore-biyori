import { before, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { setTimeout as delay } from 'node:timers/promises';

const DEFAULT_BASE_URL = 'http://localhost:5173';
const baseURL = process.env.QUIZ_BASE_URL || DEFAULT_BASE_URL;
const serverCommand = process.env.QUIZ_TEST_SERVER_COMMAND || 'pnpm';
const serverArgs = process.env.QUIZ_TEST_SERVER_ARGS
  ? process.env.QUIZ_TEST_SERVER_ARGS.split(' ').filter(Boolean)
  : ['dev', '--', '--host=localhost', '--port=5173'];

const KNOWN_SLUGS = (process.env.QUIZ_KNOWN_SLUGS || '')
  .split(',')
  .map((value) => value.trim())
  .filter(Boolean);

const serverLogs = [];
let devServer;
let devServerGroupPid = null;

const waitForServer = async (url, attempts = 60, intervalMs = 1000) => {
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    if (devServer?.exitCode !== null) {
      throw new Error(`Dev server exited unexpectedly with code ${devServer.exitCode}`);
    }

    try {
      const response = await fetch(url, { redirect: 'manual' });
      if (response.status >= 200 && response.status < 500) {
        return;
      }
    } catch (err) {
      serverLogs.push(`[waitForServer] attempt ${attempt + 1} failed: ${err.message}`);
    }

    await delay(intervalMs);
  }

  throw new Error(`Timed out waiting for dev server at ${url}`);
};

const fetchWithLog = async (path) => {
  const target = new URL(path, baseURL).toString();
  const response = await fetch(target, { redirect: 'manual' });

  let bodySnippet = '';
  try {
    const text = await response.clone().text();
    bodySnippet = text.slice(0, 160);
  } catch (err) {
    bodySnippet = `<unavailable: ${err?.message ?? 'unknown'}>`;
  }

  return { response, bodySnippet };
};

const resolveSlugs = async () => {
  if (KNOWN_SLUGS.length >= 2) {
    return KNOWN_SLUGS.slice(0, 2);
  }

  throw new Error(
    'テストには最低2つのクイズスラッグが必要です。QUIZ_KNOWN_SLUGS環境変数を設定してください。'
  );
};

before(async () => {
  if (process.env.QUIZ_TEST_SKIP_SERVER === '1') {
    return;
  }

  devServer = spawn(serverCommand, serverArgs, {
    env: { ...process.env, NODE_ENV: 'test' },
    stdio: ['ignore', 'pipe', 'pipe'],
    detached: true
  });
  devServerGroupPid = devServer.pid ?? null;

  if (devServer.stdout) {
    devServer.stdout.on('data', (chunk) => {
      const text = chunk.toString();
      serverLogs.push(text.trim());
      process.stdout.write(`[dev] ${text}`);
    });
  }

  if (devServer.stderr) {
    devServer.stderr.on('data', (chunk) => {
      const text = chunk.toString();
      serverLogs.push(text.trim());
      process.stderr.write(`[dev:err] ${text}`);
    });
  }

  devServer.on('exit', (code, signal) => {
    serverLogs.push(`[dev] exited with code=${code} signal=${signal}`);
    devServerGroupPid = null;
  });

  const healthUrl = new URL('/', baseURL).toString();
  await waitForServer(healthUrl);
});

after(async () => {
  if (devServer && devServer.exitCode === null) {
    if (devServerGroupPid !== null) {
      try {
        process.kill(-devServerGroupPid, 'SIGTERM');
      } catch (err) {
        serverLogs.push(`[dev] failed to send group SIGTERM: ${err.message}`);
      }
    }

    devServer.kill('SIGTERM');
    try {
      const waitForExit = () =>
        devServer.exitCode !== null ? Promise.resolve() : once(devServer, 'exit');

      await Promise.race([
        waitForExit(),
        (async () => {
          await delay(5000);
          if (devServer.exitCode === null) {
            serverLogs.push('[dev] forcing SIGKILL after timeout');
            if (devServerGroupPid !== null) {
              try {
                process.kill(-devServerGroupPid, 'SIGKILL');
              } catch (err) {
                serverLogs.push(`[dev] failed to send group SIGKILL: ${err.message}`);
              }
            }
            devServer.kill('SIGKILL');
            await waitForExit();
          }
        })()
      ]);
    } catch (err) {
      serverLogs.push(`[dev] failed to exit cleanly: ${err.message}`);
    }
  }
});

test('quiz detail and answer pages retain navigation and ad slots without follow buttons', async () => {
  const slugs = await resolveSlugs();
  assert.ok(slugs.length >= 2, 'At least two slugs are required for the smoke test');

  for (const slug of slugs) {
    const verifyResponse = async (path, label) => {
      const result = await fetchWithLog(path);
      if (result.response.status === 308) {
        const location = result.response.headers.get('location');
        assert.ok(location, `${label} should include Location header when redirecting`);
        const redirected = await fetchWithLog(location);
        assert.strictEqual(
          redirected.response.status,
          200,
          `Expected 200 for ${location} via ${label}, got ${redirected.response.status}`
        );
        return redirected;
      }

      assert.strictEqual(
        result.response.status,
        200,
        `Expected 200 for ${label}, got ${result.response.status}`
      );
      return result;
    };

    const questionPath = `/quiz/${encodeURIComponent(slug)}`;
    for (const [path, cta, slots] of [
      [questionPath, '正解ページへ進む', ['4170928887', '5428887502', '3921249196', '1724332823']],
      [`${questionPath}/answer`, '問題ページに戻る', ['4170928887', '3921249196', '5428887502', '1724332823']]
    ]) {
      const { response } = await verifyResponse(path, path);
      const html = await response.text();
      assert.doesNotMatch(html, /フォローする|SNSも毎日更新中/, path);
      const reservedAd = html.indexOf('data-ad-slot="4170928887"');
      // 広告枠の上の「広告」表記は出さない（2027-01-02 NOBU依頼）
      assert.doesNotMatch(html, /class="ad-label/, path);
      assert.doesNotMatch(html, /<p[^>]*>広告<\/p>/, path);
      if (slug === 'sample-quiz-a') {
        const image = html.search(/<img[^>]+alt="(?:サンプルクイズAの問題イメージ|正解画像)"/);
        assert.ok(image >= 0 && image < reservedAd, `${path} should show the image before the ad`);
      }
      const secondAd = html.indexOf('data-ad-slot="3921249196"');
      const ctaSpacer = html.indexOf('class="cta-ad-spacer');
      assert.ok(ctaSpacer > html.lastIndexOf(cta) && secondAd > ctaSpacer, path);
      if (path === questionPath) {
        assert.doesNotMatch(html, /to-answer--mobile/, path);
        assert.equal([...html.matchAll(/正解ページへ進む/g)].length, 1, path);
      }
      assert.ok(html.includes(cta), `${path} should include ${cta}`);
      assert.deepEqual(
        [...html.matchAll(/data-ad-slot="([0-9]+)"/g)].map((match) => match[1]),
        slots,
        `${path} should retain its ad slots in order`
      );
    }
  }
});

test(
  'stub answer links to one next quiz in the same category after the explanation',
  {
    skip: !KNOWN_SLUGS.includes('sample-quiz-a'),
  },
  async () => {
    const { response } = await fetchWithLog('/quiz/sample-quiz-a/answer');
    assert.equal(response.status, 200);
    const html = await response.text();
    const challenge = html.indexOf('さらにもう一問！');
    const note = html.indexOf('※複数の正解');
    assert.ok(note >= 0 && challenge > note);
    const slice = html.slice(challenge, html.indexOf('</section>', challenge));
    assert.match(slice, /href="\/category\/sample-category\/sample-quiz-next"/);
    assert.match(slice, /<img\b[^>]*src="[^"]+"[^>]*loading="lazy"[^>]*width="160"[^>]*height="90"/);

    assert.doesNotMatch(slice, /<source\b/);

    const { response: single } = await fetchWithLog('/quiz/crossword-sample/answer');
    assert.equal(single.status, 200);
    assert.doesNotMatch(await single.text(), /さらにもう一問！/);
  }
);

test(
  '締めの一言は単独のブロックにせず、解説の最後の段落に入れる',
  {
    skip: !KNOWN_SLUGS.includes('sample-quiz-a'),
  },
  async () => {
    const { response } = await fetchWithLog('/quiz/sample-quiz-a/answer');
    assert.equal(response.status, 200);
    const html = await response.text();
    const explanation = html.match(/<section[^>]*class="answer-explanation[^"]*"[^>]*>[\s\S]*?<\/section>/)?.[0];
    assert.ok(explanation);
    const paragraphs = [...explanation.matchAll(/<p>([\s\S]*?)<\/p>/g)].map((m) => m[1]);
    assert.equal(paragraphs.at(-1), '明日も新しい問題を公開予定です。ぜひ挑戦してください！');
    const visible = html.replace(/<script[\s\S]*?<\/script>/g, '');
    assert.equal(visible.split('明日も新しい問題を公開予定です。').length - 1, 1);
    assert.doesNotMatch(html, /class="closing/);
  }
);

test('math-quiz の正解ページにほかの計算クイズへのリンクが出る', async () => {
  const { response } = await fetchWithLog('/quiz/arithmetic-quiz/stub-order/answer');
  assert.equal(response.status, 200);
  const html = await response.text();
  const relatedSection = html.match(/<section[^>]*aria-labelledby="arithmetic-links-heading"[^>]*>[\s\S]*?<\/section>/)?.[0];
  assert.ok(relatedSection);
  assert.match(relatedSection, /<h2\b[^>]*\bid="arithmetic-links-heading"[^>]*>ほかの計算クイズに挑戦<\/h2>/);
  assert.match(relatedSection, /href="\/quiz\/arithmetic-quiz\/stub-brackets"/);
});

test('計算クイズの式は別の行ではなく、問題文の最後の一文として出す。解答データはHTMLに含めない', async () => {
  const { response } = await fetchWithLog('/quiz/arithmetic-quiz/stub-order');
  assert.equal(response.status, 200);
  const html = await response.text();
  const visible = html.replace(/<script[\s\S]*?<\/script>/g, '');
  assert.doesNotMatch(visible, /class="problem-text/);
  assert.match(visible, /式の答えを求めてください。[\s\S]*?<p>120 ÷ \(9 − 3\) × \(7 − 2\) − 8 の答えは？<\/p>/);
  assert.doesNotMatch(html, /計算の順番に注意して式を解きます。|stub-calculation-solution\.svg/);
});

test('既存相当の記事では canonical ページに従来の問題文を表示する', async () => {
  const { response } = await fetchWithLog('/category/sample-category/sample-quiz-a');
  assert.equal(response.status, 200);
  const html = await response.text();
  assert.match(html, /<h2[^>]*>問題<\/h2>[\s\S]*?図形の位置関係から隠れた規則を見つけてください。/);
  assert.doesNotMatch(html, /<p class="problem-text|図形の位置を数字に置き換えると答えが導けます。/);
});

test('canonical ページでも問題テキストを別の行に出さない', async () => {
  const { response } = await fetchWithLog('/category/matchstick/sample-quiz-b');
  assert.equal(response.status, 200);
  const html = await response.text();
  assert.doesNotMatch(html.replace(/<script[\s\S]*?<\/script>/g, ''), /class="problem-text/);
  assert.match(html, /マッチ棒を一本だけ動かして正しい式にしてください。/);
  // 計算・虫食い算以外のカテゴリでは、式を文章に足さない
  assert.doesNotMatch(html, /2 &lt; 3 &amp; 4/);
});

test('問題ページは 画像→画像下広告→問題文→広告→ヒント（最初から表示）→正解ボタン→広告 の順に並ぶ', async () => {
  const { response } = await fetchWithLog('/category/sample-category/sample-quiz-a');
  assert.equal(response.status, 200);
  const html = (await response.text())
    .replace(/<script[\s\S]*?<\/script>/g, '')
    .replace(/<style[\s\S]*?<\/style>/g, '');
  const image = html.search(/<img[^>]+alt="サンプルクイズAの問題イメージ"/);
  const imageAd = html.indexOf('data-ad-slot="4170928887"');
  const problem = html.indexOf('>問題</h2>');
  const bodyAd = html.indexOf('data-ad-slot="5428887502"');
  const hint = html.search(/<h2[^>]*>ヒント<\/h2>/);
  const hintText = html.indexOf('ヒント1: 左右の並びに注目しましょう。');
  const cta = html.indexOf('正解ページへ進む');
  const belowCtaAd = html.indexOf('data-ad-slot="3921249196"');
  const order = { image, imageAd, problem, bodyAd, hint, hintText, cta, belowCtaAd };
  for (const [name, pos] of Object.entries(order)) {
    assert.ok(pos >= 0, `${name} がない`);
  }
  const positions = Object.values(order);
  assert.deepEqual([...positions].sort((a, b) => a - b), positions, '並び順');
  // ヒントはボタンで隠さない
  assert.doesNotMatch(html, /ヒントを見る|ヒントを隠す|hint-button/);
  assert.equal([...html.matchAll(/正解ページへ進む/g)].length, 1);
  assert.doesNotMatch(html, /解き方のヒント：着眼点とよくある間違い|solving-focus-card/);
});

test('着眼点とよくある間違いが両方ある問題ページだけ、ヒントの下・正解ボタンの上にカードを出す', async () => {
  const { response } = await fetchWithLog('/category/matchstick/sample-quiz-focus');
  assert.equal(response.status, 200);
  const html = (await response.text())
    .replace(/<script[\s\S]*?<\/script>/g, '')
    .replace(/<style[\s\S]*?<\/style>/g, '');
  const hint = html.search(/<h2[^>]*>ヒント<\/h2>/);
  const card = html.indexOf('解き方のヒント：着眼点とよくある間違い');
  const focus = html.indexOf('左端の「6」の縦棒をどこへ動かすかに注目します。');
  const mistake = html.indexOf('記号だけを動かして、数字の形が変わらないと思い込むことです。');
  const cta = html.indexOf('正解ページへ進む');
  assert.ok(hint >= 0 && card > hint, 'カードがヒントの下にない');
  assert.ok(focus > card && mistake > focus, '着眼点とよくある間違いの本文がない');
  assert.ok(cta > mistake, 'カードが正解ボタンの上にない');
  assert.equal([...html.matchAll(/class="solving-focus-card/g)].length, 1);
  assert.equal([...html.matchAll(/解き方のヒント：着眼点とよくある間違い/g)].length, 1);
  assert.match(html, />着眼点</);
  assert.match(html, />よくある間違い</);

  const { response: answer } = await fetchWithLog('/quiz/sample-quiz-focus/answer');
  assert.equal(answer.status, 200);
  const answerHtml = (await answer.text())
    .replace(/<script[\s\S]*?<\/script>/g, '')
    .replace(/<style[\s\S]*?<\/style>/g, '');
  assert.doesNotMatch(answerHtml, /解き方のヒント：着眼点とよくある間違い|solving-focus-card/);
  assert.doesNotMatch(answerHtml, /左端の「6」の縦棒をどこへ動かすかに注目します。/);
});

test('着眼点かよくある間違いの片方だけ、または空白のみの記事ではカードを出さない', async () => {
  const { response } = await fetchWithLog('/category/matchstick/sample-quiz-focus-partial');
  assert.equal(response.status, 200);
  const html = (await response.text())
    .replace(/<script[\s\S]*?<\/script>/g, '')
    .replace(/<style[\s\S]*?<\/style>/g, '');
  assert.doesNotMatch(html, /解き方のヒント：着眼点とよくある間違い|solving-focus-card/);
  assert.doesNotMatch(html, /記号の縦棒に注目します。/);
  assert.match(html, /ヒント1: 記号の変化に注目してください。/);
  assert.match(html, /正解ページへ進む/);
});

test('問題文の頭にジャンル共通の定型導入文を出さない（NOBU 12/25）', async () => {
  const { response } = await fetchWithLog('/quiz/arithmetic-quiz/stub-brackets');
  assert.equal(response.status, 200);
  const html = (await response.text()).replace(/<script[\s\S]*?<\/script>/g, '');
  const problem = html.indexOf('>問題</h2>');
  const body = html.indexOf('式の答えを求めてください。', problem);
  assert.ok(problem >= 0 && body > problem, '問題文が問題見出しの後にない');
  // 以前入れていたジャンル共通の定型文（計算クイズ・マッチ棒クイズなど）が出ていないこと
  assert.doesNotMatch(html, /計算クイズは、算数の計算の決まりどおり/);
  assert.doesNotMatch(html, /マッチ棒クイズは、マッチ棒で並べた式の棒を動かして/);
  // 問題欄の中身が、定型文を挟まず記事本文から始まること
  const sectionBody = html.slice(problem).match(/<div class="section-body[^"]*">([\s\S]*?)<\/div>/);
  const firstText = sectionBody ? sectionBody[1].replace(/<!--[\s\S]*?-->/g, '').replace(/<[^>]+>/g, '').trim() : '';
  assert.ok(firstText.startsWith('式の答えを求めてください。'), '問題欄が本文から始まっていない ' + JSON.stringify(firstText.slice(0, 200)));
});

test('魔方陣のような複数行の盤面も問題文に出さない', async () => {
  const { response } = await fetchWithLog('/quiz/arithmetic-quiz/stub-brackets');
  assert.equal(response.status, 200);
  const html = await response.text();
  const visible = html.replace(/<script[\s\S]*?<\/script>/g, '');
  assert.doesNotMatch(visible, /class="problem-text/);
  assert.doesNotMatch(visible, /18　1　□/);
  assert.match(visible, /式の答えを求めてください。/);
});

test('表示する本文に疑問文全体がある場合だけ追加の問いを省く', async () => {
  for (const [id, expected] of [
    ['duplicate', '何分後でしょう？'],
    ['preferred', '速さに注目。何分後でしょう？ の答えは？'],
    ['empty', '3 ＋ 4 の答えは？'],
    ['substring', '13 ＋ 40 の例です。3 ＋ 4 の答えは？'],
    ['formula', '3 ＋ 43 ＋ 4 の答えは？']
  ]) {
    const { response } = await fetchWithLog(`/quiz/arithmetic-quiz/question-${id}`);
    assert.equal(response.status, 200);
    const html = await response.text();
    const body = html.match(/<section class="body[^"]*">[\s\S]*?<\/h2>([\s\S]*?)<\/section>/);
    assert.equal(body?.[1].replace(/<[^>]+>/g, '').trim(), expected, id);
  }
});
