import { toProxiedSanityImageUrl } from './utils/imageProxy.js';
import { HOME_BREADCRUMB, SITE } from './config/site.js';

const MIN_DESCRIPTION_LENGTH = 120;
const MAX_DESCRIPTION_LENGTH = 160;
const SENTENCE_END_PATTERN = /[。.!?！？]$/;
const OG_IMAGE_WIDTH = 1280;
const OG_IMAGE_HEIGHT = 720;

const isSanityImageUrl = (url) => /^https?:\/\/cdn\.sanity\.io\/images\//i.test(url);

const toAbsoluteUrl = (pathOrUrl) => {
  if (!pathOrUrl) return SITE.url;
  try {
    return new URL(pathOrUrl, SITE.url).href;
  } catch (error) {
    console.error('[seo] URL resolve failed:', error);
    return SITE.url;
  }
};

const sanitizeText = (value) => {
  if (typeof value !== 'string') return '';
  return value
    .replace(/<[^>]*>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
};

const uniqueNonEmpty = (values) => {
  const uniques = [];
  for (const value of values) {
    if (!value) continue;
    if (!uniques.includes(value)) {
      uniques.push(value);
    }
  }
  return uniques;
};

const composeDescription = (primary, extras = []) => {
  const normalizedExtras = Array.isArray(extras) ? extras : [extras];
  const segments = uniqueNonEmpty([primary, ...normalizedExtras].map((segment) => sanitizeText(segment ?? '')));
  if (segments.length === 0) return '';

  let description = segments.shift();

  for (const segment of segments) {
    if (description.length >= MIN_DESCRIPTION_LENGTH) break;
    const connector = SENTENCE_END_PATTERN.test(description) ? '' : '。';
    const appended = `${description}${connector}${segment}`.trim();
    description = appended.length ? appended : description;
    if (description.length >= MAX_DESCRIPTION_LENGTH) break;
  }

  if (description.length > MAX_DESCRIPTION_LENGTH) {
    const truncated = description.slice(0, MAX_DESCRIPTION_LENGTH);
    const sentenceEnds = [...truncated.matchAll(/[。！？]|[.!?](?=\s|$)/g)];
    const cutIndex = sentenceEnds.at(-1)?.index ?? -1;

    if (cutIndex >= MIN_DESCRIPTION_LENGTH / 2) {
      description = truncated.slice(0, cutIndex + 1);
    } else {
      const excerpt = truncated.slice(0, -1).replace(/\s+[a-z0-9]+$/i, '').replace(/[、,，\s]+$/, '');
      description = `${excerpt}…`;
    }
  }

  return description;
};

/**
 * Sanity CDN URL に OGP 用変換パラメータを付与する。
 * 1280×720px の枠内に収め、元のアスペクト比を維持する。
 * 記事ページは Discover・SNS 向けに JPEG、それ以外は WebP にする。
 * Sanity 以外の URL はそのまま返す。
 */
const buildOgImageUrl = (url, { format = 'webp' } = {}) => {
  if (!url || typeof url !== 'string') return url;
  if (!isSanityImageUrl(url)) return url;
  const imageUrl = new URL(url);
  for (const parameter of ['crop', 'rect', 'ar']) {
    imageUrl.searchParams.delete(parameter);
  }
  imageUrl.searchParams.set('w', String(OG_IMAGE_WIDTH));
  imageUrl.searchParams.set('h', String(OG_IMAGE_HEIGHT));
  imageUrl.searchParams.set('fit', 'max');
  imageUrl.searchParams.set('fm', format);
  imageUrl.searchParams.set('q', '80');
  return imageUrl.href;
};

const toIsoString = (value) => {
  if (!value) return undefined;
  try {
    const date = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(date.getTime())) return undefined;
    return date.toISOString();
  } catch (error) {
    console.error('[seo] Failed to normalize date:', error);
    return undefined;
  }
};

const buildBreadcrumbSchema = (breadcrumbs = []) => {
  const list = [HOME_BREADCRUMB, ...breadcrumbs].reduce((acc, item) => {
    if (!item?.name) return acc;
    const url = toAbsoluteUrl(item.url ?? item.path ?? '/');
    if (acc.some((entry) => entry.item === url)) return acc;
    acc.push({ name: item.name, item: url });
    return acc;
  }, []);

  if (list.length === 0) {
    list.push({ name: HOME_BREADCRUMB.name, item: HOME_BREADCRUMB.url });
  }

  return {
    '@type': 'BreadcrumbList',
    itemListElement: list.map((item, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: item.name,
      item: item.item
    }))
  };
};

