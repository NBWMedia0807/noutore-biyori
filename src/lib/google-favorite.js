// Googleの「お気に入り」に脳トレ日和を追加してもらう案内（NOBU 12/25）。
// リンク先は Google 公式の案内どおりの書き方で、開くと脳トレ日和が検索された状態になる。
// https://developers.google.com/search/docs/appearance/favorites
// Google の publisher.js は読み込まない（表示の速さと広告に影響を出さないため）。

export const GOOGLE_FAVORITE_URL =
  'https://www.google.com/preferences/favorites?q=noutorebiyori.com';

/** 値は 'opened'（ボタンを押した）か 'dismissed'（今後表示しない）。どちらかがあれば次のページから出さない。 */
export const GOOGLE_FAVORITE_KEY = 'noutore:google-favorite';

/** <html> にこのクラスがある間は案内を出さない。 */
export const GOOGLE_FAVORITE_HIDDEN_CLASS = 'google-favorite-hidden';

/** 本文が描かれる前に <head> で動かす。押した人・断った人に一瞬出てから消える、を防ぐ。 */
export const GOOGLE_FAVORITE_HEAD_SCRIPT = `try{if(localStorage.getItem('${GOOGLE_FAVORITE_KEY}'))document.documentElement.classList.add('${GOOGLE_FAVORITE_HIDDEN_CLASS}')}catch(e){}`;

/** @param {{ getItem: (key: string) => string | null } | undefined} storage */
export const isGoogleFavoriteHidden = (storage) => {
  try {
    return Boolean(storage?.getItem(GOOGLE_FAVORITE_KEY));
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
