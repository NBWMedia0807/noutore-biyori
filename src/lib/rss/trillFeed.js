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

/** trill:relatedItem の最大件数（従来どおり） */
export const TRILL_RELATED_LIMIT = 3;

/** 自分自身を除いても RELATED_LIMIT 件残るよう、カテゴリごとに取る件数 */
export const TRILL_RELATED_FETCH = TRILL_RELATED_LIMIT + 1;

/**
 * 正常時の Cache-Control（グノシーと同じ方針）。
 * - s-maxage=900: エッジに15分置く。s-maxage があるので PAGE_TAG が付き、公開時にまとめて消える。
 * - stale-while-revalidate / stale-if-error: 期限切れ後や上流エラー時も古い版を返せるようにする。
 * - max-age=60: ブラウザには長く持たせない。
 * エラー時は呼び出し側で no-store にする。
 */
export const TRILL_CACHE_CONTROL =
  'public, max-age=60, s-maxage=900, stale-while-revalidate=86400, stale-if-error=86400';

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
 * 遅延の条件を満たす記事だけを残す（件数は切らない）。
 * @param {any[]} docs
 * @param {Date} [now]
 */
export const filterTrillDeliverable = (docs, now = new Date()) =>
  (Array.isArray(docs) ? docs : []).filter((doc) => isTrillDeliverable(doc, now));

/**
 * 遅延の条件を満たす記事だけを残し、最大 TRILL_FEED_LIMIT 件にする。
 * @param {any[]} docs
 * @param {Date} [now]
 */
export const selectTrillDocs = (docs, now = new Date()) =>
  (Array.isArray(docs) ? docs : [])
    .filter((doc) => isTrillDeliverable(doc, now))
    .slice(0, TRILL_FEED_LIMIT);

// ── カテゴリ枠（2026-12-19 NOBU承認） ─────────────────────────────
// 2026-11-30 の48時間遅延（#624）以降、TRILL にはマッチ棒ばかりが届いていた。
// 原因は遅延条件が日付だけの publishedAt を判定できなかったこと（GROQ 側で修正）に加えて、
// 最新30件をそのまま出す作りのため、1日10本出るマッチ棒が枠を占めやすいこと。
// さらに TRILL は自社（TRILLニュース）でもマッチ棒・計算・難読漢字を作っており、
// 他社メディアも漢字・クロスワード・計算・漢字間違い探しを多く出している。
// そこで TRILL 自社・他社と被りにくいカテゴリに枠を割り当てる。
//
//   数式パズル 6 / 虫食い算 6 / アナグラム 6 / 数字パズル 4 /
//   四字熟語穴埋め 3 / 穴埋め熟語 2 / マッチ棒 3   （合計30）
//   難読漢字・計算クイズ・二字熟語クロスワード・図形クイズ・漢字間違い探しなどは 0（出さない）
//
// 枠が埋まらないときは、主力4カテゴリ（数式パズル・虫食い算・アナグラム・数字パズル）の
// 次に新しい記事で補う。それでも足りなければ、残りの対象カテゴリ（四字熟語穴埋め・穴埋め熟語・
// マッチ棒）の次に新しい記事で補う。対象外カテゴリでは補わない（配信本数が30未満になることはある）。

/** カテゴリごとの枠数。ここに無いカテゴリは TRILL に出さない。 */
export const TRILL_CATEGORY_SLOTS = Object.freeze([
  { slug: 'formula-puzzle', slots: 6 },
  { slug: 'mushikui-quiz', slots: 6 },
  { slug: 'anagram-quiz', slots: 6 },
  { slug: 'number-quiz', slots: 4 },
  { slug: 'yoji-quiz', slots: 3 },
  { slug: 'jukugo-anaume-quiz', slots: 2 },
  { slug: 'matchstick-quiz', slots: 3 },
]);

/** 枠が余ったときに先に補充する主力カテゴリ。 */
export const TRILL_FILL_PRIMARY = Object.freeze([
  'formula-puzzle',
  'mushikui-quiz',
  'anagram-quiz',
  'number-quiz',
]);

/** クエリで取る候補の最大件数（枠を組む前の候補。遅延で絞ったあとに数える）。 */
export const TRILL_FEED_CANDIDATE_LIMIT = 400;

const publishedMs = (doc) => {
  const d = getTrillPublishedAt(doc);
  return d ? d.getTime() : Number.NaN;
};

