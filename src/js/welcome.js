import {
  readConnection,
  saveIfCurrent,
  githubRequest,
  connectRepository,
  disconnectRepository,
} from './repository-connection.js';

const templateUtils = globalThis.LeetHubTopicTemplateUtils;
const templateCatalog = globalThis.LeetHubTopicTemplateCatalog;
const translationLanguageUtils = globalThis.LeetHubTranslationLanguageUtils;
const repositoryFiles = globalThis.LeetHubRepositoryFiles;
const i18n = globalThis.LeetHubI18n;
const t = (key, substitutions, fallback = '') =>
  i18n?.getMessage(key, substitutions, fallback) || fallback || key;
const INITIAL_SYNC_AFTER_HOOK_STORAGE_KEY = 'syncAcceptedSubmissionsAfterHook';

const LEETHUB_BASE_PATH_STORAGE_KEY =
  repositoryFiles?.LEETHUB_BASE_PATH_STORAGE_KEY ?? 'leethub_base_path';

const renderWelcomeTemplateLanguageOptions = selectedLanguage => {
  const select = $('#topic-template-language');

  if (!select.length || !templateCatalog?.languages?.length) {
    return;
  }

  select.empty();
  templateCatalog.languages.forEach(language => {
    select.append(
      $('<option>', {
        value: language.slug,
        text: language.name,
        selected: language.slug === selectedLanguage,
      }),
    );
  });
};

const selectedTemplateLanguage = () => {
  return templateUtils?.normalizeTemplateLanguage(
    $('#topic-template-language').val(),
    templateCatalog,
  );
};

const renderWelcomeTranslationLanguageOptions = selectedLanguage => {
  const select = $('#translation-language');

  if (!select.length || !translationLanguageUtils?.TRANSLATION_LANGUAGE_OPTIONS?.length) {
    return;
  }

  select.empty();
  translationLanguageUtils.TRANSLATION_LANGUAGE_OPTIONS.forEach(language => {
    select.append(
      $('<option>', {
        value: language.code,
        text: i18n?.localizeLanguageName(language.code, language.name) ?? language.name,
        selected: language.code === selectedLanguage,
      }),
    );
  });
};

const selectedTranslationLanguage = () => {
  return translationLanguageUtils?.normalizeTranslationLanguage($('#translation-language').val());
};

const selectedRepositoryBasePath = () => {
  return repositoryFiles?.normalizeRepositoryBasePath
    ? repositoryFiles.normalizeRepositoryBasePath($('#repository-base-path').val())
    : String($('#repository-base-path').val() ?? '').trim();
};

const syncPreviousAfterInitialHook = revision => {
  appendSuccessLine(t('initialSyncQueued', undefined, 'Initial submission sync queued...'));
  chrome.runtime.sendMessage({ action: 'syncPreviousAfterInitialHook', revision }, response => {
    if (connection?.repositoryRevision !== revision || connection?.repositoryIssue) return;
    if (chrome.runtime.lastError) {
      appendSuccessLine(
        t(
          'initialSyncPendingOpen',
          undefined,
          'Initial sync is pending. Open LeetCode to continue.',
        ),
      );
      return;
    }

    if (response?.synced) {
      const solved = response.result?.counts?.solved ?? response.result?.totalProblems ?? 0;
      appendSuccessLine(
        t(
          'initialSyncComplete',
          [String(solved)],
          `Initial sync complete. ${solved} solved problems found.`,
        ),
      );
    } else if (response?.reason === 'NO_LEETCODE_TAB') {
      appendSuccessLine(
        t(
          'initialSyncPendingLater',
          undefined,
          'Initial sync is pending. It will start when you open LeetCode.',
        ),
      );
    } else if (!response?.ok) {
      const error = response?.error || t('retryLater', undefined, 'Please retry later.');
      appendSuccessLine(t('initialSyncFailed', [error], `Initial sync failed: ${error}`));
    }
  });
};

const appendSuccessLine = message => {
  $('#success').append('<br />', document.createTextNode(message));
};

const showRepositoryConnected = ({ created, url, label }) => {
  $('#success')
    .empty()
    .append(
      document.createTextNode(
        `${t(
          created ? 'repositoryCreated' : 'repositoryLinked',
          undefined,
          created ? 'Repository created and connected:' : 'Repository connected:',
        )} `,
      ),
      $('<a>', { target: 'blank', href: url, text: label }),
      $('<br>'),
      document.createTextNode(`${t('startSolving', undefined, 'Start solving on')} `),
      $('<a>', { href: 'https://leetcode.com', text: 'LeetCode' }),
      document.createTextNode(' / '),
      $('<a>', { href: 'https://leetcode.cn', text: '力扣' }),
    )
    .show();
};

