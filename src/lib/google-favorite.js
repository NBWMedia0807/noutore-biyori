// Googleの「お気に入り」に脳トレ日和を追加してもらう案内（NOBU 12/25）。
// https://developers.google.com/search/docs/appearance/favorites
// ボタンは Google 公式のもの（publisher.js が描く）を、形も色も変えずに使う。
// Google のロゴや配色を自作のボタンに入れるのは、ブランドの決まりに合わないため。

/** Google 公式のボタンを描くスクリプト。案内が画面に近づいた時だけ読み込む。 */
export const GOOGLE_FAVORITE_SCRIPT = 'https://news.google.com/swg/js/v1/publisher.js';

/** 公式ボタンを出せない時の代わりのリンク。開くと脳トレ日和が検索された状態になる。 */
export const GOOGLE_FAVORITE_URL =
  'https://www.google.com/preferences/favorites?q=noutorebiyori.com';

/** Android アプリ内ブラウザで、外部ブラウザへ移ってもらうための案内。 */
export const GOOGLE_FAVORITE_ANDROID_IN_APP_HINT =
  'ログイン画面が出る場合は、右上のメニューから『ブラウザで開く』とそのまま登録できます';

/** iOS アプリ内ブラウザで、Safari へ移ってもらうための案内。 */
export const GOOGLE_FAVORITE_IOS_IN_APP_HINT =
  'ログイン画面が出る場合は、メニューから『Safariで開く』とそのまま登録できます';

/** UA に出るアプリ内ブラウザの目印。通常の Chrome / Safari には出ない。 */
const IN_APP_UA_MARKERS = [
  'smartnews',
  '; wv)',
  'line/',
  'fban',
  'fbav',
  'instagram',
  'gunosy',
  'trill',
];

const readUserAgent = (userAgent) => (typeof userAgent === 'string' ? userAgent : '');

const isAndroidUserAgent = (userAgent) => /android/i.test(readUserAgent(userAgent));

const isIosUserAgent = (userAgent) => /iphone|ipad|ipod/i.test(readUserAgent(userAgent));

const hasInAppUaMarker = (userAgent) => {
  const haystack = readUserAgent(userAgent).toLowerCase();
  return haystack !== '' && IN_APP_UA_MARKERS.some((marker) => haystack.includes(marker));
};

const readUtmSource = (search) => {
  if (typeof search !== 'string' || search === '') return '';
  try {
    const query = search.startsWith('?') ? search.slice(1) : search;
    return (new URLSearchParams(query).get('utm_source') ?? '').toLowerCase();
  } catch {
    return '';
  }
};

/**
 * Android のアプリ内ブラウザか。
 * UA の目印に加え、SmartNews が UA に名前を出さない場合に備えて
 * Android かつ utm_source=smartnews もアプリ内として扱う。
 *
 * @param {string | undefined | null} userAgent
 * @param {string | undefined | null} search location.search など
 */
export const isAndroidInAppBrowser = (userAgent, search = '') => {
  if (!isAndroidUserAgent(userAgent)) return false;
  return hasInAppUaMarker(userAgent) || readUtmSource(search) === 'smartnews';
};

/**
 * iOS のアプリ内ブラウザか。案内文の出し分けに使う。
 *
 * @param {string | undefined | null} userAgent
 */
export const isIosInAppBrowser = (userAgent) =>
  isIosUserAgent(userAgent) && hasInAppUaMarker(userAgent);

/**
 * アプリ内ブラウザのときだけ、枠内に出す1行案内。通常の Chrome / Safari では空文字。
 * 登録画面の開き方は変えず、https と publisher.js のままにする。
 *
 * @param {{ userAgent?: string | null, search?: string | null }} [context]
 */
export const resolveGoogleFavoriteHint = (context = {}) => {
  const userAgent = context.userAgent ?? '';
  const search = context.search ?? '';

  if (isAndroidInAppBrowser(userAgent, search)) return GOOGLE_FAVORITE_ANDROID_IN_APP_HINT;
  if (isIosInAppBrowser(userAgent)) return GOOGLE_FAVORITE_IOS_IN_APP_HINT;
  return '';
};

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
