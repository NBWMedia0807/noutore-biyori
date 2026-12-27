import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import {
  GOOGLE_FAVORITE_ANDROID_CHROME_INTENT,
  GOOGLE_FAVORITE_ANDROID_IN_APP_HINT,
  GOOGLE_FAVORITE_HIDDEN_CLASS,
  GOOGLE_FAVORITE_IOS_IN_APP_HINT,
  GOOGLE_FAVORITE_KEY,
  GOOGLE_FAVORITE_URL,
  isAndroidInAppBrowser,
  isGoogleFavoriteHidden,
  isIosInAppBrowser,
  rememberGoogleFavorite,
  resolveGoogleFavoriteOpen,
  syncGoogleFavoriteHiddenClass,
} from '../src/lib/google-favorite.js';

const CHROME_ANDROID =
  'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/127.0.0.0 Mobile Safari/537.36';
const SAFARI_IOS =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';
const SMARTNEWS_ANDROID =
  'Mozilla/5.0 (Linux; Android 14; SM-S928B) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/127.0.0.0 Mobile Safari/537.36 SmartNews/25.3.0';
const ANDROID_WEBVIEW =
  'Mozilla/5.0 (Linux; Android 14; Pixel 8; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/127.0.0.0 Mobile Safari/537.36';
const SMARTNEWS_IOS =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 SmartNews/25.3.0';

const memoryStorage = () => {
  const map = new Map();
  return { getItem: (k) => map.get(k) ?? null, setItem: (k, v) => map.set(k, v) };
};
const brokenStorage = {
  getItem: () => {
    throw new Error('denied');
  },
  setItem: () => {
    throw new Error('denied');
  },
};
const read = (path) => readFileSync(new URL(`../src/${path}`, import.meta.url), 'utf8');

test('opens the Google favorites tool with the production domain', () => {
  const url = new URL(GOOGLE_FAVORITE_URL);
  assert.equal(url.origin + url.pathname, 'https://www.google.com/preferences/favorites');
  assert.equal(url.searchParams.get('q'), 'noutorebiyori.com');
});

test('builds the Android Chrome intent URL for the same favorites page', () => {
  assert.equal(
    GOOGLE_FAVORITE_ANDROID_CHROME_INTENT,
    'intent://www.google.com/preferences/favorites?q=noutorebiyori.com#Intent;scheme=https;package=com.android.chrome;action=android.intent.action.VIEW;S.browser_fallback_url=https%3A%2F%2Fwww.google.com%2Fpreferences%2Ffavorites%3Fq%3Dnoutorebiyori.com;end'
  );
});

test('detects Android in-app browsers without treating Chrome as one', () => {
  assert.equal(isAndroidInAppBrowser(SMARTNEWS_ANDROID), true);
  assert.equal(isAndroidInAppBrowser(ANDROID_WEBVIEW), true);
  assert.equal(isAndroidInAppBrowser(`${CHROME_ANDROID} Line/14.0.0`), true);
  assert.equal(isAndroidInAppBrowser(`${CHROME_ANDROID} FBAN/FB4A;FBAV/10.0`), true);
  assert.equal(isAndroidInAppBrowser(`${CHROME_ANDROID} Instagram 300.0.0.0`), true);
  assert.equal(isAndroidInAppBrowser(CHROME_ANDROID, '?utm_source=smartnews'), true);
  assert.equal(isAndroidInAppBrowser(CHROME_ANDROID, 'utm_source=SmartNews'), true);
  assert.equal(isAndroidInAppBrowser(CHROME_ANDROID), false);
  assert.equal(isAndroidInAppBrowser(CHROME_ANDROID, '?utm_source=gunosy'), false);
  assert.equal(isAndroidInAppBrowser(SAFARI_IOS, '?utm_source=smartnews'), false);
  assert.equal(isAndroidInAppBrowser('', '?utm_source=smartnews'), false);
});

