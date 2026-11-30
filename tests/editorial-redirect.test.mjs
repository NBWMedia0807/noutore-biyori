import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isRedirect } from '@sveltejs/kit';

import { load as editorialPolicyLoad } from '../src/routes/editorial-policy/+page.server.js';
import { load as henshuHoshinLoad } from '../src/routes/henshu-hoshin/+page.server.js';
import { resolveEditorialRedirect } from '../src/lib/server/editorial-redirect.js';

// SvelteKit のサーバー load と同じく、hash を読むと例外になる URL を作る
const serverUrl = (href) =>
  new Proxy(new URL(href), {
    get(target, prop) {
      if (prop === 'hash') {
        throw new Error(
          'Cannot access event.url.hash. Consider using `page.url.hash` inside a component instead'
        );
      }
      const value = Reflect.get(target, prop, target);
      return typeof value === 'function' ? value.bind(target) : value;
    },
  });

for (const [path, load] of [
  ['/editorial-policy', editorialPolicyLoad],
  ['/henshu-hoshin', henshuHoshinLoad],
]) {
  test(`${path} は /about へ 308（hash を読まない）`, () => {
    assert.throws(
      () => load({ url: serverUrl(`https://noutorebiyori.com${path}`) }),
      (error) => isRedirect(error) && error.status === 308 && error.location === '/about'
    );
  });

  test(`${path} のクエリは保持する`, () => {
    const query = '?utm_source=x&a=1';
    assert.throws(
      () => load({ url: serverUrl(`https://noutorebiyori.com${path}${query}`) }),
      (error) => isRedirect(error) && error.status === 308 && error.location === `/about${query}`
    );
  });

  test(`${path}/ でも転送先は末尾スラッシュなし`, () => {
    assert.equal(resolveEditorialRedirect(serverUrl(`https://noutorebiyori.com${path}/`)), '/about');
    assert.equal(
      resolveEditorialRedirect(serverUrl(`https://noutorebiyori.com${path}/?q=1`)),
      '/about?q=1'
    );
  });
}
