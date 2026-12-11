import { getPlatformShortcuts, loadSettings, saveSettings, applyDocumentTheme } from '../shared/config.js';

const KEYS = getPlatformShortcuts();

const el = {
  tabRead: document.getElementById('tabRead'),
  tabWrite: document.getElementById('tabWrite'),
  paneRead: document.getElementById('paneRead'),
  paneWrite: document.getElementById('paneWrite'),

  playBtn: document.getElementById('playBtn'),
  stopBtn: document.getElementById('stopBtn'),
  prevBtn: document.getElementById('prevBtn'),
  nextBtn: document.getElementById('nextBtn'),
  speedSlider: document.getElementById('speedSlider'),
  speedVal: document.getElementById('speedVal'),
  presets: document.getElementById('presets'),
  langBtn: document.getElementById('langBtn'),
  settingsBtn: document.getElementById('settingsBtn'),
  openReaderBtn: document.getElementById('openReaderBtn'),
  notice: document.getElementById('notice'),
  karaokeBox: document.getElementById('karaokeBox'),
  copyShortcut: document.getElementById('copyShortcut'),

  writeInput: document.getElementById('writeInput'),
  writeLangBadge: document.getElementById('writeLangBadge'),
  echoCheck: document.getElementById('echoCheck'),
  predHeaderLabel: document.getElementById('predHeaderLabel'),
  predList: document.getElementById('predList'),
  readTextareaBtn: document.getElementById('readTextareaBtn'),
  copyWriteBtn: document.getElementById('copyWriteBtn'),
  clearTextareaBtn: document.getElementById('clearTextareaBtn')
};

if (el.copyShortcut) el.copyShortcut.textContent = KEYS.copy;

let settings = {
  echoSentenceOnPeriod: false,
  speakCandidateOnHover: true
};

let state = {
  status: 'idle',
  sentences: [],
  totalSentences: 0,
  currentSentenceIndex: 0,
  currentWordIndex: -1,
  detectedLang: 'fr',
  languageMode: 'auto',
  speed: 1.0,
  notice: null
};

let renderedSessionId = -1;
let currentPredictions = [];
let currentPredLang = 'fr';
let currentWordBounds = null; // { start, end }
let hoverSpeakTimer = null;

// --- Tab Switching ---
function switchTab(tab) {
  const isWrite = tab === 'write';
  el.tabRead.classList.toggle('active', !isWrite);
  el.tabWrite.classList.toggle('active', isWrite);
  el.paneRead.classList.toggle('active', !isWrite);
  el.paneWrite.classList.toggle('active', isWrite);
  if (isWrite) {
    el.writeInput.focus();
  }
}

el.tabRead.addEventListener('click', () => switchTab('read'));
el.tabWrite.addEventListener('click', () => switchTab('write'));

