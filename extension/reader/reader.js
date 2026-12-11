import * as pdfjsLib from '../vendor/pdfjs/pdf.min.mjs';
import { splitIntoSentences } from '../shared/text-cleaner.js';
import { loadSettings, saveSettings, resolveIsDarkMode, syncSystemDarkPreference } from '../shared/config.js';

pdfjsLib.GlobalWorkerOptions.workerSrc = chrome.runtime.getURL('vendor/pdfjs/pdf.worker.min.mjs');

const el = {
  playBtn: document.getElementById('playBtn'),
  stopBtn: document.getElementById('stopBtn'),
  prevBtn: document.getElementById('prevBtn'),
  nextBtn: document.getElementById('nextBtn'),
  speedSlider: document.getElementById('speedSlider'),
  speedVal: document.getElementById('speedVal'),
  langBtn: document.getElementById('langBtn'),
  fontDownBtn: document.getElementById('fontDownBtn'),
  fontUpBtn: document.getElementById('fontUpBtn'),
  spacingBtn: document.getElementById('spacingBtn'),
  themeBtn: document.getElementById('themeBtn'),
  loadNewBtn: document.getElementById('loadNewBtn'),
  settingsBtn: document.getElementById('settingsBtn'),
  noticeBar: document.getElementById('noticeBar'),
  dropzone: document.getElementById('dropzone'),
  pickPdfBtn: document.getElementById('pickPdfBtn'),
  pdfFileInput: document.getElementById('pdfFileInput'),
  loadPasteBtn: document.getElementById('loadPasteBtn'),
  pasteArea: document.getElementById('pasteArea'),
  docCard: document.getElementById('docCard'),
  docTitle: document.getElementById('docTitle'),
  docMeta: document.getElementById('docMeta'),
  docBody: document.getElementById('docBody'),
  backDropBtn: document.getElementById('backDropBtn')
};

const THEMES = ['cream', 'light', 'dark'];
const THEME_LABELS = { cream: '🎨 Crème', light: '☀️ Clair', dark: '🌙 Sombre' };

let docText = '';
let docSentences = [];
let readerSessionActive = false;
let currentTheme = 'cream';
let fontSize = 21;
let wideSpacing = false;

let state = {
  status: 'idle',
  totalSentences: 0,
  currentSentenceIndex: 0,
  currentWordIndex: -1,
  detectedLang: 'fr',
  languageMode: 'auto',
  speed: 1.0,
  notice: null
};

function showNotice(msg) {
  if (!msg) {
    el.noticeBar.classList.remove('show');
    return;
  }
  el.noticeBar.textContent = msg;
  el.noticeBar.classList.add('show');
}

function applyTheme(theme) {
  currentTheme = THEMES.includes(theme) ? theme : 'cream';
  document.body.className = `theme-${currentTheme}`;
  el.themeBtn.textContent = THEME_LABELS[currentTheme];
}

/**
 * Reconstruct clean paragraphs from PDF.js text items using Y-coordinates so
 * multi-column / line-wrapped school PDFs read naturally.
 */
function extractPageParagraphs(textContent) {
  const items = textContent.items || [];
  if (!items.length) return '';

  const lines = [];
  let currentLine = [];
  let lastY = null;

  for (const item of items) {
    if (!item.str) continue;
    const y = item.transform ? item.transform[5] : 0;
    if (lastY !== null && Math.abs(y - lastY) > 6) {
      if (currentLine.length) {
        lines.push({ y: lastY, text: currentLine.join(' ').replace(/\s{2,}/g, ' ').trim() });
      }
      currentLine = [item.str];
    } else {
      currentLine.push(item.str);
    }
    lastY = y;
  }
  if (currentLine.length) {
    lines.push({ y: lastY, text: currentLine.join(' ').replace(/\s{2,}/g, ' ').trim() });
  }

  // Group consecutive lines into paragraphs based on vertical gap
  const paragraphs = [];
  let buf = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!line.text) continue;
    if (i > 0 && lines[i - 1].y != null && line.y != null) {
      const gap = Math.abs(lines[i - 1].y - line.y);
      if (gap > 22 && buf.length) {
        paragraphs.push(buf.join('\n'));
        buf = [];
      }
    }
    buf.push(line.text);
  }
  if (buf.length) paragraphs.push(buf.join('\n'));
  return paragraphs.join('\n\n');
}