test('detects iOS in-app browsers and leaves Safari unchanged', () => {
  assert.equal(isIosInAppBrowser(SMARTNEWS_IOS), true);
  assert.equal(isIosInAppBrowser(`${SAFARI_IOS} Line/14.0.0`), true);
  assert.equal(isIosInAppBrowser(SAFARI_IOS), false);
  assert.equal(isIosInAppBrowser(CHROME_ANDROID), false);
});

test('keeps the official https flow on Chrome and Safari', () => {
  for (const userAgent of [CHROME_ANDROID, SAFARI_IOS, '']) {
    const open = resolveGoogleFavoriteOpen({ userAgent, search: '' });
    assert.equal(open.href, GOOGLE_FAVORITE_URL);
    assert.equal(open.hint, '');
    assert.equal(open.skipOfficialButton, false);
    assert.equal(open.openInNewTab, true);
  }
});

test('sends Android in-app taps to Chrome and shows the fallback hint', () => {
  const open = resolveGoogleFavoriteOpen({
    userAgent: SMARTNEWS_ANDROID,
    search: '?utm_source=smartnews',
  });
  assert.equal(open.href, GOOGLE_FAVORITE_ANDROID_CHROME_INTENT);
  assert.equal(open.hint, GOOGLE_FAVORITE_ANDROID_IN_APP_HINT);
  assert.equal(open.skipOfficialButton, true);
  assert.equal(open.openInNewTab, false);
});

test('keeps the https favorites link on iOS in-app browsers and shows the Safari hint', () => {
  const open = resolveGoogleFavoriteOpen({ userAgent: SMARTNEWS_IOS, search: '' });
  assert.equal(open.href, GOOGLE_FAVORITE_URL);
  assert.equal(open.hint, GOOGLE_FAVORITE_IOS_IN_APP_HINT);
  assert.equal(open.skipOfficialButton, true);
  assert.equal(open.openInNewTab, true);
  assert.doesNotMatch(open.href, /intent:|x-safari-|googlechrome/i);
});

test('hides only after the reader explicitly dismissed it', () => {
  const opened = memoryStorage();
  rememberGoogleFavorite(opened, 'opened');
  assert.equal(opened.getItem(GOOGLE_FAVORITE_KEY), 'opened');
  assert.equal(isGoogleFavoriteHidden(opened), false);

  const dismissed = memoryStorage();
  rememberGoogleFavorite(dismissed, 'dismissed');
  assert.equal(dismissed.getItem(GOOGLE_FAVORITE_KEY), 'dismissed');
  assert.equal(isGoogleFavoriteHidden(dismissed), true);
});

test('does not throw when storage is blocked', () => {
  assert.equal(isGoogleFavoriteHidden(brokenStorage), false);
  assert.doesNotThrow(() => rememberGoogleFavorite(brokenStorage, 'dismissed'));
  assert.doesNotThrow(() => rememberGoogleFavorite(brokenStorage, 'opened'));
});

test('syncs the hidden class from dismissed storage only', () => {
  const classes = new Set();
  const root = {
    classList: {
      toggle: (token, force) => {
        if (force) classes.add(token);
        else classes.delete(token);
      },
    },
  };

  const opened = memoryStorage();
  rememberGoogleFavorite(opened, 'opened');
  syncGoogleFavoriteHiddenClass(root, opened);
  assert.equal(classes.has(GOOGLE_FAVORITE_HIDDEN_CLASS), false);

  const dismissed = memoryStorage();
  rememberGoogleFavorite(dismissed, 'dismissed');
  syncGoogleFavoriteHiddenClass(root, dismissed);
  assert.equal(classes.has(GOOGLE_FAVORITE_HIDDEN_CLASS), true);

  syncGoogleFavoriteHiddenClass(root, brokenStorage);
  assert.equal(classes.has(GOOGLE_FAVORITE_HIDDEN_CLASS), false);
});

