// src/routes/categories/+page.server.js
// カテゴリー一覧：公開記事のある承認済みカテゴリを、問題数の多い順に並べる。
import { client, shouldSkipSanityFetch } from '$lib/sanity.server.js';
import { SITE } from '$lib/config/site.js';
import { createPageSeo } from '$lib/seo.js';
import {
  LISTING_CATEGORIES_QUERY,
  getStubListingCategories,
  normalizeListingCategories,
} from '$lib/server/quizListing.js';

export const prerender = false;

const PATH = '/categories';

const pickOgImage = (categories) =>
  categories.find((category) => category?.thumbnail?.asset?.url)?.thumbnail.asset.url ??
  '/logo.svg';

const createCategoriesSeo = (categories) =>
  createPageSeo({
    title: 'カテゴリー一覧',
    description: `${SITE.name}のクイズをカテゴリーごとに探せます。マッチ棒クイズ・難読漢字・計算クイズ・数式パズルなど、${categories.length ? `${categories.length}ジャンル` : 'さまざまなジャンル'}の脳トレ問題を公開中です。`,
    path: PATH,
    image: pickOgImage(categories),
    breadcrumbs: [{ name: 'カテゴリー一覧', url: PATH }],
  });

export const load = async ({ setHeaders, isDataRequest }) => {
  if (shouldSkipSanityFetch()) {
    const categories = getStubListingCategories();
    return { categories, seo: createCategoriesSeo(categories) };
  }

  try {
    const categories = normalizeListingCategories(await client.fetch(LISTING_CATEGORIES_QUERY));
    if (!isDataRequest) {
      setHeaders({
        'cache-control': 'public, max-age=300, s-maxage=1800, stale-while-revalidate=86400',
      });
    }
    return { categories, seo: createCategoriesSeo(categories) };
  } catch (error) {
    console.error('[categories] Sanity fetch failed', error);
    setHeaders({ 'cache-control': 'no-store' });
    return { categories: [], seo: createCategoriesSeo([]) };
  }
};
