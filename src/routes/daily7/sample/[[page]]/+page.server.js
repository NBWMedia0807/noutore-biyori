// 「今日の厳選7問」の見本ページ（NOBU 2026-12-24 の依頼。プレビュー確認用）。
// 本番用ではない: noindex。マッチ棒2問は見本用に作った画像（static/daily7-sample）、
// 他の5問は公開済みの記事の画像を借りて並べている（本番では新しく作る）。
import { error } from '@sveltejs/kit';
import { client } from '$lib/sanity.server.js';
import { QUIZ_PUBLISHED_FILTER } from '$lib/queries/quizVisibility.js';

import { fetchRelatedQuizzes } from '$lib/server/related-quizzes.js';

export const prerender = false;

// 見本で借りる5問（12/23〜24に公開済みの記事）。文章は見本用に書き直したもの。
const OTHERS = [
  {
    slugs: ['arithmetic-quiz/540', '540'],
    cat: '計算クイズ',
    text: '「(21+15)÷(2+2)×(8-3)+9」を計算すると、答えはいくつになるでしょう。',
    lines: ['正解は「54」です。', 'かっこの中を先に計算すると、36÷4×5+9になります。', '左から順に36÷4=9、9×5=45、最後に9を足して54です。']
  },
  {
    slugs: ['kanji-quiz/641', '641'],
    cat: '難読漢字クイズ',
    text: '神社やお寺で引く縁起物です。「御神籤」は何と読むでしょう。',
    lines: ['正解は「おみくじ」です。', '神社やお寺で引く、運勢を占うための紙のことです。', '「御」はていねいな言い方で、「神籤」は神様のくじという意味です。']
  },
  {
    slugs: ['geometry-quiz/20', '20'],
    cat: '図形クイズ',
    text: '半径2cmの円の面積は何㎠でしょう。円周率は3として計算してください。',
    lines: ['正解は「12㎠」です。', '円の面積は「半径×半径×円周率」で求めます。', '2×2×3=12なので、12㎠になります。']
  },
  {
    slugs: ['yoji-quiz/5032', '5032'],
    cat: '四字熟語穴埋め',
    text: '「一長□□」の□に漢字を入れて、四字熟語を完成させてください。',
    lines: ['正解は「一長一短」です。', '良いところもあれば、悪いところもあるという意味です。', '「どの方法も一長一短だ」のように使います。']
  },
  {
    slugs: ['mushikui-quiz/286', '286'],
    cat: '虫食い算クイズ',
    text: '「13×□□−49=81」の□□に入る2桁の数は何でしょう。',
    lines: ['正解は「10」です。', '81に49を足すと130なので、13×□□=130になります。', '130÷13=10で、□□は10です。']
  }
];

const Q = /* groq */ `*[
  _type == "quiz"
  && slug.current in $slugs
  && category->title == $cat
  ${QUIZ_PUBLISHED_FILTER}
][0]{
  title,
  "cat": category->title,
  problemImage{ asset->{ url } },
  answerImage{ asset->{ url } }
}`;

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
  for (const item of OTHERS) {
    const doc = await client.fetch(Q, { slugs: item.slugs, cat: item.cat }).catch(() => null);
    if (!doc) continue;
    others.push({
      cat: doc.cat,
      problemUrl: doc.problemImage?.asset?.url ? `${doc.problemImage.asset.url}?w=960&fm=jpg&q=80` : null,
      answerUrl: doc.answerImage?.asset?.url ? `${doc.answerImage.asset.url}?w=960&fm=jpg&q=80` : null,
      text: item.text,
      lines: item.lines
    });
  }

  const related = await fetchRelatedQuizzes({ slug: 'daily7-sample', categorySlug: null }).catch(() => []);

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
    related: Array.isArray(related) ? related : [],
    seo: {
      title: page === 1 ? title : `${title}（4〜7問目）`,
      description: 'マッチ棒・計算・漢字などから選んだ7問に、1日1回チャレンジ。',
      noindex: true
    }
  };
};
