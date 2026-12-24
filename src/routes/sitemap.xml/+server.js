import { client } from '$lib/sanity.server.js';
import { SITE } from '$lib/config/site.js';
import {
  CATEGORY_DRAFT_FILTER,
  QUIZ_ORDER_BY_PUBLISHED,
  QUIZ_PUBLISHED_FILTER,
  resolvePublishedDate
} from '$lib/queries/quizVisibility.js';

const STATIC_ROUTES = [
  { path: '/', changefreq: 'daily', priority: '1.0' },
  { path: '/articles', changefreq: 'daily', priority: '0.8' },
  { path: '/categories', changefreq: 'weekly', priority: '0.7' },
  { path: '/about', changefreq: 'monthly', priority: '0.6' },
  { path: '/contact', changefreq: 'monthly', priority: '0.5' },
  { path: '/privacy-policy', changefreq: 'yearly', priority: '0.4' },
  { path: '/disclaimer', changefreq: 'yearly', priority: '0.4' },
  { path: '/terms', changefreq: 'yearly', priority: '0.4' }
];

const QUERY = /* groq */ `{
  "categories": *[_type == "category" && defined(slug.current)${CATEGORY_DRAFT_FILTER}] | order(_updatedAt desc) {
    "slug": slug.current,
    _updatedAt
  },
  "quizzes": *[
    _type == "quiz"
    && defined(slug.current)
    ${QUIZ_PUBLISHED_FILTER}
  ] | order(${QUIZ_ORDER_BY_PUBLISHED}) {
    _id,
    "slug": slug.current,
    "categorySlug": category->slug.current,
    _updatedAt,
    _createdAt,
    publishedAt,
    title,
    "imageUrl": select(
      defined(problemImage.asset) => problemImage.asset->url,
      defined(questionImage.asset) => questionImage.asset->url,
      defined(mainImage.asset) => mainImage.asset->url,
      null
    )
  }
}`;

const toAbsoluteUrl = (path) => new URL(path, SITE.url).href;
const toIsoString = (value) => {
  if (!value) return undefined;
  try {
    return new Date(value).toISOString();
  } catch (error) {
    console.error('[sitemap] Invalid date', value, error);
    return undefined;
  }
};

/** Sanity CDN URL に sitemap 用変換パラメータを付与する */
const buildSitemapImageUrl = (url) => {
  if (!url || typeof url !== 'string') return null;
  if (!url.includes('cdn.sanity.io/images')) return url;
  const separator = url.includes('?') ? '&' : '?';
  return `${url}${separator}w=1200&fm=webp&q=80`;
};

const escapeXml = (str) =>
  String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');

const createUrlElement = ({ loc, lastmod, changefreq, priority, imageUrl, imageTitle }) => {
  const parts = [`    <loc>${loc}</loc>`];
  if (lastmod) parts.push(`    <lastmod>${lastmod}</lastmod>`);
  if (changefreq) parts.push(`    <changefreq>${changefreq}</changefreq>`);
  if (priority) parts.push(`    <priority>${priority}</priority>`);
  const resolvedImageUrl = buildSitemapImageUrl(imageUrl);
  if (resolvedImageUrl) {
    parts.push(`    <image:image>`);
    parts.push(`      <image:loc>${escapeXml(resolvedImageUrl)}</image:loc>`);
    if (imageTitle) parts.push(`      <image:title>${escapeXml(imageTitle)}</image:title>`);
    parts.push(`    </image:image>`);
  }
  return `<url>\n${parts.join('\n')}\n  </url>`;
};

export const GET = async () => {
  let categories = [];
  let quizzes = [];

  try {
    const result = await client.fetch(QUERY);
    categories = Array.isArray(result?.categories) ? result.categories.filter(Boolean) : [];
    quizzes = Array.isArray(result?.quizzes) ? result.quizzes.filter(Boolean) : [];
  } catch (error) {
    console.error('[sitemap] Failed to fetch Sanity data:', error);
  }

  const urlEntries = new Map();

  const addEntry = (path, options = {}) => {
    if (!path) return;
    const loc = toAbsoluteUrl(path);
    const existing = urlEntries.get(loc) ?? {};
    urlEntries.set(loc, {
      loc,
      changefreq: options.changefreq ?? existing.changefreq,
      priority: options.priority ?? existing.priority,
      lastmod: options.lastmod ?? existing.lastmod,
      imageUrl: options.imageUrl ?? existing.imageUrl,
      imageTitle: options.imageTitle ?? existing.imageTitle
    });
  };

  STATIC_ROUTES.forEach((route) => addEntry(route.path, route));

  categories.forEach((category) => {
    if (!category?.slug) return;
    addEntry(`/category/${category.slug}`, {
      changefreq: 'weekly',
      priority: '0.7',
      lastmod: toIsoString(category._updatedAt)
    });
  });

  quizzes.forEach((quiz) => {
    const slug = quiz?.slug;
    if (!slug) return;
    const published = resolvePublishedDate(quiz, quiz?._id ?? slug);
    const lastmod = published ?? toIsoString(quiz._updatedAt ?? quiz._createdAt);
    // canonical URL に統一する: カテゴリがある単一スラッグは /category/[cat]/[slug]
    // （/quiz/[slug] はそこへ 308 リダイレクトされるため、リダイレクト元は載せない）。
    // 複数セグメントのスラッグ（例: matchstick/article/123）はリダイレクトされないため /quiz/[slug] のまま。
    const canonicalPath =
      quiz.categorySlug && !slug.includes('/')
        ? `/category/${quiz.categorySlug}/${slug}`
        : `/quiz/${slug}`;
    addEntry(canonicalPath, {
      changefreq: 'weekly',
      priority: '0.8',
      lastmod,
      imageUrl: quiz.imageUrl ?? undefined,
      imageTitle: quiz.title ?? undefined
    });
    // 解答ページ（/answer）は noindex のため sitemap には含めない。
  });

  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">\n${Array.from(urlEntries.values())
      .sort((a, b) => a.loc.localeCompare(b.loc))
      .map((entry) => createUrlElement(entry))
      .join('\n')
    }\n</urlset>`;

  return new Response(xml, {
    headers: {
      'Content-Type': 'application/xml; charset=utf-8',
      'Cache-Control': 'public, max-age=3600'
    }
  });
};
