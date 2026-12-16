import { finishAuthorization, startAuthorization } from './oauth2.js';

const CLIENT_SECRET = 'eb095036653a2981cbd882c699fc81dd393c511a';
const message = document.getElementById('auth-status');
const retry = document.getElementById('auth-retry');

async function authorize(isCallback) {
  retry.hidden = true;
  message.textContent = chrome.i18n.getMessage('authWorking');
  try {
    const { id } = await chrome.tabs.getCurrent();
    if (!isCallback) {
      location.replace(await startAuthorization(id));
      return;
    }
    const error = await finishAuthorization(id, CLIENT_SECRET);
    if (!error) {
      const setup = chrome.runtime.getURL('src/html/welcome.html');
      const [existing] = await chrome.tabs.query({ url: setup });
      if (existing) {
        await chrome.runtime.sendMessage({ action: 'openRepositorySetup' });
        window.close();
      } else {
        location.replace(setup);
      }
      return;
    }
    message.textContent = chrome.i18n.getMessage(error);
  } catch {
    message.textContent = chrome.i18n.getMessage('authRequestFailed');
  }
  retry.hidden = false;
}

retry.addEventListener('click', () => authorize(false));
authorize(location.hash === '#callback');