let connection;
let busy = false;
let listVersion = 0;

function setBusy(value) {
  busy = value;
  $('#hook_mode input, #hook_mode select, #recovery button').prop('disabled', value);
  $('#hook_button').prop('disabled', value || !$('#type').val());
  $('#sync_counts').prop('disabled', value);
}

function notice(issue) {
  $('#error')
    .text(issue ? t(issue) : '')
    .prop('hidden', !issue);
  if (issue) $('#success').prop('hidden', true);
}

function renderCounts(stats = {}) {
  for (const key of ['solved', 'easy', 'medium', 'hard']) {
    $(key === 'solved' ? '#p_solved' : '#p_solved_' + key).text(stats[key] ?? 0);
  }
}

async function render({ check = false, created = false } = {}) {
  connection = await readConnection();
  let issue = connection.repositoryIssue;
  if (check && connection.leethub_token && connection.leethub_hook) {
    const result = await chrome.runtime.sendMessage({ action: 'checkRepository' });
    connection = await readConnection();
    issue = result.issue;
  }
  const auth = !connection.leethub_token;
  if (auth) issue = 'repositoryAuthRequired';
  else if (!connection.leethub_hook) issue = null;
  const hook = connection.leethub_hook;
  const linked = Boolean(hook && !auth && !issue && connection.mode_type === 'commit');
  notice(issue);
  $('#repository-target').text(issue && hook ? hook : '');
  $('#recovery').prop('hidden', !issue);
  $('#reauth').prop('hidden', !auth);
  $('#check-repository').prop('hidden', auth || !hook);
  const temporary = ['repositoryRateLimited', 'repositoryCheckFailed'].includes(issue);
  $('#hook_mode').toggle(!auth && !linked && !temporary);
  $('#commit_mode').toggle(linked);
  $('#unlink').prop('hidden', !linked);
  $('#success').prop('hidden', !linked);
  if (linked) {
    const path = connection.leethub_base_path;
    showRepositoryConnected({
      created,
      url: 'https://github.com/' + hook,
      label: path ? hook + '/' + path : hook,
    });
    renderCounts((await chrome.storage.local.get('stats')).stats);
  }
}

async function run(task) {
  if (busy) return;
  setBusy(true);
  try {
    await task();
  } catch {
    notice('repositoryCheckFailed');
  } finally {
    setBusy(false);
  }
}

async function initialize() {
  const settings = await chrome.storage.local.get([
    templateUtils.TEMPLATE_LANGUAGE_STORAGE_KEY,
    translationLanguageUtils.TRANSLATION_LANGUAGE_STORAGE_KEY,
    INITIAL_SYNC_AFTER_HOOK_STORAGE_KEY,
    LEETHUB_BASE_PATH_STORAGE_KEY,
    'repositoryIssue',
  ]);
  renderWelcomeTemplateLanguageOptions(
    templateUtils.normalizeTemplateLanguage(
      settings[templateUtils.TEMPLATE_LANGUAGE_STORAGE_KEY],
      templateCatalog,
    ),
  );
  renderWelcomeTranslationLanguageOptions(
    translationLanguageUtils.normalizeTranslationLanguage(
      settings[translationLanguageUtils.TRANSLATION_LANGUAGE_STORAGE_KEY],
    ),
  );
  $('#repository-base-path').val(settings[LEETHUB_BASE_PATH_STORAGE_KEY] || '');
  $('#sync-accepted-submissions-after-hook').prop(
    'checked',
    settings[INITIAL_SYNC_AFTER_HOOK_STORAGE_KEY] ?? true,
  );
  await render({
    check: !settings.repositoryIssue || settings.repositoryIssue === 'repositoryAuthRequired',
  });
}

async function loadRepositories() {
  const version = ++listVersion;
  const expected = connection;
  const select = $('#existing_repo')
    .empty()
    .append($('<option>', { value: '', text: t('selectRepository') }));
  for (let page = 1; ; page++) {
    const { data, issue, more } = await githubRequest(
      expected.leethub_token,
      'user/repos?per_page=100&affiliation=owner&page=' + page,
    );
    if (version !== listVersion || $('#type').val() !== 'link') return;
    if (issue === 'repositoryAuthRequired') {
      await saveIfCurrent(expected, { leethub_token: null, repositoryIssue: issue });
      await render();
      return;
    }
    if (issue || !Array.isArray(data)) {
      $('#type').val('').trigger('change');
      notice(issue || 'loadRepositoriesFailed');
      return;
    }
    for (const repo of data) {
      select.append($('<option>', { value: repo.full_name, text: repo.name }));
    }
    if (!more) break;
  }
}

