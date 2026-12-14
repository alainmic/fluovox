import { loadSettings, getPlatformShortcuts, applyDocumentTheme } from '../shared/config.js';
import { isPdfTab } from '../shared/pdf-url.js';
import { listWorkbooks } from '../shared/pdf-library.js';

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
const recentBooksSection = document.getElementById('recentBooksSection');
const recentBooksTitle = document.getElementById('recentBooksTitle');
const recentBooksList = document.getElementById('recentBooksList');
const hintBox = document.getElementById('hintBox');
const kbdQuick = document.getElementById('kbdQuick');
const kbdGlobal = document.getElementById('kbdGlobal');

let activeTab = null;
let activeTabIsPdf = false;
let currentUiTheme = 'auto';
let cachedSystemDark = null;

function applyPopupTheme() {
  applyDocumentTheme(currentUiTheme, document.documentElement, cachedSystemDark);
}

try {
  window.matchMedia?.('(prefers-color-scheme: dark)')?.addEventListener?.('change', () => {
    applyPopupTheme();
  });
} catch {
  // ignore
}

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
  if (recentBooksTitle) {
    recentBooksTitle.textContent = isEn ? '📚 Recent Workbooks' : '📚 Mes cahiers récents';
  }
  hintBox.innerHTML = isEn
    ? `Quick shortcut: <span class="kbd">${keys.readQuick}</span> or <span class="kbd">${keys.readGlobal}</span> to read selected text.`
    : `Raccourci rapide : <span class="kbd">${keys.readQuick}</span> ou <span class="kbd">${keys.readGlobal}</span> pour lire le texte sélectionné.`;
}

