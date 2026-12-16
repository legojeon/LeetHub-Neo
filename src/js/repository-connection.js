// Only extension pages and the service worker can change the connection.
// Keep network requests outside the state lock so a slow response cannot undo a newer choice.
const connectionKeys = [
  'leethub_token',
  'leethub_hook',
  'leethub_base_path',
  'mode_type',
  'repositoryId',
  'repositoryIssue',
  'repositoryRevision',
];

export const readConnection = () => chrome.storage.local.get(connectionKeys);

export function sameConnection(a, b) {
  return (
    a.repositoryRevision === b.repositoryRevision &&
    a.leethub_hook === b.leethub_hook &&
    a.leethub_token === b.leethub_token &&
    a.leethub_base_path === b.leethub_base_path
  );
}

function withConnectionLock(task) {
  return navigator.locks.request('leethub-connection', task);
}

export async function saveIfCurrent(expected, changes) {
  return withConnectionLock(async () => {
    const current = await readConnection();
    if (!sameConnection(current, expected)) return false;
    if (Object.keys(changes).length) await chrome.storage.local.set(changes);
    return true;
  });
}

export function responseIssue(response, data) {
  if (response.status === 401) return 'repositoryAuthRequired';
  if (response.status === 404) return 'repositoryUnavailable';
  if (
    response.status === 429 ||
    (response.status === 403 &&
      (response.headers.get('x-ratelimit-remaining') === '0' ||
        response.headers.has('retry-after') ||
        /rate limit/i.test(data?.message ?? '')))
  )
    return 'repositoryRateLimited';
  if (response.status === 403) return 'repositoryForbidden';

  return 'repositoryCheckFailed';
}

export async function githubRequest(token, path, body) {
  if (!token) return { issue: 'repositoryAuthRequired' };
  try {
    const response = await fetch('https://api.github.com/' + path, {
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/vnd.github+json',
        ...(body && { 'Content-Type': 'application/json' }),
      },
      method: body ? 'POST' : 'GET',
      body: body ? JSON.stringify(body) : undefined,
      cache: 'no-store',
      signal: AbortSignal.timeout(20000),
    });
    if (body && response.status === 422) return { issue: 'repositoryNameRejected' };
    const data = await response.json().catch(() => null);
    if (response.status !== (body ? 201 : 200) || !data) {
      return { issue: responseIssue(response, data) };
    }
    return { data, more: response.headers.get('link')?.includes('rel="next"') };
  } catch {
    return { issue: 'repositoryCheckFailed' };
  }
}

export function validateRepository(repo, expectedId) {
  if (
    !Number.isSafeInteger(repo?.id) ||
    repo.id <= 0 ||
    !/^[\w.-]+\/[\w.-]+$/.test(repo.full_name)
  ) {
    return 'repositoryCheckFailed';
  }
  if (expectedId && repo.id !== expectedId) return 'repositoryReplaced';
  if (repo.archived || repo.disabled || repo.permissions?.push === false)
    return 'repositoryForbidden';
  return null;
}

export async function checkConnection(expected) {
  const { leethub_token: token, leethub_hook: hook, repositoryId } = expected;
  if (!token) return { issue: 'repositoryAuthRequired' };
  if (!hook || expected.mode_type !== 'commit') return { issue: 'setupRepositoryPrompt' };

  const { data, issue: failure } = await githubRequest(token, 'repos/' + hook);
  let issue = failure || validateRepository(data, repositoryId);
  if (
    !issue &&
    !repositoryId &&
    ['repositoryUnavailable', 'repositoryReplaced'].includes(expected.repositoryIssue)
  ) {
    issue = 'repositoryReplaced';
  }
  if (!issue && data.full_name.toLowerCase() !== hook.toLowerCase()) issue = 'repositoryMoved';

  const changes = {};
  if (issue === 'repositoryAuthRequired') changes.leethub_token = null;
  if (issue || expected.repositoryIssue) {
    const { initialSyncStatus } = await chrome.storage.local.get('initialSyncStatus');
    if (!issue && initialSyncStatus?.reason === 'REPOSITORY_BLOCKED') {
      changes.initialSyncStatus = {
        status: 'failed',
        updatedAt: Date.now(),
        error: chrome.i18n.getMessage('pleaseRetry'),
      };
    } else if (issue && ['pending', 'running'].includes(initialSyncStatus?.status)) {
      changes.initialSyncStatus = {
        status: 'failed',
        reason: 'REPOSITORY_BLOCKED',
        updatedAt: Date.now(),
        error: chrome.i18n.getMessage(issue),
      };
    }
  }
  if (!issue && !repositoryId) changes.repositoryId = data.id;
  if ((expected.repositoryIssue ?? null) !== issue) changes.repositoryIssue = issue;

  if (!(await saveIfCurrent(expected, changes))) return { issue: 'repositoryChanged' };
  return issue
    ? { issue }
    : {
        ok: true,
        branch: data.default_branch || 'HEAD',
        revision: expected.repositoryRevision ?? null,
      };
}

export async function connectRepository(expected, { name, create, settings }) {
  // Prevent two setup tabs from creating two repositories for the same request.
  return navigator.locks.request('leethub-setup', { ifAvailable: true }, async lock => {
    if (!lock || !sameConnection(expected, await readConnection()))
      return { issue: 'repositoryChanged' };
    const { data, issue: failure } = create
      ? await githubRequest(expected.leethub_token, 'user/repos', {
          name,
          private: true,
          auto_init: true,
          description: 'LeetCode solutions synced with LeetHub-Neo',
        })
      : await githubRequest(expected.leethub_token, 'repos/' + name);
    const issue = failure || validateRepository(data);
    if (!issue && !create && data.full_name.toLowerCase() !== name.toLowerCase()) {
      return { issue: 'repositoryMoved' };
    }
    if (issue) {
      if (issue === 'repositoryAuthRequired') {
        await saveIfCurrent(expected, { leethub_token: null, repositoryIssue: issue });
      }
      return { issue };
    }

    const revision = crypto.randomUUID();
    const changed =
      create ||
      data.id !== expected.repositoryId ||
      (expected.leethub_base_path || '') !== settings.leethub_base_path;
    const changes = {
      ...settings,
      mode_type: 'commit',
      leethub_hook: data.full_name,
      repo: 'https://github.com/' + data.full_name,
      repositoryId: data.id,
      repositoryRevision: revision,
      repositoryIssue: null,
      initialSyncStatus: settings.syncAcceptedSubmissionsAfterHook
        ? { status: 'pending', updatedAt: Date.now() }
        : null,
      ...(changed && { stats: {} }),
    };
    if (!(await saveIfCurrent(expected, changes))) return { issue: 'repositoryChanged' };
    return { ok: true, revision };
  });
}

export async function disconnectRepository(expected) {
  return saveIfCurrent(expected, {
    mode_type: 'hook',
    leethub_hook: null,
    repo: null,
    leethub_base_path: '',
    repositoryId: null,
    repositoryIssue: null,
    repositoryRevision: crypto.randomUUID(),
    initialSyncStatus: null,
    stats: {},
  });
}
