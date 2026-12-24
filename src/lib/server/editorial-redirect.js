// クエリを保持し、転送先は末尾スラッシュなしの /about に統一する。
// フラグメントはサーバーに届かないため、url.hash は読まない。
/** @param {URL} url */
export const resolveEditorialRedirect = (url) => `/about${url.search}`;
