import { getPlatformShortcuts } from '../shared/config.js';

const KEYS = getPlatformShortcuts();

const el = {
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
  writeInput: document.getElementById('writeInput'),
  readTextareaBtn: document.getElementById('readTextareaBtn'),
  clearTextareaBtn: document.getElementById('clearTextareaBtn'),
  copyShortcut: document.getElementById('copyShortcut')
};

if (el.copyShortcut) el.copyShortcut.textContent = KEYS.copy;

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
      chrome.runtime.sendMessage({ type: 'LISEUR_READ_TEXT', text: clip, sourceType: 'clipboard' });
    } catch {
      el.notice.textContent = 'Impossible de lire le presse-papiers ici — colle ton texte dans la boîte ci-dessous!';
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
  chrome.runtime.sendMessage({ type: 'LISEUR_SET_LANG_MODE', mode: next });
});

el.settingsBtn.addEventListener('click', () => chrome.runtime.openOptionsPage());
el.openReaderBtn.addEventListener('click', () => chrome.runtime.sendMessage({ type: 'LISEUR_OPEN_READER' }));

el.readTextareaBtn.addEventListener('click', () => {
  const txt = el.writeInput.value.trim();
  if (!txt) return;
  chrome.runtime.sendMessage({ type: 'LISEUR_READ_TEXT', text: txt, sourceType: 'reader' });
});

el.clearTextareaBtn.addEventListener('click', () => {
  el.writeInput.value = '';
  el.writeInput.focus();
});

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
  }
});

chrome.runtime.sendMessage({ type: 'LISEUR_GET_STATE' }, (resp) => {
  if (resp?.ok && resp.state) {
    state = { ...state, ...resp.state };
    renderControls();
  }
});
