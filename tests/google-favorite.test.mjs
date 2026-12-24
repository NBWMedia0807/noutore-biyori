import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';
import {
  GOOGLE_FAVORITE_HEAD_SCRIPT,
  GOOGLE_FAVORITE_HIDDEN_CLASS,
  GOOGLE_FAVORITE_KEY,
  GOOGLE_FAVORITE_URL,
  isGoogleFavoriteHidden,
  rememberGoogleFavorite
} from '../src/lib/google-favorite.js';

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
  }
};
const read = (path) => readFileSync(new URL(`../src/${path}`, import.meta.url), 'utf8');

const runHeadScript = (localStorage) => {
  const classes = new Set();
  vm.runInNewContext(GOOGLE_FAVORITE_HEAD_SCRIPT, {
    localStorage,
    document: { documentElement: { classList: { add: (c) => classes.add(c) } } }
  });
  return classes;
};

test('opens the Google favorites tool with the production domain', () => {
  const url = new URL(GOOGLE_FAVORITE_URL);
  assert.equal(url.origin + url.pathname, 'https://www.google.com/preferences/favorites');
  assert.equal(url.searchParams.get('q'), 'noutorebiyori.com');
});

test('stays hidden after the reader opened or dismissed it', () => {
  for (const choice of ['opened', 'dismissed']) {
    const storage = memoryStorage();
    assert.equal(isGoogleFavoriteHidden(storage), false);
    assert.equal(runHeadScript(storage).size, 0);
    rememberGoogleFavorite(storage, choice);
    assert.equal(storage.getItem(GOOGLE_FAVORITE_KEY), choice);
    assert.equal(isGoogleFavoriteHidden(storage), true);
    assert.ok(runHeadScript(storage).has(GOOGLE_FAVORITE_HIDDEN_CLASS));
  }
});

test('does not throw when storage is blocked', () => {
  assert.equal(isGoogleFavoriteHidden(brokenStorage), false);
  assert.doesNotThrow(() => rememberGoogleFavorite(brokenStorage, 'dismissed'));
  assert.equal(runHeadScript(brokenStorage).size, 0);
});

test('is placed on answer pages and daily7 page 2, not on problem pages', () => {
  const answer = read('routes/quiz/[...slug]/answer/+page.svelte');
  assert.equal(answer.match(/<GoogleFavorite /g)?.length, 1);
  assert.ok(answer.indexOf('class="answer-explanation"') < answer.indexOf('<GoogleFavorite '));
  assert.ok(answer.indexOf('<GoogleFavorite ') < answer.indexOf('class="next-challenge"'));

  const daily7 = read('routes/quiz/daily7-quiz/[day]/[[page]]/+page.svelte');
  assert.match(daily7, /\{#if data\.page === 2\}\s*<GoogleFavorite /);
  assert.ok(daily7.indexOf('<GoogleFavorite ') < daily7.indexOf('class="cta-ad-spacer"'));

  assert.doesNotMatch(read('lib/components/QuizDetailPage.svelte'), /GoogleFavorite/);
});

test('keeps auto ads out of the box', () => {
  const box = read('lib/components/GoogleFavorite.svelte');
  // 文中リンク（ad intents）は class で、自動広告は中身を shadow DOM に入れて防ぐ
  assert.match(box, /class="google-favorite google-anno-skip"/);
  assert.match(box, /attachShadow\(/);
  assert.match(box, /<aside[^]*?><\/aside>/);
});
