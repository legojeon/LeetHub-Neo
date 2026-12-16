import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import {
  authKey,
  finishAuthorization,
  handleAuthNavigation,
  startAuthorization,
} from '../src/js/oauth2.js';

const tabId = 41;
const callback = 'https://github.com/legojeon/LeetHub-Neo';
const extension = 'chrome-extension://test/';
const en = JSON.parse(readFileSync(new URL('../_locales/en/messages.json', import.meta.url)));
const ko = JSON.parse(readFileSync(new URL('../_locales/ko/messages.json', import.meta.url)));

async function fixture(t) {
  const session = {};
  const local = {};
  const updates = [];
  const writes = [];
  const current = {};
  globalThis.chrome = {
    storage: {
      session: {
        async set(values) {
          Object.assign(session, values);
        },
        async get(key) {
          return { [key]: session[key] };
        },
        async remove(key) {
          delete session[key];
        },
      },
      local: {
        async set(values) {
          writes.push(values);
          Object.assign(local, values);
        },
      },
    },
    tabs: {
      async get(id) {
        assert.equal(id, tabId);
        return current;
      },
      async update(id, props) {
        updates.push([id, props.url]);
      },
    },
    runtime: { getURL: path => extension + path },
  };
  t.after(() => {
    delete globalThis.chrome;
  });
  const fetch = t.mock.method(globalThis, 'fetch', async () => {
    throw new Error('unexpected network request');
  });
  const auth = new URL(await startAuthorization(tabId));
  const state = auth.searchParams.get('state');
  async function visit(url = `${callback}?state=${state}&code=sample`, id = tabId) {
    current.url = url;
    await handleAuthNavigation(id, url);
  }
  return { session, local, writes, updates, current, fetch, auth, state, visit };
}

test('OAuth uses the same callback and PKCE verifier, consumes the grant once and saves only verified credentials', async t => {
  const { auth, state, visit, session, fetch, writes, updates } = await fixture(t);
  assert.equal(auth.origin + auth.pathname, 'https://github.com/login/oauth/authorize');
  assert.equal(auth.searchParams.get('redirect_uri'), callback);
  assert.equal(auth.searchParams.get('scope'), 'repo');
  assert.equal(auth.searchParams.get('code_challenge_method'), 'S256');
  assert.ok(state);
  await visit(`${callback}?other=1&state=${state}&code=sample%2Bvalue`);
  assert.deepEqual(updates, [[tabId, extension + 'src/html/authorize.html#callback']]);

  fetch.mock.mockImplementation(async (url, options) => {
    assert.deepEqual(writes, []);
    if (url === 'https://github.com/login/oauth/access_token') {
      const body = options.body;
      assert.equal(options.method, 'POST');
      assert.equal(body.get('code'), 'sample+value');
      assert.equal(body.get('redirect_uri'), callback);
      assert.equal(body.get('client_id'), auth.searchParams.get('client_id'));
      const challenge = createHash('sha256').update(body.get('code_verifier')).digest('base64url');
      assert.equal(challenge, auth.searchParams.get('code_challenge'));
      return Response.json({ access_token: 'test-token' });
    }
    assert.equal(url, 'https://api.github.com/user');
    assert.equal(options.headers.Authorization, 'Bearer test-token');
    return Response.json({ login: 'octocat' });
  });
  assert.equal(await finishAuthorization(tabId, 'test'), null);
  assert.deepEqual(writes, [{ leethub_token: 'test-token', leethub_username: 'octocat' }]);
  assert.deepEqual(session, {});
  assert.equal(await finishAuthorization(tabId, 'test'), 'authCallbackInvalid');
  assert.equal(fetch.mock.callCount(), 2);
});