test('is placed on answer pages, question pages, and both daily7 pages', () => {
  const answer = read('routes/quiz/[...slug]/answer/+page.svelte');
  assert.equal(answer.match(/<GoogleFavorite /g)?.length, 1);
  assert.ok(answer.indexOf('class="answer-image"') < answer.indexOf('<GoogleFavorite '));
  assert.ok(answer.indexOf('class="image-ad"') < answer.indexOf('<GoogleFavorite '));
  assert.ok(answer.indexOf('<GoogleFavorite ') < answer.indexOf('class="answer-explanation"'));
  assert.ok(answer.indexOf('<GoogleFavorite ') < answer.indexOf('class="next-challenge"'));
  assert.match(answer, /source="answer_page"/);
  assert.match(answer, /:global\(\.google-favorite\)/);
  assert.match(answer, /html\.google-favorite-hidden/);

  const question = read('lib/components/QuizDetailPage.svelte');
  assert.equal(question.match(/<GoogleFavorite /g)?.length, 1);
  assert.ok(question.indexOf('正解ページへ進む') < question.indexOf('<GoogleFavorite '));
  assert.ok(question.indexOf('<GoogleFavorite ') < question.indexOf('class="cta-ad-spacer"'));
  assert.match(question, /source="question_page"/);
  assert.match(question, /<GoogleFavorite source="question_page" spaced \/>/);

  const daily7 = read('routes/quiz/daily7-quiz/[day]/[[page]]/+page.svelte');
  assert.equal(daily7.match(/<GoogleFavorite /g)?.length, 2);
  assert.match(daily7, /source="daily7_page1"/);
  assert.match(daily7, /source="daily7_page2"/);
  assert.ok(daily7.indexOf('4〜7問目にチャレンジ') < daily7.indexOf('source="daily7_page1"'));
  assert.ok(daily7.indexOf('source="daily7_page1"') < daily7.indexOf('class="cta-ad-spacer"'));
  assert.ok(daily7.indexOf('source="daily7_page2"') < daily7.indexOf('class="cta-ad-spacer"'));
});

test('uses a benefit heading and keeps click/dismiss analytics', () => {
  const content = read('lib/components/GoogleFavoriteContent.svelte');
  assert.match(content, /Googleのお気に入りに登録すると毎日届きます/);
  assert.doesNotMatch(content, /お知らせ/);
  assert.match(content, /google_favorite_click/);
  assert.match(content, /google_favorite_dismiss/);
  assert.match(content, /今後表示しない/);
  assert.match(content, /publisher\.js|placeButton/);
  assert.match(content, /お気に入りに追加/);
  assert.match(content, /officialReady/);
  assert.match(content, /resolveGoogleFavoriteOpen/);
  assert.match(content, /GOOGLE_FAVORITE_ANDROID_IN_APP_HINT|inAppHint/);
  assert.match(content, /intent:/);
  assert.doesNotMatch(content, /setTimeout\([^)]*location/);
  assert.doesNotMatch(content, /x-safari-/);
});

test('renders the box immediately and keeps auto ads out of it', () => {
  const box = read('lib/components/GoogleFavorite.svelte');
  // 文中リンク（ad intents）は class で、自動広告は中身を shadow DOM に入れて防ぐ
  assert.match(box, /class="google-favorite google-anno-skip"/);
  assert.match(box, /attachShadow\(/);
  // サーバー HTML から枠と中身を出し、JS や publisher.js を待たない
  assert.match(box, /<GoogleFavoriteContent/);
  assert.doesNotMatch(box, /let show = false;/);
  assert.doesNotMatch(box, /IntersectionObserver/);
  assert.doesNotMatch(box, /\{#if show\}/);
});

test('hides the box before paint only when the reader dismissed it', () => {
  const html = read('app.html');
  assert.match(html, /noutore:google-favorite/);
  assert.match(html, /=== 'dismissed'/);
  assert.match(html, /google-favorite-hidden/);
  assert.match(html, /catch \(e\) \{\}/);
});
