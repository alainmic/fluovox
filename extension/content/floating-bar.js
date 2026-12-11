/**
 * Fluovox — Floating Assistive Bar, Inline CSS Highlighting & Karaoke Caption Strip
 *
 * Rendered inside a Shadow DOM container so page CSS never interferes.
 * Uses Chrome's native CSS Custom Highlight API (`CSS.highlights`) for non-destructive
 * word + sentence highlighting on web pages, and shows a synced floating karaoke strip
 * for Google Docs / inputs / dense pages.
 */

(function () {
  // Skip extension's own reader/options/sidepanel pages
  if (location.protocol === 'chrome-extension:' || location.protocol === 'chrome:') return;

  // If the extension was reloaded while this tab stayed open, cleanly replace the old orphaned bar
  if (typeof window.__liseurFloatingBarCleanup === 'function') {
    try {
      window.__liseurFloatingBarCleanup();
    } catch {
      // ignore
    }
  } else if (document.getElementById('fluovox-root')) {
    document.getElementById('fluovox-root').remove();
  }
  window.__liseurFloatingBarInitialized = true;

  const IS_MAC = (() => {
    const plat = String(navigator.userAgentData?.platform || navigator.platform || navigator.userAgent || '').toLowerCase();
    return plat.includes('mac') && !plat.includes('android');
  })();
  const COPY_KEY = IS_MAC ? '⌘C' : 'Ctrl+C';

  const SPEED_PRESETS = [0.75, 0.9, 1.0, 1.2];

  const STRINGS = {
    fr: {
      listen: 'Lire',
      pause: 'Pause',
      resume: 'Reprendre',
      stop: 'Arrêter',
      prev: 'Phrase précédente',
      next: 'Phrase suivante',
      reader: 'Mode Lecture',
      settings: 'Paramètres',
      karaokeToggle: 'Afficher / masquer le texte suivi',
      minimize: 'Réduire la barre',
      expand: 'Ouvrir Fluovox (glisser pour déplacer)',
      loading: 'Préparation…',
      noSelection: 'Sélectionne d’abord du texte à lire.',
      gdocsNoSelection: `Dans Google Docs, sélectionne ton texte puis clique Lire (ou fais ${COPY_KEY} puis Lire).`,
      auto: 'Auto',
      fr: 'FR-QC',
      en: 'EN'
    },
    en: {
      listen: 'Listen',
      pause: 'Pause',
      resume: 'Resume',
      stop: 'Stop',
      prev: 'Previous sentence',
      next: 'Next sentence',
      reader: 'Reader Mode',
      settings: 'Settings',
      karaokeToggle: 'Show / hide live captions',
      minimize: 'Minimize bar',
      expand: 'Open Fluovox (drag to move)',
      loading: 'Preparing…',
      noSelection: 'Select some text first.',
      gdocsNoSelection: `In Google Docs, select text then click Listen (or press ${COPY_KEY} then Listen).`,
      auto: 'Auto',
      fr: 'FR-QC',
      en: 'EN'
    }
  };

  let settings = {
    uiLanguage: 'fr',
    showFloatingBar: true,
    showSelectionBubble: true,
    showKaraokeStrip: true,
    inlineHighlight: true,
    collapsedBarOpacity: 0.55,
    speedFr: 1.0,
    speedEn: 0.85,
    languageMode: 'auto'
  };

  let state = {
    status: 'idle',
    totalSentences: 0,
    currentSentenceIndex: 0,
    currentWordIndex: -1,
    currentSentence: null,
    detectedLang: 'fr',
    languageMode: 'auto',
    speed: 1.0,
    engineUsed: 'azure',
    notice: null
  };

  let isMinimized = false;
  let karaokeVisible = true;
  let toastTimer = null;

  // --- Non-destructive Inline Highlighting (CSS Custom Highlight API) ---
  let activeFlatMap = null; // { text, segments: [{ node, startOffset, endOffset, flatStart, flatEnd }] }
  let sentenceSearchCursor = 0;

  function ensureHighlightStyles() {
    if (document.getElementById('fluovox-highlight-style')) return;
    const style = document.createElement('style');
    style.id = 'fluovox-highlight-style';
    style.textContent = `
      ::highlight(liseur-sentence) {
        background-color: rgba(254, 240, 138, 0.58);
        color: inherit;
      }
      ::highlight(liseur-word) {
        background-color: #2563eb;
        color: #ffffff;
      }
    `;
    (document.head || document.documentElement).appendChild(style);
  }

  function clearInlineHighlights() {
    if (typeof CSS !== 'undefined' && CSS.highlights) {
      CSS.highlights.delete('liseur-sentence');
      CSS.highlights.delete('liseur-word');
    }
  }

  const BLOCK_TAGS = new Set([
    'H1', 'H2', 'H3', 'H4', 'H5', 'H6',
    'P', 'DIV', 'LI', 'BLOCKQUOTE', 'SECTION', 'ARTICLE',
    'HEADER', 'FOOTER', 'MAIN', 'ASIDE', 'PRE', 'TR', 'DT', 'DD', 'FIGCAPTION'
  ]);

  function getClosestBlock(node) {
    let cur = node?.nodeType === Node.ELEMENT_NODE ? node : node?.parentElement;
    while (cur && cur !== document.body) {
      if (BLOCK_TAGS.has(cur.tagName)) return cur;
      const disp = window.getComputedStyle?.(cur)?.display;
      if (disp === 'block' || disp === 'list-item' || disp === 'table-row' || disp === 'flex' || disp === 'grid') {
        return cur;
      }
      cur = cur.parentElement;
    }
    return document.body;
  }

  function captureSelectionFlatMap(selection) {
    activeFlatMap = null;
    sentenceSearchCursor = 0;
    if (!selection || selection.rangeCount === 0 || selection.isCollapsed) return null;

    const range = selection.getRangeAt(0).cloneRange();
    const root = range.commonAncestorContainer;
    const segments = [];
    let flatText = '';
    let structuredText = '';
    let lastBlock = null;

    const pushSegment = (node, startOffset, endOffset) => {
      if (endOffset <= startOffset) return;
      const chunk = node.nodeValue.slice(startOffset, endOffset);
      const flatStart = flatText.length;
      flatText += chunk;
      segments.push({ node, startOffset, endOffset, flatStart, flatEnd: flatText.length });

      // Preserve heading/paragraph boundaries cleanly so titles without periods are read separately!
      if (chunk.trim()) {
        const block = getClosestBlock(node);
        if (lastBlock && block !== lastBlock && structuredText && !structuredText.endsWith('\n\n')) {
          structuredText += '\n\n';
        }
        structuredText += chunk;
        lastBlock = block;
      } else if (structuredText && !/\s$/.test(structuredText)) {
        structuredText += chunk;
      }
    };

    if (root.nodeType === Node.TEXT_NODE) {
      pushSegment(root, range.startOffset, range.endOffset);
    } else {
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, null);
      let node;
      while ((node = walker.nextNode())) {
        if (!range.intersectsNode(node)) continue;
        // Skip hidden/script/style nodes
        const parentTag = node.parentElement?.tagName;
        if (parentTag === 'SCRIPT' || parentTag === 'STYLE' || parentTag === 'NOSCRIPT') continue;
        const startOffset = node === range.startContainer ? range.startOffset : 0;
        const endOffset = node === range.endContainer ? range.endOffset : node.nodeValue.length;
        pushSegment(node, startOffset, endOffset);
      }
    }

    if (!segments.length) return null;
    activeFlatMap = { text: flatText, structuredText: structuredText.trim(), segments };
    return activeFlatMap;
  }

  function createRangeFromFlatOffsets(flatMap, startIdx, endIdx) {
    if (!flatMap || startIdx < 0 || endIdx <= startIdx) return null;
    let startNode = null, startOff = 0, endNode = null, endOff = 0;

    for (const seg of flatMap.segments) {
      if (!startNode && startIdx >= seg.flatStart && startIdx < seg.flatEnd) {
        startNode = seg.node;
        startOff = seg.startOffset + (startIdx - seg.flatStart);
      }
      if (endIdx > seg.flatStart && endIdx <= seg.flatEnd) {
        endNode = seg.node;
        endOff = seg.startOffset + (endIdx - seg.flatStart);
        break;
      }
    }

    if (!startNode || !endNode) return null;
    try {
      const r = document.createRange();
      r.setStart(startNode, startOff);
      r.setEnd(endNode, endOff);
      return r;
    } catch {
      return null;
    }
  }

  /**
   * Find a substring in the raw DOM text tolerant to collapsed whitespace / newlines.
   */
  function findFuzzySpan(haystack, needle, fromIndex = 0) {
    if (!haystack || !needle) return null;
    // Try direct indexOf first
    const direct = haystack.indexOf(needle, fromIndex);
    if (direct !== -1) return { start: direct, end: direct + needle.length };

    // Whitespace-tolerant regex for first 12 words or full short needle
    const tokens = needle.trim().split(/\s+/).filter(Boolean);
    if (!tokens.length) return null;
    const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const pattern = tokens.map(esc).join('\\s+');
    try {
      const rx = new RegExp(pattern, 'g');
      rx.lastIndex = Math.max(0, fromIndex);
      let m = rx.exec(haystack);
      if (!m && fromIndex > 0) {
        rx.lastIndex = 0;
        m = rx.exec(haystack);
      }
      if (m) return { start: m.index, end: m.index + m[0].length };
    } catch {
      // fallback below
    }
    return null;
  }

  let currentSentenceSpan = null;

  function updateInlineHighlight(sentence, wordIndex) {
    if (!settings.inlineHighlight || !activeFlatMap || !sentence?.text) return;
    if (typeof CSS === 'undefined' || !CSS.highlights || typeof Highlight === 'undefined') return;

    ensureHighlightStyles();

    if (!currentSentenceSpan || currentSentenceSpan.sentenceIndex !== sentence.index) {
      const span = findFuzzySpan(activeFlatMap.text, sentence.text, sentenceSearchCursor);
      if (span) {
        currentSentenceSpan = { ...span, sentenceIndex: sentence.index };
        sentenceSearchCursor = span.start;
        const sentRange = createRangeFromFlatOffsets(activeFlatMap, span.start, span.end);
        if (sentRange) {
          CSS.highlights.set('liseur-sentence', new Highlight(sentRange));
          // Gently keep active sentence in view
          const rect = sentRange.getBoundingClientRect();
          if (rect.height > 0 && (rect.top < 70 || rect.bottom > window.innerHeight - 130)) {
            sentRange.startContainer.parentElement?.scrollIntoView({ behavior: 'smooth', block: 'center' });
          }
        }
      } else {
        currentSentenceSpan = null;
        CSS.highlights.delete('liseur-sentence');
      }
    }

    if (currentSentenceSpan && wordIndex >= 0 && sentence.words?.[wordIndex]) {
      const w = sentence.words[wordIndex];
      const sentSlice = activeFlatMap.text.slice(currentSentenceSpan.start, currentSentenceSpan.end);
      // Estimate word position proportionally around w.start
      const approxFrom = Math.max(0, Math.min(sentSlice.length - 1, w.start - 6));
      const wordSpan = findFuzzySpan(sentSlice, w.text, approxFrom) || findFuzzySpan(sentSlice, w.text, 0);
      if (wordSpan) {
        const wRange = createRangeFromFlatOffsets(
          activeFlatMap,
          currentSentenceSpan.start + wordSpan.start,
          currentSentenceSpan.start + wordSpan.end
        );
        if (wRange) {
          CSS.highlights.set('liseur-word', new Highlight(wRange));
        }
      }
    } else {
      CSS.highlights.delete('liseur-word');
    }
  }

  // --- Build Shadow DOM UI ---
  const host = document.createElement('div');
  host.id = 'fluovox-root';
  host.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:2147483647;';
  const shadow = host.attachShadow({ mode: 'open' });

  shadow.innerHTML = `
    <style>
      :host {
        all: initial;
        font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", Roboto, sans-serif;
      }
      * { box-sizing: border-box; }

      .dock {
        position: fixed;
        right: 24px;
        bottom: 24px;
        display: flex;
        flex-direction: column;
        align-items: flex-end;
        gap: 8px;
        pointer-events: none;
        user-select: none;
      }
      .dock.hidden { display: none; }

      /* Karaoke live caption strip */
      .karaoke {
        pointer-events: auto;
        max-width: min(640px, calc(100vw - 48px));
        background: rgba(15, 23, 42, 0.94);
        color: #f8fafc;
        border: 1px solid rgba(148, 163, 184, 0.25);
        border-radius: 16px;
        padding: 12px 16px;
        box-shadow: 0 14px 36px rgba(15, 23, 42, 0.32);
        backdrop-filter: blur(12px);
        font-size: 16px;
        line-height: 1.55;
        letter-spacing: 0.01em;
        transition: opacity 0.18s ease, transform 0.18s ease;
      }
      .karaoke.hidden { display: none; }
      .karaoke-meta {
        display: flex;
        justify-content: space-between;
        align-items: center;
        gap: 10px;
        font-size: 11px;
        color: #94a3b8;
        margin-bottom: 6px;
      }
      .karaoke-text {
        font-weight: 500;
        color: #e2e8f0;
      }
      .kw {
        display: inline;
        border-radius: 5px;
        padding: 1px 2px;
      }
      .kw.active {
        background: #facc15;
        color: #0f172a;
        font-weight: 700;
      }
      .kw.past {
        color: #94a3b8;
      }

      /* Toast / Notice banner */
      .toast {
        pointer-events: auto;
        max-width: min(460px, calc(100vw - 48px));
        background: #1e293b;
        color: #f8fafc;
        border-left: 4px solid #f59e0b;
        border-radius: 10px;
        padding: 8px 12px;
        font-size: 12.5px;
        line-height: 1.4;
        box-shadow: 0 8px 24px rgba(0, 0, 0, 0.28);
      }
      .toast.hidden { display: none; }

      /* Main floating assistive pill */
      :host {
        --fv-bar-bg: rgba(255, 255, 255, 0.96);
        --fv-bar-fg: #0f172a;
        --fv-bar-border: rgba(37, 99, 235, 0.22);
        --fv-bar-shadow: 0 12px 32px rgba(15, 23, 42, 0.18), 0 2px 6px rgba(37, 99, 235, 0.1);
        --fv-icon-bg: #f1f5f9;
        --fv-icon-fg: #334155;
        --fv-icon-hover-bg: #e2e8f0;
        --fv-icon-hover-fg: #0f172a;
        --fv-icon-active-bg: #dbeafe;
        --fv-icon-active-fg: #1d4ed8;
        --fv-danger-bg: #fee2e2;
        --fv-danger-fg: #dc2626;
        --fv-divider: #e2e8f0;
        --fv-speed-bg: #f8fafc;
        --fv-speed-border: #e2e8f0;
        --fv-speed-fg: #1e40af;
        --fv-speed-hover: #dbeafe;
        --fv-lang-bg: #eef2ff;
        --fv-lang-fg: #3730a3;
        --fv-lang-border: #c7d2fe;
        --fv-lang-hover: #e0e7ff;
        --fv-fab-border: #ffffff;
      }
      @media (prefers-color-scheme: dark) {
        :host(:not([data-theme="light"])) {
          --fv-bar-bg: rgba(15, 23, 42, 0.95);
          --fv-bar-fg: #f1f5f9;
          --fv-bar-border: rgba(96, 165, 250, 0.34);
          --fv-bar-shadow: 0 12px 32px rgba(0, 0, 0, 0.48), 0 2px 6px rgba(37, 99, 235, 0.22);
          --fv-icon-bg: #1e293b;
          --fv-icon-fg: #cbd5e1;
          --fv-icon-hover-bg: #334155;
          --fv-icon-hover-fg: #ffffff;
          --fv-icon-active-bg: #1e3a5f;
          --fv-icon-active-fg: #93c5fd;
          --fv-danger-bg: #450a0a;
          --fv-danger-fg: #fca5a5;
          --fv-divider: #334155;
          --fv-speed-bg: #1e293b;
          --fv-speed-border: #334155;
          --fv-speed-fg: #93c5fd;
          --fv-speed-hover: #1e3a5f;
          --fv-lang-bg: #1e3a5f;
          --fv-lang-fg: #bfdbfe;
          --fv-lang-border: #3b82f6;
          --fv-lang-hover: #1d4ed8;
          --fv-fab-border: #1e293b;
        }
      }
      :host([data-theme="dark"]) {
        --fv-bar-bg: rgba(15, 23, 42, 0.95);
        --fv-bar-fg: #f1f5f9;
        --fv-bar-border: rgba(96, 165, 250, 0.34);
        --fv-bar-shadow: 0 12px 32px rgba(0, 0, 0, 0.48), 0 2px 6px rgba(37, 99, 235, 0.22);
        --fv-icon-bg: #1e293b;
        --fv-icon-fg: #cbd5e1;
        --fv-icon-hover-bg: #334155;
        --fv-icon-hover-fg: #ffffff;
        --fv-icon-active-bg: #1e3a5f;
        --fv-icon-active-fg: #93c5fd;
        --fv-danger-bg: #450a0a;
        --fv-danger-fg: #fca5a5;
        --fv-divider: #334155;
        --fv-speed-bg: #1e293b;
        --fv-speed-border: #334155;
        --fv-speed-fg: #93c5fd;
        --fv-speed-hover: #1e3a5f;
        --fv-lang-bg: #1e3a5f;
        --fv-lang-fg: #bfdbfe;
        --fv-lang-border: #3b82f6;
        --fv-lang-hover: #1d4ed8;
        --fv-fab-border: #1e293b;
      }
      .bar {
        pointer-events: auto;
        display: flex;
        align-items: center;
        gap: 6px;
        background: var(--fv-bar-bg);
        color: var(--fv-bar-fg);
        border: 1px solid var(--fv-bar-border);
        border-radius: 999px;
        padding: 6px 10px;
        box-shadow: var(--fv-bar-shadow);
        backdrop-filter: blur(14px);
      }

      .drag-handle {
        cursor: grab;
        touch-action: none;
        color: #94a3b8;
        padding: 4px 2px;
        font-size: 14px;
        line-height: 1;
        display: flex;
        align-items: center;
      }
      .drag-handle:active { cursor: grabbing; }

      button {
        font-family: inherit;
        border: none;
        cursor: pointer;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 5px;
        transition: background-color 0.14s ease, transform 0.1s ease, color 0.14s ease;
      }
      button:active { transform: scale(0.96); }

      .btn-primary {
        background: linear-gradient(135deg, #2563eb, #4f46e5);
        color: #ffffff;
        font-weight: 700;
        font-size: 13.5px;
        padding: 8px 15px;
        border-radius: 999px;
        box-shadow: 0 3px 10px rgba(37, 99, 235, 0.32);
        min-width: 86px;
      }
      .btn-primary:hover { filter: brightness(1.06); }
      .btn-primary.playing {
        background: linear-gradient(135deg, #d97706, #ea580c);
        box-shadow: 0 3px 10px rgba(234, 88, 12, 0.32);
      }

      .btn-icon {
        width: 32px;
        height: 32px;
        border-radius: 999px;
        background: var(--fv-icon-bg);
        color: var(--fv-icon-fg);
        font-size: 14px;
      }
      .btn-icon:hover { background: var(--fv-icon-hover-bg); color: var(--fv-icon-hover-fg); }
      .btn-icon.danger:hover { background: var(--fv-danger-bg); color: var(--fv-danger-fg); }
      .btn-icon.active { background: var(--fv-icon-active-bg); color: var(--fv-icon-active-fg); }
      .btn-icon:disabled { opacity: 0.38; cursor: default; transform: none; }

      .divider {
        width: 1px;
        height: 22px;
        background: var(--fv-divider);
        margin: 0 2px;
      }

      /* Speed control block */
      .speed-box {
        display: flex;
        align-items: center;
        gap: 6px;
        background: var(--fv-speed-bg);
        border: 1px solid var(--fv-speed-border);
        border-radius: 999px;
        padding: 3px 10px;
      }
      .speed-slider {
        width: 74px;
        accent-color: #3b82f6;
        cursor: pointer;
        margin: 0;
      }
      .speed-val {
        font-size: 12px;
        font-weight: 700;
        color: var(--fv-speed-fg);
        min-width: 38px;
        text-align: center;
        cursor: pointer;
        border-radius: 6px;
        padding: 2px 4px;
      }
      .speed-val:hover { background: var(--fv-speed-hover); }

      /* Language pill */
      .lang-pill {
        background: var(--fv-lang-bg);
        color: var(--fv-lang-fg);
        font-size: 12px;
        font-weight: 700;
        padding: 6px 10px;
        border-radius: 999px;
        border: 1px solid var(--fv-lang-border);
        white-space: nowrap;
      }
      .lang-pill:hover { background: var(--fv-lang-hover); }

      /* Minimized FAB */
      .mini-fab {
        pointer-events: auto;
        cursor: grab;
        touch-action: none;
        width: 46px;
        height: 46px;
        padding: 0;
        overflow: hidden;
        border-radius: 999px;
        background: linear-gradient(135deg, #1d4ed8 0%, #1e3a8a 100%);
        color: #ffffff;
        box-shadow: 0 8px 22px rgba(15, 23, 42, 0.36), 0 2px 6px rgba(37, 99, 235, 0.32);
        border: 2px solid var(--fv-fab-border);
        opacity: var(--fv-fab-opacity, 0.55);
        transition: transform 0.16s ease, box-shadow 0.16s ease, opacity 0.18s ease;
      }
      .mini-fab:hover,
      .mini-fab:focus-visible {
        opacity: 1;
        transform: translateY(-1px) scale(1.06);
        box-shadow: 0 12px 26px rgba(15, 23, 42, 0.44), 0 3px 10px rgba(37, 99, 235, 0.45);
      }
      .mini-fab.dragging {
        cursor: grabbing;
        opacity: 1;
        transform: scale(1.04);
        transition: none;
      }
      .mini-fab.playing {
        opacity: 1;
        animation: fvPulse 1.4s ease-in-out infinite;
      }
      .mini-fab img {
        width: 100%;
        height: 100%;
        display: block;
        object-fit: cover;
        transform: scale(1.16);
        pointer-events: none;
      }
      @keyframes fvPulse {
        0%, 100% {
          box-shadow: 0 0 0 0 rgba(250, 204, 21, 0.55), 0 8px 22px rgba(37, 99, 235, 0.48);
        }
        50% {
          box-shadow: 0 0 0 7px rgba(250, 204, 21, 0.18), 0 8px 24px rgba(37, 99, 235, 0.55);
        }
      }
      .mini-fab.hidden { display: none; }
      .bar.hidden { display: none; }

      /* Quick selection bubble near mouseup */
      .sel-bubble {
        position: fixed;
        pointer-events: auto;
        display: flex;
        align-items: center;
        gap: 4px;
        background: #0f172a;
        color: #ffffff;
        border-radius: 999px;
        padding: 4px 6px;
        box-shadow: 0 8px 24px rgba(15, 23, 42, 0.3);
        z-index: 2147483647;
        animation: popIn 0.12s ease-out;
      }
      .sel-bubble.hidden { display: none; }
      .sel-bubble button {
        background: transparent;
        color: #ffffff;
        font-size: 12.5px;
        font-weight: 600;
        padding: 4px 10px;
        border-radius: 999px;
      }
      .sel-bubble button.go {
        background: #2563eb;
      }
      .sel-bubble button:hover { filter: brightness(1.12); }

      @keyframes popIn {
        from { opacity: 0; transform: translateY(4px) scale(0.95); }
        to { opacity: 1; transform: translateY(0) scale(1); }
      }
    </style>

    <div class="sel-bubble hidden" id="selBubble">
      <button class="go" id="selReadBtn">▶ Lire</button>
      <button id="selReaderBtn" title="Mode Lecture">📖</button>
    </div>

    <div class="dock hidden" id="dock">
      <div class="toast hidden" id="toast"></div>

      <div class="karaoke hidden" id="karaoke">
        <div class="karaoke-meta">
          <span id="karaokeProgress">Phrase 1 / 1</span>
          <span id="karaokeEngine">Azure IA</span>
        </div>
        <div class="karaoke-text" id="karaokeText"></div>
      </div>

      <div class="bar" id="bar">
        <span class="drag-handle" id="dragHandle" title="Déplacer">⋮⋮</span>
        <button class="btn-primary" id="playBtn">▶ Lire</button>
        <button class="btn-icon danger" id="stopBtn" title="Arrêter" disabled>⏹</button>
        <button class="btn-icon" id="prevBtn" title="Phrase précédente" disabled>⏮</button>
        <button class="btn-icon" id="nextBtn" title="Phrase suivante" disabled>⏭</button>

        <div class="divider"></div>

        <div class="speed-box" title="Vitesse de lecture (clic sur le chiffre pour préréglages)">
          <span style="font-size:13px">🐢</span>
          <input class="speed-slider" id="speedSlider" type="range" min="0.6" max="1.8" step="0.05" value="1.0" />
          <span class="speed-val" id="speedVal">1.00x</span>
        </div>

        <button class="lang-pill" id="langBtn" title="Changer la langue de lecture (Auto / FR-QC / EN)">Auto · FR</button>

        <div class="divider"></div>

        <button class="btn-icon" id="karaokeBtn" title="Afficher/masquer le texte suivi">💬</button>
        <button class="btn-icon" id="readerBtn" title="Ouvrir en Mode Lecture">📖</button>
        <button class="btn-icon" id="settingsBtn" title="Paramètres">⚙</button>
        <button class="btn-icon" id="minBtn" title="Réduire">−</button>
      </div>

      <button class="mini-fab hidden" id="miniFab" title="Ouvrir Fluovox" aria-label="Fluovox">
        <img id="miniFabImg" alt="" />
      </button>
    </div>
  `;

  document.documentElement.appendChild(host);

  // Elements
  const el = {
    dock: shadow.getElementById('dock'),
    bar: shadow.getElementById('bar'),
    miniFab: shadow.getElementById('miniFab'),
    miniFabImg: shadow.getElementById('miniFabImg'),
    dragHandle: shadow.getElementById('dragHandle'),
    playBtn: shadow.getElementById('playBtn'),
    stopBtn: shadow.getElementById('stopBtn'),
    prevBtn: shadow.getElementById('prevBtn'),
    nextBtn: shadow.getElementById('nextBtn'),
    speedSlider: shadow.getElementById('speedSlider'),
    speedVal: shadow.getElementById('speedVal'),
    langBtn: shadow.getElementById('langBtn'),
    karaokeBtn: shadow.getElementById('karaokeBtn'),
    readerBtn: shadow.getElementById('readerBtn'),
    settingsBtn: shadow.getElementById('settingsBtn'),
    minBtn: shadow.getElementById('minBtn'),
    karaoke: shadow.getElementById('karaoke'),
    karaokeProgress: shadow.getElementById('karaokeProgress'),
    karaokeEngine: shadow.getElementById('karaokeEngine'),
    karaokeText: shadow.getElementById('karaokeText'),
    toast: shadow.getElementById('toast'),
    selBubble: shadow.getElementById('selBubble'),
    selReadBtn: shadow.getElementById('selReadBtn'),
    selReaderBtn: shadow.getElementById('selReaderBtn')
  };

  if (el.miniFabImg && typeof chrome !== 'undefined' && chrome.runtime?.getURL) {
    el.miniFabImg.src = chrome.runtime.getURL('icons/icon128.png');
  }

  function tr(key) {
    const dict = STRINGS[settings.uiLanguage] || STRINGS.fr;
    return dict[key] || STRINGS.fr[key] || key;
  }

  function showToast(message, durationMs = 4200) {
    if (!message) return;
    el.toast.textContent = message;
    el.toast.classList.remove('hidden');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      el.toast.classList.add('hidden');
    }, durationMs);
  }

  function sendMsg(payload, cb) {
    if (!chrome?.runtime?.id) {
      showToast(
        settings.uiLanguage === 'en'
          ? `Extension updated — please refresh this tab (${IS_MAC ? '⌘R' : 'Ctrl+R'}).`
          : `Extension mise à jour — actualise cet onglet (${IS_MAC ? '⌘R' : 'Ctrl+R'}).`,
        6000
      );
      return;
    }
    try {
      if (cb) {
        chrome.runtime.sendMessage(payload, cb);
      } else {
        chrome.runtime.sendMessage(payload).catch(() => {});
      }
    } catch {
      showToast(
        settings.uiLanguage === 'en'
          ? `Extension updated — please refresh this tab (${IS_MAC ? '⌘R' : 'Ctrl+R'}).`
          : `Extension mise à jour — actualise cet onglet (${IS_MAC ? '⌘R' : 'Ctrl+R'}).`,
        6000
      );
    }
  }

  function hideSelectionBubble() {
    el.selBubble.classList.add('hidden');
  }

  // Prevent toolbar buttons from stealing selection/focus (CRITICAL for Google Docs & webpages!)
  shadow.addEventListener('mousedown', (e) => {
    const target = e.composedPath()[0];
    if (target && target.tagName !== 'INPUT') {
      e.preventDefault();
    }
  });

  // --- Extract text from webpage, input/textarea, or Google Docs ---
  async function grabSelectedText() {
    const isDocs = window.__liseurGDocs?.isGoogleDocs();
    if (isDocs) {
      activeFlatMap = null;
      const res = await window.__liseurGDocs.getSelectedText();
      return { text: res.text, sourceType: 'gdocs' };
    }

    // Check active input / textarea selection
    const active = document.activeElement;
    if (active && (active.tagName === 'TEXTAREA' || (active.tagName === 'INPUT' && /^(text|search|url|email)$/i.test(active.type)))) {
      const s = active.selectionStart;
      const e = active.selectionEnd;
      if (typeof s === 'number' && typeof e === 'number' && e > s) {
        activeFlatMap = null;
        return { text: active.value.slice(s, e).trim(), sourceType: 'web' };
      }
    }

    const sel = window.getSelection();
    const text = (sel?.toString() || '').trim();
    if (text) {
      const map = captureSelectionFlatMap(sel);
      return { text: map?.structuredText || text, sourceType: 'web' };
    }

    return { text: '', sourceType: 'web' };
  }

  async function triggerReadSelection() {
    hideSelectionBubble();
    const { text, sourceType } = await grabSelectedText();
    if (!text) {
      showToast(sourceType === 'gdocs' ? tr('gdocsNoSelection') : tr('noSelection'));
      return;
    }

    currentSentenceSpan = null;
    sendMsg({
      type: 'LISEUR_READ_TEXT',
      text,
      sourceType
    });
  }

  // --- Render UI ---
  function renderKaraokeSentence(sentence, wordIndex) {
    if (!sentence || !sentence.text) {
      el.karaoke.classList.add('hidden');
      return;
    }

    const showStrip = karaokeVisible && settings.showKaraokeStrip &&
      (state.status === 'playing' || state.status === 'paused' || state.status === 'loading');
    el.karaoke.classList.toggle('hidden', !showStrip);
    if (!showStrip) return;

    el.karaokeProgress.textContent = `${settings.uiLanguage === 'en' ? 'Sentence' : 'Phrase'} ${state.currentSentenceIndex + 1} / ${Math.max(1, state.totalSentences)}`;
    const engLabel = state.engineUsed === 'azure'
      ? `Azure IA · ${state.detectedLang === 'fr' ? 'FR-QC' : 'EN'}`
      : state.engineUsed === 'local'
        ? 'IA Locale'
        : (IS_MAC ? 'Voix macOS' : 'Voix système');
    el.karaokeEngine.textContent = engLabel;

    // Only rebuild spans when sentence changes
    if (el.karaokeText.dataset.sentIdx !== String(sentence.index) || el.karaokeText.dataset.sentText !== sentence.text) {
      el.karaokeText.dataset.sentIdx = String(sentence.index);
      el.karaokeText.dataset.sentText = sentence.text;
      el.karaokeText.innerHTML = '';

      const txt = sentence.text;
      const words = sentence.words || [];
      let pos = 0;
      for (const w of words) {
        if (w.start > pos) {
          el.karaokeText.appendChild(document.createTextNode(txt.slice(pos, w.start)));
        }
        const span = document.createElement('span');
        span.className = 'kw';
        span.dataset.widx = String(w.index);
        span.textContent = txt.slice(w.start, w.end);
        el.karaokeText.appendChild(span);
        pos = w.end;
      }
      if (pos < txt.length) {
        el.karaokeText.appendChild(document.createTextNode(txt.slice(pos)));
      }
    }

    // Update active/past classes fast
    const spans = el.karaokeText.querySelectorAll('.kw');
    for (const sp of spans) {
      const idx = Number(sp.dataset.widx);
      sp.classList.toggle('active', idx === wordIndex);
      sp.classList.toggle('past', wordIndex >= 0 && idx < wordIndex);
    }
  }

  function applyHostTheme() {
    const mode = settings.uiTheme || 'auto';
    if (mode === 'dark' || mode === 'light') {
      host.setAttribute('data-theme', mode);
    } else {
      host.removeAttribute('data-theme');
    }
  }

  function renderUI() {
    applyHostTheme();
    el.dock.classList.toggle('hidden', !settings.showFloatingBar);
    el.bar.classList.toggle('hidden', isMinimized);
    el.miniFab.classList.toggle('hidden', !isMinimized);

    const active = state.status === 'playing' || state.status === 'paused' || state.status === 'loading';
    el.miniFab.classList.toggle('playing', state.status === 'playing');
    const rawOpacity = Number(settings.collapsedBarOpacity);
    const fabOpacity = Number.isFinite(rawOpacity)
      ? Math.round(Math.min(1, Math.max(0.2, rawOpacity)) * 100) / 100
      : 0.55;
    el.miniFab.style.setProperty('--fv-fab-opacity', String(fabOpacity));

    if (state.status === 'loading') {
      el.playBtn.textContent = `⏳ ${tr('loading')}`;
      el.playBtn.classList.add('playing');
    } else if (state.status === 'playing') {
      el.playBtn.textContent = `⏸ ${tr('pause')}`;
      el.playBtn.classList.add('playing');
    } else if (state.status === 'paused') {
      el.playBtn.textContent = `▶ ${tr('resume')}`;
      el.playBtn.classList.remove('playing');
    } else {
      el.playBtn.textContent = `▶ ${tr('listen')}`;
      el.playBtn.classList.remove('playing');
    }

    el.selReadBtn.textContent = `▶ ${tr('listen')}`;
    el.stopBtn.disabled = !active;
    el.prevBtn.disabled = !active || state.currentSentenceIndex <= 0;
    el.nextBtn.disabled = !active || state.currentSentenceIndex + 1 >= state.totalSentences;

    el.stopBtn.title = tr('stop');
    el.prevBtn.title = tr('prev');
    el.nextBtn.title = tr('next');
    el.readerBtn.title = tr('reader');
    el.settingsBtn.title = tr('settings');
    el.karaokeBtn.title = tr('karaokeToggle');
    el.karaokeBtn.classList.toggle('active', karaokeVisible);
    el.minBtn.title = tr('minimize');
    el.miniFab.title = tr('expand');

    const speed = Number(state.speed || 1.0);
    el.speedSlider.value = String(speed);
    el.speedVal.textContent = `${speed.toFixed(2)}x`;

    const mode = state.languageMode || 'auto';
    if (mode === 'auto') {
      el.langBtn.textContent = `${tr('auto')} · ${state.detectedLang === 'en' ? 'EN' : 'FR-QC'}`;
    } else if (mode === 'fr') {
      el.langBtn.textContent = `⚜️ ${tr('fr')}`;
    } else {
      el.langBtn.textContent = `🌐 ${tr('en')}`;
    }

    if (state.notice) {
      showToast(state.notice, 6000);
    }

    if (active && state.currentSentence) {
      renderKaraokeSentence(state.currentSentence, state.currentWordIndex);
      updateInlineHighlight(state.currentSentence, state.currentWordIndex);
    } else {
      el.karaoke.classList.add('hidden');
      clearInlineHighlights();
      currentSentenceSpan = null;
    }
  }

  // --- Button Handlers ---
  el.playBtn.addEventListener('click', async () => {
    if (state.status === 'playing') {
      sendMsg({ type: 'LISEUR_PAUSE' });
    } else if (state.status === 'paused') {
      sendMsg({ type: 'LISEUR_RESUME' });
    } else {
      await triggerReadSelection();
    }
  });

  el.stopBtn.addEventListener('click', () => {
    sendMsg({ type: 'LISEUR_STOP' });
  });

  el.prevBtn.addEventListener('click', () => {
    sendMsg({ type: 'LISEUR_PREV_SENTENCE' });
  });

  el.nextBtn.addEventListener('click', () => {
    sendMsg({ type: 'LISEUR_NEXT_SENTENCE' });
  });

  el.speedSlider.addEventListener('input', () => {
    const val = Number(el.speedSlider.value);
    el.speedVal.textContent = `${val.toFixed(2)}x`;
  });

  el.speedSlider.addEventListener('change', () => {
    const val = Number(el.speedSlider.value);
    state.speed = val;
    sendMsg({ type: 'LISEUR_SET_SPEED', speed: val });
  });

  // Clicking the speed value cycles through student-friendly presets (0.75 -> 0.90 -> 1.00 -> 1.20)
  el.speedVal.addEventListener('click', () => {
    const cur = Number(state.speed || 1.0);
    const next = SPEED_PRESETS.find((p) => p > cur + 0.02) || SPEED_PRESETS[0];
    state.speed = next;
    el.speedSlider.value = String(next);
    el.speedVal.textContent = `${next.toFixed(2)}x`;
    sendMsg({ type: 'LISEUR_SET_SPEED', speed: next });
  });

  el.langBtn.addEventListener('click', () => {
    const order = ['auto', 'fr', 'en'];
    const nextMode = order[(order.indexOf(state.languageMode || 'auto') + 1) % order.length];
    state.languageMode = nextMode;
    renderUI();
    sendMsg({ type: 'LISEUR_SET_LANG_MODE', mode: nextMode });
  });

  el.karaokeBtn.addEventListener('click', () => {
    karaokeVisible = !karaokeVisible;
    renderUI();
  });

  el.readerBtn.addEventListener('click', async () => {
    const { text } = await grabSelectedText();
    sendMsg({
      type: 'LISEUR_OPEN_READER',
      text: text || (state.currentSentence ? state.currentSentence.text : '')
    });
  });

  el.settingsBtn.addEventListener('click', () => {
    sendMsg({ type: 'LISEUR_OPEN_OPTIONS' });
  });

  let suppressFabClickUntil = 0;

  function clampDockToViewport() {
    const rect = el.dock.getBoundingClientRect();
    const minLeftPad = 8;
    if (rect.width > 0 && rect.left < minLeftPad) {
      const maxRight = Math.max(8, Math.round(window.innerWidth - rect.width - minLeftPad));
      el.dock.style.right = `${maxRight}px`;
    }
    if (rect.height > 0 && rect.top < 8) {
      const maxBottom = Math.max(8, Math.round(window.innerHeight - rect.height - 8));
      el.dock.style.bottom = `${maxBottom}px`;
    }
  }

  function setMinimized(next, persist = true) {
    isMinimized = Boolean(next);
    settings.barMinimized = isMinimized;
    renderUI();
    if (!isMinimized) {
      clampDockToViewport();
    }
    if (persist) {
      sendMsg({ type: 'LISEUR_SET_BAR_MINIMIZED', minimized: isMinimized });
    }
  }

  el.minBtn.addEventListener('click', () => {
    setMinimized(true);
  });

  el.miniFab.addEventListener('click', (e) => {
    if (Date.now() < suppressFabClickUntil) {
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    setMinimized(false);
  });

  el.selReadBtn.addEventListener('click', triggerReadSelection);
  el.selReaderBtn.addEventListener('click', async () => {
    hideSelectionBubble();
    const { text } = await grabSelectedText();
    if (text) {
      sendMsg({ type: 'LISEUR_OPEN_READER', text });
    }
  });

  const listenerAbort = new AbortController();

  // --- Floating Selection Bubble on mouseup (web pages) ---
  document.addEventListener('mouseup', (e) => {
    if (!settings.showSelectionBubble || !settings.showFloatingBar) return;
    if (host.contains(e.target)) return;
    if (window.__liseurGDocs?.isGoogleDocs()) return; // Docs uses canvas; floating pill handles it cleanly

    setTimeout(() => {
      const sel = window.getSelection();
      const txt = (sel?.toString() || '').trim();
      if (txt.length >= 2 && sel.rangeCount > 0) {
        const rect = sel.getRangeAt(0).getBoundingClientRect();
        if (rect.width > 0 || rect.height > 0) {
          const top = Math.max(10, rect.top - 44);
          const left = Math.min(window.innerWidth - 150, Math.max(10, rect.left + rect.width / 2 - 55));
          el.selBubble.style.top = `${top}px`;
          el.selBubble.style.left = `${left}px`;
          el.selBubble.classList.remove('hidden');
          return;
        }
      }
      hideSelectionBubble();
    }, 20);
  }, { signal: listenerAbort.signal });

  document.addEventListener('mousedown', (e) => {
    if (!host.contains(e.target)) {
      hideSelectionBubble();
    }
  }, { signal: listenerAbort.signal });

  let lastShortcutTs = 0;

  function triggerReadOrToggleFromShortcut() {
    const now = Date.now();
    if (now - lastShortcutTs < 350) return;
    lastShortcutTs = now;
    if (state.status === 'playing') {
      sendMsg({ type: 'LISEUR_PAUSE' });
    } else if (state.status === 'paused') {
      sendMsg({ type: 'LISEUR_RESUME' });
    } else {
      triggerReadSelection();
    }
  }

  // Cross-platform keyboard shortcuts (capture phase + empty e.code fallback for GoogleBook/Android)
  // Supported: Alt+R (Read/Relire — conflict-free on GoogleBook/ChromeOS/Windows),
  //            Alt+Space (Option+Space on Mac), Alt+Shift+L / P / S, and Ctrl+Shift+Y.
  function handleShortcutKeydown(e) {
    if (e.isComposing) return;
    if (typeof e.getModifierState === 'function' && e.getModifierState('AltGraph')) return;

    const keyLower = (e.key || '').toLowerCase();
    const isSpace = e.code === 'Space' || e.key === ' ' || e.key === '\u00a0' || e.keyCode === 32;
    const isKey = (ch) => e.code === `Key${ch.toUpperCase()}` || keyLower === ch.toLowerCase();

    const activeEl = document.activeElement;
    const tag = activeEl?.tagName;
    const isEditable = Boolean(
      tag === 'INPUT' || tag === 'TEXTAREA' || activeEl?.isContentEditable
    );
    const hasStandardSel = (window.getSelection()?.toString() || '').trim().length > 0;
    const isDocs = Boolean(window.__liseurGDocs?.isGoogleDocs());
    const canTriggerQuick = hasStandardSel || isDocs || !isEditable;

    // 1) Alt + Space OR Alt + R (Read / Pause / Resume)
    if (e.altKey && !e.metaKey && !e.ctrlKey && !e.shiftKey && (isSpace || isKey('r'))) {
      if (canTriggerQuick || state.status === 'playing' || state.status === 'paused') {
        e.preventDefault();
        e.stopPropagation();
        triggerReadOrToggleFromShortcut();
      }
      return;
    }

    // 2) Alt + Shift + L  OR  Ctrl + Shift + Y (Read selection — works even if chrome.commands doesn't fire)
    const isAltShiftL = e.altKey && e.shiftKey && !e.ctrlKey && !e.metaKey && isKey('l');
    const isCtrlShiftY = e.ctrlKey && e.shiftKey && !e.altKey && !e.metaKey && isKey('y');
    if (isAltShiftL || isCtrlShiftY) {
      e.preventDefault();
      e.stopPropagation();
      const now = Date.now();
      if (now - lastShortcutTs < 350) return;
      lastShortcutTs = now;
      triggerReadSelection();
      return;
    }

    // 3) Alt + Shift + P (Pause / Resume)
    if (e.altKey && e.shiftKey && !e.ctrlKey && !e.metaKey && isKey('p')) {
      e.preventDefault();
      e.stopPropagation();
      const now = Date.now();
      if (now - lastShortcutTs < 350) return;
      lastShortcutTs = now;
      if (state.status === 'playing') sendMsg({ type: 'LISEUR_PAUSE' });
      else if (state.status === 'paused') sendMsg({ type: 'LISEUR_RESUME' });
      return;
    }

    // 4) Alt + Shift + S (Stop)
    if (e.altKey && e.shiftKey && !e.ctrlKey && !e.metaKey && isKey('s')) {
      e.preventDefault();
      e.stopPropagation();
      const now = Date.now();
      if (now - lastShortcutTs < 350) return;
      lastShortcutTs = now;
      sendMsg({ type: 'LISEUR_STOP' });
    }
  }

  window.addEventListener('keydown', handleShortcutKeydown, { capture: true, signal: listenerAbort.signal });

  // Inside Google Docs, keystrokes fire inside the same-origin hidden editor iframe
  if (window.__liseurGDocs?.isGoogleDocs()) {
    const attachDocsIframeShortcuts = () => {
      try {
        const iframe = document.querySelector('.docs-texteventtarget-iframe');
        const doc = iframe?.contentDocument;
        if (doc && !doc.__fluovoxShortcutBound) {
          doc.__fluovoxShortcutBound = true;
          doc.addEventListener('keydown', handleShortcutKeydown, { capture: true, signal: listenerAbort.signal });
          return true;
        }
      } catch {
        // cross-origin or not ready yet
      }
      return false;
    };
    if (!attachDocsIframeShortcuts()) {
      setTimeout(attachDocsIframeShortcuts, 1500);
      setTimeout(attachDocsIframeShortcuts, 4000);
    }
  }

  // --- Dragging the Floating Dock (works on both expanded drag handle AND collapsed orb) ---
  function persistDockPosition() {
    const right = parseInt(el.dock.style.right || '24', 10);
    const bottom = parseInt(el.dock.style.bottom || '24', 10);
    settings.barPosition = { right, bottom };
    if (typeof chrome !== 'undefined' && chrome.storage?.local?.get) {
      chrome.storage.local.get('liseurSettings', (res) => {
        const cur = res?.liseurSettings || {};
        chrome.storage.local.set({ liseurSettings: { ...cur, barPosition: { right, bottom } } });
      });
    }
  }

  function bindDockDrag(handleEl, { thresholdPx = 0, isFab = false } = {}) {
    let activePointerId = null;
    let dragStartX = 0, dragStartY = 0, startRight = 24, startBottom = 24;
    let moved = false;

    handleEl.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      activePointerId = e.pointerId;
      moved = thresholdPx === 0;
      dragStartX = e.clientX;
      dragStartY = e.clientY;
      const rect = el.dock.getBoundingClientRect();
      startRight = Math.round(window.innerWidth - rect.right);
      startBottom = Math.round(window.innerHeight - rect.bottom);
      try {
        handleEl.setPointerCapture(e.pointerId);
      } catch {
        // Synthetic pointer events in tests may not have an active pointerId
      }
    });

    handleEl.addEventListener('pointermove', (e) => {
      if (activePointerId !== e.pointerId) return;
      const dx = e.clientX - dragStartX;
      const dy = e.clientY - dragStartY;
      if (!moved) {
        if (Math.hypot(dx, dy) < thresholdPx) return;
        moved = true;
        if (isFab) handleEl.classList.add('dragging');
      }
      const maxRight = Math.max(8, window.innerWidth - (isFab ? 54 : 120));
      const maxBottom = Math.max(8, window.innerHeight - (isFab ? 54 : 60));
      const nextRight = Math.round(Math.max(8, Math.min(maxRight, startRight - dx)));
      const nextBottom = Math.round(Math.max(8, Math.min(maxBottom, startBottom - dy)));
      el.dock.style.right = `${nextRight}px`;
      el.dock.style.bottom = `${nextBottom}px`;
    });

    const finishDrag = (e) => {
      if (activePointerId !== e.pointerId) return;
      activePointerId = null;
      if (isFab) handleEl.classList.remove('dragging');
      try {
        if (handleEl.hasPointerCapture?.(e.pointerId)) {
          handleEl.releasePointerCapture(e.pointerId);
        }
      } catch {
        // ignore
      }
      if (moved) {
        if (isFab) {
          suppressFabClickUntil = Date.now() + 250;
        }
        persistDockPosition();
      }
    };

    handleEl.addEventListener('pointerup', finishDrag);
    handleEl.addEventListener('pointercancel', finishDrag);
  }

  bindDockDrag(el.dragHandle, { thresholdPx: 0, isFab: false });
  bindDockDrag(el.miniFab, { thresholdPx: 5, isFab: true });

  // --- Listen to Background State & Word Ticks ---
  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (!msg) return;

    if (msg.type === 'LISEUR_GET_SYSTEM_THEME') {
      const dark = Boolean(window.matchMedia?.('(prefers-color-scheme: dark)').matches);
      sendResponse({ ok: true, dark });
      return;
    }

    if (msg.type === 'LISEUR_STATE_UPDATE' && msg.state) {
      state = { ...state, ...msg.state };
      renderUI();
    } else if (msg.type === 'LISEUR_WORD_TICK') {
      if (state.currentSentence && msg.sentenceIndex === state.currentSentenceIndex) {
        state.currentWordIndex = msg.wordIndex;
        renderKaraokeSentence(state.currentSentence, msg.wordIndex);
        updateInlineHighlight(state.currentSentence, msg.wordIndex);
      }
    } else if (msg.type === 'LISEUR_TRIGGER_READ_SELECTION') {
      const now = Date.now();
      if (now - lastShortcutTs >= 350) {
        lastShortcutTs = now;
        triggerReadSelection();
      }
    } else if (msg.type === 'LISEUR_SETTINGS_SYNC' && msg.settings) {
      settings = { ...settings, ...msg.settings };
      if (typeof settings.barMinimized === 'boolean') {
        isMinimized = settings.barMinimized;
      }
      renderUI();
    } else if (msg.type === 'LISEUR_TOGGLE_BAR') {
      settings.showFloatingBar = true;
      setMinimized(!isMinimized);
    }
  });

  // Register cleanup so extension reloads seamlessly replace this instance without requiring tab refresh
  window.__liseurFloatingBarCleanup = () => {
    listenerAbort.abort();
    clearInlineHighlights();
    host.remove();
  };

  // Sync observed system color-scheme so extension popup/sidepanel match even if
  // Chrome's popup host doesn't forward prefers-color-scheme: dark (e.g. Android Desktop).
  try {
    const darkMql = window.matchMedia?.('(prefers-color-scheme: dark)');
    if (darkMql && typeof chrome !== 'undefined' && chrome.storage?.local?.set) {
      const syncDark = (isDark) => {
        chrome.storage.local.set({ fluovoxSystemDark: Boolean(isDark) }).catch?.(() => {});
      };
      syncDark(darkMql.matches);
      darkMql.addEventListener?.('change', (e) => syncDark(e.matches), { signal: listenerAbort.signal });
    }
  } catch {
    // ignore
  }

  // Fast local hydrate (<1ms) so collapsed state & position render immediately with zero flash
  if (typeof chrome !== 'undefined' && chrome.storage?.local?.get) {
    chrome.storage.local.get('liseurSettings', (res) => {
      const local = res?.liseurSettings;
      if (local && typeof local === 'object') {
        settings = { ...settings, ...local };
        if (typeof local.barMinimized === 'boolean') {
          isMinimized = local.barMinimized;
        }
        if (local.barPosition) {
          el.dock.style.right = `${local.barPosition.right ?? 24}px`;
          el.dock.style.bottom = `${local.barPosition.bottom ?? 24}px`;
        }
      }
      renderUI();
    });
  } else {
    renderUI();
  }

  // Initial sync with background service worker (live playback state & managed policies)
  sendMsg({ type: 'LISEUR_GET_STATE' }, (resp) => {
    if (chrome.runtime.lastError || !resp?.ok) return;
    if (resp.settings) {
      settings = { ...settings, ...resp.settings };
      if (typeof settings.barMinimized === 'boolean') {
        isMinimized = settings.barMinimized;
      }
      if (settings.barPosition) {
        el.dock.style.right = `${settings.barPosition.right ?? 24}px`;
        el.dock.style.bottom = `${settings.barPosition.bottom ?? 24}px`;
      }
    }
    if (resp.state) {
      state = { ...state, ...resp.state };
    }
    renderUI();
  });
})();
