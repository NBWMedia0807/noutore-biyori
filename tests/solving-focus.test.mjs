import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { getSolvingFocusContent, trimmedQuizText } from '../src/lib/utils/solvingFocus.js';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

test('trimmedQuizText は文字列だけを trim する', () => {
  assert.equal(trimmedQuizText('  着眼点  '), '着眼点');
  assert.equal(trimmedQuizText(''), '');
  assert.equal(trimmedQuizText('   '), '');
  assert.equal(trimmedQuizText(null), '');
  assert.equal(trimmedQuizText(undefined), '');
  assert.equal(trimmedQuizText(12), '');
});

test('着眼点とよくある間違いが両方あるときだけ表示用データを返す', () => {
  assert.deepEqual(
    getSolvingFocusContent({
      solvingFocusPoint: '  左端の数字に注目  ',
      commonMistake: ' 記号だけを動かす ',
    }),
    {
      solvingFocusPoint: '左端の数字に注目',
      commonMistake: '記号だけを動かす',
    }
  );
});

test('片方だけ・空白のみ・未設定ではカードを出さない', () => {
  assert.equal(getSolvingFocusContent({ solvingFocusPoint: '左端の数字に注目' }), null);
  assert.equal(getSolvingFocusContent({ commonMistake: '記号だけを動かす' }), null);
  assert.equal(
    getSolvingFocusContent({ solvingFocusPoint: '   ', commonMistake: '記号だけを動かす' }),
    null
  );
  assert.equal(
    getSolvingFocusContent({ solvingFocusPoint: '左端の数字に注目', commonMistake: '\n\t' }),
    null
  );
  assert.equal(getSolvingFocusContent({}), null);
  assert.equal(getSolvingFocusContent(null), null);
});

test('問題ページの GROQ だけが着眼点とよくある間違いを取得する', () => {
  const questionQueries = [
    'src/routes/quiz/[...slug]/+page.server.js',
    'src/routes/category/[categorySlug]/[quizSlug]/+page.server.js',
  ];
  for (const path of questionQueries) {
    const source = read(path);
    assert.match(source, /solvingFocusPoint/, path);
    assert.match(source, /commonMistake/, path);
  }

  const answerSource = read('src/routes/quiz/[...slug]/answer/+page.server.js');
  assert.doesNotMatch(answerSource, /solvingFocusPoint|commonMistake/);

  const schema = read('studio/schemas/quiz.js');
  assert.match(schema, /name: 'solvingFocusPoint'/);
  assert.match(schema, /name: 'commonMistake'/);
  assert.match(schema, /title: '着眼点'/);
  assert.match(schema, /title: 'よくある間違い'/);
});
