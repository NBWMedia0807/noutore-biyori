// src/lib/queries/rssMerkystyle.groq.js
//
// メルキー向け RSS のクエリ。
// 2026-11-30: ミス時に約13秒かかっていたため軽くした（選び方・件数・並び順・出す内容は従来どおり）。
//   - 以前は記事100件それぞれで「同じカテゴリの新着3件」をサブクエリで取っていた
//     （公開判定の pt::text 照合を記事ごとに全クイズへ掛けるため重い）。
//     → カテゴリごとに1回だけ取り、JS（attachMerkystyleRelated）で自分を除いて3件にする。
//   - 配信は30件までなので、取得は100件→40件（slug 不正で落ちる分の余裕を残す）。
//   - `...`（文書の全フィールド）をやめ、フィード組み立てで使うフィールドだけ取る。

import {
  EXTERNAL_ALLOWED,
  EXCLUDE_NULL_TEXT_FILTER,
  QUIZ_NOT_RETRACTED_CONDITION,
} from '$lib/queries/quizVisibility.js';

const PUBLISHED_DATETIME_FIELD = 'coalesce(publishedAt, _createdAt)';

// 公開判定（ドラフト除外＆公開日時チェック＆是正対象除外＆生成バグ記事除外）
const PUBLISHED_FILTER = `
  defined(slug.current) &&
  !(_id in path("drafts.**")) &&
  ${PUBLISHED_DATETIME_FIELD} <= now() &&
  ${QUIZ_NOT_RETRACTED_CONDITION} &&
  ${EXCLUDE_NULL_TEXT_FILTER}
`;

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

const MAIN_IMAGE = `"mainImage": select(
    defined(mainImage) => mainImage,
    defined(problemImage) => problemImage,
    defined(questionImage) => questionImage,
    null
  )${IMAGE_FIELDS}`;

export const RSS_MERKYSTYLE_QUERY = /* groq */ `{
  "items": *[
    _type == "quiz" && coalesce(quizType, "") != "daily7" && ${EXTERNAL_ALLOWED} &&
    ${PUBLISHED_FILTER}
  ] | order(${PUBLISHED_DATETIME_FIELD} desc, _updatedAt desc)[0...40]{
    _id,
    _createdAt,
    _updatedAt,
    publishedAt,
    title,
    "slug": slug.current,
    "categoryRef": category._ref,

    body,
    problemDescription,
    hints,
    answerExplanation,
    closingMessage,

    // ==== 画像取得 ====
    ${MAIN_IMAGE},
    "problemImage": problemImage${IMAGE_FIELDS},
    "answerImage": answerImage${IMAGE_FIELDS},
    // problemImage が無い記事の問題画像（従来どおり未展開のまま渡す）
    questionImage,
    thumbnailUrl
  },

  // ==== 関連クイズ（カテゴリごとに1回）====
  // 自分自身を除いても3件残るよう4件取る。並びは従来どおり公開日時の新しい順。
  "relatedByCategory": *[_type == "category"]{
    _id,
    "items": *[
      _type == "quiz" && coalesce(quizType, "") != "daily7" && ${EXTERNAL_ALLOWED} &&
      ${PUBLISHED_FILTER} &&
      references(^._id)
    ] | order(${PUBLISHED_DATETIME_FIELD} desc)[0...4]{
      title,
      "slug": slug.current,
      ${MAIN_IMAGE},
      thumbnailUrl
    }
  }
}
`;
