// インフィード（記事一覧に差し込む）広告スロットID
//
// TOP・各カテゴリページの「記事4枚ごと」に表示する広告枠です。
// 配列の並び順が表示位置に対応します。
//   [0] = 記事4枚目の後ろ
//   [1] = 記事8枚目の後ろ
//   [2] = 記事12枚目の後ろ
//   [3] = 記事16枚目の後ろ
// 同じ位置の枠は TOP / 各カテゴリページで共通利用されます。
//

export const FEED_AD_SLOTS = [
  '6246079803', // noutorebiyori_list_infeed_01（記事4枚目の後ろ）
  '5287345645', // noutorebiyori_list_infeed_02（記事8枚目の後ろ）
  '1738982872', // noutorebiyori_list_infeed_03（記事12枚目の後ろ）
  '2661182301', // noutorebiyori_list_infeed_04（記事16枚目の後ろ）
];

// 新スロット発行済み（2026-11-24）: noutore-side-rail-160x600（固定 160×600）。一覧上 5756190566 とは分ける。
export const SIDE_RAIL_SLOT = '2110613730';
