/**
 * Fluovox — Inline Phonetic Word Predictor for Web Inputs
 *
 * Floats a calm Shadow DOM phonetic prediction popup beside <textarea> and text <input>
 * fields on web pages (Google Classroom, Gmail, Moodle, online quizzes, forms).
 * Includes emoji homophone clues, click/hover-to-hear (🔊), Alt+1..5 selection,
 * and optional sentence echo-back when finishing a sentence with '.', '!', or '?'.
 */

(function () {
  if (location.protocol === 'chrome-extension:' || location.protocol === 'chrome:') return;
  // On Google Docs canvas, users use the Fluovox Side Panel Writing Pad cleanly
  if (location.hostname === 'docs.google.com' && /^\/document\//.test(location.pathname)) return;

  if (typeof window.__fluovoxWritingCleanup === 'function') {
    try {
      window.__fluovoxWritingCleanup();
    } catch {
      // ignore
    }
  }

  let settings = {
    enableWritingAssist: true,
    echoSentenceOnPeriod: false,
    speakCandidateOnHover: true,
    languageMode: 'auto'
  };

  let activeTarget = null;
  let currentPredictions = [];
  let currentLang = 'fr';
  let wordBounds = null;
  let hoverTimer = null;
  let querySeq = 0;

  // Build isolated Shadow DOM popup
  const host = document.createElement('div');
  host.id = 'fluovox-writing-root';
  host.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:2147483646;';
  const shadow = host.attachShadow({ mode: 'open' });

  shadow.innerHTML = `
    <style>
      :host {
        all: initial;
        font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", Roboto, sans-serif;
        --wa-bg: rgba(255, 255, 255, 0.98);
        --wa-fg: #0f172a;
        --wa-border: rgba(37, 99, 235, 0.28);
        --wa-head-bg: #eff6ff;
        --wa-head-border: #dbeafe;
        --wa-head-fg: #1e40af;
        --wa-dis-bg: #ffffff;
        --wa-dis-border: #bfdbfe;
        --wa-dis-fg: #475569;
        --wa-row-border: #f1f5f9;
        --wa-row-hover: #eff6ff;
        --wa-num-bg: #e2e8f0;
        --wa-num-fg: #334155;
        --wa-clue: #475569;
        --wa-spk-bg: #dbeafe;
        --wa-spk-fg: #1d4ed8;
        --wa-spk-hover: #bfdbfe;
      }
      @media (prefers-color-scheme: dark) {
        :host(:not([data-theme="light"])) {
          --wa-bg: rgba(15, 23, 42, 0.97);
          --wa-fg: #f1f5f9;
          --wa-border: rgba(96, 165, 250, 0.36);
          --wa-head-bg: #1e293b;
          --wa-head-border: #334155;
          --wa-head-fg: #93c5fd;
          --wa-dis-bg: #0f172a;
          --wa-dis-border: #475569;
          --wa-dis-fg: #cbd5e1;
          --wa-row-border: #1e293b;
          --wa-row-hover: #1e3a5f;
          --wa-num-bg: #334155;
          --wa-num-fg: #e2e8f0;
          --wa-clue: #94a3b8;
          --wa-spk-bg: #1e3a5f;
          --wa-spk-fg: #93c5fd;
          --wa-spk-hover: #2563eb;
        }
      }
      :host([data-theme="dark"]) {
        --wa-bg: rgba(15, 23, 42, 0.97);
        --wa-fg: #f1f5f9;
        --wa-border: rgba(96, 165, 250, 0.36);
        --wa-head-bg: #1e293b;
        --wa-head-border: #334155;
        --wa-head-fg: #93c5fd;
        --wa-dis-bg: #0f172a;
        --wa-dis-border: #475569;
        --wa-dis-fg: #cbd5e1;
        --wa-row-border: #1e293b;
        --wa-row-hover: #1e3a5f;
        --wa-num-bg: #334155;
        --wa-num-fg: #e2e8f0;
        --wa-clue: #94a3b8;
        --wa-spk-bg: #1e3a5f;
        --wa-spk-fg: #93c5fd;
        --wa-spk-hover: #2563eb;
      }
      * { box-sizing: border-box; }
      .card {
        position: fixed;
        pointer-events: auto;
        min-width: 260px;
        max-width: min(360px, calc(100vw - 24px));
        background: var(--wa-bg);
        color: var(--wa-fg);
        border: 1px solid var(--wa-border);
        border-radius: 14px;
        box-shadow: 0 14px 34px rgba(0, 0, 0, 0.34);
        backdrop-filter: blur(12px);
        overflow: hidden;
        user-select: none;
      }
      .card.hidden { display: none; }
      .head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        padding: 6px 10px;
        background: var(--wa-head-bg);
        border-bottom: 1px solid var(--wa-head-border);
        font-size: 11px;
        font-weight: 700;
        color: var(--wa-head-fg);
      }
      .head-actions {
        display: inline-flex;
        align-items: center;
        gap: 6px;
      }
      .disable-btn {
        border: 1px solid var(--wa-dis-border);
        background: var(--wa-dis-bg);
        color: var(--wa-dis-fg);
        cursor: pointer;
        font-size: 10.5px;
        font-weight: 700;
        border-radius: 999px;
        padding: 2px 7px;
      }
      .disable-btn:hover { background: #fee2e2; border-color: #fca5a5; color: #b91c1c; }
      .close-btn {
        border: none;
        background: transparent;
        color: var(--wa-clue);
        cursor: pointer;
        font-size: 13px;
        padding: 0 4px;
      }
      .list { display: flex; flex-direction: column; }
      .item {
        display: flex;
        align-items: center;
        gap: 8px;
        padding: 7px 10px;
        border-bottom: 1px solid var(--wa-row-border);
        cursor: pointer;
      }
      .item:last-child { border-bottom: none; }
      .item:hover { background: var(--wa-row-hover); }
      .num {
        width: 19px;
        height: 19px;
        border-radius: 5px;
        background: var(--wa-num-bg);
        color: var(--wa-num-fg);
        font-size: 11px;
        font-weight: 800;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        flex-shrink: 0;
      }
      .w {
        font-size: 14.5px;
        font-weight: 700;
        color: var(--wa-fg);
      }
      .clue {
        font-size: 11.5px;
        color: var(--wa-clue);
        flex: 1;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .spk {
        border: none;
        background: var(--wa-spk-bg);
        color: var(--wa-spk-fg);
        border-radius: 7px;
        padding: 3px 7px;
        font-size: 12px;
        cursor: pointer;
        flex-shrink: 0;
      }
      .spk:hover { background: var(--wa-spk-hover); color: #ffffff; }
    </style>
    <div class="card hidden" id="card">
      <div class="head">
        <span id="headLabel">Fluovox · Prédiction FR-QC</span>
        <div class="head-actions">
          <button class="disable-btn" id="disableBtn" title="Désactiver dans les champs web (réactivable dans le menu Fluovox)">Désactiver</button>
          <button class="close-btn" id="closeBtn" title="Fermer (Échap)">✕</button>
        </div>
      </div>
      <div class="list" id="list"></div>
    </div>
  `;

  document.documentElement.appendChild(host);

  const cardEl = shadow.getElementById('card');
  const headLabel = shadow.getElementById('headLabel');
  const listEl = shadow.getElementById('list');
  const disableBtn = shadow.getElementById('disableBtn');
  const closeBtn = shadow.getElementById('closeBtn');

  // Keep focus in the user's text input when clicking prediction rows
  shadow.addEventListener('mousedown', (e) => e.preventDefault());
  closeBtn.addEventListener('click', hidePopup);
  disableBtn.addEventListener('click', () => {
    settings.enableWritingAssist = false;
    hidePopup();
    if (chrome?.runtime?.id) {
      chrome.runtime.sendMessage({ type: 'LISEUR_SET_WRITING_ASSIST', enabled: false }).catch(() => {});
    }
  });

  function isSupportedInput(node) {
    if (!node || node.disabled || node.readOnly) return false;
    if (node.tagName === 'TEXTAREA') return true;
    if (node.tagName === 'INPUT') {
      const type = (node.type || 'text').toLowerCase();
      return type === 'text' || type === 'search';
    }
    return false;
  }

  function hidePopup() {
    cardEl.classList.add('hidden');
    currentPredictions = [];
    if (hoverTimer) {
      clearTimeout(hoverTimer);
      hoverTimer = null;
    }
  }

  function positionPopup(target) {
    const rect = target.getBoundingClientRect();
    const cardHeight = 250;
    const spaceBelow = window.innerHeight - rect.bottom;
    const top = spaceBelow >= cardHeight
      ? Math.min(window.innerHeight - 60, rect.bottom + 6)
      : Math.max(10, rect.top - Math.min(cardHeight, rect.top - 10));
    const left = Math.max(10, Math.min(window.innerWidth - 360, rect.left));
    cardEl.style.top = `${top}px`;
    cardEl.style.left = `${left}px`;
  }

  function getWordAtCaret(input) {
    const pos = input.selectionStart ?? 0;
    const val = input.value || '';
    let start = pos;
    while (start > 0 && /[A-Za-zÀ-ÖØ-öø-ÿ'’\-]/.test(val[start - 1])) start--;
    let end = pos;
    while (end < val.length && /[A-Za-zÀ-ÖØ-öø-ÿ'’\-]/.test(val[end])) end++;
    return { word: val.slice(start, pos), start, end };
  }

  function speakCandidate(word) {
    if (!chrome?.runtime?.id || !word) return;
    chrome.runtime.sendMessage({
      type: 'LISEUR_SPEAK_WORD',
      word,
      lang: currentLang
    }).catch(() => {});
  }

  function insertWord(displayWord) {
    if (!activeTarget || !wordBounds) return;
    const val = activeTarget.value || '';
    const before = val.slice(0, wordBounds.start);
    const after = val.slice(wordBounds.end);
    const needsSpace = !after || !/^[\s.,!?;:]/.test(after);
    const inserted = displayWord + (needsSpace ? ' ' : '');

    // Update value cleanly and notify frameworks (React, Google Classroom, etc.)
    activeTarget.value = before + inserted + after;
    const nextPos = before.length + inserted.length;
    activeTarget.focus();
    activeTarget.setSelectionRange(nextPos, nextPos);
    activeTarget.dispatchEvent(new Event('input', { bubbles: true }));
    hidePopup();
  }

  function renderPopup(predictions) {
    currentPredictions = predictions;
    if (!predictions.length || !activeTarget) {
      hidePopup();
      return;
    }

    headLabel.textContent = `Fluovox · ${currentLang === 'en' ? 'EN (ESL)' : 'FR-QC'}`;
    disableBtn.textContent = settings.uiLanguage === 'en' ? 'Turn off' : 'Désactiver';
    disableBtn.title = settings.uiLanguage === 'en'
      ? 'Disable in web text fields (re-enable anytime in the Fluovox menu)'
      : 'Désactiver dans les champs web (réactivable dans le menu Fluovox)';
    listEl.innerHTML = '';

    predictions.forEach((item, idx) => {
      const row = document.createElement('div');
      row.className = 'item';

      const num = document.createElement('span');
      num.className = 'num';
      num.textContent = String(idx + 1);

      const w = document.createElement('span');
      w.className = 'w';
      w.textContent = item.displayWord;

      const clue = document.createElement('span');
      clue.className = 'clue';
      clue.textContent = item.icon || item.clue ? `${item.icon ? item.icon + ' ' : ''}${item.clue}` : '';

      const spk = document.createElement('button');
      spk.className = 'spk';
      spk.textContent = '🔊';
      spk.title = 'Écouter ce mot';
      spk.addEventListener('click', (e) => {
        e.stopPropagation();
        speakCandidate(item.word);
      });

      row.addEventListener('click', () => insertWord(item.displayWord));
      row.addEventListener('mouseenter', () => {
        if (!settings.speakCandidateOnHover) return;
        if (hoverTimer) clearTimeout(hoverTimer);
        hoverTimer = setTimeout(() => speakCandidate(item.word), 340);
      });
      row.addEventListener('mouseleave', () => {
        if (hoverTimer) {
          clearTimeout(hoverTimer);
          hoverTimer = null;
        }
      });

      row.append(num, w, clue, spk);
      listEl.appendChild(row);
    });

    positionPopup(activeTarget);
    cardEl.classList.remove('hidden');
  }

  function requestPredictions(target) {
    if (!settings.enableWritingAssist || !chrome?.runtime?.id) {
      hidePopup();
      return;
    }

    const { word, start, end } = getWordAtCaret(target);
    wordBounds = { start, end };
    if (word.length < 2) {
      hidePopup();
      return;
    }

    const seq = ++querySeq;
    chrome.runtime.sendMessage(
      {
        type: 'LISEUR_PREDICT_WORD',
        query: word,
        context: (target.value || '').slice(Math.max(0, start - 140), end),
        lang: settings.languageMode || 'auto',
        limit: 5
      },
      (resp) => {
        if (chrome.runtime.lastError || seq !== querySeq || !resp?.ok) return;
        currentLang = resp.lang || 'fr';
        renderPopup(resp.predictions || []);
      }
    );
  }

  function maybeEchoSentence(target) {
    if (!settings.echoSentenceOnPeriod || !chrome?.runtime?.id) return;
    const pos = target.selectionStart ?? 0;
    const before = (target.value || '').slice(0, pos);
    if (!/[.!?]\s$/.test(before)) return;
    const match = before.trim().match(/([^.!?\n]+[.!?])$/);
    if (match && match[1].trim().length >= 3) {
      chrome.runtime.sendMessage({
        type: 'LISEUR_READ_TEXT',
        text: match[1].trim(),
        sourceType: 'web',
        overrideLang: settings.languageMode === 'auto' ? null : settings.languageMode
      }).catch(() => {});
    }
  }

  const abort = new AbortController();

  document.addEventListener('input', (e) => {
    const t = e.target;
    if (!isSupportedInput(t)) return;
    activeTarget = t;
    requestPredictions(t);
    maybeEchoSentence(t);
  }, { capture: true, signal: abort.signal });

  document.addEventListener('keydown', (e) => {
    if (cardEl.classList.contains('hidden')) return;
    if (e.key === 'Escape') {
      hidePopup();
      return;
    }
    const digitFromCode = /^Digit([1-5])$/.exec(e.code || '')?.[1];
    const pickedDigit = (e.key >= '1' && e.key <= '5') ? e.key : digitFromCode;
    if (e.altKey && !e.ctrlKey && !e.metaKey && pickedDigit) {
      const idx = Number(pickedDigit) - 1;
      if (currentPredictions[idx]) {
        e.preventDefault();
        insertWord(currentPredictions[idx].displayWord);
      }
    }
  }, { capture: true, signal: abort.signal });

  document.addEventListener('focusout', () => {
    setTimeout(() => {
      if (document.activeElement !== activeTarget) {
        hidePopup();
      }
    }, 120);
  }, { capture: true, signal: abort.signal });

  function applyWritingTheme() {
    const mode = settings.uiTheme || 'auto';
    if (mode === 'dark' || mode === 'light') {
      host.setAttribute('data-theme', mode);
    } else {
      host.removeAttribute('data-theme');
    }
  }

  chrome.runtime.onMessage.addListener((msg) => {
    if (msg?.type === 'LISEUR_SETTINGS_SYNC' && msg.settings) {
      settings = { ...settings, ...msg.settings };
      applyWritingTheme();
      if (!settings.enableWritingAssist) hidePopup();
    }
  });

  window.__fluovoxWritingCleanup = () => {
    abort.abort();
    hidePopup();
    host.remove();
  };

  if (chrome?.runtime?.id) {
    chrome.runtime.sendMessage({ type: 'LISEUR_GET_STATE' }, (resp) => {
      if (chrome.runtime.lastError || !resp?.ok) return;
      if (resp.settings) {
        settings = { ...settings, ...resp.settings };
        applyWritingTheme();
      }
    });
  }
})();
