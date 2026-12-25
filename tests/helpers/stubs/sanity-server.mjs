// tests/helpers/stubs/sanity-server.mjs
//
// `$lib/sanity.server.js` の差し替え版。
// GROQ クエリの中身を見て、対応するサンプル記事（scripts/fixtures/）を返す。
// TRILL フィードのテストは setTrillFixtureDocs / setTrillFixtureError で応答を差し替える。

import {
  createSmartnewsFixtureArticles,
  createSmartnewsFixtureLatestQuizzes,
  createSmartnewsFixtureMatchstickQuizzes,
} from '../../../scripts/fixtures/smartnews-feed-docs.mjs';

export const previewDraftsEnabled = false;
export const shouldSkipSanityFetch = () => false;

let smartnewsDaily7 = null;
/** SmartNews の広告枠に出す「今日の厳選7問」。null なら無い（既定）。 */
export const setSmartnewsDaily7Fixture = (doc) => {
  smartnewsDaily7 = doc ?? null;
};

let trillDocs = [];
let trillError = null;
export const trillFetchLog = [];

export const setTrillFixtureDocs = (docs) => {
  trillDocs = Array.isArray(docs) ? docs : [];
  trillError = null;
  trillFetchLog.length = 0;
};

export const setTrillFixtureError = (error) => {
  trillError = error ?? new Error('simulated sanity failure');
  trillFetchLog.length = 0;
};

const relatedByCategoryFromDocs = (docs) => {
  const byCat = new Map();
  for (const doc of docs) {
    const id = doc?.category?._id;
    if (!id) continue;
    if (!byCat.has(id)) byCat.set(id, { explicit: [], siblings: [] });
    const bucket = byCat.get(id);
    for (const rel of Array.isArray(doc.related) ? doc.related : []) {
      if (rel?.slug && !bucket.explicit.some((entry) => entry.slug === rel.slug)) {
        bucket.explicit.push({ title: rel.title, slug: rel.slug });
      }
    }
    if (doc.slug && !bucket.siblings.some((entry) => entry.slug === doc.slug)) {
      bucket.siblings.push({ title: doc.title, slug: doc.slug });
    }
  }
  return [...byCat.entries()].map(([_id, bucket]) => ({
    _id,
    items: bucket.explicit.length ? bucket.explicit : bucket.siblings,
  }));
};

const candidateFromDoc = (doc) => ({
  _id: doc._id,
  _updatedAt: doc._updatedAt,
  publishedAt: doc.publishedAt,
  _createdAt: doc._createdAt,
  title: doc.title,
  slug: doc.slug,
  category: doc.category,
});

export const client = {
  config: () => ({ projectId: 'quljge22', dataset: 'production' }),
  async fetch(query, params) {
    const text = String(query ?? '');
    if (text.includes('relatedByCategory') && text.includes('"candidates"')) {
      trillFetchLog.push({ query: 'candidates', params });
      if (trillError) throw trillError;
      return {
        candidates: trillDocs.map(candidateFromDoc),
        relatedByCategory: relatedByCategoryFromDocs(trillDocs),
      };
    }
    if (text.includes('_id in $ids')) {
      trillFetchLog.push({ query: 'items', params });
      if (trillError) throw trillError;
      const ids = new Set(Array.isArray(params?.ids) ? params.ids : []);
      return trillDocs.filter((doc) => ids.has(doc._id));
    }
    // 広告枠の1つ目に出す、公開ずみの最新の「今日の厳選7問」
    if (text.includes('quizType == "daily7"')) return smartnewsDaily7;
    // 記事本体のクエリだけが relatedLinks を投影している。
    // 配信記事はマッチ棒用と非マッチ棒用の2本に分かれている。
    if (text.includes('relatedLinks')) {
      const articles = createSmartnewsFixtureArticles();
      const isMatchstick = (a) => String(a.slug).startsWith('matchstick-quiz/');
      return text.includes('!(string::startsWith')
        ? articles.filter((a) => !isMatchstick(a))
        : articles.filter(isMatchstick);
    }
    // 回遊枠のマッチ棒プールはスラッグ前方一致で絞り込んでいる
    if (text.includes('matchstick-quiz/')) return createSmartnewsFixtureMatchstickQuizzes();
    return createSmartnewsFixtureLatestQuizzes();
  },
};