const buildArticleSchema = ({
  canonical,
  title,
  description,
  image,
  imageWidth,
  imageHeight,
  datePublished,
  dateModified,
  authorName,
  authorUrl,
  category,
  relatedLinks = []
}) => {
  const published = toIsoString(datePublished);
  const modified = toIsoString(dateModified) ?? published;

  const imageObject = image
    ? [
        {
          '@type': 'ImageObject',
          url: image,
          ...(imageWidth && { width: imageWidth }),
          ...(imageHeight && { height: imageHeight })
        }
      ]
    : undefined;

  const validRelatedLinks = Array.isArray(relatedLinks)
    ? relatedLinks.filter((u) => typeof u === 'string' && u.startsWith('http'))
    : [];

  return {
    '@type': 'NewsArticle',
    '@id': `${canonical}#newsarticle`,
    mainEntityOfPage: canonical,
    headline: title.slice(0, 110),
    description,
    image: imageObject,
    datePublished: published,
    dateModified: modified,
    author: {
      '@type': 'Organization',
      name: authorName ?? SITE.authorName ?? SITE.organization.name,
      url: authorUrl ?? toAbsoluteUrl('/author/editorial-team')
    },
    publisher: {
      '@type': 'Organization',
      '@id': SITE.organization.id,
      name: SITE.organization.name,
      logo: {
        '@type': 'ImageObject',
        url: SITE.organization.logo,
        width: SITE.organization.logoWidth,
        height: SITE.organization.logoHeight
      }
    },
    articleSection: category,
    inLanguage: SITE.locale,
    ...(validRelatedLinks.length > 0 && { relatedLink: validRelatedLinks })
  };
};

const buildFaqSchema = (questionText, answerText) => ({
  '@type': 'FAQPage',
  mainEntity: [
    {
      '@type': 'Question',
      name: questionText,
      acceptedAnswer: {
        '@type': 'Answer',
        text: answerText
      }
    }
  ]
});

const normalizeJsonLd = (schemas) => {
  if (!schemas) return [];
  if (!Array.isArray(schemas)) return [schemas];
  return schemas.filter(Boolean);
};

export const createPageSeo = ({
  title,
  description,
  path = '/',
  type = 'website',
  image,
  imageWidth,
  imageHeight,
  breadcrumbs = [],
  article,
  appendSiteName = true,
  additionalJsonLd = [],
  descriptionFallbacks = [],
  appendSiteDescription = true,
  faqQuestion = '',
  faqAnswer = ''
} = {}) => {
  const canonical = toAbsoluteUrl(path);
  const sanitizedDescription = composeDescription(description, [
    ...(Array.isArray(descriptionFallbacks) ? descriptionFallbacks : [descriptionFallbacks]),
    ...(appendSiteDescription ? [SITE.tagline, SITE.description] : [])
  ]);
  const resolvedTitle = (() => {
    const baseTitle = title ? sanitizeText(title) : `${SITE.name}｜${SITE.tagline}`;
    if (!appendSiteName) return baseTitle;
    return `${baseTitle}｜${SITE.name}`;
  })();

  const sourceImage = image ? toAbsoluteUrl(image) : SITE.defaultOgImage;
  // 記事ページのシェア用画像（og:image・twitter:image・NewsArticle.image）は JPEG にする。
  const ogImage = toProxiedSanityImageUrl(
    buildOgImageUrl(sourceImage, { format: article ? 'jpg' : 'webp' })
  );
  const usesSanityImage = isSanityImageUrl(sourceImage);
  const dimensions = usesSanityImage
    ? new URL(sourceImage).pathname.match(/-(\d+)x(\d+)\.[^/]+$/)
    : null;
  // fit=max は小さい画像を拡大しない。規定サイズにならない画像には固定値を付けない。
  const isStandardSanityImage = usesSanityImage && (!dimensions || (
    Number(dimensions[1]) >= OG_IMAGE_WIDTH &&
    Number(dimensions[1]) * OG_IMAGE_HEIGHT === Number(dimensions[2]) * OG_IMAGE_WIDTH
  ));
  const normalizedImageWidth = usesSanityImage
    ? (isStandardSanityImage ? OG_IMAGE_WIDTH : undefined)
    : typeof imageWidth === 'number' ? Math.max(Math.floor(imageWidth), 0) : undefined;
  const normalizedImageHeight = usesSanityImage
    ? (isStandardSanityImage ? OG_IMAGE_HEIGHT : undefined)
    : typeof imageHeight === 'number' ? Math.max(Math.floor(imageHeight), 0) : undefined;

  const articleTitle = sanitizeText(article?.title ?? title ?? SITE.name);
  const articlePublished = article ? toIsoString(article.datePublished) : undefined;
  const articleModified = article ? toIsoString(article.dateModified) ?? articlePublished : undefined;
  const articleAuthor = article?.authorName ? sanitizeText(article.authorName) : SITE.organization.name;
  const articleAuthorUrl = article?.authorUrl ? toAbsoluteUrl(article.authorUrl) : undefined;
  const articleSection = article?.category ? sanitizeText(article.category) : undefined;
  const articleRelatedLinks = Array.isArray(article?.relatedLinks)
    ? article.relatedLinks.map((u) => toAbsoluteUrl(u)).filter(Boolean)
    : [];

  const faqQuestionText = typeof faqQuestion === 'string' ? faqQuestion.trim() : '';
  const faqAnswerText = typeof faqAnswer === 'string' ? faqAnswer.trim() : '';

  // WebSite / Organization は SEO.svelte が @graph に出力するため、
  // ここでは重複させない（同一 @id の二重ノードと定義不一致を防止）。
  const jsonld = [
    buildBreadcrumbSchema(breadcrumbs),
    ...(article
      ? [
          buildArticleSchema({
            canonical,
            title: articleTitle,
            description: sanitizedDescription,
            image: ogImage,
            imageWidth: normalizedImageWidth,
            imageHeight: normalizedImageHeight,
            datePublished: articlePublished,
            dateModified: articleModified,
            authorName: articleAuthor,
            authorUrl: articleAuthorUrl,
            category: articleSection,
            relatedLinks: articleRelatedLinks
          }),
          ...(faqQuestionText && faqAnswerText
            ? [buildFaqSchema(faqQuestionText, faqAnswerText)]
            : [])
        ]
      : []),
    ...normalizeJsonLd(additionalJsonLd)
  ];

  return {
    title: resolvedTitle,
    description: sanitizedDescription,
    canonical,
    type,
    image: ogImage,
    imageWidth: normalizedImageWidth,
    imageHeight: normalizedImageHeight,
    jsonld,
    article: article
      ? {
          title: articleTitle,
          publishedTime: articlePublished,
          modifiedTime: articleModified,
          author: articleAuthor,
          section: articleSection
        }
      : null
  };
};

