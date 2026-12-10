// 公開済みでも、サイトのメニュー（ハンバーガー）には出さないカテゴリ。
// グローバルナビは別の固定リストなので、ここには含めない。
// カテゴリページ・記事・一覧・サイトマップ・フィードは対象外（そのまま出す）。
export const HIDDEN_MENU_CATEGORY_SLUGS = new Set(['geometry-quiz']);

export const withoutHiddenMenuCategories = (categories) =>
  (Array.isArray(categories) ? categories : []).filter(
    (category) => !HIDDEN_MENU_CATEGORY_SLUGS.has(category?.slug)
  );
