// Googleの「お気に入り」に脳トレ日和を追加してもらう案内（NOBU 12/25）。
// https://developers.google.com/search/docs/appearance/favorites
// ボタンは Google 公式のもの（publisher.js が描く）を、形も色も変えずに使う。
// Google のロゴや配色を自作のボタンに入れるのは、ブランドの決まりに合わないため。

/** Google 公式のボタンを描くスクリプト。案内が画面に近づいた時だけ読み込む。 */
export const GOOGLE_FAVORITE_SCRIPT = 'https://news.google.com/swg/js/v1/publisher.js';

/** 公式ボタンを出せない時の代わりのリンク。開くと脳トレ日和が検索された状態になる。 */
export const GOOGLE_FAVORITE_URL =
  'https://www.google.com/preferences/favorites?q=noutorebiyori.com';

/**
 * 値は 'opened'（ボタンを押した）か 'dismissed'（今後表示しない）。
 * 案内を出さないのは 'dismissed' のときだけ。
 * 'opened' は「開いたが未登録で戻った」「試験で一度押した」でも残るので、永久非表示にはしない。
 */
export const GOOGLE_FAVORITE_KEY = 'noutore:google-favorite';

/** <html> にこのクラスがある間は案内を出さない。 */
export const GOOGLE_FAVORITE_HIDDEN_CLASS = 'google-favorite-hidden';

/** @param {{ getItem: (key: string) => string | null } | undefined} storage */
export const isGoogleFavoriteHidden = (storage) => {
  try {
    return storage?.getItem(GOOGLE_FAVORITE_KEY) === 'dismissed';
  } catch {
    return false; // 保存が使えない端末では、ふつうに出す
  }
};

/**
 * @param {{ setItem: (key: string, value: string) => void } | undefined} storage
 * @param {'opened' | 'dismissed'} choice
 */
export const rememberGoogleFavorite = (storage, choice) => {
  try {
    storage?.setItem(GOOGLE_FAVORITE_KEY, choice);
  } catch {
    // 保存できなくても、その画面の動きは変えない
  }
};

/**
 * 保存内容に合わせて <html> の非表示クラスを付け外しする。
 * アプリ内ブラウザで localStorage が使えなくても、表示は壊さない。
 *
 * @param {{ classList?: { toggle: (token: string, force?: boolean) => void } } | undefined} root
 * @param {{ getItem: (key: string) => string | null } | undefined} storage
 */
export const syncGoogleFavoriteHiddenClass = (root, storage) => {
  try {
    root?.classList?.toggle(GOOGLE_FAVORITE_HIDDEN_CLASS, isGoogleFavoriteHidden(storage));
  } catch {
    // クラス操作に失敗しても、案内そのものは出す
  }
};
