// src/lib/server/quizListing.js
// TOP・全記事一覧・カテゴリー一覧で共通に使う、記事プレビューとカテゴリ一覧の整形。
import { createCategoryDescription, portableTextToPlain } from '$lib/seo.js';
import { CATEGORY_DRAFT_FILTER, QUIZ_PUBLISHED_FILTER } from '$lib/queries/quizVisibility.js';
import { resolvePublishedDate } from '$lib/utils/publishedDate.js';
import {
  getQuizStubCatalog,
  getQuizStubCategories,
  getQuizStubDocument,
} from '$lib/server/quiz-stub.js';

const pickImageSource = (quiz) =>
  quiz?.problemImage?.asset?.url
    ? quiz.problemImage
    : quiz?.mainImage?.asset?.url
      ? quiz.mainImage
      : quiz?.answerImage?.asset?.url
        ? quiz.answerImage
        : null;

const toMetric = (value) => {
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0;
  if (typeof value === 'string') {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : 0;
  }
  return 0;
};

/** 一覧カード（ArticleCard）用のプレビューに整形する */
export const toQuizPreview = (quiz) => {
  const slug = typeof quiz?.slug === 'string' ? quiz.slug : quiz?.slug?.current;
  if (!slug) return null;
  const context = quiz?._id ?? slug;
  const publishedAt = resolvePublishedDate(quiz, context);
  return {
    id: quiz._id ?? slug,
    _id: quiz._id ?? null,
    title: quiz.title ?? '脳トレ問題',
    slug,
    category: quiz.category ?? null,
    image: pickImageSource(quiz),
    problemImage: quiz.problemImage ?? null,
    mainImage: quiz.mainImage ?? quiz.problemImage ?? null,
    answerImage: quiz.answerImage ?? null,
    thumbnailUrl: quiz.thumbnailUrl ?? null,
    difficulty: quiz.difficulty ?? null,
    publishedAt: publishedAt ?? null,
    _createdAt: quiz?._createdAt ?? null,
    viewCount: toMetric(quiz?.viewCount),
    likeCount: toMetric(quiz?.likeCount),
    popularityScore: toMetric(quiz?.popularityScore),
  };
};

/**
 * スタブ（ENABLE_QUIZ_STUB=1 / SKIP_SANITY=1）用の記事一覧。
 * カタログはタイトル・画像を持たないため、本体ドキュメントで補う。
 */
export const getStubQuizPreviews = () =>
  getQuizStubCatalog()
    .map((entry) => ({ ...(getQuizStubDocument(entry.slug) ?? {}), ...entry }))
    .map(toQuizPreview)
    .filter(Boolean)
    .sort(
      (a, b) => new Date(b.publishedAt ?? 0).getTime() - new Date(a.publishedAt ?? 0).getTime()
    );

/**
 * 公開記事のある承認済みカテゴリを、問題数・最新記事の画像つきで取得するクエリ。
 * 数え方は +layout.server.js と同じ references(^._id)。
 */
export const LISTING_CATEGORIES_QUERY = /* groq */ `
*[
  _type == "category"
  && defined(slug.current)
  ${CATEGORY_DRAFT_FILTER}
]{
  _id,
  title,
  "slug": slug.current,
  "description": coalesce(description, ""),
  "quizCount": count(*[
    _type == "quiz"
    && defined(slug.current)
    && references(^._id)
    ${QUIZ_PUBLISHED_FILTER}
  ]),
  "latest": *[
    _type == "quiz"
    && defined(slug.current)
    && references(^._id)
    ${QUIZ_PUBLISHED_FILTER}
  ] | order(coalesce(publishedAt, _createdAt) desc)[0]{
    _id,
    title,
    "slug": slug.current,
    publishedAt,
    _createdAt,
    "thumbnail": select(
      defined(problemImage) => problemImage,
      defined(questionImage) => questionImage,
      defined(mainImage) => mainImage,
      defined(answerImage) => answerImage,
      null
    ){
      ...,
      asset->{ _id, url, metadata }
    }
  }
}`;

/**
 * カテゴリ一覧を「公開記事あり・タイトル重複なし・問題数の多い順」に整える。
 * @param {Array<object>} list
 */
export const normalizeListingCategories = (list) => {
  const valid = (Array.isArray(list) ? list : []).filter(
    (category) => category?.slug && category?.title && Number(category.quizCount) > 0
  );
  const sorted = [...valid].sort(
    (a, b) =>
      Number(b.quizCount) - Number(a.quizCount) ||
      String(a.title).localeCompare(String(b.title), 'ja')
  );
  const seenTitles = new Set();
  const result = [];
  for (const category of sorted) {
    if (seenTitles.has(category.title)) continue;
    seenTitles.add(category.title);
    const descriptionPlain =
      portableTextToPlain(category.description) ||
      (typeof category.description === 'string' ? category.description : '');
    result.push({
      title: category.title,
      slug: category.slug,
      description: descriptionPlain.trim(),
      quizCount: Number(category.quizCount),
      thumbnail: category.latest?.thumbnail ?? null,
    });
  }
  return result;
};

/** スタブ用のカテゴリ一覧（問題数・最新記事はスタブ記事から数える） */
export const getStubListingCategories = () => {
  const previews = getStubQuizPreviews();
  return normalizeListingCategories(
    getQuizStubCategories().map((category) => {
      const quizzes = previews.filter((quiz) => quiz?.category?.slug === category.slug);
      return {
        title: category.title,
        slug: category.slug,
        description: createCategoryDescription(category.title, ''),
        quizCount: quizzes.length,
        latest: quizzes[0] ? { thumbnail: quizzes[0].problemImage ?? quizzes[0].mainImage } : null,
      };
    })
  );
};
