import { initializeRepositoryPanel } from './repository-panel.js';
const i18n = globalThis.LeetHubI18n;
const t = (key, substitutions, fallback = '') =>
  i18n?.getMessage(key, substitutions, fallback) || fallback || key;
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

function isLeetCodeUrl(url) {
  try {
    const parsedUrl = new URL(url);
    return parsedUrl.protocol === 'https:' && /^leetcode\.(com|cn)$/.test(parsedUrl.hostname);
  } catch {
    return false;
  }
}

$('#collapsible-commit-message-icon').click(() => {
  $('#collapsible-commit-message-icon').toggleClass('open');
  $('#collapsible-commit-message-container').toggle();
  chrome.storage.local.get(['custom_commit_message'], data => {
    console.log('data after toggling', data);
    let commitMessage = data.custom_commit_message;

    // if null, undefined, or an empty string, set default placeholder
    if (!commitMessage) {
      $('#custom-commit-msg').attr('placeholder', 'Time: {time}, Space: {space} - LeetHub-Neo');
    } else {
      $('#custom-commit-msg').attr('placeholder', commitMessage);
      $('#custom-commit-msg').val(commitMessage);
    }
  });
});

// Toggle difficulty folder section
$('#collapsible-difficulty-icon').click(() => {
  $('#collapsible-difficulty-icon').toggleClass('open');
  $('#collapsible-difficulty-container').toggle();

  // Load from storage: use default value 'false' if not set
  chrome.storage.local.get({ useDifficultyFolder: false }, data => {
    $('#use-difficulty-folder').prop('checked', data.useDifficultyFolder);
  });
});

// Store Switch State
$('#use-difficulty-folder').change(function () {
  const isChecked = $(this).is(':checked');
  chrome.storage.local.set({ useDifficultyFolder: isChecked });
});

// Toggle language folder section
$('#collapsible-language-icon').click(() => {
  $('#collapsible-language-icon').toggleClass('open');
  $('#collapsible-language-container').toggle();

  // Load from storage: use default value 'false' if not set
  chrome.storage.local.get({ useLanguageFolder: false }, data => {
    $('#use-language-folder').prop('checked', data.useLanguageFolder);
  });
});

// Store Switch State
$('#use-language-folder').change(function () {
  const isChecked = $(this).is(':checked');
  chrome.storage.local.set({ useLanguageFolder: isChecked });
});

// Toggle timestamped filenames section
$('#collapsible-timestamp-icon').click(() => {
  $('#collapsible-timestamp-icon').toggleClass('open');
  $('#collapsible-timestamp-container').toggle();

  // Load stored toggle state
  chrome.storage.local.get({ useTimestampFilename: false }, data => {
    $('#use-timestamp-filename').prop('checked', data.useTimestampFilename);
  });
});

// Save toggle state when checkbox changes
$('#use-timestamp-filename').change(function () {
  const isChecked = $(this).is(':checked');
  chrome.storage.local.set({ useTimestampFilename: isChecked });
});

// Toggle solution post section
$('#collapsible-solution-post-icon').click(() => {
  $('#collapsible-solution-post-icon').toggleClass('open');
  $('#collapsible-solution-post-container').toggle();

  // Load from storage: use default value 'true' if not set (default enabled)
  chrome.storage.local.get({ autoCommitSolutionPost: true }, data => {
    $('#auto-commit-solution-post').prop('checked', data.autoCommitSolutionPost);
  });
});

// Store Switch State
$('#auto-commit-solution-post').change(function () {
  const isChecked = $(this).is(':checked');
  chrome.storage.local.set({ autoCommitSolutionPost: isChecked });
});

globalThis.LeetHubTopicTemplateSettings?.initializeTopicTemplateSettingsPanel();
globalThis.LeetHubTranslationLanguageSettings?.initializeTranslationLanguageSettingsPanel();

$('#msg-save-btn').click(() => {
  const commitMessage = $('#custom-commit-msg').val();
  chrome.runtime.sendMessage({
    action: 'customCommitMessageUpdated',
    message: commitMessage.trim(),
  });

  const successMessage = $('#success-message');
  successMessage.show();
  setTimeout(() => {
    successMessage.hide();
  }, 3000);
});

$('#msg-reset-btn').click(() => {
  $('#custom-commit-msg').val('');
  $('#custom-commit-msg').attr('placeholder', 'Time: {time}, Space: {space} - LeetHub-Neo'); // reset to default
  chrome.runtime.sendMessage({ action: 'customCommitMessageUpdated', message: null });
});