async function loadPdfData(source, title = 'Document PDF') {
  showNotice('Extraction du PDF en cours…');
  try {
    const loadingTask = pdfjsLib.getDocument(source);
    const pdf = await loadingTask.promise;
    const pageEntries = [];

    for (let p = 1; p <= pdf.numPages; p++) {
      const page = await pdf.getPage(p);
      const tc = await page.getTextContent();
      const pageText = extractPageParagraphs(tc);
      if (pageText.trim()) {
        pageEntries.push({ pageNumber: p, text: pageText });
      }
    }

    if (!pageEntries.length) {
      showNotice(
        'Ce PDF semble être une image scannée sans couche de texte sélectionnable. Astuce : ouvre-le dans Google Docs (Google Drive → Ouvrir avec Google Docs) pour l’OCR automatique, puis écoute-le avec Fluovox!'
      );
      return;
    }

    showNotice(null);
    renderDocumentPages(pageEntries, title, `${pdf.numPages} page${pdf.numPages > 1 ? 's' : ''}`);
  } catch (err) {
    showNotice(
      `Impossible d'ouvrir ce PDF directement (${err?.message || err}). Glisse le fichier PDF directement dans cette fenêtre ou clique « Choisir un fichier PDF »!`
    );
  }
}

function renderDocumentPages(pageEntries, title, metaPrefix = '') {
  // Build unified text & sentence map across all pages
  const combinedText = pageEntries.map((p) => p.text).join('\n\n');
  docText = combinedText;
  docSentences = splitIntoSentences(combinedText);

  // Track which sentence index starts each page for visual page dividers
  const pageStartSentenceMap = new Map();
  let runningCount = 0;
  for (const p of pageEntries) {
    if (pageEntries.length > 1) {
      pageStartSentenceMap.set(runningCount, p.pageNumber);
    }
    runningCount += splitIntoSentences(p.text).length;
  }

  el.docTitle.textContent = title;
  el.docMeta.textContent = `${metaPrefix ? metaPrefix + ' · ' : ''}${docSentences.length} phrases — clique sur n'importe quelle phrase pour lire à partir de là.`;
  el.docBody.innerHTML = '';

  let lastPara = -1;
  let paraEl = null;

  for (const s of docSentences) {
    if (pageStartSentenceMap.has(s.index)) {
      const divider = document.createElement('div');
      divider.className = 'page-divider';
      divider.textContent = `Page ${pageStartSentenceMap.get(s.index)}`;
      el.docBody.appendChild(divider);
      lastPara = -1;
    }

    if (s.paragraphIndex !== lastPara) {
      paraEl = document.createElement('p');
      paraEl.className = 'doc-para';
      el.docBody.appendChild(paraEl);
      lastPara = s.paragraphIndex;
    }

    const sentSpan = document.createElement('span');
    sentSpan.className = 'sent';
    sentSpan.dataset.sidx = String(s.index);
    sentSpan.addEventListener('click', () => startFromSentence(s.index));

    const txt = s.text;
    let pos = 0;
    for (const w of s.words) {
      if (w.start > pos) {
        sentSpan.appendChild(document.createTextNode(txt.slice(pos, w.start)));
      }
      const wSpan = document.createElement('span');
      wSpan.className = 'word';
      wSpan.dataset.widx = String(w.index);
      wSpan.textContent = txt.slice(w.start, w.end);
      sentSpan.appendChild(wSpan);
      pos = w.end;
    }
    if (pos < txt.length) {
      sentSpan.appendChild(document.createTextNode(txt.slice(pos)));
    }
    sentSpan.appendChild(document.createTextNode(' '));
    paraEl.appendChild(sentSpan);
  }

  el.dropzone.style.display = 'none';
  el.docCard.classList.add('show');
  el.playBtn.disabled = docSentences.length === 0;
}

