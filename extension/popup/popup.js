import { loadSettings, getPlatformShortcuts } from '../shared/config.js';

const engineBadge = document.getElementById('engineBadge');
const readSelBtn = document.getElementById('readSelBtn');
const openCurrentPdfBtn = document.getElementById('openCurrentPdfBtn');
const sidePanelBtn = document.getElementById('sidePanelBtn');
const readerBtn = document.getElementById('readerBtn');
const toggleBarBtn = document.getElementById('toggleBarBtn');
const optionsBtn = document.getElementById('optionsBtn');
const kbdQuick = document.getElementById('kbdQuick');
const kbdGlobal = document.getElementById('kbdGlobal');

let activeTab = null;

async function init() {
  const keys = getPlatformShortcuts();
  if (kbdQuick) kbdQuick.textContent = keys.readQuick;
  if (kbdGlobal) kbdGlobal.textContent = keys.readGlobal;

  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  activeTab = tab || null;

  const settings = await loadSettings();
  if (settings.engine === 'azure') {
    if (settings.azureKey?.trim()) {
      engineBadge.textContent = 'Azure IA · QC';
    } else {
      engineBadge.textContent = keys.isMac ? 'Voix macOS (clé Azure à ajouter)' : 'Voix système (clé Azure à ajouter)';
      engineBadge.classList.add('warn');
    }
  } else if (settings.engine === 'local') {
    engineBadge.textContent = 'IA Locale (Chrome)';
  } else {
    engineBadge.textContent = keys.isMac ? 'Voix macOS' : 'Voix système';
  }

  // Highlight "Open this PDF" if current tab looks like a PDF
  if (activeTab?.url && (/\.pdf(\?|#|$)/i.test(activeTab.url) || activeTab.url.includes('pdf'))) {
    openCurrentPdfBtn.classList.remove('hidden');
  }
}

readSelBtn.addEventListener('click', async () => {
  if (activeTab?.id != null) {
    chrome.tabs.sendMessage(activeTab.id, { type: 'LISEUR_TRIGGER_READ_SELECTION' }).catch(() => {
      // On restricted pages like Chrome native PDF viewer, open the side panel instead
      if (activeTab.windowId != null) {
        chrome.runtime.sendMessage({ type: 'LISEUR_OPEN_SIDEPANEL', windowId: activeTab.windowId });
      }
    });
  }
  window.close();
});

openCurrentPdfBtn.addEventListener('click', () => {
  if (activeTab?.url) {
    chrome.runtime.sendMessage({ type: 'LISEUR_OPEN_READER', url: activeTab.url });
  }
  window.close();
});

sidePanelBtn.addEventListener('click', async () => {
  if (activeTab?.windowId != null && chrome.sidePanel?.open) {
    await chrome.sidePanel.open({ windowId: activeTab.windowId }).catch(() => {});
  }
  window.close();
});

readerBtn.addEventListener('click', () => {
  chrome.runtime.sendMessage({ type: 'LISEUR_OPEN_READER' });
  window.close();
});

toggleBarBtn.addEventListener('click', () => {
  if (activeTab?.id != null) {
    chrome.tabs.sendMessage(activeTab.id, { type: 'LISEUR_TOGGLE_BAR' }).catch(() => {});
  }
  window.close();
});

optionsBtn.addEventListener('click', () => {
  chrome.runtime.openOptionsPage();
  window.close();
});

init();