test('unrelated tabs, URLs, intermediate sign-in steps and a tab navigated away are untouched', async t => {
  const { visit, state, session, current, updates } = await fixture(t);
  await visit('https://github.com/feed', 99);
  await visit(`${callback}?code=sample&state=${state}`, 99);
  await visit('https://github.com/login/oauth/authorize?client_id=sample');
  await visit('https://github.com/login');
  await visit('https://github.com/other/repo?code=other');
  await visit('https://github.com.example.com/legojeon/LeetHub-Neo');
  await handleAuthNavigation(tabId, undefined);
  current.pendingUrl = 'https://example.org/';
  await visit();
  assert.equal(session[authKey(tabId)].state, state);
  assert.deepEqual(updates, []);
});

for (const [name, path, expected] of [
  ['feed without code', 'https://github.com/feed', 'authCallbackInvalid'],
  ['dashboard without code', 'https://github.com/', 'authCallbackInvalid'],
  ['redirect mismatch', 'https://github.com/?error=redirect_uri_mismatch', 'authRedirectMismatch'],
  ['missing code', callback + '?state=STATE', 'authCallbackInvalid'],
  ['missing state', callback + '?code=demo', 'authCallbackInvalid'],
  ['wrong state', callback + '?code=demo&state=bad', 'authCallbackInvalid'],
  ['duplicate code', callback + '?code=one&code=two&state=STATE', 'authCallbackInvalid'],
  ['denied consent', callback + '?state=STATE&error=access_denied', 'authDenied'],
  ['expired session', callback + '?state=STATE&code=sample', 'authExpired'],
]) {
  test(`${name} shows a localized retry without requesting or storing credentials`, async t => {
    const { visit, session, state, updates, fetch, writes } = await fixture(t);
    if (name === 'expired session') session[authKey(tabId)].expiresAt = Date.now() - 1;
    await visit(path.replace('STATE', state));
    assert.deepEqual(updates, [[tabId, extension + 'src/html/authorize.html#callback']]);
    assert.equal(await finishAuthorization(tabId, 'test'), expected);
    assert.ok(en[expected]?.message && ko[expected]?.message);
    assert.deepEqual(session, {});
    assert.equal(fetch.mock.callCount(), 0);
    assert.deepEqual(writes, []);
    const retry = new URL(await startAuthorization(tabId));
    assert.notEqual(retry.searchParams.get('state'), state);
  });
}

for (const [name, responses, error] of [
  ['token redirect mismatch', [{ error: 'redirect_uri_mismatch' }], 'authRedirectMismatch'],
  ['expired code', [{ error: 'bad_verification_code' }], 'authExpired'],
  ['OAuth error in HTTP 200', [{ error: 'incorrect_client_credentials' }], 'authTokenFailed'],
  ['missing token', [{}], 'authTokenFailed'],
  ['HTTP failure', [503], 'authTokenFailed'],
  ['profile rejected', [{ access_token: 'fake' }, 403], 'authProfileFailed'],
  ['missing login', [{ access_token: 'fake' }, {}], 'authProfileFailed'],
]) {
  test(name + ' does not overwrite existing credentials', async t => {
    const { visit, fetch, writes } = await fixture(t);
    await visit();
    let count = 0;
    fetch.mock.mockImplementation(async () => {
      const data = responses[count++];
      return typeof data === 'number' ? new Response(null, { status: data }) : Response.json(data);
    });
    assert.equal(await finishAuthorization(tabId, 'test'), error);
    assert.ok(en[error]?.message && ko[error]?.message);
    assert.deepEqual(writes, []);
    assert.equal(count, responses.length);
  });
}

test('an interrupted token request can be retried with a fresh session', async t => {
  const { state, session, fetch, visit, writes } = await fixture(t);
  await visit();
  fetch.mock.mockImplementation(async () => {
    throw new TypeError('Network unavailable');
  });
  await assert.rejects(finishAuthorization(tabId, 'test'), /Network unavailable/);
  assert.deepEqual(writes, []);
  assert.deepEqual(session, {});
  await startAuthorization(tabId);
  assert.notEqual(session[authKey(tabId)].state, state);
});