function startFromSentence(startIndex = 0) {
  if (!docText) return;
  readerSessionActive = true;
  chrome.runtime.sendMessage({
    type: 'LISEUR_READ_TEXT',
    text: docText,
    startIndex,
    sourceType: 'reader'
  });
}

function updateDocHighlight(sentIdx, wordIdx) {
  if (!readerSessionActive) return;
  const active = state.status === 'playing' || state.status === 'paused' || state.status === 'loading';
  el.docBody.querySelectorAll('.sent').forEach((sEl) => {
    const isCur = active && Number(sEl.dataset.sidx) === sentIdx;
    sEl.classList.toggle('active', isCur);
    if (isCur) {
      const rect = sEl.getBoundingClientRect();
      if (rect.top < 110 || rect.bottom > window.innerHeight - 90) {
        sEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }
    sEl.querySelectorAll('.word').forEach((wEl) => {
      wEl.classList.toggle('active', isCur && Number(wEl.dataset.widx) === wordIdx);
    });
  });
}

function renderControls() {
  const active = state.status === 'playing' || state.status === 'paused' || state.status === 'loading';

  if (state.status === 'loading') {
    el.playBtn.textContent = '⏳ Préparation…';
    el.playBtn.classList.add('playing');
  } else if (state.status === 'playing') {
    el.playBtn.textContent = '⏸ Pause';
    el.playBtn.classList.add('playing');
  } else if (state.status === 'paused') {
    el.playBtn.textContent = '▶ Reprendre';
    el.playBtn.classList.remove('playing');
  } else {
    el.playBtn.textContent = '▶ Lire';
    el.playBtn.classList.remove('playing');
  }

  el.playBtn.disabled = !docSentences.length && !active;
  el.stopBtn.disabled = !active;
  el.prevBtn.disabled = !active || state.currentSentenceIndex <= 0;
  el.nextBtn.disabled = !active || state.currentSentenceIndex + 1 >= state.totalSentences;

  const spd = Number(state.speed || 1.0);
  el.speedSlider.value = String(spd);
  el.speedVal.textContent = `${spd.toFixed(2)}x`;

  document.querySelectorAll('.preset-chip').forEach((chip) => {
    chip.classList.toggle('active', Math.abs(Number(chip.dataset.speed) - spd) < 0.03);
  });

  if (state.languageMode === 'auto') {
    el.langBtn.textContent = `Auto · ${state.detectedLang === 'en' ? 'EN' : 'FR-QC'}`;
  } else if (state.languageMode === 'fr') {
    el.langBtn.textContent = '⚜️ FR-QC';
  } else {
    el.langBtn.textContent = '🌐 EN';
  }

  if (state.notice) showNotice(state.notice);
  updateDocHighlight(state.currentSentenceIndex, state.currentWordIndex);
}

// --- Event Listeners ---
el.playBtn.addEventListener('click', () => {
  if (state.status === 'playing') {
    chrome.runtime.sendMessage({ type: 'LISEUR_PAUSE' });
  } else if (state.status === 'paused') {
    chrome.runtime.sendMessage({ type: 'LISEUR_RESUME' });
  } else {
    startFromSentence(0);
  }
});

el.stopBtn.addEventListener('click', () => chrome.runtime.sendMessage({ type: 'LISEUR_STOP' }));
el.prevBtn.addEventListener('click', () => chrome.runtime.sendMessage({ type: 'LISEUR_PREV_SENTENCE' }));
el.nextBtn.addEventListener('click', () => chrome.runtime.sendMessage({ type: 'LISEUR_NEXT_SENTENCE' }));

el.speedSlider.addEventListener('input', () => {
  el.speedVal.textContent = `${Number(el.speedSlider.value).toFixed(2)}x`;
});
el.speedSlider.addEventListener('change', () => {
  chrome.runtime.sendMessage({ type: 'LISEUR_SET_SPEED', speed: Number(el.speedSlider.value) });
});

document.querySelectorAll('.preset-chip').forEach((chip) => {
  chip.addEventListener('click', () => {
    chrome.runtime.sendMessage({ type: 'LISEUR_SET_SPEED', speed: Number(chip.dataset.speed) });
  });
});

el.langBtn.addEventListener('click', () => {
  const order = ['auto', 'fr', 'en'];
  const next = order[(order.indexOf(state.languageMode || 'auto') + 1) % order.length];
  chrome.runtime.sendMessage({ type: 'LISEUR_SET_LANG_MODE', mode: next });
});

el.fontDownBtn.addEventListener('click', () => {
  fontSize = Math.max(15, fontSize - 2);
  el.docBody.style.fontSize = `${fontSize}px`;
  saveSettings({ readerFontSize: fontSize });
});

el.fontUpBtn.addEventListener('click', () => {
  fontSize = Math.min(34, fontSize + 2);
  el.docBody.style.fontSize = `${fontSize}px`;
  saveSettings({ readerFontSize: fontSize });
});

el.spacingBtn.addEventListener('click', () => {
  wideSpacing = !wideSpacing;
  el.docBody.classList.toggle('wide-spacing', wideSpacing);
});

el.themeBtn.addEventListener('click', () => {
  const next = THEMES[(THEMES.indexOf(currentTheme) + 1) % THEMES.length];
  applyTheme(next);
  saveSettings({ readerTheme: next });
});

el.settingsBtn.addEventListener('click', () => chrome.runtime.openOptionsPage());

const openFilePicker = () => el.pdfFileInput.click();
el.pickPdfBtn.addEventListener('click', openFilePicker);
el.loadNewBtn.addEventListener('click', openFilePicker);

el.backDropBtn.addEventListener('click', () => {
  chrome.runtime.sendMessage({ type: 'LISEUR_STOP' });
  readerSessionActive = false;
  el.docCard.classList.remove('show');
  el.dropzone.style.display = 'block';
});

el.pdfFileInput.addEventListener('change', async (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  const buf = await file.arrayBuffer();
  await loadPdfData({ data: new Uint8Array(buf) }, file.name);
  e.target.value = '';
});

el.loadPasteBtn.addEventListener('click', () => {
  const txt = el.pasteArea.value.trim();
  if (!txt) return;
  renderDocumentPages([{ pageNumber: 1, text: txt }], 'Texte collé');
  startFromSentence(0);
});

// Drag & Drop PDF anywhere on page
document.addEventListener('dragover', (e) => {
  e.preventDefault();
  el.dropzone.classList.add('dragover');
});
document.addEventListener('dragleave', () => {
  el.dropzone.classList.remove('dragover');
});
document.addEventListener('drop', async (e) => {
  e.preventDefault();
  el.dropzone.classList.remove('dragover');
  const file = e.dataTransfer?.files?.[0];
  if (file && (/\.pdf$/i.test(file.name) || file.type === 'application/pdf')) {
    const buf = await file.arrayBuffer();
    await loadPdfData({ data: new Uint8Array(buf) }, file.name);
  }
});

// Cross-platform reader keyboard shortcuts (GoogleBook / Android / ChromeOS / Windows / Mac)
window.addEventListener('keydown', (e) => {
  if (e.isComposing) return;
  if (typeof e.getModifierState === 'function' && e.getModifierState('AltGraph')) return;
  const keyLower = (e.key || '').toLowerCase();
  const isSpace = e.code === 'Space' || e.key === ' ' || e.key === '\u00a0' || e.keyCode === 32;
  const isKey = (ch) => e.code === `Key${ch.toUpperCase()}` || keyLower === ch.toLowerCase();
  const activeTag = document.activeElement?.tagName;
  const inTextField = activeTag === 'TEXTAREA' || activeTag === 'INPUT';

  const isPlayShortcut =
    (e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey && (isSpace || isKey('r'))) ||
    (e.altKey && e.shiftKey && !e.ctrlKey && !e.metaKey && isKey('l')) ||
    (e.ctrlKey && e.shiftKey && !e.altKey && !e.metaKey && isKey('y'));

  if (isPlayShortcut && !inTextField) {
    e.preventDefault();
    if (state.status === 'playing') chrome.runtime.sendMessage({ type: 'LISEUR_PAUSE' });
    else if (state.status === 'paused') chrome.runtime.sendMessage({ type: 'LISEUR_RESUME' });
    else if (docSentences.length) startFromSentence(0);
    return;
  }

  if (e.altKey && e.shiftKey && !e.ctrlKey && !e.metaKey && isKey('p')) {
    e.preventDefault();
    if (state.status === 'playing') chrome.runtime.sendMessage({ type: 'LISEUR_PAUSE' });
    else if (state.status === 'paused') chrome.runtime.sendMessage({ type: 'LISEUR_RESUME' });
    return;
  }

  if (e.altKey && e.shiftKey && !e.ctrlKey && !e.metaKey && isKey('s')) {
    e.preventDefault();
    chrome.runtime.sendMessage({ type: 'LISEUR_STOP' });
  }
}, { capture: true });

// Listen to live state & word ticks
chrome.runtime.onMessage.addListener((msg) => {
  if (msg?.type === 'LISEUR_STATE_UPDATE' && msg.state) {
    state = { ...state, ...msg.state };
    renderControls();
  } else if (msg?.type === 'LISEUR_WORD_TICK') {
    state.currentSentenceIndex = msg.sentenceIndex;
    state.currentWordIndex = msg.wordIndex;
    updateDocHighlight(msg.sentenceIndex, msg.wordIndex);
  } else if (msg?.type === 'LISEUR_SETTINGS_SYNC' && msg.settings) {
    if (!msg.settings._userSetReaderTheme) {
      applyTheme(resolveIsDarkMode(msg.settings.uiTheme || 'auto') ? 'dark' : 'cream');
    }
  }
});

// Boot
(async function init() {
  syncSystemDarkPreference();
  const settings = await loadSettings();
  const initialTheme = settings._userSetReaderTheme
    ? (settings.readerTheme || 'cream')
    : (resolveIsDarkMode(settings.uiTheme || 'auto') ? 'dark' : 'cream');
  applyTheme(initialTheme);
  fontSize = settings.readerFontSize || 21;
  el.docBody.style.fontSize = `${fontSize}px`;
  if (settings.uiLanguage === 'en') {
    document.documentElement.lang = 'en';
    el.spacingBtn.textContent = '↔ Comfort';
    el.loadNewBtn.textContent = '📄 Open PDF';
    el.pickPdfBtn.textContent = '📄 Choose a PDF file';
    el.loadPasteBtn.textContent = '📝 Read pasted text below';
    el.backDropBtn.textContent = 'Load another document';
  }

  chrome.runtime.sendMessage({ type: 'LISEUR_GET_STATE' }, (resp) => {
    if (resp?.ok && resp.state) {
      state = { ...state, ...resp.state };
      renderControls();
    }
  });

  const params = new URLSearchParams(location.search);
  const urlParam = params.get('url');
  const fromParam = params.get('from');

  if (urlParam) {
    const name = decodeURIComponent(urlParam.split('/').pop().split('?')[0] || 'Document PDF');
    await loadPdfData({ url: urlParam }, name);
  } else if (fromParam === 'selection') {
    const stored = await chrome.storage.session.get('liseurReaderText');
    const txt = stored?.liseurReaderText || '';
    if (txt) {
      renderDocumentPages([{ pageNumber: 1, text: txt }], 'Passage sélectionné');
    }
  }
})();
