// src/lib/queries/rssTrill.groq.js
//
// TRILL 向けフィード（/feed/trill）のクエリ。
// 2026-12-22: キャッシュミス時に約43秒かかっていたため分割・軽量化した。
//   - 以前は候補最大400件それぞれで全文・画像3枚・同カテゴリ関連3件を取っていた。
//     関連のサブクエリが候補ごとに公開判定（pt::text）を全クイズへ掛けるため重い。
//   - 枠の選定に必要な軽い候補だけ先に取り、選ばれた最大30件だけ本文を取る。
//   - 関連記事はカテゴリごとに1回だけ取り、JS（attachTrillRelated）で自分を除いて3件にする。
// 48時間遅延・カテゴリ枠・出す XML の中身は従来どおり。

import {
  EXTERNAL_ALLOWED,
  EXCLUDE_NULL_TEXT_FILTER,
  QUIZ_NOT_RETRACTED_CONDITION,
} from '$lib/queries/quizVisibility.js';
import {
  TRILL_CATEGORY_SLOTS,
  TRILL_FEED_CANDIDATE_LIMIT,
  TRILL_FEED_DELAY_SECONDS,
  TRILL_RELATED_FETCH,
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
// 先にこの条件で絞ってから候補を取る（先に件数を切ると直近2日分が抜けて件数が減るため）。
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

const IMAGE_FIELDS = `{
    alt,
    asset->{
      _id,
      url,
      mimeType,
      extension,
      metadata
    }
  }`;

const TRILL_CATEGORY_SLUGS = TRILL_CATEGORY_SLOTS.map((c) => `"${c.slug}"`).join(', ');

// 枠の選定に使う候補。本文・画像・関連は含めない（選ばれた記事だけ後段で取る）。
export const RSS_TRILL_CANDIDATES_QUERY = /* groq */ `{
  "candidates": *[
    _type == "quiz" && coalesce(quizType, "") != "daily7" && ${EXTERNAL_ALLOWED} &&
    ${PUBLISHED_FILTER} &&
    ${TRILL_DELAY_FILTER}
  ] | order(${PUBLISHED_DATETIME_FIELD} desc, _updatedAt desc)[0...${TRILL_FEED_CANDIDATE_LIMIT}]{
    _id,
    _updatedAt,
    publishedAt,
    _createdAt,
    title,
    "slug": slug.current,
    "category": category->{ _id, title, name, "slug": slug.current }
  },

  // 関連記事は対象カテゴリごとに1回だけ取る。自分を除いても3件残るよう ${TRILL_RELATED_FETCH} 件。
  // 遅延は掛けない（従来どおり。リンク先は本サイト）。
  "relatedByCategory": *[_type == "category" && slug.current in [${TRILL_CATEGORY_SLUGS}]]{
    _id,
    "slug": slug.current,
    "items": *[
      _type == "quiz" && coalesce(quizType, "") != "daily7" && ${EXTERNAL_ALLOWED} &&
      ${PUBLISHED_FILTER} &&
      references(^._id)
    ] | order(${PUBLISHED_DATETIME_FIELD} desc)[0...${TRILL_RELATED_FETCH}]{
      title,
      "slug": slug.current
    }
  }
}
`;

// 選ばれた記事の本文。$ids は最大30件。
export const RSS_TRILL_ITEMS_QUERY = /* groq */ `
*[
  _type == "quiz" && coalesce(quizType, "") != "daily7" && ${EXTERNAL_ALLOWED} &&
  _id in $ids &&
  ${PUBLISHED_FILTER}
]{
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
  answerUniquenessVerified,
  closingMessage,

  "mainImage": select(
    defined(mainImage) => mainImage,
    defined(problemImage) => problemImage,
    defined(questionImage) => questionImage,
    null
  )${IMAGE_FIELDS},

  "problemImage": problemImage${IMAGE_FIELDS},

  "answerImage": answerImage${IMAGE_FIELDS},

  "category": category->{ _id, title, name, "slug": slug.current }
}
`;

// 互換用。新規コードは CANDIDATES / ITEMS を使う。
export const RSS_TRILL_QUERY = RSS_TRILL_CANDIDATES_QUERY;
