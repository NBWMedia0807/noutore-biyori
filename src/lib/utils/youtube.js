const valid = (value) => /^[A-Za-z0-9_-]{11}$/.test(value ?? '') ? value : null;

// Studio と表示で同じ判定を使い、入力された URL 自体は iframe に渡さない。
export function youtubeId(value) {
  if (typeof value !== 'string') return null;
  const input = value.trim();
  if (valid(input)) return input;
  if (!/^https:\/\//i.test(input) || /[\s\\]/.test(input)) return null;
  try {
    const url = new URL(input);
    if (url.username || url.password || url.port) return null;
    if (url.hostname === 'youtu.be') return valid(url.pathname.slice(1));
    if (!['youtube.com', 'www.youtube.com', 'm.youtube.com'].includes(url.hostname)) return null;
    if (url.pathname === '/watch' && url.searchParams.getAll('v').length === 1)
      return valid(url.searchParams.get('v'));
    return valid(/^\/(?:embed|shorts|live)\/([^/]+)$/.exec(url.pathname)?.[1]);
  } catch {
    return null;
  }
}
