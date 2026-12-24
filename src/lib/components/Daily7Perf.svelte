<script>
  // 試験 Worker 専用の計測パネル（?perf=1 のときだけ出す。本番には入れない）。
  // 「正解を見る」を押してから正解画像が表示されるまでの時間・画像の大きさ・いつ読み込みが始まったかを表示する。
  import { onMount } from 'svelte';
  let lines = [];
  const push = (s) => (lines = [...lines, s]);
  onMount(() => {
    const pressAt = new Map();
    const onClick = (e) => {
      const b = e.target.closest?.('.d7-reveal');
      if (!b) return;
      const sec = b.closest('.d7-q');
      const no = sec?.querySelector('.d7-qno')?.textContent?.match(/第(\d)問/)?.[1];
      if (b.getAttribute('aria-expanded') === 'false') pressAt.set(no, performance.now());
      requestAnimationFrame(() => setTimeout(() => {
        const img = sec?.querySelector('.d7-answer img');
        if (img && img.complete && img.naturalWidth) report(no, img, true);
      }, 0));
    };
    const report = async (no, img, already) => {
      const t0 = pressAt.get(no);
      if (t0 == null) return;
      pressAt.delete(no);
      const shown = performance.now() - t0;
      const ent = performance.getEntriesByName(img.currentSrc)[0];
      let kb = '?';
      try { const r = await fetch(img.currentSrc, { cache: 'force-cache' }); kb = Math.round((await r.blob()).size / 1024) + 'KB ' + (r.headers.get('content-type') || ''); } catch (_) {}
      const started = ent ? Math.round(ent.startTime - t0) : null;
      push(`第${no}問: 押してから表示 ${Math.round(shown)}ms${already ? '（押した時点で読み込み済み）' : ''} / ${img.naturalWidth}x${img.naturalHeight} / ${kb} / 読み込み開始 ${started == null ? '?' : (started < 0 ? `押す${-started}ms前` : `押して${started}ms後`)}${ent ? ` / 取得${Math.round(ent.duration)}ms` : ''}`);
    };
    const onLoad = (e) => {
      const img = e.target;
      if (img?.tagName !== 'IMG' || !img.closest?.('.d7-answer')) return;
      const no = img.alt.match(/第(\d)問/)?.[1];
      report(no, img, false);
    };
    document.addEventListener('click', onClick, true);
    document.addEventListener('load', onLoad, true);
    const nav = performance.getEntriesByType('navigation')[0];
    setTimeout(() => {
      const imgs = performance.getEntriesByType('resource').filter((r) => r.initiatorType === 'img' || /cdn\.sanity|\/img\/images/.test(r.name));
      push(`ページ表示完了(load) ${nav ? Math.round(nav.loadEventEnd) : '?'}ms / 画像の取得 ${imgs.length}件: ${imgs.map((r) => `${r.name.includes('/img/images') ? 'proxy' : 'sanity'} ${Math.round(r.startTime)}→${Math.round(r.responseEnd)}`).join(', ')}`);
    }, 8000);
    return () => { document.removeEventListener('click', onClick, true); document.removeEventListener('load', onLoad, true); };
  });
</script>

<div class="perf" aria-live="polite">
  <strong>計測</strong>
  {#each lines as l}<div>{l}</div>{/each}
</div>

<style>
  .perf { font: 12px/1.5 monospace; background: #f4f6f8; border: 1px solid #ccd; padding: 8px; white-space: normal; word-break: break-all; }
</style>