// --- Karaoke Rendering ---
function renderSentences() {
  if (!state.sentences || !state.sentences.length) return;

  if (renderedSessionId !== state.sessionId) {
    renderedSessionId = state.sessionId;
    el.karaokeBox.innerHTML = '';

    let lastPara = -1;
    let paraEl = null;

    for (const s of state.sentences) {
      if (s.paragraphIndex !== lastPara) {
        paraEl = document.createElement('p');
        paraEl.style.margin = '0 0 12px 0';
        el.karaokeBox.appendChild(paraEl);
        lastPara = s.paragraphIndex;
      }

      const sentSpan = document.createElement('span');
      sentSpan.className = 'sent';
      sentSpan.dataset.sidx = String(s.index);
      sentSpan.title = 'Cliquer pour lire à partir de cette phrase';
      sentSpan.addEventListener('click', () => {
        chrome.runtime.sendMessage({ type: 'LISEUR_JUMP_SENTENCE', index: s.index });
      });

      const txt = s.text;
      const words = s.words || [];
      let pos = 0;
      for (const w of words) {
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
  }

  updateHighlight(state.currentSentenceIndex, state.currentWordIndex);
}

function updateHighlight(sentIdx, wordIdx) {
  const active = state.status === 'playing' || state.status === 'paused' || state.status === 'loading';
  el.karaokeBox.querySelectorAll('.sent').forEach((sEl) => {
    const isCur = active && Number(sEl.dataset.sidx) === sentIdx;
    sEl.classList.toggle('active', isCur);
    if (isCur) {
      sEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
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
    el.playBtn.textContent = '▶ Lire presse-papiers';
    el.playBtn.classList.remove('playing');
  }

  el.stopBtn.disabled = !active;
  el.prevBtn.disabled = !active || state.currentSentenceIndex <= 0;
  el.nextBtn.disabled = !active || state.currentSentenceIndex + 1 >= state.totalSentences;

  const spd = Number(state.speed || 1.0);
  el.speedSlider.value = String(spd);
  el.speedVal.textContent = `${spd.toFixed(2)}x`;

  el.presets.querySelectorAll('.preset-btn').forEach((btn) => {
    btn.classList.toggle('active', Math.abs(Number(btn.dataset.speed) - spd) < 0.03);
  });

  if (state.languageMode === 'auto') {
    el.langBtn.textContent = `Auto · ${state.detectedLang === 'en' ? 'EN' : 'FR-QC'}`;
  } else if (state.languageMode === 'fr') {
    el.langBtn.textContent = '⚜️ FR-QC';
  } else {
    el.langBtn.textContent = '🌐 EN';
  }

  if (state.notice) {
    el.notice.textContent = state.notice;
    el.notice.classList.add('show');
  } else {
    el.notice.classList.remove('show');
  }

  renderSentences();
}

// --- Phonetic Prediction Logic ---
function getWordAtCursor(textarea) {
  const pos = textarea.selectionStart ?? 0;
  const val = textarea.value;
  // Walk backwards to start of current word
  let start = pos;
  while (start > 0 && /[A-Za-zÀ-ÖØ-öø-ÿ'’\-]/.test(val[start - 1])) {
    start--;
  }
  let end = pos;
  while (end < val.length && /[A-Za-zÀ-ÖØ-öø-ÿ'’\-]/.test(val[end])) {
    end++;
  }
  const word = val.slice(start, pos); // Text typed up to caret
  return { word, start, end };
}

function speakWord(word, lang) {
  if (!word) return;
  chrome.runtime.sendMessage({
    type: 'LISEUR_SPEAK_WORD',
    word,
    lang: lang || currentPredLang || 'fr'
  }).catch(() => {});
}

function insertPrediction(displayWord) {
  if (!currentWordBounds) return;
  const val = el.writeInput.value;
  const before = val.slice(0, currentWordBounds.start);
  const after = val.slice(currentWordBounds.end);
  const needsSpace = !after || !/^[\s.,!?;:]/.test(after);
  const inserted = displayWord + (needsSpace ? ' ' : '');
  el.writeInput.value = before + inserted + after;
  const nextCaret = before.length + inserted.length;
  el.writeInput.focus();
  el.writeInput.setSelectionRange(nextCaret, nextCaret);
  currentPredictions = [];
  renderPredictions([]);
}

function renderPredictions(predictions, query = '') {
  currentPredictions = predictions;
  el.predList.innerHTML = '';

  if (!predictions.length) {
    const empty = document.createElement('div');
    empty.className = 'pred-empty';
    empty.innerHTML = query
      ? `Aucune suggestion trouvée pour « <strong>${query}</strong> ».`
      : `Commence à taper un mot ci-dessus : Fluovox reconnaît l'orthographe phonétique en français et en anglais, et affiche des indices visuels pour les homophones (ex. <em>verre 🥛 / vert 🟩 / ver 🪱</em>).`;
    el.predList.appendChild(empty);
    return;
  }

  predictions.forEach((item, idx) => {
    const row = document.createElement('div');
    row.className = 'pred-item';
    row.dataset.index = String(idx);

    const num = document.createElement('span');
    num.className = 'pred-num';
    num.textContent = String(idx + 1);

    const wordSpan = document.createElement('span');
    wordSpan.className = 'pred-word';
    wordSpan.textContent = item.displayWord;

    const clueSpan = document.createElement('span');
    clueSpan.className = 'pred-clue';
    clueSpan.textContent = item.icon || item.clue ? `${item.icon ? item.icon + ' ' : ''}${item.clue}` : '';

    const speakBtn = document.createElement('button');
    speakBtn.className = 'pred-speak';
    speakBtn.textContent = '🔊';
    speakBtn.title = 'Écouter ce mot';
    speakBtn.addEventListener('mousedown', (e) => e.preventDefault());
    speakBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      speakWord(item.word, currentPredLang);
    });

    row.addEventListener('mousedown', (e) => e.preventDefault());
    row.addEventListener('click', () => insertPrediction(item.displayWord));

    // Gentle hover-to-hear ("écoute au survol")
    row.addEventListener('mouseenter', () => {
      if (!settings.speakCandidateOnHover) return;
      if (hoverSpeakTimer) clearTimeout(hoverSpeakTimer);
      hoverSpeakTimer = setTimeout(() => {
        speakWord(item.word, currentPredLang);
      }, 340);
    });
    row.addEventListener('mouseleave', () => {
      if (hoverSpeakTimer) {
        clearTimeout(hoverSpeakTimer);
        hoverSpeakTimer = null;
      }
    });

    row.append(num, wordSpan, clueSpan, speakBtn);
    el.predList.appendChild(row);
  });
}

function triggerPrediction() {
  const { word, start, end } = getWordAtCursor(el.writeInput);
  currentWordBounds = { start, end };
  if (word.length < 2) {
    renderPredictions([]);
    return;
  }

  const langChoice = state.languageMode || 'auto';
  chrome.runtime.sendMessage(
    {
      type: 'LISEUR_PREDICT_WORD',
      query: word,
      context: el.writeInput.value,
      lang: langChoice,
      limit: 6
    },
    (resp) => {
      if (chrome.runtime.lastError || !resp?.ok) return;
      currentPredLang = resp.lang || 'fr';
      el.writeLangBadge.textContent = `Prédicteur : ${currentPredLang === 'en' ? 'EN (ESL)' : 'FR-QC'}`;
      renderPredictions(resp.predictions || [], word);
    }
  );
}

function maybeEchoCompletedSentence(inputVal, caretPos) {
  if (!settings.echoSentenceOnPeriod) return;
  const beforeCaret = inputVal.slice(0, caretPos);
  // Trigger when student finishes a sentence with . ! ? followed by space or newline
  if (!/[.!?]\s$/.test(beforeCaret)) return;
  const trimmed = beforeCaret.trim();
  const match = trimmed.match(/([^.!?\n]+[.!?])$/);
  if (match && match[1].trim().length >= 3) {
    chrome.runtime.sendMessage({
      type: 'LISEUR_READ_TEXT',
      text: match[1].trim(),
      sourceType: 'reader',
      overrideLang: state.languageMode === 'auto' ? null : state.languageMode
    });
  }
}

el.writeInput.addEventListener('input', () => {
  triggerPrediction();
  maybeEchoCompletedSentence(el.writeInput.value, el.writeInput.selectionStart ?? el.writeInput.value.length);
});

el.writeInput.addEventListener('click', triggerPrediction);
el.writeInput.addEventListener('keyup', (e) => {
  if (['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) {
    triggerPrediction();
  }
});

// Keyboard shortcuts Alt+1..Alt+6 to pick suggestions cleanly without touching mouse
el.writeInput.addEventListener('keydown', (e) => {
  if (e.altKey && !e.ctrlKey && !e.metaKey && e.key >= '1' && e.key <= '6') {
    const idx = Number(e.key) - 1;
    if (currentPredictions[idx]) {
      e.preventDefault();
      insertPrediction(currentPredictions[idx].displayWord);
    }
  }
});

el.echoCheck.addEventListener('change', async () => {
  settings.echoSentenceOnPeriod = el.echoCheck.checked;
  await saveSettings({ echoSentenceOnPeriod: el.echoCheck.checked });
});

el.readTextareaBtn.addEventListener('click', () => {
  const txt = el.writeInput.value.trim();
  if (!txt) return;
  switchTab('read');
  chrome.runtime.sendMessage({ type: 'LISEUR_READ_TEXT', text: txt, sourceType: 'reader' });
});

el.copyWriteBtn.addEventListener('click', async () => {
  const txt = el.writeInput.value.trim();
  if (!txt) return;
  try {
    await navigator.clipboard.writeText(txt);
    const orig = el.copyWriteBtn.textContent;
    el.copyWriteBtn.textContent = '✓ Copié!';
    setTimeout(() => { el.copyWriteBtn.textContent = orig; }, 1800);
  } catch {
    el.writeInput.select();
    document.execCommand('copy');
  }
});

el.clearTextareaBtn.addEventListener('click', () => {
  el.writeInput.value = '';
  renderPredictions([]);
  el.writeInput.focus();
});

// --- Playback Controls ---
el.playBtn.addEventListener('click', async () => {
  if (state.status === 'playing') {
    chrome.runtime.sendMessage({ type: 'LISEUR_PAUSE' });
  } else if (state.status === 'paused') {
    chrome.runtime.sendMessage({ type: 'LISEUR_RESUME' });
  } else {
    try {
      const clip = (await navigator.clipboard.readText()).trim();
      if (!clip) {
        el.notice.textContent = `Le presse-papiers est vide. Copie d’abord du texte avec ${KEYS.copy}.`;
        el.notice.classList.add('show');
        return;
      }
      switchTab('read');
      chrome.runtime.sendMessage({ type: 'LISEUR_READ_TEXT', text: clip, sourceType: 'clipboard' });
    } catch {
      el.notice.textContent = 'Impossible de lire le presse-papiers ici — passe à l’onglet ✍️ Écriture!';
      el.notice.classList.add('show');
    }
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

el.presets.querySelectorAll('.preset-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    chrome.runtime.sendMessage({ type: 'LISEUR_SET_SPEED', speed: Number(btn.dataset.speed) });
  });
});

el.langBtn.addEventListener('click', () => {
  const order = ['auto', 'fr', 'en'];
  const next = order[(order.indexOf(state.languageMode || 'auto') + 1) % order.length];
  state.languageMode = next;
  chrome.runtime.sendMessage({ type: 'LISEUR_SET_LANG_MODE', mode: next });
  if (el.paneWrite.classList.contains('active')) {
    triggerPrediction();
  }
});

el.settingsBtn.addEventListener('click', () => chrome.runtime.openOptionsPage());
el.openReaderBtn.addEventListener('click', () => chrome.runtime.sendMessage({ type: 'LISEUR_OPEN_READER' }));

chrome.runtime.onMessage.addListener((msg) => {
  if (msg?.type === 'LISEUR_STATE_UPDATE' && msg.state) {
    state = {
      ...state,
      ...msg.state,
      sentences: msg.state.sentences ?? state.sentences
    };
    renderControls();
  } else if (msg?.type === 'LISEUR_WORD_TICK') {
    state.currentSentenceIndex = msg.sentenceIndex;
    state.currentWordIndex = msg.wordIndex;
    updateHighlight(msg.sentenceIndex, msg.wordIndex);
  } else if (msg?.type === 'LISEUR_SETTINGS_SYNC' && msg.settings) {
    settings = { ...settings, ...msg.settings };
    applyDocumentTheme(settings.uiTheme || 'auto', document.documentElement, cachedSystemDark);
  }
});

let cachedSystemDark = null;

// Boot
(async function init() {
  try {
    const stored = await chrome.storage.local.get('fluovoxSystemDark');
    if (typeof stored?.fluovoxSystemDark === 'boolean') {
      cachedSystemDark = stored.fluovoxSystemDark;
    }
  } catch {
    // ignore
  }
  settings = await loadSettings();
  applyDocumentTheme(settings.uiTheme || 'auto', document.documentElement, cachedSystemDark);
  el.echoCheck.checked = Boolean(settings.echoSentenceOnPeriod);
  const isEn = settings.uiLanguage === 'en';
  if (isEn) {
    document.documentElement.lang = 'en';
    el.tabRead.textContent = '📖 Read';
    el.tabWrite.textContent = '✍️ Write (Phonetic)';
    el.openReaderBtn.textContent = '📄 PDF Reader';
    el.readTextareaBtn.textContent = '▶ Read All';
    el.copyWriteBtn.textContent = '📋 Copy';
    el.clearTextareaBtn.textContent = 'Clear';
    el.writeInput.placeholder = 'Type words how they sound (e.g., bikoz, frend, nolij, farmasi)… Click a suggestion or 🔊 to hear it first!';
  }
  if (el.predHeaderLabel) {
    el.predHeaderLabel.textContent = isEn
      ? `Phonetic suggestions (click or ${KEYS.isMac ? '⌥' : 'Alt+'}1…6)`
      : `Suggestions phonétiques (clic ou ${KEYS.isMac ? '⌥' : 'Alt+'}1…6)`;
  }

  // Respect School Exam Policy: hide Writing Pad when forceDisableWritingAssist is set
  if (settings._managed?.forceDisableWritingAssist) {
    el.tabWrite.style.display = 'none';
    switchTab('read');
  }

  chrome.runtime.sendMessage({ type: 'LISEUR_GET_STATE' }, (resp) => {
    if (resp?.ok && resp.state) {
      state = { ...state, ...resp.state };
      renderControls();
    }
  });
})();
