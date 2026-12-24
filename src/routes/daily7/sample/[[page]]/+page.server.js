// 「今日の厳選7問」の見本ページ（NOBU 2026-12-24 の依頼。プレビュー確認用）。
// 本番用ではない: noindex。マッチ棒2問は見本用に作った画像（static/daily7-sample）、
// 他の5問は各カテゴリの最新の公開記事を借りて並べている（本番では新しく作る）。
import { error } from '@sveltejs/kit';
import { client } from '$lib/sanity.server.js';
import { QUIZ_PUBLISHED_FILTER } from '$lib/queries/quizVisibility.js';
import { portableTextToPlain } from '$lib/seo.js';

export const prerender = false;

const OTHER_CATEGORIES = ['計算クイズ', '難読漢字クイズ', '図形クイズ', '四字熟語穴埋め', '虫食い算クイズ'];

const Q = /* groq */ `*[
  _type == "quiz"
  && category->title == $cat
  && defined(problemImage) && defined(answerImage)
  ${QUIZ_PUBLISHED_FILTER}
] | order(publishedAt desc)[0]{
  title,
  "cat": category->title,
  problemImage{ asset->{ url } },
  answerImage{ asset->{ url } },
  problemDescription,
  answerExplanation
}`;

const shorten = (text, max) => {
  const t = String(text || '').replace(/\s+/g, ' ').trim();
  if (t.length <= max) return t;
  const cut = t.slice(0, max);
  const end = Math.max(cut.lastIndexOf('。'), cut.lastIndexOf('？'), cut.lastIndexOf('！'));
  return end > max * 0.4 ? cut.slice(0, end + 1) : cut + '…';
};

const firstSentences = (text, n) => {
  const parts = String(text || '')
    .replace(/\s+/g, '')
    .split(/(?<=[。！？])/)
    .filter(Boolean);
  return parts.slice(0, n);
};

const MATCHSTICK = [
  {
    cat: 'マッチ棒クイズ（中級）',
    problemUrl: '/daily7-sample/ms-mid-q.jpg',
    answerUrl: '/daily7-sample/ms-mid-a.jpg',
    text: '「9+86=85」のマッチ棒を1本だけ動かして、正しい式にしてください。',
    lines: ['正解は「3+86=89」です。', '左の9から棒を1本取り、右の5に足して9にします。', '9が3に変わるのに気づけたかがポイントです。']
  },
  {
    cat: 'マッチ棒クイズ（上級）',
    problemUrl: '/daily7-sample/ms-adv-q.jpg',
    answerUrl: '/daily7-sample/ms-adv-a.jpg',
    text: '「33+38=78」のマッチ棒を1本だけ動かして、正しい式にしてください。',
    lines: ['正解は「39+39=78」です。', '38の8から棒を1本取り、33の右側の3に足して9にします。', '両方の数を同時に変える、少し難しい問題でした。']
  }
];

export const load = async ({ params, setHeaders }) => {
  const page = params.page ? Number(params.page) : 1;
  if (![1, 2].includes(page)) throw error(404, 'Not found');

  const others = [];
  for (const cat of OTHER_CATEGORIES) {
    const doc = await client.fetch(Q, { cat }).catch(() => null);
    if (!doc) continue;
    const plainProblem = portableTextToPlain(doc.problemDescription);
    const plainAnswer = portableTextToPlain(doc.answerExplanation);
    others.push({
      cat: doc.cat,
      problemUrl: doc.problemImage?.asset?.url ? `${doc.problemImage.asset.url}?w=960&fm=jpg&q=80` : null,
      answerUrl: doc.answerImage?.asset?.url ? `${doc.answerImage.asset.url}?w=960&fm=jpg&q=80` : null,
      text: shorten(plainProblem || doc.title, 60),
      lines: firstSentences(plainAnswer, 3)
    });
  }

  // 並び: 1 マッチ棒中級, 2 計算, 3 漢字 / 4 マッチ棒上級, 5 図形, 6 四字熟語, 7 虫食い算
  const all = [MATCHSTICK[0], others[0], others[1], MATCHSTICK[1], others[2], others[3], others[4]]
    .filter(Boolean)
    .map((q, i) => ({ ...q, no: i + 1 }));

  setHeaders({ 'cache-control': 'no-store' });

  const title = '【12月26日】今日の厳選7問｜マッチ棒・計算・漢字ほか脳トレクイズ';
  return {
    page,
    title,
    dateLabel: '2026年12月26日（土）',
    questions: page === 1 ? all.slice(0, 3) : all.slice(3),
    seo: {
      title: page === 1 ? title : `${title}（4〜7問目）`,
      description: 'マッチ棒・計算・漢字などから選んだ7問に、1日1回チャレンジ。',
      noindex: true
    }
  };
};
