import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  checkConnection,
  connectRepository,
  disconnectRepository,
  readConnection,
  saveIfCurrent,
} from '../src/js/repository-connection.js';

const en = JSON.parse(readFileSync(new URL('../_locales/en/messages.json', import.meta.url)));
const ko = JSON.parse(readFileSync(new URL('../_locales/ko/messages.json', import.meta.url)));
const original = { full_name: 'test/old', id: 1, permissions: { push: true } };
const next = { full_name: 'test/next', id: 2, permissions: { push: true } };
const settings = { leethub_base_path: 'newFolder', syncAcceptedSubmissionsAfterHook: false };
const existing = { name: next.full_name, create: false, settings };
const create = { name: 'next', create: true, settings };

function setup(t, overrides = {}) {
  const values = {
    leethub_token: 'test',
    leethub_hook: original.full_name,
    repositoryId: 1,
    mode_type: 'commit',
    leethub_base_path: 'oldFolder',
    stats: { solved: 42, shas: { file: 'abc' }, solutionPaths: { file: 'oldFolder/file' } },
    initialSyncStatus: { status: 'completed' },
    topicTemplateLanguage: 'python',
    translationLanguage: 'ko',
    scratchpad: { text: 'draft', sketches: ['sketch'] },
    custom_commit_message: 'keep',
    ...overrides,
  };
  const writes = [];
  globalThis.chrome = {
    storage: {
      local: {
        async get(keys) {
          return structuredClone(
            Object.fromEntries(
              [keys]
                .flat()
                .filter(k => k in values)
                .map(k => [k, values[k]]),
            ),
          );
        },
        async set(patch) {
          writes.push(patch);
          Object.assign(values, structuredClone(patch));
        },
      },
    },
    i18n: { getMessage: key => en[key]?.message },
  };
  t.after(() => {
    delete globalThis.chrome;
  });
  const fetch = t.mock.method(globalThis, 'fetch', async () => {
    throw new Error('offline');
  });
  const respond = (status, data = {}, headers) =>
    fetch.mock.mockImplementation(async () => Response.json(data, { status, headers }));
  return { values, writes, fetch, respond };
}

for (const [status, body, headers, issue] of [
  [404, {}, {}, 'repositoryUnavailable'],
  [403, {}, {}, 'repositoryForbidden'],
  [403, {}, { 'X-RateLimit-Remaining': '0' }, 'repositoryRateLimited'],
  [403, { message: 'secondary rate limit' }, {}, 'repositoryRateLimited'],
  [429, {}, {}, 'repositoryRateLimited'],
  [503, {}, {}, 'repositoryCheckFailed'],
  [200, {}, {}, 'repositoryCheckFailed'],
  [200, { ...original, archived: true }, {}, 'repositoryForbidden'],
  [200, { ...original, permissions: { push: false } }, {}, 'repositoryForbidden'],
  [200, { ...original, id: 99 }, {}, 'repositoryReplaced'],
  [200, { ...original, full_name: 'test/renamed' }, {}, 'repositoryMoved'],
  [401, {}, {}, 'repositoryAuthRequired'],
]) {
  test(`repository check handles ${status} ${issue} without losing the original target`, async t => {
    const { values, respond, fetch } = setup(t);
    const before = structuredClone(values);
    respond(status, body, headers);
    const result = await checkConnection(await readConnection());
    assert.equal(result.issue, issue);
    assert.ok(en[issue]?.message && ko[issue]?.message);
    assert.deepEqual(values, {
      ...before,
      repositoryIssue: issue,
      leethub_token: status === 401 ? null : 'test',
    });
    assert.equal(fetch.mock.calls[0].arguments[0], 'https://api.github.com/repos/test/old');
    assert.equal(fetch.mock.calls[0].arguments[1].method, 'GET');
  });
}

test('a temporary failure stops a running sync and retrying the same repository keeps the cache', async t => {
  const { values, respond, writes } = setup(t, { initialSyncStatus: { status: 'running' } });
  const before = values.stats;
  assert.equal((await checkConnection(await readConnection())).issue, 'repositoryCheckFailed');
  assert.equal(values.initialSyncStatus.status, 'failed');
  respond(200, original);
  assert.ok((await checkConnection(await readConnection())).ok);
  assert.equal(values.repositoryIssue, null);
  assert.equal(values.initialSyncStatus.error, en.pleaseRetry.message);
  assert.deepEqual(values.stats, before);
  const count = writes.length;
  await checkConnection(await readConnection());
  assert.equal(writes.length, count);
});

