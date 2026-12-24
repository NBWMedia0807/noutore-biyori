// src/routes/articles/+page.server.js
// 全記事一覧：/articles?category=<slug>&page=<n>（1ページ12件、新しい順）
import { isRedirect, redirect } from '@sveltejs/kit';
import { client, shouldSkipSanityFetch } from '$lib/sanity.server.js';
import { SITE } from '$lib/config/site.js';
import { createPageSeo, resolveOgImageFromQuizzes } from '$lib/seo.js';
import { QUIZ_PREVIEW_PROJECTION } from '$lib/queries/quizPreview.js';
import {
  QUIZ_ORDER_BY_PUBLISHED,
  QUIZ_PUBLISHED_FILTER,
  filterVisibleQuizzes,
} from '$lib/queries/quizVisibility.js';
import { resolveRequestedPage } from '$lib/server/pagination.js';
import {
  LISTING_CATEGORIES_QUERY,
  getStubListingCategories,
  getStubQuizPreviews,
  normalizeListingCategories,
  toQuizPreview,
} from '$lib/server/quizListing.js';

export const prerender = false;

const ARTICLES_PAGE_SIZE = 12;
const BASE_PATH = '/articles';

const buildArticlesQuery = (filtered) => {
  const categoryCondition = filtered ? '&& category->slug.current == $category' : '';
  const base = /* groq */ `
    _type == "quiz" &&
    defined(slug.current)
    ${categoryCondition}
    ${QUIZ_PUBLISHED_FILTER}
  `;
  return /* groq */ `{
    "items": *[${base}] | order(${QUIZ_ORDER_BY_PUBLISHED})[$offset...($offset + $limit)]{
      ${QUIZ_PREVIEW_PROJECTION}
    },
    "total": count(*[${base}])
  }`;
};

const readCategoryParam = (url) => {
  const value = url.searchParams.get('category');
  return typeof value === 'string' ? value.trim() : '';
};

/** /articles?category=<slug>（ページ番号は Pagination 側で足す） */
const createBasePath = (categorySlug) =>
  categorySlug ? `${BASE_PATH}?category=${encodeURIComponent(categorySlug)}` : BASE_PATH;

const createHref = (categorySlug, page) => {
  const params = new URLSearchParams();
  if (categorySlug) params.set('category', categorySlug);
  if (page > 1) params.set('page', String(page));
  const query = params.toString();
  return query ? `${BASE_PATH}?${query}` : BASE_PATH;
};

const createArticlesSeo = (activeCategory, items) =>
  createPageSeo({
    title: activeCategory ? `${activeCategory.title}の記事一覧` : '全記事一覧',
    description: activeCategory
      ? `${SITE.name}で公開中の${activeCategory.title}の記事一覧です。新しい問題から順に並べています。`
      : `${SITE.name}で公開中の脳トレクイズの全記事一覧です。マッチ棒クイズ・計算クイズ・難読漢字などをカテゴリで絞り込んで探せます。`,
    // 絞り込み・ページ送りは同じ一覧の別表示なので、canonical はクエリなしの /articles に寄せる
    path: BASE_PATH,
    image: resolveOgImageFromQuizzes(items, '/logo.svg'),
    breadcrumbs: [{ name: '全記事一覧', url: BASE_PATH }],
  });

const buildPayload = ({ categories, activeCategory, items, totalCount, currentPage }) => {
  const totalPages = Math.max(1, Math.ceil(totalCount / ARTICLES_PAGE_SIZE));
  const activeSlug = activeCategory?.slug ?? '';
  return {
    categories: categories.map(({ title, slug, quizCount }) => ({ title, slug, quizCount })),
    activeCategory: activeCategory ? { title: activeCategory.title, slug: activeSlug } : null,
    items,
    totalCount,
    pagination: {
      currentPage,
      totalPages,
      totalCount,
      pageSize: ARTICLES_PAGE_SIZE,
      basePath: createBasePath(activeSlug),
    },
    seo: createArticlesSeo(activeCategory, items),
  };
};

/** 存在しないページ番号・カテゴリは、正しい一覧へ寄せる */
const assertValidRequest = ({ categorySlug, activeCategory, requestedPage, totalCount }) => {
  if (categorySlug && !activeCategory) {
    throw redirect(303, BASE_PATH);
  }
  const totalPages = Math.max(1, Math.ceil(totalCount / ARTICLES_PAGE_SIZE));
  if (requestedPage > totalPages) {
    throw redirect(303, createHref(activeCategory?.slug ?? '', totalPages));
  }
};

const loadFromStub = ({ categorySlug, requestedPage }) => {
  const categories = getStubListingCategories();
  const activeCategory = categories.find((category) => category.slug === categorySlug) ?? null;
  const all = getStubQuizPreviews().filter(
    (quiz) => !activeCategory || quiz?.category?.slug === activeCategory.slug
  );
  assertValidRequest({ categorySlug, activeCategory, requestedPage, totalCount: all.length });
  const offset = (requestedPage - 1) * ARTICLES_PAGE_SIZE;
  return buildPayload({
    categories,
    activeCategory,
    items: all.slice(offset, offset + ARTICLES_PAGE_SIZE),
    totalCount: all.length,
    currentPage: requestedPage,
  });
};

export const load = async ({ url, setHeaders, isDataRequest }) => {
  const requestedPage = resolveRequestedPage(url);
  const categorySlug = readCategoryParam(url);

  if (shouldSkipSanityFetch()) {
    return loadFromStub({ categorySlug, requestedPage });
  }

  let categories = [];
  try {
    categories = normalizeListingCategories(await client.fetch(LISTING_CATEGORIES_QUERY));
    const activeCategory = categories.find((category) => category.slug === categorySlug) ?? null;
    if (categorySlug && !activeCategory) {
      throw redirect(303, BASE_PATH);
    }

    const offset = (requestedPage - 1) * ARTICLES_PAGE_SIZE;
    const result = await client.fetch(buildArticlesQuery(Boolean(activeCategory)), {
      offset,
      limit: ARTICLES_PAGE_SIZE,
      ...(activeCategory ? { category: activeCategory.slug } : {}),
    });
    const items = filterVisibleQuizzes(result?.items ?? [])
      .map(toQuizPreview)
      .filter(Boolean);
    const totalCount = typeof result?.total === 'number' ? result.total : items.length;

    assertValidRequest({ categorySlug, activeCategory, requestedPage, totalCount });

    if (!isDataRequest) {
      setHeaders({
        'cache-control': 'public, max-age=300, s-maxage=1800, stale-while-revalidate=86400',
      });
    }

    return buildPayload({
      categories,
      activeCategory,
      items,
      totalCount,
      currentPage: requestedPage,
    });
  } catch (error) {
    if (isRedirect(error)) throw error;
    console.error('[articles] Sanity fetch failed', error);
    setHeaders({ 'cache-control': 'no-store' });
    return buildPayload({
      categories,
      activeCategory: null,
      items: [],
      totalCount: 0,
      currentPage: 1,
    });
  }
};
