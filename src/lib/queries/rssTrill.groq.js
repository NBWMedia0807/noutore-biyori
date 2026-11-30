// src/lib/queries/rssTrill.groq.js
// rssMerkystyle.groq.js と同じ構造で記述（動作確認済み構文を踏襲）

import {
  EXCLUDE_NULL_TEXT_FILTER,
  QUIZ_NOT_RETRACTED_CONDITION,
} from '$lib/queries/quizVisibility.js';
import { TRILL_FEED_DELAY_SECONDS, TRILL_FEED_LIMIT } from '$lib/rss/trillFeed.js';

const PUBLISHED_DATETIME_FIELD = 'coalesce(publishedAt, _createdAt)';

const PUBLISHED_FILTER = `
  defined(slug.current) &&
  !(_id in path("drafts.**")) &&
  ${PUBLISHED_DATETIME_FIELD} <= now() &&
  ${QUIZ_NOT_RETRACTED_CONDITION} &&
  ${EXCLUDE_NULL_TEXT_FILTER}
`;

// TRILL への配信遅延（理由は $lib/rss/trillFeed.js）。
// item 本体だけに掛ける。関連記事（trill:relatedItem）のリンク先は本サイトなので従来どおり。
// 先にこの条件で絞ってから [0...30] を取る（先に30件取ると直近2日分が抜けて件数が減るため）。
export const TRILL_DELAY_FILTER = `dateTime(${PUBLISHED_DATETIME_FIELD}) <= dateTime(now()) - ${TRILL_FEED_DELAY_SECONDS}`;

export const RSS_TRILL_QUERY = /* groq */ `
*[
  _type == "quiz" &&
  ${PUBLISHED_FILTER} &&
  ${TRILL_DELAY_FILTER}
] | order(${PUBLISHED_DATETIME_FIELD} desc, _updatedAt desc)[0...${TRILL_FEED_LIMIT}]{
  _id,
  _updatedAt,
  publishedAt,
  _createdAt,
  title,
  "slug": slug.current,
  seoDescription,

  problemDescription,
  hints,
  answerExplanation,
  closingMessage,

  "mainImage": select(
    defined(mainImage) => mainImage,
    defined(problemImage) => problemImage,
    defined(questionImage) => questionImage,
    null
  ){
    alt,
    asset->{
      _id,
      url,
      mimeType,
      extension,
      metadata
    }
  },

  "problemImage": problemImage{
    alt,
    asset->{
      _id,
      url,
      mimeType,
      extension,
      metadata
    }
  },

  "answerImage": answerImage{
    alt,
    asset->{
      _id,
      url,
      mimeType,
      extension,
      metadata
    }
  },

  "category": category->{ _id, title, name },

  "related": select(
    defined(category._ref) => *[
      _type == "quiz" &&
      ${PUBLISHED_FILTER} &&
      references(^.category._ref) &&
      slug.current != ^.slug.current
    ]
    | order(${PUBLISHED_DATETIME_FIELD} desc)[0...3]{
      title,
      "slug": slug.current,
      "image": select(
        defined(problemImage) => problemImage,
        defined(mainImage) => mainImage,
        null
      ){
        alt,
        asset->{
          _id,
          url,
          mimeType,
          extension,
          metadata
        }
      }
    },
    []
  )
}
`;
