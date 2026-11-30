// src/lib/rss/merkystyleFeed.js
//
// メルキー向け RSS（/rss/merkystyle.xml）の、SvelteKit に依存しない部分。
// テストから同じコードを実行できるように、ルートから切り出している。

/**
 * 正常時の Cache-Control（グノシーと同じ方針）。
 * - s-maxage=900: Worker のキャッシュ（caches.default）に15分置く。
 *   s-maxage があるので applyEdgeCacheHeaders が noutore-page タグを付け、
 *   公開時の /api/revalidate でまとめて消える（新しい記事は消えた直後の取得で出る）。
 * - stale-while-revalidate / stale-if-error: 対応するキャッシュでは期限切れ後も古い版を即返す。
 * - max-age=60: ブラウザには長く持たせない。
 * エラー時は呼び出し側で no-store にする（キャッシュさせない）。
 */
export const MERKYSTYLE_CACHE_CONTROL =
  'public, max-age=60, s-maxage=900, stale-while-revalidate=86400, stale-if-error=86400';

/** item の上限（従来どおり） */
export const MERKYSTYLE_MAX_ITEMS = 30;

/** 「さらにもう一問」の件数（従来どおり、同じカテゴリの新しい順に3件） */
export const MERKYSTYLE_RELATED_LIMIT = 3;

/**
 * カテゴリごとに1回だけ取った新着リストから、記事ごとの related を組み立てる。
 *
 * 以前は記事100件それぞれで「同じカテゴリの新しい順3件（自分を除く）」を GROQ の
 * サブクエリで取っていた。結果は同じになるよう、カテゴリごとに LIMIT+1 件を取り、
 * ここで自分自身（同じ slug）を除いて先頭 LIMIT 件を使う。
 * カテゴリ参照がない記事は従来どおり related なし。
 *
 * @param {any[]} docs クエリの items（categoryRef を持つ）
 * @param {{ _id?: string, items?: any[] }[]} relatedByCategory
 * @returns {any[]}
 */
export const attachMerkystyleRelated = (docs, relatedByCategory) => {
  const byCategory = new Map(
    (Array.isArray(relatedByCategory) ? relatedByCategory : []).map((entry) => [
      entry?._id,
      Array.isArray(entry?.items) ? entry.items : []
    ])
  );
  return (Array.isArray(docs) ? docs : []).map((doc) => {
    if (!doc || typeof doc !== 'object') return doc;
    const categoryRef = typeof doc.categoryRef === 'string' ? doc.categoryRef : '';
    const candidates = categoryRef ? byCategory.get(categoryRef) || [] : [];
    const related = candidates
      .filter((entry) => entry && entry.slug !== doc.slug)
      .slice(0, MERKYSTYLE_RELATED_LIMIT);
    return { ...doc, related };
  });
};
