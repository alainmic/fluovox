import { loadSettings, saveSettings, getPlatformShortcuts, applyDocumentTheme } from '../shared/config.js';

const engineBadge = document.getElementById('engineBadge');
const readSelBtn = document.getElementById('readSelBtn');
const openCurrentPdfBtn = document.getElementById('openCurrentPdfBtn');
const sidePanelBtn = document.getElementById('sidePanelBtn');
const readerBtn = document.getElementById('readerBtn');
const toggleBarBtn = document.getElementById('toggleBarBtn');
const writingToggleRow = document.getElementById('writingToggleRow');
const writingToggleLabel = document.getElementById('writingToggleLabel');
const writingAssistToggle = document.getElementById('writingAssistToggle');
const optionsBtn = document.getElementById('optionsBtn');
const hintBox = document.getElementById('hintBox');
const kbdQuick = document.getElementById('kbdQuick');
const kbdGlobal = document.getElementById('kbdGlobal');

let activeTab = null;

function applyPopupLanguage(lang, keys) {
  const isEn = lang === 'en';
  document.documentElement.lang = isEn ? 'en' : 'fr';
  readSelBtn.textContent = isEn ? '▶ Read selection on this page' : '▶ Lire la sélection sur cette page';
  openCurrentPdfBtn.textContent = isEn ? '📄 Open this PDF in Fluovox' : '📄 Ouvrir ce PDF dans Fluovox';
  sidePanelBtn.textContent = isEn ? '💬 Reading & ✍️ Phonetic Writing Panel' : '💬 Panneau Lecture & ✍️ Écriture phonétique';
  readerBtn.textContent = isEn ? '📖 PDF Reader & Calm Reading Mode' : '📖 Lecteur PDF & Mode Lecture calme';
  toggleBarBtn.textContent = isEn ? '🎛 Show / hide floating bar' : '🎛 Afficher / réduire la barre flottante';
  writingToggleLabel.textContent = isEn ? '✍️ Writing helper (web fields)' : "✍️ Aide à l'écriture (champs web)";
  optionsBtn.textContent = isEn ? '⚙ Settings, Voices & Local AI' : '⚙ Paramètres, Voix Québec & IA Locale';
  hintBox.innerHTML = isEn
    ? `Quick shortcut: <span class="kbd">${keys.readQuick}</span> or <span class="kbd">${keys.readGlobal}</span> to read selected text.`
    : `Raccourci rapide : <span class="kbd">${keys.readQuick}</span> ou <span class="kbd">${keys.readGlobal}</span> pour lire le texte sélectionné.`;
}

async function init() {
  const keys = getPlatformShortcuts();
  if (kbdQuick) kbdQuick.textContent = keys.readQuick;
  if (kbdGlobal) kbdGlobal.textContent = keys.readGlobal;

  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  activeTab = tab || null;

  const settings = await loadSettings();
  applyDocumentTheme(settings.uiTheme || 'auto');
  const isEn = settings.uiLanguage === 'en';
  applyPopupLanguage(settings.uiLanguage, keys);

  if (settings.engine === 'azure') {
    if (settings.azureKey?.trim()) {
      engineBadge.textContent = isEn ? 'Azure AI · CA' : 'Azure IA · QC';
    } else {
      engineBadge.textContent = isEn
        ? (keys.isMac ? 'macOS Voice (add Azure key)' : 'System Voice (add Azure key)')
        : (keys.isMac ? 'Voix macOS (clé Azure à ajouter)' : 'Voix système (clé Azure à ajouter)');
      engineBadge.classList.add('warn');
    }
  } else if (settings.engine === 'local') {
    engineBadge.textContent = isEn ? 'Local AI (Chrome)' : 'IA Locale (Chrome)';
  } else {
    engineBadge.textContent = isEn
      ? (keys.isMac ? 'macOS Voice' : 'System Voice')
      : (keys.isMac ? 'Voix macOS' : 'Voix système');
  }

  // Inline writing helper toggle state (respects school exam policy)
  const lockedByPolicy = Boolean(settings._managed?.forceDisableWritingAssist);
  writingAssistToggle.checked = !lockedByPolicy && settings.enableWritingAssist !== false;
  writingAssistToggle.disabled = lockedByPolicy;
  writingToggleRow.classList.toggle('locked', lockedByPolicy);
  if (lockedByPolicy) {
    writingToggleLabel.textContent = isEn
      ? '🏫 Writing helper (Exam lock)'
      : "🏫 Aide à l'écriture (verrou examen)";
  }
  // Reveal switch and enable smooth slide transition only after initial saved state is painted
  requestAnimationFrame(() => writingToggleRow.classList.add('ready'));

  // Highlight "Open this PDF" if current tab looks like a PDF
  if (activeTab?.url && (/\.pdf(\?|#|$)/i.test(activeTab.url) || activeTab.url.includes('pdf'))) {
    openCurrentPdfBtn.classList.remove('hidden');
  }
}

writingAssistToggle.addEventListener('change', async () => {
  const enabled = Boolean(writingAssistToggle.checked);
  await saveSettings({ enableWritingAssist: enabled });
  chrome.runtime.sendMessage({ type: 'LISEUR_SETTINGS_UPDATED' }).catch(() => {});
});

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
