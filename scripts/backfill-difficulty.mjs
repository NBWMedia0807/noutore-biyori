// scripts/backfill-difficulty.mjs
// difficulty が未設定の公開済み quiz ドキュメントに、難易度（easy / normal / hard）を一括付与します。
// 判定は TOPページと同じ src/lib/utils/quizDifficulty.js の resolveQuizDifficulty を使います
// （タイトル内の難易度語 → カテゴリ傾向＋slug/_id の決定論的ハッシュ）。
//
// 必要な環境変数:
//   SANITY_PROJECT_ID   : Sanity プロジェクト ID
//   SANITY_DATASET      : データセット名（省略時: production）
//   SANITY_AUTH_TOKEN   : 書き込み権限のある API トークン（本番書き込み時のみ必須）
//                         (SANITY_WRITE_TOKEN / SANITY_DEPLOY_TOKEN / SANITY_API_TOKEN も代替可)
//
// dry-run（読み取りのみ。トークン不要。件数内訳とカテゴリ別内訳を表示）:
//   SANITY_PROJECT_ID=xxxx DRY_RUN=1 node scripts/backfill-difficulty.mjs
//   DRY_RUN_VERBOSE=1 を付けると、1件ずつの判定結果も表示します。
//
// 本番書き込み（NOBU の承認後のみ実行すること）:
//   SANITY_PROJECT_ID=xxxx SANITY_AUTH_TOKEN=... node scripts/backfill-difficulty.mjs

import { createClient } from '@sanity/client';
import {
  DIFFICULTY_KEYS,
  DIFFICULTY_LEVELS,
  resolveQuizCategorySlug,
  resolveQuizDifficulty,
} from '../src/lib/utils/quizDifficulty.js';

const projectId = process.env.SANITY_PROJECT_ID;
const dataset = process.env.SANITY_DATASET || 'production';
const token =
  process.env.SANITY_AUTH_TOKEN ||
  process.env.SANITY_WRITE_TOKEN ||
  process.env.SANITY_DEPLOY_TOKEN ||
  process.env.SANITY_API_TOKEN;
const isDryRun = process.env.DRY_RUN === '1';
const isVerbose = process.env.DRY_RUN_VERBOSE === '1';

if (!projectId) {
  console.error('Missing env: SANITY_PROJECT_ID が必要です。');
  process.exit(1);
}

if (!isDryRun && !token) {
  console.error(
    'Missing env: 本番書き込みには書き込み可能なトークンが必要です（確認だけなら DRY_RUN=1 を付けてください）。'
  );
  process.exit(1);
}

const client = createClient({
  projectId,
  dataset,
  apiVersion: '2024-01-01',
  // dry-run では書き込みトークンを使わない（読み取り専用）。公開データセットなら匿名で読める
  ...(isDryRun ? {} : { token }),
  useCdn: false,
});

// difficulty が未設定の公開済み quiz（ドラフト除く）を全件取得
const QUERY = `*[
  _type == "quiz" &&
  !(_id in path("drafts.**")) &&
  !defined(difficulty)
]{ _id, title, "slug": slug.current, "category": category->{ title, "slug": slug.current } }`;

const formatRatio = (count, total) => (total ? `${((count / total) * 100).toFixed(1)}%` : '0%');

const printSummary = (plans) => {
  const total = plans.length;
  const byDifficulty = Object.fromEntries(DIFFICULTY_KEYS.map((key) => [key, 0]));
  const bySource = {};
  const byCategory = new Map();

  for (const plan of plans) {
    byDifficulty[plan.difficulty] += 1;
    bySource[plan.source] = (bySource[plan.source] ?? 0) + 1;
    const row =
      byCategory.get(plan.category) ??
      Object.fromEntries([['total', 0], ...DIFFICULTY_KEYS.map((key) => [key, 0])]);
    row.total += 1;
    row[plan.difficulty] += 1;
    byCategory.set(plan.category, row);
  }

  console.log('--- 難易度の内訳 ---');
  for (const key of DIFFICULTY_KEYS) {
    const { label } = DIFFICULTY_LEVELS[key];
    console.log(
      `${key.padEnd(6)}（${label}）: ${String(byDifficulty[key]).padStart(5)}件 (${formatRatio(byDifficulty[key], total)})`
    );
  }

  console.log('\n--- 判定の根拠 ---');
  for (const [source, count] of Object.entries(bySource)) {
    console.log(`${source.padEnd(8)}: ${count}件`);
  }

  console.log('\n--- カテゴリ別の内訳（件数の多い順） ---');
  console.log(
    'category'.padEnd(22),
    'total'.padStart(6),
    ...DIFFICULTY_KEYS.map((k) => k.padStart(7))
  );
  [...byCategory.entries()]
    .sort((a, b) => b[1].total - a[1].total)
    .forEach(([category, row]) => {
      console.log(
        category.padEnd(22),
        String(row.total).padStart(6),
        ...DIFFICULTY_KEYS.map((key) => String(row[key]).padStart(7))
      );
    });
};

async function main() {
  console.log('=== Backfill quiz.difficulty（easy / normal / hard を判定して付与）===');
  console.log(`project: ${projectId}, dataset: ${dataset}`);
  if (isDryRun) console.log('[DRY RUN] 読み取りのみ。実際の書き込みは行いません\n');

  const targets = await client.fetch(QUERY);
  const docs = Array.isArray(targets) ? targets.filter((doc) => doc?._id) : [];
  console.log(`対象ドキュメント: ${docs.length}件\n`);

  if (docs.length === 0) {
    console.log('更新は不要です。');
    return;
  }

  const plans = docs.map((doc) => {
    const { difficulty, source } = resolveQuizDifficulty(doc);
    return {
      doc,
      difficulty,
      source,
      category: resolveQuizCategorySlug(doc) || '(カテゴリなし)',
    };
  });

  printSummary(plans);

  if (isDryRun) {
    if (isVerbose) {
      console.log('\n--- 1件ずつの判定 ---');
      for (const plan of plans) {
        console.log(
          `[dry-run] ${plan.difficulty.padEnd(6)} (${plan.source}) ${plan.doc._id} (${plan.doc.slug ?? plan.doc.title ?? '?'})`
        );
      }
    }
    console.log('\n[DRY RUN] 書き込みは行っていません。');
    return;
  }

  let success = 0;
  let failed = 0;
  for (const plan of plans) {
    const label = `${plan.doc._id} (${plan.doc.slug ?? plan.doc.title ?? '?'})`;
    try {
      // 実行中に誰かが difficulty を設定していたら上書きしない
      await client.patch(plan.doc._id).setIfMissing({ difficulty: plan.difficulty }).commit();
      success += 1;
      console.log(`updated: ${plan.difficulty.padEnd(6)} ${label}`);
    } catch (error) {
      failed += 1;
      console.error(`failed:  ${label}`, error.message);
    }
  }

  console.log(`\n更新完了: ${success}件 / 失敗: ${failed}件`);
}

main().catch((error) => {
  console.error('[backfill-difficulty] unexpected error', error);
  process.exit(1);
});
