import {
  checkConnection,
  readConnection,
  sameConnection,
  saveIfCurrent,
} from './repository-connection.js';
import { authKey, handleAuthNavigation } from './oauth2.js';

const isLeetCodeTab = tab => {
  try {
    const url = new URL(tab.url ?? '');
    return url.protocol === 'https:' && /^leetcode\.(com|cn)$/.test(url.hostname);
  } catch {
    return false;
  }
};

const LEETHUB_CONTENT_SCRIPT_FILES = [
  'src/core/config/repository-files.js',
  'src/core/config/leetcode-languages.js',
  'src/core/scratchpad/scratchpad-memo.js',
  'src/core/templates/root-readme-template.js',
  'src/core/templates/topic-readme-template.js',
  'src/data/topic-template-mappings.js',
  'src/js/topic-index-utils.js',
  'src/js/leetcode-account-utils.js',
  'src/js/leetcode.js',
];
const INITIAL_SYNC_STATUS_STORAGE_KEY = 'initialSyncStatus';
let currentCheck;
let currentSync;
const welcomeUrl = chrome.runtime.getURL('src/html/welcome.html');

function openRepositorySetup() {
  return navigator.locks.request('leethub-welcome', async () => {
    const tab = (await chrome.tabs.query({})).find(
      item => item.url === welcomeUrl || item.pendingUrl === welcomeUrl,
    );
    if (tab) {
      await chrome.tabs.update(tab.id, { active: true });
      await chrome.windows.update(tab.windowId, { focused: true });
    } else {
      await chrome.tabs.create({ url: welcomeUrl });
    }
    return { ok: true };
  });
}

async function verifyRepository({ showSetup = false } = {}) {
  const connection = await readConnection();
  if (!currentCheck || !sameConnection(currentCheck.connection, connection)) {
    const check = { connection };
    check.promise = checkConnection(connection).finally(() => {
      if (currentCheck === check) currentCheck = null;
    });
    currentCheck = check;
  }
  const result = await currentCheck.promise;
  if (
    showSetup &&
    connection.repositoryIssue !== result.issue &&
    ['repositoryUnavailable', 'repositoryReplaced', 'repositoryMoved'].includes(result.issue)
  ) {
    await openRepositorySetup();
  }
  return result;
}

const sendMessageToTab = (tabId, message) => {
  return new Promise(resolve => {
    chrome.tabs.sendMessage(tabId, message, response => {
      if (chrome.runtime.lastError) {
        resolve(null);
        return;
      }

      resolve(response);
    });
  });
};

const executeScriptInTab = (tabId, files) => {
  return new Promise(resolve => {
    chrome.scripting.executeScript({ target: { tabId }, files }, () => {
      resolve(!chrome.runtime.lastError);
    });
  });
};

const ensureLeetHubSyncScript = async tabId => {
  const pingResponse = await sendMessageToTab(tabId, {
    action: 'pingLeetHubNeoContentScript',
  });

  if (pingResponse?.ok) {
    return true;
  }

  const injected = await executeScriptInTab(tabId, LEETHUB_CONTENT_SCRIPT_FILES);
  if (!injected) {
    return false;
  }

  const readyResponse = await sendMessageToTab(tabId, {
    action: 'pingLeetHubNeoContentScript',
  });

  return Boolean(readyResponse?.ok);
};

const syncPreviousOnFirstAvailableLeetCodeTab = async revision => {
  const [activeTabs, tabs] = await Promise.all([
    chrome.tabs.query({ active: true, lastFocusedWindow: true }),
    chrome.tabs.query({}),
  ]);
  const leetCodeTabs = [...activeTabs, ...tabs]
    .filter(isLeetCodeTab)
    .filter((tab, index, candidates) => candidates.findIndex(item => item.id === tab.id) === index);

  for (const tab of leetCodeTabs) {
    const isReady = await ensureLeetHubSyncScript(tab.id);
    if (!isReady) {
      continue;
    }

    const syncResponse = await sendMessageToTab(tab.id, {
      action: 'syncPreviousAcceptedSubmissions',
      revision,
    });

    if (syncResponse?.ok) {
      return { ok: true, synced: true, tabId: tab.id, result: syncResponse.result };
    }

    return {
      ok: false,
      synced: false,
      tabId: tab.id,
      error: syncResponse?.error || chrome.i18n.getMessage('syncFailed'),
    };
  }

  return { ok: true, synced: false, reason: 'NO_LEETCODE_TAB' };
};

const setInitialSyncStatus = async (connection, status, details = {}) => {
  const nextStatus = {
    status,
    updatedAt: Date.now(),
    ...details,
  };
  return saveIfCurrent(connection, { [INITIAL_SYNC_STATUS_STORAGE_KEY]: nextStatus });
};

