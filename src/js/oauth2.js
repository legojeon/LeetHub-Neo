// The dashboard can redirect to /feed and drop the authorization query string.
const CALLBACK = new URL('https://github.com/legojeon/LeetHub-Neo');
const CLIENT_ID = 'Ov23liLHsYAlqe7VvDH3';
const SESSION_MS = 15 * 60 * 1000;

export const authKey = tabId => `githubAuth:${tabId}`;

function base64Url(bytes) {
  return btoa(String.fromCharCode(...bytes))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replace(/=+$/, '');
}

export async function startAuthorization(tabId) {
  const state = crypto.randomUUID();
  const verifier = base64Url(crypto.getRandomValues(new Uint8Array(32)));
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  const query = new URLSearchParams({
    client_id: CLIENT_ID,
    redirect_uri: CALLBACK.href,
    scope: 'repo',
    state,
    code_challenge: base64Url(new Uint8Array(digest)),
    code_challenge_method: 'S256',
  });
  await chrome.storage.session.set({
    [authKey(tabId)]: { state, verifier, expiresAt: Date.now() + SESSION_MS },
  });
  return `https://github.com/login/oauth/authorize?${query}`;
}

function readCallback(url, session) {
  const params = url.searchParams;
  if (Date.now() >= session.expiresAt) return { error: 'authExpired' };
  if (params.get('error') === 'redirect_uri_mismatch') return { error: 'authRedirectMismatch' };
  if (url.pathname !== CALLBACK.pathname) return { error: 'authCallbackInvalid' };
  if (params.getAll('state').length !== 1 || params.get('state') !== session.state) {
    return { error: 'authCallbackInvalid' };
  }
  if (params.has('error')) {
    return {
      error: params.get('error') === 'access_denied' ? 'authDenied' : 'authCallbackInvalid',
    };
  }
  const code = params.get('code');
  if (!code || params.getAll('code').length !== 1) return { error: 'authCallbackInvalid' };
  return { code, verifier: session.verifier };
}

// Observe only the tab that started this flow. The worker can restart while GitHub
// waits for sign-in or 2FA, so keep the verifier in extension-only session storage.
export async function handleAuthNavigation(tabId, href) {
  if (!href?.startsWith('https://github.com/')) return;
  const url = new URL(href);
  if (![CALLBACK.pathname, '/', '/feed'].includes(url.pathname)) return;

  const key = authKey(tabId);
  const session = (await chrome.storage.session.get(key))[key];
  if (!session?.state) return;

  const result = readCallback(url, session);
  const tab = await chrome.tabs.get(tabId);
  if (tab.url !== href || (tab.pendingUrl && tab.pendingUrl !== href)) return;
  await chrome.storage.session.set({ [key]: result });
  await chrome.tabs.update(tabId, {
    url: chrome.runtime.getURL('src/html/authorize.html#callback'),
  });
}

export async function finishAuthorization(tabId, clientSecret) {
  const key = authKey(tabId);
  const result = (await chrome.storage.session.get(key))[key];
  await chrome.storage.session.remove(key);
  if (result?.error) return result.error;
  if (!result?.code || !result.verifier) return 'authCallbackInvalid';

  const tokenResponse = await fetch('https://github.com/login/oauth/access_token', {
    method: 'POST',
    headers: { Accept: 'application/json' },
    body: new URLSearchParams({
      client_id: CLIENT_ID,
      client_secret: clientSecret,
      redirect_uri: CALLBACK.href,
      code: result.code,
      code_verifier: result.verifier,
    }),
    credentials: 'omit',
    redirect: 'error',
    signal: AbortSignal.timeout(20000),
  });
  if (!tokenResponse.ok) return 'authTokenFailed';
  const grant = await tokenResponse.json();
  if (grant?.error === 'redirect_uri_mismatch') return 'authRedirectMismatch';
  if (grant?.error === 'bad_verification_code') return 'authExpired';
  const token = grant?.access_token;
  if (grant?.error || typeof token !== 'string' || !token.trim()) return 'authTokenFailed';

  const profileResponse = await fetch('https://api.github.com/user', {
    headers: { Authorization: `Bearer ${token}` },
    credentials: 'omit',
    redirect: 'error',
    signal: AbortSignal.timeout(20000),
  });
  if (!profileResponse.ok) return 'authProfileFailed';
  const profile = await profileResponse.json();
  if (typeof profile?.login !== 'string' || !profile.login.trim()) return 'authProfileFailed';

  await chrome.storage.local.set({ leethub_token: token, leethub_username: profile.login });
  return null;
}
