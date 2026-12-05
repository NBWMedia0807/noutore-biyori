// src/lib/rss/trillFeed.js
// TRILL 向けフィード（/feed/trill）の配信遅延の定数と判定（Sanity・SvelteKit に依存しない純粋関数）。
//
// TRILL は掲載ページの canonical を自分自身にし、noindex も付けないため、
// 同じ記事が Google 検索に本サイトと TRILL の両方で出ることがある。
// 本サイトの記事を先に Google に正規URLとして確定させるため、公開直後の記事は TRILL に渡さない。
//
// 48時間にした理由:
//   - 本サイトの初回クロールは公開当日の午前中に行われることが多いが、Google が正規URLを確定して
//     検索に出し始めるまでには余裕が必要なことがある。
//   - 24時間だと、公開当日の遅い時間にクロールされた記事に対して短い。
//     48時間なら初回クロールの翌日まで待てる。
//   - 毎日10本以上公開しているので、最新30件のフィードは遅延後も空にならない。

export const TRILL_FEED_DELAY_HOURS = 48;
export const TRILL_FEED_DELAY_SECONDS = TRILL_FEED_DELAY_HOURS * 60 * 60;
export const TRILL_FEED_DELAY_MS = TRILL_FEED_DELAY_SECONDS * 1000;

/** フィードに出す最大件数（遅延で絞ったあとに数える） */
export const TRILL_FEED_LIMIT = 30;

const toTime = (value) => {
  if (value instanceof Date) return value.getTime();
  if (typeof value !== 'string' || !value.trim()) return NaN;
  return new Date(value).getTime();
};

/**
 * 記事の公開日時（publishedAt → _createdAt の順。GROQ の coalesce と同じ）。読めなければ null。
 * @param {any} doc
 * @returns {Date | null}
 */
export const getTrillPublishedAt = (doc) => {
  const raw =
    typeof doc?.publishedAt === 'string' && doc.publishedAt.trim()
      ? doc.publishedAt
      : doc?._createdAt;
  const t = toTime(raw);
  return Number.isNaN(t) ? null : new Date(t);
};

/**
 * TRILL に出してよい記事か（公開から TRILL_FEED_DELAY_HOURS 以上経過）。
 * ちょうど48時間前は出す。公開日時が読めない記事は出さない。
 * クエリ側でも絞っているが、ここでも必ず弾く（二重の安全策）。
 * @param {any} doc
 * @param {Date} [now]
 */
export const isTrillDeliverable = (doc, now = new Date()) => {
  const published = getTrillPublishedAt(doc);
  if (!published) return false;
  const nowMs = toTime(now);
  if (Number.isNaN(nowMs)) return false;
  return published.getTime() <= nowMs - TRILL_FEED_DELAY_MS;
};

/**
 * 遅延の条件を満たす記事だけを残し、最大 TRILL_FEED_LIMIT 件にする。
 * @param {any[]} docs
 * @param {Date} [now]
 */
export const selectTrillDocs = (docs, now = new Date()) =>
  (Array.isArray(docs) ? docs : [])
    .filter((doc) => isTrillDeliverable(doc, now))
    .slice(0, TRILL_FEED_LIMIT);
