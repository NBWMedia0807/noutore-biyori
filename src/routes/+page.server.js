// src/routes/+page.server.js
// TOPページ：本日のおすすめ5問／難易度で選ぶ（3×3）／新着記事8件。
// 記事の選定は $lib/utils/topCuration.js（純粋関数）に任せる。
import { redirect } from '@sveltejs/kit';
import { client, shouldSkipSanityFetch } from '$lib/sanity.server.js';
import { SITE } from '$lib/config/site.js';
import { createPageSeo, resolveOgImageFromQuizzes } from '$lib/seo.js';
import { QUIZ_PREVIEW_PROJECTION } from '$lib/queries/quizPreview.js';
import {
  QUIZ_ORDER_BY_PUBLISHED,
  QUIZ_PUBLISHED_FILTER,
  filterVisibleQuizzes,
} from '$lib/queries/quizVisibility.js';
import { getStubQuizPreviews, toQuizPreview } from '$lib/server/quizListing.js';
import {
  MATCHSTICK_CATEGORY_SLUG,
  curateTopPageQuizzes,
  getJstDateKey,
} from '$lib/utils/topCuration.js';

export const prerender = false;
export const config = { runtime: 'nodejs22.x' };

// 最新の公開済み記事プール。マッチ棒は1日の本数が多いので別枠でも最新を確保する
const HOME_POOL_SIZE = 160;
const HOME_MATCHSTICK_POOL_SIZE = 20;

const HOME_QUERY = /* groq */ `
{
  "latest": *[
    _type == "quiz" &&
    defined(slug.current)
    ${QUIZ_PUBLISHED_FILTER}
  ] | order(${QUIZ_ORDER_BY_PUBLISHED})[0...$poolSize]{
    ${QUIZ_PREVIEW_PROJECTION}
  },
  "matchstick": *[
    _type == "quiz" &&
    defined(slug.current) &&
    category->slug.current == $matchstickSlug
    ${QUIZ_PUBLISHED_FILTER}
  ] | order(${QUIZ_ORDER_BY_PUBLISHED})[0...$matchstickPoolSize]{
    ${QUIZ_PREVIEW_PROJECTION}
  }
}
`;

const EMPTY_CURATION = {
  recommended: [],
  levels: { beginner: [], intermediate: [], advanced: [] },
  newest: [],
};

/**
 * 旧TOPのページ送り（/?page=2 以降）は全記事一覧へ恒久的に移す。
 * 既存のブックマークやクローラーが 404 や重複ページにならないようにする。
 */
const redirectLegacyPagination = (url) => {
  const value = url.searchParams.get('page');
  if (value === null) return;
  const page = Number(value.match(/^\d+/)?.[0]);
  if (Number.isFinite(page) && page >= 2) {
    throw redirect(308, `/articles?page=${page}`);
  }
};

const createHomeSeo = (path, quizzes) =>
  createPageSeo({
    title: `${SITE.name}｜${SITE.tagline}`,
    description: SITE.description,
    path,
    image: resolveOgImageFromQuizzes(Array.isArray(quizzes) ? quizzes : [], '/logo.svg'),
    appendSiteName: false,
  });

const buildPayload = (path, pool, dateKey) => {
  const curated = curateTopPageQuizzes(pool, { dateKey });
  return {
    recommended: curated.recommended,
    levels: curated.levels,
    newest: curated.newest,
    dateKey: curated.dateKey,
    seo: createHomeSeo(path, [...curated.recommended, ...curated.newest]),
  };
};

export const load = async ({ url, setHeaders, isDataRequest }) => {
  redirectLegacyPagination(url);

  const path = url.pathname;
  const dateKey = getJstDateKey();

  if (shouldSkipSanityFetch()) {
    return buildPayload(path, getStubQuizPreviews(), dateKey);
  }

  try {
    const result = await client.fetch(HOME_QUERY, {
      poolSize: HOME_POOL_SIZE,
      matchstickPoolSize: HOME_MATCHSTICK_POOL_SIZE,
      matchstickSlug: MATCHSTICK_CATEGORY_SLUG,
    });
    if (!result || typeof result !== 'object') {
      throw new Error('Sanity returned empty or invalid result');
    }

    // 重複は curateTopPageQuizzes 側でも除くが、ここで先に可視判定とプレビュー化を済ませる
    const pool = filterVisibleQuizzes([...(result.latest ?? []), ...(result.matchstick ?? [])])
      .map(toQuizPreview)
      .filter(Boolean);

    if (!isDataRequest) {
      setHeaders({
        'cache-control': 'public, max-age=300, s-maxage=1800, stale-while-revalidate=86400',
      });
    }

    return buildPayload(path, pool, dateKey);
  } catch (error) {
    console.error('[+page.server.js] Error fetching quizzes:', error);
    setHeaders({ 'cache-control': 'no-store' });
    return { ...EMPTY_CURATION, dateKey, seo: createHomeSeo(path, []) };
  }
};