const stopped = issue => ({ ok: false, synced: false, error: chrome.i18n.getMessage(issue) });

async function runInitialSync(revision) {
  const connection = await readConnection();
  if (revision !== undefined && revision !== (connection.repositoryRevision ?? null)) {
    return stopped('repositoryChanged');
  }
  if (currentSync && sameConnection(currentSync.connection, connection)) return currentSync.promise;
  const task = { connection, promise: syncConnection(connection) };
  currentSync = task;
  try {
    return await task.promise;
  } finally {
    if (currentSync === task) currentSync = null;
  }
}

async function syncConnection(connection) {
  try {
    const check = await verifyRepository({ showSetup: true });
    if (!check.ok) return stopped(check.issue);
    if (!(await setInitialSyncStatus(connection, 'running'))) return stopped('repositoryChanged');
    const result = await syncPreviousOnFirstAvailableLeetCodeTab(check.revision);
    const current = await readConnection();
    if (!sameConnection(connection, current)) return stopped('repositoryChanged');
    if (current.repositoryIssue) return stopped(current.repositoryIssue);
    if (result.synced) {
      await setInitialSyncStatus(connection, 'completed', {
        solved: result.result?.counts?.solved ?? result.result?.totalProblems ?? 0,
        uploaded: result.result?.uploaded ?? 0,
        skipped: result.result?.skipped ?? 0,
      });
    } else if (result.reason === 'NO_LEETCODE_TAB') {
      await setInitialSyncStatus(connection, 'pending', { reason: result.reason });
    } else {
      await setInitialSyncStatus(connection, 'failed', { error: result.error });
    }
    return result;
  } catch (error) {
    await setInitialSyncStatus(connection, 'failed', { error: error.message });
    return { ok: false, synced: false, error: error.message };
  }
}

const retryPendingInitialSync = async tab => {
  if (tab && !isLeetCodeTab(tab)) {
    return;
  }

  const values = await chrome.storage.local.get([
    INITIAL_SYNC_STATUS_STORAGE_KEY,
    'repositoryIssue',
    'repositoryRevision',
  ]);
  const status = values[INITIAL_SYNC_STATUS_STORAGE_KEY]?.status;
  if (!values.repositoryIssue && (status === 'pending' || (!tab && status === 'running'))) {
    await runInitialSync(values.repositoryRevision ?? null);
  }
};

const handleMessage = (request, _sender, sendResponse) => {
  if (!request) {
    console.log('Received undefined message');
    return;
  }

  if (request.action === 'saveRepositoryStats') {
    readConnection()
      .then(async connection => {
        if (
          !isLeetCodeTab(_sender.tab) ||
          !connection.leethub_token ||
          connection.repositoryIssue ||
          connection.leethub_hook !== request.hook ||
          (connection.repositoryRevision ?? null) !== request.revision
        )
          return false;
        return saveIfCurrent(connection, { stats: request.stats });
      })
      .then(ok => sendResponse({ ok }))
      .catch(() => sendResponse({ ok: false }));
    return true;
  }

  if (request.action === 'checkRepository' || request.action === 'openRepositorySetup') {
    const result =
      request.action === 'checkRepository'
        ? verifyRepository({ showSetup: request.showSetup })
        : openRepositorySetup();
    result.then(sendResponse).catch(() => sendResponse({ issue: 'repositoryCheckFailed' }));
    return true;
  }

  if (
    request.action === 'syncPreviousAfterInitialHook' ||
    request.action === 'runPreviousAcceptedSubmissionsSync'
  ) {
    runInitialSync(request.revision)
      .then(sendResponse)
      .catch(error => sendResponse({ ok: false, synced: false, error: error.message }));
    return true;
  }

  if (request.action === 'customCommitMessageUpdated') {
    chrome.storage.local.set({ custom_commit_message: request.message });
  }
};

chrome.runtime.onMessage.addListener(handleMessage);

chrome.tabs.onRemoved.addListener(tabId => {
  chrome.storage.session.remove(authKey(tabId));
});

chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  handleAuthNavigation(tabId, changeInfo.url).catch(() => {
    // The user may have closed the tab during the redirect.
    console.warn('GitHub authorization tab is unavailable.');
  });
  if (changeInfo.status === 'complete' && isLeetCodeTab(tab)) {
    retryPendingInitialSync(tab).catch(error => console.error('Initial sync retry failed.', error));
  }
});

chrome.runtime.onStartup.addListener(() => {
  retryPendingInitialSync().catch(error => console.error('Initial sync retry failed.', error));
});

chrome.sidePanel
  .setPanelBehavior({ openPanelOnActionClick: true })
  .catch(error => console.error('Failed to configure side panel behavior:', error));
