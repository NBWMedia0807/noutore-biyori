import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  HIDDEN_MENU_CATEGORY_SLUGS,
  withoutHiddenMenuCategories,
} from '../src/lib/config/menuCategories.js';

test('図形クイズはメニューから外し、ほかのカテゴリは残す', () => {
  assert.equal(HIDDEN_MENU_CATEGORY_SLUGS.has('geometry-quiz'), true);
  const visible = withoutHiddenMenuCategories([
    { title: '計算クイズ', slug: 'math-quiz' },
    { title: '図形クイズ', slug: 'geometry-quiz' },
    { title: 'マッチ棒クイズ', slug: 'matchstick-quiz' },
  ]);
  assert.deepEqual(
    visible.map((category) => category.slug),
    ['math-quiz', 'matchstick-quiz']
  );
});

test('メニュー用の配列でなければ空配列を返す', () => {
  assert.deepEqual(withoutHiddenMenuCategories(null), []);
});
