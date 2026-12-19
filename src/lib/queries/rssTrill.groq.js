// src/lib/queries/rssTrill.groq.js
// rssMerkystyle.groq.js と同じ構造で記述（動作確認済み構文を踏襲）

import {
  EXCLUDE_NULL_TEXT_FILTER,
  QUIZ_NOT_RETRACTED_CONDITION,
} from '$lib/queries/quizVisibility.js';
import {
  TRILL_FEED_CANDIDATE_LIMIT,
  TRILL_FEED_DELAY_SECONDS
} from '$lib/rss/trillFeed.js';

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
//
// 日付だけの publishedAt（"2026-12-17" など）への対応:
//   GROQ の dateTime() は日付だけの文字列を日時に変換できず null を返す。そのため
//   dateTime(publishedAt) <= ... が成り立たず、日付だけで登録された記事（アナグラム・数式パズル・
//   四字熟語穴埋め・数字パズルなど）が 2026-12 以降すべて TRILL から落ちていた。
//   日付だけのときは "T00:00:00Z" を足してから dateTime() に渡す（JavaScript の new Date() と同じ解釈）。
//   48時間遅らせる運用自体は変えない。
export const TRILL_PUBLISHED_AS_DATETIME = `select(
    length(${PUBLISHED_DATETIME_FIELD}) == 10 => dateTime(${PUBLISHED_DATETIME_FIELD} + "T00:00:00Z"),
    dateTime(${PUBLISHED_DATETIME_FIELD})
  )`;
export const TRILL_DELAY_FILTER = `${TRILL_PUBLISHED_AS_DATETIME} <= dateTime(now()) - ${TRILL_FEED_DELAY_SECONDS}`;

export const RSS_TRILL_QUERY = /* groq */ `
*[
  _type == "quiz" &&
  ${PUBLISHED_FILTER} &&
  ${TRILL_DELAY_FILTER}
] | order(${PUBLISHED_DATETIME_FIELD} desc, _updatedAt desc)[0...${TRILL_FEED_CANDIDATE_LIMIT}]{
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

  "category": category->{ _id, title, name, "slug": slug.current },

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
