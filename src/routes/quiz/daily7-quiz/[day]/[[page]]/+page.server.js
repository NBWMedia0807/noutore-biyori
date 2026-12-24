// 今日の厳選7問（毎朝6:00公開。2026-12-24 NOBU「作り始めてOK」）。
// まとめ記事（quizType "daily7"）と、そこから参照する7問を表示する。
// 7問はこの記事のために作った問題で、単独の記事としては公開していない
// （reviewStatus "daily7_only"。一覧・サイトマップ・フィードには出ない）。
// 1ページ目に1〜3問、2ページ目（/2）に4〜7問。
// staging では、公開前の見本（reviewStatus "daily7_preview"）も表示する（DAILY7_PREVIEW=1 のときだけ）。
import { error } from '@sveltejs/kit';
import { env } from '$env/dynamic/private';
import { client } from '$lib/sanity.server.js';
import { QUIZ_PUBLISHED_FILTER } from '$lib/queries/quizVisibility.js';
import { fetchRelatedQuizzes } from '$lib/server/related-quizzes.js';
import { createPageSeo, portableTextToPlain } from '$lib/seo.js';
import { SITE } from '$lib/config/site.js';
import { toProxiedSanityImageUrl } from '$lib/utils/imageProxy.js';

export const prerender = false;

const FIELDS = /* groq */ `{
  _id,
  title,
  "slug": slug.current,
  publishedAt,
  _updatedAt,
  reviewStatus,
  problemDescription,
  category->{ title, "slug": slug.current },
  "thumb": problemImage.asset->{ url, metadata { dimensions } },
  "questions": daily7Questions[]{
    label, question, answer, explanation,
    "problemUrl": quiz->problemImage.asset->url,
    "answerUrl": quiz->answerImage.asset->url
  }
}`;

const Q = /* groq */ `*[
  _type == "quiz"
  && quizType == "daily7"
  && slug.current == $slug
  ${QUIZ_PUBLISHED_FILTER}
][0]${FIELDS}`;

const Q_PREVIEW = /* groq */ `*[
  _type == "quiz"
  && quizType == "daily7"
  && slug.current == $slug
  && reviewStatus == "daily7_preview"
][0]${FIELDS}`;

const WEEKDAYS = '日月火水木金土';
const dateLabel = (iso) => {
  const d = new Date(new Date(iso).getTime() + 9 * 3600 * 1000);
  return `${d.getUTCFullYear()}年${d.getUTCMonth() + 1}月${d.getUTCDate()}日（${WEEKDAYS[d.getUTCDay()]}）`;
};
// 画像はふだんの問題ページと同じく、サイトの画像中継（noutorebiyori.com/img/…、Cloudflare に保存）を通し、
// 端末に合う形式（WebP など）で出す。12/24 NOBU「正解を見るボタンを押した時の画像の読み込みが遅い！」
const img = (url, w = 960) => (url ? toProxiedSanityImageUrl(`${url}?w=${w}&q=80&auto=format`, 'on') : null);

export const load = async ({ params, setHeaders, url }) => {
  const page = params.page ? Number(params.page) : 1;
  if (![1, 2].includes(page)) throw error(404, 'Not found');
  if (!/^(preview-)?\d{4}-\d{2}-\d{2}$/.test(params.day)) throw error(404, 'Not found');

  const slug = `daily7-quiz/${params.day}`;
  let doc = await client.fetch(Q, { slug }).catch(() => null);
  const preview = !doc && env.DAILY7_PREVIEW === '1';
  if (preview) doc = await client.fetch(Q_PREVIEW, { slug }).catch(() => null);
  if (!doc || !Array.isArray(doc.questions) || doc.questions.length !== 7) throw error(404, 'Not found');

  const all = doc.questions.map((q, i) => ({
    no: i + 1,
    cat: q.label,
    text: q.question,
    problemUrl: img(q.problemUrl),
    answerUrl: img(q.answerUrl),
    lines: [`正解は「${q.answer}」です。`, ...(q.explanation ? [q.explanation] : [])]
  }));

  const related = await fetchRelatedQuizzes({ slug: doc.slug, categorySlug: null }).catch(() => []);

  setHeaders({ 'Cache-Control': preview ? 'no-store' : 'public, max-age=60, s-maxage=300' });

  const path = page === 1 ? `/quiz/${doc.slug}` : `/quiz/${doc.slug}/2`;
  const title = page === 1 ? doc.title : `${doc.title}（4〜7問目）`;
  const breadcrumbs = [];
  if (doc.category?.title && doc.category?.slug) {
    breadcrumbs.push({ name: doc.category.title, url: `/category/${doc.category.slug}` });
  }
  breadcrumbs.push({ name: title, url: path });
  const seo = createPageSeo({
    title,
    description: portableTextToPlain(doc.problemDescription) || SITE.description,
    path,
    type: 'article',
    image: doc.thumb?.url ?? undefined,
    breadcrumbs,
    article: {
      title,
      datePublished: doc.publishedAt,
      dateModified: doc._updatedAt ?? doc.publishedAt,
      authorName: SITE.organization.name,
      category: doc.category?.title
    }
  });
  if (preview) seo.noindex = true;

  return {
    page,
    title: doc.title,
    basePath: `/quiz/${doc.slug}`,
    categoryTitle: doc.category?.title ?? '今日の厳選7問',
    categoryUrl: doc.category?.slug ? `/category/${doc.category.slug}` : null,
    dateLabel: dateLabel(doc.publishedAt),
    thumbUrl: doc.thumb?.url ? toProxiedSanityImageUrl(`${doc.thumb.url}?w=1280&q=85&auto=format`, 'on') : null,
    questions: page === 1 ? all.slice(0, 3) : all.slice(3),
    related: Array.isArray(related) ? related : [],
    breadcrumbs,
    seo,
    perf: preview && url.searchParams.has('perf')
  };
};