const byPublishedDesc = (a, b) => {
  const av = publishedMs(a);
  const bv = publishedMs(b);
  const aOk = Number.isFinite(av);
  const bOk = Number.isFinite(bv);
  if (!aOk && !bOk) return 0;
  if (!aOk) return 1;
  if (!bOk) return -1;
  if (bv !== av) return bv - av;
  const au = toTime(a?._updatedAt);
  const bu = toTime(b?._updatedAt);
  if (Number.isFinite(au) && Number.isFinite(bu) && au !== bu) return bu - au;
  return 0;
};

/** カテゴリのスラッグ。クエリは "category": category->{ slug } を返す。 */
export const trillCategorySlug = (doc) => {
  const c = doc?.category;
  if (typeof c?.slug === 'string' && c.slug.trim()) return c.slug.trim();
  if (typeof c?.slug?.current === 'string' && c.slug.current.trim()) return c.slug.current.trim();
  if (typeof c === 'string' && c.trim()) return c.trim();
  return null;
};

/**
 * 48時間遅延で絞った候補から、カテゴリ枠に沿って最大 maxItems 件を選び、公開日の新しい順で返す。
 * @param {any[]} docs 候補（遅延で絞る前でもよい）
 * @param {Date} [now]
 * @param {{ maxItems?: number, categorySlots?: ReadonlyArray<{slug: string, slots: number}>, fillPrimary?: ReadonlyArray<string> }} [options]
 */
export const allocateTrillSlots = (docs, now = new Date(), options = {}) => {
  const maxItems = options.maxItems ?? TRILL_FEED_LIMIT;
  const categorySlots = options.categorySlots ?? TRILL_CATEGORY_SLOTS;
  const fillPrimary = options.fillPrimary ?? TRILL_FILL_PRIMARY;

  const eligible = filterTrillDeliverable(docs, now);
  const seen = new Set();
  const pool = [];
  for (const doc of [...eligible].sort(byPublishedDesc)) {
    const slug = typeof doc?.slug === 'string' ? doc.slug.trim() : '';
    if (!slug || seen.has(slug)) continue;
    seen.add(slug);
    pool.push(doc);
  }

  const byCategory = new Map();
  for (const doc of pool) {
    const key = trillCategorySlug(doc);
    if (!key) continue;
    if (!byCategory.has(key)) byCategory.set(key, []);
    byCategory.get(key).push(doc);
  }

  const chosen = new Set();
  const selected = [];
  for (const { slug, slots } of categorySlots) {
    const list = byCategory.get(slug) ?? [];
    for (const doc of list.slice(0, Math.max(0, slots))) {
      if (selected.length >= maxItems) break;
      selected.push(doc);
      chosen.add(doc);
    }
  }

  const fillFrom = (categories) => {
    if (selected.length >= maxItems) return;
    const candidates = categories
      .flatMap((slug) => byCategory.get(slug) ?? [])
      .filter((doc) => !chosen.has(doc))
      .sort(byPublishedDesc);
    for (const doc of candidates) {
      if (selected.length >= maxItems) break;
      selected.push(doc);
      chosen.add(doc);
    }
  };

  fillFrom(fillPrimary);
  fillFrom(categorySlots.map((c) => c.slug).filter((slug) => !fillPrimary.includes(slug)));

  return selected.sort(byPublishedDesc).slice(0, maxItems);
};

/**
 * カテゴリごとに1回だけ取った新着リストから、記事ごとの related を組み立てる。
 *
 * 以前は候補最大400件それぞれで「同じカテゴリの新しい順3件（自分を除く）」を GROQ の
 * サブクエリで取っていた。結果は同じになるよう、カテゴリごとに LIMIT+1 件を取り、
 * ここで自分自身（同じ slug）を除いて先頭 LIMIT 件を使う。
 * カテゴリ参照がない記事は従来どおり related なし。
 *
 * @param {any[]} docs 配信する記事（category._id を持つ）
 * @param {{ _id?: string, items?: any[] }[]} relatedByCategory
 * @returns {any[]}
 */
export const attachTrillRelated = (docs, relatedByCategory) => {
  const byCategory = new Map(
    (Array.isArray(relatedByCategory) ? relatedByCategory : []).map((entry) => [
      entry?._id,
      Array.isArray(entry?.items) ? entry.items : [],
    ])
  );
  return (Array.isArray(docs) ? docs : []).map((doc) => {
    if (!doc || typeof doc !== 'object') return doc;
    const categoryId = typeof doc.category?._id === 'string' ? doc.category._id : '';
    const candidates = categoryId ? byCategory.get(categoryId) || [] : [];
    const related = candidates
      .filter((entry) => entry && typeof entry.slug === 'string' && entry.slug !== doc.slug)
      .slice(0, TRILL_RELATED_LIMIT)
      .map((entry) => ({ title: entry.title, slug: entry.slug }));
    return { ...doc, related };
  });
};