$('#type').on('change', () => {
  const type = $('#type').val();
  $('#name').toggle(type === 'new');
  $('#existing_repo').toggle(type === 'link');
  $('#hook_button')
    .prop('disabled', busy || !type)
    .text(t(type === 'new' ? 'repositoryCreateAndConnect' : 'repositoryConnect'));
  if (type === 'link') loadRepositories().catch(() => notice('loadRepositoriesFailed'));
});

$('#hook_button').on('click', () =>
  run(async () => {
    const create = $('#type').val() === 'new';
    const name = String($(create ? '#name' : '#existing_repo').val() || '').trim();
    if (!name) return notice(create ? 'noRepositoryName' : 'repositorySelectRequired');
    const settings = {
      [templateUtils.TEMPLATE_LANGUAGE_STORAGE_KEY]: selectedTemplateLanguage(),
      [translationLanguageUtils.TRANSLATION_LANGUAGE_STORAGE_KEY]: selectedTranslationLanguage(),
      [INITIAL_SYNC_AFTER_HOOK_STORAGE_KEY]: $('#sync-accepted-submissions-after-hook').is(
        ':checked',
      ),
      [LEETHUB_BASE_PATH_STORAGE_KEY]: selectedRepositoryBasePath(),
    };
    ++listVersion;
    notice(null);
    $('#success').text(t('attemptingRepositorySetup')).prop('hidden', false);
    const result = await connectRepository(connection, { name, create, settings });
    if (!result.ok) {
      if (['repositoryAuthRequired', 'repositoryChanged'].includes(result.issue))
        return initialize();
      notice(result.issue);
      return;
    }
    $('#type').val('').trigger('change');
    $('#name').val('');
    await render({ created: create });
    if (settings[INITIAL_SYNC_AFTER_HOOK_STORAGE_KEY])
      syncPreviousAfterInitialHook(result.revision);
  }),
);

$('#check-repository').on('click', () => run(() => render({ check: true })));
$('#reauth').on('click', () => location.replace(chrome.runtime.getURL('src/html/authorize.html')));
$('#unlink a').on('click', event => {
  event.preventDefault();
  return run(async () => {
    if (!(await disconnectRepository(connection))) return initialize();
    $('#type').val('').trigger('change');
    $('#name, #repository-base-path').val('');
    await render();
    $('#success').text(t('repositoryUnlinked')).prop('hidden', false);
  });
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local') return;
  if (changes.stats) renderCounts(changes.stats.newValue);
  if (changes.repositoryRevision || changes.leethub_token) listVersion++;
  if (changes.repositoryIssue || changes.repositoryRevision || changes.leethub_token) {
    run(() => render({ check: Boolean(changes.leethub_token?.newValue) }));
  }
});
run(initialize);

// Only publish counts after the entire tree was read from the same connection.
$('#sync_counts').on('click', () =>
  run(async () => {
    const expected = connection;
    const check = await chrome.runtime.sendMessage({ action: 'checkRepository' });
    if (!check.ok) return render();
    const counts = { solved: 0, easy: 0, medium: 0, hard: 0 };
    async function scan(path) {
      const suffix = path ? '/' + path.split('/').map(encodeURIComponent).join('/') : '';
      const { data, issue } = await githubRequest(
        expected.leethub_token,
        'repos/' + expected.leethub_hook + '/contents' + suffix,
      );
      if (issue) throw new Error(issue);
      if (Array.isArray(data)) {
        for (const item of data) {
          if (item.type === 'dir' || item.name.toLowerCase() === 'readme.md') await scan(item.path);
        }
      } else {
        const difficulty = atob(data.content).match(/<h3>\s*(easy|medium|hard)\s*<\/h3>/i);
        if (difficulty) {
          counts.solved++;
          counts[difficulty[1].toLowerCase()]++;
        }
      }
    }
    try {
      await scan(expected.leethub_base_path);
      const { stats = {} } = await chrome.storage.local.get('stats');
      if (!(await saveIfCurrent(expected, { stats: { ...stats, ...counts } }))) return initialize();
      notice(null);
      renderCounts(counts);
    } catch {
      await render({ check: true });
      if (!connection.repositoryIssue) notice('fetchRepositoryFailed');
    }
  }),
);