async function init() {
  const keys = getPlatformShortcuts();
  if (kbdQuick) kbdQuick.textContent = keys.readQuick;
  if (kbdGlobal) kbdGlobal.textContent = keys.readGlobal;

  // Fast <1ms local hydrate so theme, language, and writing-helper switch render
  // in their exact saved state on the very first frame (zero delay, zero animation).
  try {
    const stored = await chrome.storage.local.get(['liseurSettings', 'fluovoxSystemDark']);
    const local = stored?.liseurSettings;
    if (typeof stored?.fluovoxSystemDark === 'boolean') {
      cachedSystemDark = stored.fluovoxSystemDark;
    }
    if (local && typeof local === 'object') {
      currentUiTheme = local.uiTheme || 'auto';
      applyPopupTheme();
      applyPopupLanguage(local.uiLanguage || 'fr', keys);
      writingAssistToggle.checked = local.enableWritingAssist !== false;
    } else {
      applyPopupTheme();
      writingAssistToggle.checked = true;
    }
  } catch {
    applyPopupTheme();
    writingAssistToggle.checked = true;
  }
  writingToggleRow.classList.add('ready');

  const [[tab], settings] = await Promise.all([
    chrome.tabs.query({ active: true, currentWindow: true }),
    loadSettings()
  ]);
  activeTab = tab || null;

  currentUiTheme = settings.uiTheme || 'auto';
  applyPopupTheme();

  // On Android Desktop / GoogleBook, Chrome's extension popup window sometimes fails to
  // propagate prefers-color-scheme: dark even when regular tabs report dark mode.
  // Live-verify against the active tab so the popup always matches the true system theme.
  if (currentUiTheme === 'auto' && activeTab?.id != null) {
    chrome.tabs.sendMessage(activeTab.id, { type: 'LISEUR_GET_SYSTEM_THEME' })
      .then((res) => {
        if (res?.ok && typeof res.dark === 'boolean') {
          cachedSystemDark = res.dark;
          chrome.storage.local.set({ fluovoxSystemDark: res.dark }).catch?.(() => {});
          applyPopupTheme();
        }
      })
      .catch(() => {});
  }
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

  // Inline writing helper toggle state (respects school exam policy, still no open animation)
  const lockedByPolicy = Boolean(settings._managed?.forceDisableWritingAssist);
  writingAssistToggle.checked = !lockedByPolicy && settings.enableWritingAssist !== false;
  writingAssistToggle.disabled = lockedByPolicy;
  writingToggleRow.classList.toggle('locked', lockedByPolicy);
  if (lockedByPolicy) {
    writingToggleLabel.textContent = isEn
      ? '🏫 Writing helper (Exam lock)'
      : "🏫 Aide à l'écriture (verrou examen)";
  }

  // Detect if the active Chrome tab currently has a PDF loaded (web PDF, local file:// PDF, or Google Drive PDF)
  activeTabIsPdf = isPdfTab(activeTab, chrome.runtime.id);
  if (!activeTabIsPdf && activeTab?.id != null && /^https?:\/\//i.test(activeTab.url || '')) {
    try {
      const results = await chrome.scripting.executeScript({
        target: { tabId: activeTab.id },
        func: () =>
          document.contentType === 'application/pdf' ||
          Boolean(document.querySelector('embed[type="application/pdf"]'))
      });
      if (results?.[0]?.result === true) activeTabIsPdf = true;
    } catch {
      // Restricted page or Chrome native PDF viewer without host access — rely on URL/title detection
    }
  }

  if (activeTabIsPdf && activeTab?.url) {
    openCurrentPdfBtn.classList.remove('hidden');
    openCurrentPdfBtn.classList.add('primary');
    openCurrentPdfBtn.classList.remove('pdf-cta');
    readSelBtn.classList.remove('primary');
    // Move "Open this PDF in Fluovox" to the very top so it is the obvious #1 action on a PDF tab
    openCurrentPdfBtn.parentElement?.insertBefore(openCurrentPdfBtn, readSelBtn);
    readerBtn.textContent = isEn
      ? '📖 Open this PDF in Fluovox Reader'
      : '📖 Ouvrir ce PDF dans le Lecteur Fluovox';
  }

  // Show up to 3 most recently opened local workbooks for instant 1-click resume
  const recentBooks = await listWorkbooks(3);
  if (recentBooks.length && recentBooksSection && recentBooksList) {
    recentBooksList.innerHTML = '';
    for (const book of recentBooks) {
      const btn = document.createElement('button');
      btn.className = 'recent-book-btn';
      btn.title = book.name;
      const nameSpan = document.createElement('span');
      nameSpan.className = 'recent-book-name';
      nameSpan.textContent = `📕 ${book.name.replace(/\.pdf$/i, '')}`;
      const pgSpan = document.createElement('span');
      pgSpan.className = 'recent-book-pg';
      pgSpan.textContent = `p. ${book.lastPage || 1}`;
      btn.appendChild(nameSpan);
      btn.appendChild(pgSpan);
      btn.addEventListener('click', () => {
        chrome.runtime.sendMessage({
          type: 'LISEUR_OPEN_READER',
          libId: book.id,
          openerIndex: activeTab?.index
        });
        window.close();
      });
      recentBooksList.appendChild(btn);
    }
    recentBooksSection.classList.remove('hidden');
  }
}

// Enable smooth switch slide animation ONLY when the user interacts with it (never on popup open)
const enableSwitchAnimation = () => writingToggleRow.classList.add('animate');
writingToggleRow.addEventListener('pointerdown', enableSwitchAnimation, { once: true });
writingAssistToggle.addEventListener('keydown', enableSwitchAnimation, { once: true });

writingAssistToggle.addEventListener('change', () => {
  const enabled = Boolean(writingAssistToggle.checked);
  // Persist through the background service worker so closing the popup immediately never drops the save
  chrome.runtime.sendMessage({ type: 'LISEUR_SET_WRITING_ASSIST', enabled }).catch(() => {});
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

function openActivePdfOrReader() {
  if (activeTabIsPdf && activeTab?.url) {
    chrome.runtime.sendMessage({
      type: 'LISEUR_OPEN_READER',
      url: activeTab.url,
      title: activeTab.title || '',
      openerIndex: activeTab.index
    });
  } else {
    chrome.runtime.sendMessage({ type: 'LISEUR_OPEN_READER' });
  }
  window.close();
}

openCurrentPdfBtn.addEventListener('click', openActivePdfOrReader);

sidePanelBtn.addEventListener('click', async () => {
  if (activeTab?.windowId != null && chrome.sidePanel?.open) {
    await chrome.sidePanel.open({ windowId: activeTab.windowId }).catch(() => {});
  }
  window.close();
});

readerBtn.addEventListener('click', openActivePdfOrReader);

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