function updateDisplayedStats(stats) {
  if (!stats) {
    return;
  }

  $('#p_solved').text(stats.solved ?? 0);
  $('#p_solved_easy').text(stats.easy ?? 0);
  $('#p_solved_medium').text(stats.medium ?? 0);
  $('#p_solved_hard').text(stats.hard ?? 0);
}

function sendMigrateRepositoryStructureMessage(tabId, migrateButton, migrateStatus) {
  chrome.tabs.sendMessage(tabId, { action: 'migrateRepositoryStructure' }, response => {
    migrateButton.prop('disabled', false);

    if (chrome.runtime.lastError) {
      migrateStatus.text(
        t(
          'connectLeetCodeRefresh',
          undefined,
          'Could not connect to the LeetCode page. Refresh it, then try again.',
        ),
      );
      return;
    }

    if (!response?.ok) {
      migrateStatus.text(response?.error || t('migrationFailed', undefined, 'Migration failed.'));
      return;
    }

    const { moved, updatedTopicIndexes, conflicts } = response.result;
    const conflictText = conflicts?.length
      ? t('conflictsSkipped', [String(conflicts.length)], ` ${conflicts.length} conflicts skipped.`)
      : '';
    migrateStatus.text(
      t(
        'migrationComplete',
        [String(moved), String(updatedTopicIndexes), conflictText],
        `Migration complete. Moved ${moved} files and updated ${updatedTopicIndexes} topic indexes.${conflictText}`,
      ),
    );
  });
}

$('#sync-previous-btn').click(async () => {
  const button = $('#sync-previous-btn').prop('disabled', true);
  const status = $('#sync-previous-status').text(t('syncingAccepted'));
  try {
    const response = await chrome.runtime.sendMessage({
      action: 'runPreviousAcceptedSubmissionsSync',
    });
    if (response?.synced) {
      const counts = response.result.counts;
      updateDisplayedStats(counts);
      status.text(t('fullSyncComplete', [String(counts.solved)]));
    } else {
      status.text(
        response?.reason === 'NO_LEETCODE_TAB'
          ? t('syncPending')
          : response?.error || t('syncFailed'),
      );
    }
  } catch {
    status.text(t('syncFailed'));
  } finally {
    button.prop('disabled', false);
  }
});

$('#migrate-repository-structure-btn').click(() => {
  const migrateButton = $('#migrate-repository-structure-btn');
  const migrateStatus = $('#migrate-repository-structure-status');
  const shouldContinue = window.confirm(
    t(
      'confirmMigration',
      undefined,
      'Move existing synced files in GitHub to match the current folder settings?',
    ),
  );

  if (!shouldContinue) {
    return;
  }

  migrateButton.prop('disabled', true);
  migrateStatus.text(
    t(
      'openLeetCodeMigrating',
      undefined,
      'Open https://leetcode.com/ and keep it active while migrating...',
    ),
  );

  chrome.tabs.query({ active: true, currentWindow: true }, tabs => {
    const activeTab = tabs?.[0];

    if (!activeTab?.id || !isLeetCodeUrl(activeTab.url)) {
      migrateStatus.text(
        t(
          'openLeetCodeSignedIn',
          undefined,
          'Open https://leetcode.com/ or https://leetcode.cn/, sign in, then try again.',
        ),
      );
      migrateButton.prop('disabled', false);
      return;
    }

    chrome.tabs.sendMessage(activeTab.id, { action: 'pingLeetHubNeoContentScript' }, response => {
      if (!chrome.runtime.lastError && response?.ok) {
        sendMigrateRepositoryStructureMessage(activeTab.id, migrateButton, migrateStatus);
        return;
      }

      migrateStatus.text(
        t('preparingLeetHubTab', undefined, 'Preparing LeetHub-Neo on this LeetCode tab...'),
      );
      chrome.scripting.executeScript(
        {
          target: { tabId: activeTab.id },
          files: LEETHUB_CONTENT_SCRIPT_FILES,
        },
        () => {
          if (chrome.runtime.lastError) {
            migrateStatus.text(
              t('refreshLeetCodeTryAgain', undefined, 'Refresh the LeetCode page, then try again.'),
            );
            migrateButton.prop('disabled', false);
            return;
          }

          sendMigrateRepositoryStructureMessage(activeTab.id, migrateButton, migrateStatus);
        },
      );
    });
  });
});

/* when variable is clicked, add to custom commit message text area*/
$('.commit-variable').on('click', function () {
  var variableName = $(this).attr('id');
  $('#custom-commit-msg').val(function (index, currentValue) {
    return currentValue + `{${variableName}} `;
  });
});

initializeRepositoryPanel(({ stats }) => updateDisplayedStats(stats));