export const createMatchstickCategoryDescription = (totalCount) =>
  `公開中のマッチ棒クイズ${totalCount}問の一覧です。マッチ棒を1本動かして、正しい式に直すパズルに挑戦できます。`;

export const createCategoryDescription = (title, fallback) => {
  const customDescription = sanitizeText(fallback ?? '');
  if (customDescription) return customDescription;
  const sanitized = sanitizeText(title ?? '');
  if (!sanitized) return SITE.description;
  return `${sanitized}の脳トレクイズ一覧ページです。最新の問題で楽しく頭の体操をしましょう。`;
};

export const portableTextToPlain = (value) => {
  if (!value) return '';
  if (typeof value === 'string') return value;
  if (Array.isArray(value)) {
    return value
      .map((block) => portableTextToPlain(block))
      .filter(Boolean)
      .join('\n');
  }
  if (value?._type === 'block' && Array.isArray(value.children)) {
    return value.children
      .map((child) => (child?._type === 'span' ? child.text : ''))
      .filter(Boolean)
      .join('');
  }
  return '';
};

const sanitizeUrl = (value) => {
  if (typeof value !== 'string') return '';
  const trimmed = value.trim();
  if (!trimmed) return '';
  return trimmed;
};

export const resolveQuizOgImage = (quiz, fallback = '/logo.svg') => {
  const candidates = [
    quiz?.problemImage?.asset?.url ?? quiz?.problemImage?.url,
    quiz?.mainImage?.asset?.url ?? quiz?.mainImage?.url,
    quiz?.answerImage?.asset?.url ?? quiz?.answerImage?.url,
    quiz?.thumbnailUrl,
    fallback,
    SITE.defaultOgImage
  ];

  for (const candidate of candidates) {
    const url = sanitizeUrl(candidate);
    if (url) return url;
  }

  return '/logo.svg';
};

export const resolveOgImageFromQuizzes = (quizzes, fallback = '/logo.svg') => {
  if (!Array.isArray(quizzes)) {
    return resolveQuizOgImage(null, fallback);
  }

  for (const quiz of quizzes) {
    const url = resolveQuizOgImage(quiz, '');
    const sanitized = sanitizeUrl(url);
    if (sanitized) {
      return sanitized;
    }
  }

  return resolveQuizOgImage(null, fallback);
};
