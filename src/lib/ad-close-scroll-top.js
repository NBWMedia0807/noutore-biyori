// 全画面広告（vignette など）を閉じたあと、移った先のページを一番上から見せるための判定。
//
// 判定の材料は2つ:
// - 背面スクロールのロック（rewarded-scroll-lock）が掛かっているか
// - URL に #google_vignette が付いているか
// #google_vignette は閉じたあとも URL に残ることがあるため、ロックが一度掛かった
// 回では「ロックが外れた＝閉じた」とみなし、ハッシュの消滅を待たない。
//
// 広告の表示中や閉じた直後にページが変わったときは、遷移の種類（popstate を含む）に
// かかわらずページの一番上を出す。広告が履歴を操作して閉じると、ルーターが
// 「戻る」と同じ扱いで前のページのスクロール位置を新しいページに当ててしまうため。

/** 閉じてからこの時間内のページ移動は「広告を挟んだ移動」とみなす */
export const AD_RECENT_MS = 3000;

/**
 * @param {{
 *   now: () => number,
 *   isLocked: () => boolean,
 *   hasVignetteHash: () => boolean,
 *   isNavigationRelated: () => boolean,
 *   onClosedAfterNavigation: () => void,
 *   followedOnStart?: boolean,
 *   recentMs?: number
 * }} deps
 */
export function createAdCloseTracker({
  now,
  isLocked,
  hasVignetteHash,
  isNavigationRelated,
  onClosedAfterNavigation,
  // 読み込んだ時点で広告が出ていた（＝ページ移動を挟んで出た）とみなすか
  followedOnStart = false,
  recentMs = AD_RECENT_MS
}) {
  let open = false;
  let followedNavigation = false;
  // この回の広告でロックが掛かったか（掛かった回はロック解除で「閉じた」とみなす）
  let lockSeen = false;
  let lastSeenAt = -Infinity;
  let firstCheck = true;

  function check() {
    const locked = isLocked();
    const hash = hasVignetteHash();
    if (locked) lockSeen = true;
    const showing = locked || (hash && !lockSeen);

    const startedWithAd = firstCheck && followedOnStart;
    firstCheck = false;

    if (showing) {
      if (!open) followedNavigation = startedWithAd || isNavigationRelated();
      open = true;
      lastSeenAt = now();
    } else if (open) {
      open = false;
      lastSeenAt = now();
      // 遷移を挟まずに出た広告（記事末尾までのスクロール・30秒無操作など）は、
      // 閉じたあとも読んでいた位置のままにする。
      if (followedNavigation) onClosedAfterNavigation();
      followedNavigation = false;
    }

    // ハッシュも消え、ロックも外れたら、この回の広告は終わり
    if (!locked && !hash) lockSeen = false;
  }

  return {
    check,
    /** 広告の表示中、または閉じた直後か */
    isShowingOrRecent() {
      check();
      return open || now() - lastSeenAt < recentMs;
    }
  };
}