test('failed creation or linking never commits form settings or clears caches', async t => {
  const { values, respond, writes } = setup(t, { repositoryIssue: 'repositoryUnavailable' });
  const before = structuredClone(values);
  const expected = await readConnection();
  for (const [status, repo] of [
    [403, {}],
    [404, {}],
    [422, {}],
    [500, next],
    [201, {}],
    [200, next],
  ]) {
    respond(status, repo);
    assert.ok((await connectRepository(expected, create)).issue);
  }
  respond(404);
  assert.ok((await connectRepository(expected, existing)).issue);
  assert.deepEqual(values, before);
  assert.deepEqual(writes, []);
});

test('a successful switch clears only the old repository data and rejects late sync updates', async t => {
  const { values, writes, respond } = setup(t, { repositoryIssue: 'repositoryUnavailable' });
  const before = await readConnection();
  respond(200, next);
  const result = await connectRepository(before, existing);
  assert.ok(result.ok);
  assert.equal(writes.length, 1);
  assert.equal(values.leethub_hook, next.full_name);
  assert.equal(values.repositoryId, 2);
  assert.equal(values.leethub_base_path, 'newFolder');
  assert.equal(values.repositoryIssue, null);
  assert.deepEqual(values.stats, {});
  assert.equal(values.initialSyncStatus, null);
  assert.equal(values.translationLanguage, 'ko');
  assert.equal(values.topicTemplateLanguage, 'python');
  assert.deepEqual(values.scratchpad, { text: 'draft', sketches: ['sketch'] });
  assert.equal(values.custom_commit_message, 'keep');
  assert.equal(await saveIfCurrent(before, { stats: { solved: 99 } }), false);
  assert.equal(await disconnectRepository(before), false);
  assert.deepEqual(values.stats, {});
});

test('an outdated 401 cannot clear credentials after a switch', async t => {
  const { values, fetch } = setup(t);
  const before = await readConnection();
  let finish;
  fetch.mock.mockImplementationOnce(
    () =>
      new Promise(resolve => {
        finish = resolve;
      }),
  );
  const pending = checkConnection(before);
  fetch.mock.mockImplementation(async () => Response.json(next));
  assert.ok((await connectRepository(before, existing)).ok);
  finish(Response.json({}, { status: 401 }));
  assert.equal((await pending).issue, 'repositoryChanged');
  assert.equal(values.leethub_token, 'test');
  assert.equal(values.leethub_hook, next.full_name);
});

test('two simultaneous setup attempts create one private repository and one pending sync', async t => {
  const { values, fetch } = setup(t);
  const expected = await readConnection();
  const options = { ...create, settings: { ...settings, syncAcceptedSubmissionsAfterHook: true } };
  fetch.mock.mockImplementation(async () => Response.json(next, { status: 201 }));
  const results = await Promise.all([
    connectRepository(expected, options),
    connectRepository(expected, options),
  ]);
  assert.equal(results.filter(r => r.ok).length, 1);
  assert.equal(fetch.mock.callCount(), 1);
  const [url, request] = fetch.mock.calls[0].arguments;
  assert.equal(url, 'https://api.github.com/user/repos');
  assert.equal(request.method, 'POST');
  assert.equal(JSON.parse(request.body).private, true);
  assert.equal(values.initialSyncStatus.status, 'pending');
});

test('explicit disconnect preserves GitHub sign-in and prevents pending work', async t => {
  const { values, fetch } = setup(t, { initialSyncStatus: { status: 'pending' } });
  assert.ok(await disconnectRepository(await readConnection()));
  assert.equal(values.leethub_token, 'test');
  assert.equal(values.leethub_hook, null);
  assert.equal(values.mode_type, 'hook');
  assert.equal(values.initialSyncStatus, null);
  assert.equal((await checkConnection(await readConnection())).issue, 'setupRepositoryPrompt');
  assert.equal(fetch.mock.callCount(), 0);
});

test('a legacy connection remembers the verified GitHub ID without restarting sync', async t => {
  const { values, respond, writes } = setup(t, { repositoryId: undefined });
  respond(200, original);
  assert.ok((await checkConnection(await readConnection())).ok);
  assert.equal(values.repositoryId, original.id);
  assert.deepEqual(writes, [{ repositoryId: original.id }]);
});

test('a different repository at the same path needs confirmation and a new cache', async t => {
  const { values, respond } = setup(t);
  respond(200, { ...original, id: 123 });
  assert.equal((await checkConnection(await readConnection())).issue, 'repositoryReplaced');
  assert.equal(values.stats.solved, 42);
  const result = await connectRepository(await readConnection(), {
    name: original.full_name,
    create: false,
    settings: { ...settings, leethub_base_path: 'oldFolder' },
  });
  assert.ok(result.ok);
  assert.equal(values.repositoryId, 123);
  assert.deepEqual(values.stats, {});
});
