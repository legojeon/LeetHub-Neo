import { readConnection } from './repository-connection.js';

export function initializeRepositoryPanel(onConnected, onBlocked = () => {}) {
  const get = id => document.getElementById(id);
  const retry = get('repository-retry');
  let sequence = 0;

  function show(mode) {
    for (const name of ['auth', 'hook', 'commit']) get(name + '_mode').hidden = name !== mode;
    if (mode !== 'commit') onBlocked();
  }

  async function refresh(check = false) {
    const request = ++sequence;
    const state = await readConnection();
    if (request !== sequence) return;
    if (!state.leethub_token) {
      get('auth-message').textContent = chrome.i18n.getMessage(
        state.repositoryIssue === 'repositoryAuthRequired'
          ? 'repositoryAuthRequired'
          : 'authenticatePrompt',
      );
      show('auth');
      return;
    }
    if (!state.leethub_hook || state.mode_type !== 'commit') {
      get('repository-message').textContent = chrome.i18n.getMessage('setupRepositoryPrompt');
      retry.hidden = true;
      show('hook');
      return;
    }

    const result = check
      ? await chrome.runtime
          .sendMessage({ action: 'checkRepository', showSetup: true })
          .catch(() => ({ issue: 'repositoryCheckFailed' }))
      : { issue: state.repositoryIssue };
    if (request !== sequence) return;
    if (result.issue === 'repositoryAuthRequired') {
      show('auth');
    } else if (result.issue) {
      get('repository-message').textContent = chrome.i18n.getMessage(result.issue);
      retry.hidden = false;
      show('hook');
    } else {
      const values = await chrome.storage.local.get(['stats', 'initialSyncStatus']);
      if (request !== sequence) return;
      const base = state.leethub_base_path;
      const hook = state.leethub_hook;
      const link = document.createElement('a');
      link.target = '_blank';
      link.href =
        'https://github.com/' +
        hook +
        (base
          ? '/tree/' +
            [result.branch || 'HEAD', ...base.split('/')].map(encodeURIComponent).join('/')
          : '');
      link.textContent = base ? hook + '/' + base : hook;
      get('repo_url').replaceChildren(link);
      show('commit');
      onConnected(values);
    }
  }

  retry.addEventListener('click', async () => {
    retry.disabled = true;
    try {
      await refresh(true);
    } finally {
      retry.disabled = false;
    }
  });
  get('authenticate').addEventListener('click', () => {
    chrome.tabs.create({ url: chrome.runtime.getURL('src/html/authorize.html') });
  });
  for (const id of ['hook_URL', 'welcome_URL']) {
    const link = get(id);
    link.href = chrome.runtime.getURL('src/html/welcome.html');
    link.addEventListener('click', event => {
      event.preventDefault();
      chrome.runtime.sendMessage({ action: 'openRepositorySetup' });
    });
  }
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;
    if (
      changes.repositoryRevision ||
      changes.leethub_token ||
      changes.repositoryIssue ||
      changes.leethub_hook ||
      changes.mode_type
    ) {
      refresh(Boolean(changes.leethub_token?.newValue));
    }
  });
  get('leethub-tab')?.addEventListener('click', () => refresh(true));
  refresh(true);
}
