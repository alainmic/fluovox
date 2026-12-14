/**
 * Fluovox — Interactive Digital Workbook Answering Controller (Phase 2)
 *
 * Adds click-to-type answer boxes (wired directly to Fluovox's offline FR-QC / EN
 * phonetic word predictor + homophone clues + listen-to-my-answer), ✓/✗/○ checkbox
 * stamps, translucent study highlights, undo, automatic IndexedDB persistence, and
 * 100% local offline filled-PDF export (full workbook OR annotated pages only).
 */

import {
  createAnnotationId,
  normalizeAnnotation,
  isNonEmptyAnnotation,
  getAnnotatedPageNumbers,
  countAnnotations,
  saveWorkbookAnnotations,
  loadWorkbookAnnotations
} from '../shared/pdf-annotations.js';
import { exportAnnotatedPdfBytes } from '../shared/pdf-export.js';

const INK_COLORS = ['#1d4ed8', '#0f172a', '#dc2626', '#15803d'];
const HL_COLORS = ['#fde047', '#86efac', '#f9a8d4', '#93c5fd'];

export function createPdfAnnotator({
  getPdfDoc,
  getPdfScale,
  getPdfTitle,
  getWorkbookKey,
  getCurrentPage,
  getPageSlots,
  getUiLang,
  getSettings,
  getLanguageMode,
  showNotice,
  onModeChanged
}) {
  const dom = {
    toggleBtn: document.getElementById('annotateModeBtn'),
    toolbar: document.getElementById('annToolbar'),
    toolBtns: [...document.querySelectorAll('.ann-tool-btn')],
    swatchWrap: document.getElementById('annSwatches'),
    fontWrap: document.getElementById('annFontWrap'),
    fontDownBtn: document.getElementById('annFontDownBtn'),
    fontSizeLabel: document.getElementById('annFontSizeLabel'),
    fontUpBtn: document.getElementById('annFontUpBtn'),
    undoBtn: document.getElementById('annUndoBtn'),
    clearPageBtn: document.getElementById('annClearPageBtn'),
    saveStatus: document.getElementById('annSaveStatus'),
    exportPagesBtn: document.getElementById('annExportPagesBtn'),
    exportFullBtn: document.getElementById('annExportFullBtn'),
    waPopup: document.getElementById('readerWaPopup'),
    waHead: document.getElementById('readerWaHead'),
    waCloseBtn: document.getElementById('readerWaCloseBtn'),
    waList: document.getElementById('readerWaList')
  };

  let active = false;
  let tool = 'text'; // 'text' | 'check' | 'cross' | 'circle' | 'highlight'
  let inkColor = INK_COLORS[0];
  let hlColor = HL_COLORS[0];
  let fontSize = 13; // PDF pt

  // Map<pageNum, Array<Annotation>>
  let pagesData = {};
  let undoStack = []; // Array<{ pagesSnapshot }>
  let saveTimer = null;
  let focusedAnnId = null;

  // Phonetic writing helper state for active answer textarea
  let activeTextarea = null;
  let waPredictions = [];
  let waWordBounds = null;
  let waLang = 'fr';
  let waQuerySeq = 0;
  let waHoverTimer = null;

  const isEn = () => getUiLang() === 'en';

  function clonePages(map) {
    return JSON.parse(JSON.stringify(map || {}));
  }

  function pushUndo() {
    undoStack.push(clonePages(pagesData));
    if (undoStack.length > 35) undoStack.shift();
    updateToolbarState();
  }

  function getPageList(pageNum) {
    if (!Array.isArray(pagesData[pageNum])) pagesData[pageNum] = [];
    return pagesData[pageNum];
  }

  function scheduleSave() {
    const key = getWorkbookKey();
    if (!key) return;
    if (dom.saveStatus) {
      dom.saveStatus.textContent = isEn() ? 'Saving…' : 'Enregistrement…';
    }
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(async () => {
      saveTimer = null;
      await saveWorkbookAnnotations(key, pagesData);
      if (dom.saveStatus) {
        dom.saveStatus.textContent = isEn() ? '✓ Saved locally' : '✓ Enregistré';
      }
      updateToolbarState();
    }, 280);
  }

  function renderSwatches() {
    if (!dom.swatchWrap) return;
    dom.swatchWrap.innerHTML = '';
    const palette = tool === 'highlight' ? HL_COLORS : INK_COLORS;
    const current = tool === 'highlight' ? hlColor : inkColor;
    for (const hex of palette) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `ann-swatch${hex === current ? ' active' : ''}`;
      btn.style.background = hex;
      btn.title = hex;
      btn.dataset.color = hex;
      btn.addEventListener('click', () => {
        if (tool === 'highlight') hlColor = hex;
        else inkColor = hex;
        renderSwatches();
        // If a text answer box is currently focused, update its ink color live
        if (focusedAnnId && tool !== 'highlight') {
          updateAnnotationColor(focusedAnnId, hex);
        }
      });
      dom.swatchWrap.appendChild(btn);
    }
  }

  function updateAnnotationColor(annId, hex) {
    for (const [pnoStr, list] of Object.entries(pagesData)) {
      const ann = list.find((a) => a.id === annId);
      if (ann) {
        pushUndo();
        ann.color = hex;
        renderPageLayer(Number(pnoStr), { preserveFocusId: annId });
        scheduleSave();
        break;
      }
    }
  }

  function updateToolbarState() {
    const hasPdf = Boolean(getPdfDoc());
    const total = countAnnotations(pagesData);
    const annPages = getAnnotatedPageNumbers(pagesData);

    if (dom.toggleBtn) {
      dom.toggleBtn.classList.toggle('active-toggle', active);
      const base = isEn() ? '✏️ Answer' : '✏️ Répondre';
      dom.toggleBtn.textContent = total > 0 ? `${base} (${total})` : base;
    }

    if (dom.toolbar) {
      dom.toolbar.classList.toggle('show', hasPdf && active);
    }

    for (const btn of dom.toolBtns) {
      btn.classList.toggle('active-toggle', btn.dataset.tool === tool);
    }

    if (dom.fontWrap) {
      dom.fontWrap.style.display = tool === 'text' ? 'inline-flex' : 'none';
    }
    if (dom.fontSizeLabel) {
      dom.fontSizeLabel.textContent = `${fontSize}pt`;
    }
    if (dom.undoBtn) {
      dom.undoBtn.disabled = undoStack.length === 0;
    }
    if (dom.clearPageBtn) {
      const curList = (pagesData[getCurrentPage()] || []).filter(isNonEmptyAnnotation);
      dom.clearPageBtn.disabled = curList.length === 0;
    }
    if (dom.exportPagesBtn) {
      dom.exportPagesBtn.disabled = annPages.length === 0;
      dom.exportPagesBtn.textContent = isEn()
        ? `📄 Export answered (${annPages.length}p)`
        : `📄 Pages répondues (${annPages.length} p.)`;
    }
    if (dom.exportFullBtn) {
      dom.exportFullBtn.disabled = !hasPdf;
      dom.exportFullBtn.textContent = isEn() ? '💾 Save full PDF' : '💾 PDF complet';
    }
  }

  function applyLayerInteractivity() {
    const slots = getPageSlots();
    for (const entry of slots.values()) {
      if (!entry.annLayer) continue;
      entry.annLayer.classList.toggle('editing', active);
      entry.annLayer.dataset.tool = tool;
    }
  }

  function setActive(nextActive) {
    const val = Boolean(nextActive);
    if (active === val) {
      updateToolbarState();
      return;
    }
    active = val;
    if (!active) {
      hideWaPopup();
      focusedAnnId = null;
      activeTextarea = null;
      pruneEmptyTextBoxes();
    }
    applyLayerInteractivity();
    updateToolbarState();
    onModeChanged?.(active);
  }

  function setTool(nextTool) {
    tool = nextTool;
    renderSwatches();
    applyLayerInteractivity();
    updateToolbarState();
  }

  function pruneEmptyTextBoxes() {
    let changed = false;
    for (const [pnoStr, list] of Object.entries(pagesData)) {
      const before = list.length;
      const kept = list.filter((a) => a.kind !== 'text' || Boolean(a.text.trim()) || a.id === focusedAnnId);
      if (kept.length !== before) {
        pagesData[pnoStr] = kept;
        renderPageLayer(Number(pnoStr));
        changed = true;
      }
    }
    if (changed) updateToolbarState();
  }

  // =========================================================================
  // PHONETIC WRITING HELPER POPUP (WIRED TO FLUOVOX OFFLINE ENGINE)
  // =========================================================================

  function hideWaPopup() {
    if (dom.waPopup) dom.waPopup.classList.remove('show');
    waPredictions = [];
    if (waHoverTimer) {
      clearTimeout(waHoverTimer);
      waHoverTimer = null;
    }
  }

  function getWordAtCaret(textarea) {
    const pos = textarea.selectionStart ?? 0;
    const val = textarea.value || '';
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
      lang: waLang
    }).catch(() => {});
  }

  function positionWaPopup(textarea) {
    if (!dom.waPopup || !textarea) return;
    const rect = textarea.getBoundingClientRect();
    const popupH = 230;
    const spaceBelow = window.innerHeight - rect.bottom;
    const top = spaceBelow >= popupH
      ? Math.min(window.innerHeight - 54, rect.bottom + 6)
      : Math.max(10, rect.top - Math.min(popupH, rect.top - 10));
    const left = Math.max(10, Math.min(window.innerWidth - 340, rect.left));
    dom.waPopup.style.top = `${top}px`;
    dom.waPopup.style.left = `${left}px`;
  }

  function insertWaWord(displayWord) {
    if (!activeTextarea || !waWordBounds) return;
    const val = activeTextarea.value || '';
    const before = val.slice(0, waWordBounds.start);
    const after = val.slice(waWordBounds.end);
    const needsSpace = !after || !/^[\s.,!?;:]/.test(after);
    const inserted = displayWord + (needsSpace ? ' ' : '');
    activeTextarea.value = before + inserted + after;
    const nextPos = before.length + inserted.length;
    activeTextarea.focus();
    activeTextarea.setSelectionRange(nextPos, nextPos);
    activeTextarea.dispatchEvent(new Event('input', { bubbles: true }));
    hideWaPopup();
  }

  function renderWaPopup(predictions) {
    waPredictions = predictions;
    if (!dom.waPopup || !dom.waList || !predictions.length || !activeTextarea) {
      hideWaPopup();
      return;
    }

    if (dom.waHead) {
      dom.waHead.textContent = `Fluovox · ${waLang === 'en' ? 'EN (ESL)' : 'FR-QC'}`;
    }
    dom.waList.innerHTML = '';

    const s = getSettings?.() || {};
    predictions.forEach((item, idx) => {
      const row = document.createElement('div');
      row.className = 'rwa-item';

      const num = document.createElement('span');
      num.className = 'rwa-num';
      num.textContent = String(idx + 1);

      const w = document.createElement('span');
      w.className = 'rwa-word';
      w.textContent = item.displayWord;

      const clue = document.createElement('span');
      clue.className = 'rwa-clue';
      clue.textContent = item.icon || item.clue ? `${item.icon ? item.icon + ' ' : ''}${item.clue}` : '';

      const spk = document.createElement('button');
      spk.type = 'button';
      spk.className = 'rwa-spk';
      spk.textContent = '🔊';
      spk.title = isEn() ? 'Hear this word' : 'Écouter ce mot';
      spk.addEventListener('click', (e) => {
        e.stopPropagation();
        speakCandidate(item.word);
      });

      row.addEventListener('click', () => insertWaWord(item.displayWord));
      row.addEventListener('mouseenter', () => {
        if (s.speakCandidateOnHover === false) return;
        if (waHoverTimer) clearTimeout(waHoverTimer);
        waHoverTimer = setTimeout(() => speakCandidate(item.word), 340);
      });
      row.addEventListener('mouseleave', () => {
        if (waHoverTimer) {
          clearTimeout(waHoverTimer);
          waHoverTimer = null;
        }
      });

      row.append(num, w, clue, spk);
      dom.waList.appendChild(row);
    });

    positionWaPopup(activeTextarea);
    dom.waPopup.classList.add('show');
  }

  function requestWaPredictions(textarea) {
    const s = getSettings?.() || {};
    if (s.enableWritingAssist === false || !chrome?.runtime?.id) {
      hideWaPopup();
      return;
    }
    const { word, start, end } = getWordAtCaret(textarea);
    waWordBounds = { start, end };
    if (word.length < 2) {
      hideWaPopup();
      return;
    }
    const seq = ++waQuerySeq;
    const langMode = getLanguageMode?.() || s.languageMode || 'auto';
    chrome.runtime.sendMessage(
      {
        type: 'LISEUR_PREDICT_WORD',
        query: word,
        context: (textarea.value || '').slice(Math.max(0, start - 140), end),
        lang: langMode,
        limit: 5
      },
      (resp) => {
        if (chrome.runtime.lastError || seq !== waQuerySeq || !resp?.ok) return;
        waLang = resp.lang || 'fr';
        renderWaPopup(resp.predictions || []);
      }
    );
  }

  function maybeEchoSentence(textarea) {
    const s = getSettings?.() || {};
    if (!s.echoSentenceOnPeriod || !chrome?.runtime?.id) return;
    const pos = textarea.selectionStart ?? 0;
    const before = (textarea.value || '').slice(0, pos);
    if (!/[.!?]\s$/.test(before)) return;
    const match = before.trim().match(/([^.!?\n]+[.!?])$/);
    if (match && match[1].trim().length >= 3) {
      const langMode = getLanguageMode?.() || 'auto';
      chrome.runtime.sendMessage({
        type: 'LISEUR_READ_TEXT',
        text: match[1].trim(),
        sourceType: 'web',
        overrideLang: langMode === 'auto' ? null : langMode
      }).catch(() => {});
    }
  }

  if (dom.waPopup) {
    dom.waPopup.addEventListener('mousedown', (e) => e.preventDefault());
  }
  dom.waCloseBtn?.addEventListener('click', hideWaPopup);

  // =========================================================================
  // PER-PAGE ANNOTATION LAYER RENDERING & INTERACTIONS
  // =========================================================================

  function autoResizeTextarea(ta) {
    ta.style.height = 'auto';
    ta.style.height = `${Math.max(20, ta.scrollHeight)}px`;
  }

  function deleteAnnotation(pageNum, annId) {
    const list = getPageList(pageNum);
    const idx = list.findIndex((a) => a.id === annId);
    if (idx === -1) return;
    pushUndo();
    list.splice(idx, 1);
    if (focusedAnnId === annId) {
      focusedAnnId = null;
      activeTextarea = null;
      hideWaPopup();
    }
    renderPageLayer(pageNum);
    scheduleSave();
    updateToolbarState();
  }

  function attachDragBehavior(handleEl, pageNum, ann, wrapperEl) {
    handleEl.addEventListener('mousedown', (e) => {
      if (e.button !== 0 || !active) return;
      e.preventDefault();
      e.stopPropagation();
      const scale = getPdfScale();
      const startClientX = e.clientX;
      const startClientY = e.clientY;
      const origX = ann.x;
      const origY = ann.y;
      let moved = false;

      const onMove = (mv) => {
        const dx = (mv.clientX - startClientX) / scale;
        const dy = (mv.clientY - startClientY) / scale;
        if (!moved && Math.hypot(dx, dy) >= 2) {
          pushUndo();
          moved = true;
        }
        if (moved) {
          ann.x = Math.max(0, origX + dx);
          ann.y = Math.max(0, origY + dy);
          if (ann.kind === 'stamp') {
            wrapperEl.style.left = `${(ann.x - ann.size * 0.65) * scale}px`;
            wrapperEl.style.top = `${(ann.y - ann.size * 0.65) * scale}px`;
          } else {
            wrapperEl.style.left = `${ann.x * scale}px`;
            wrapperEl.style.top = `${ann.y * scale}px`;
          }
          if (activeTextarea && ann.id === focusedAnnId) positionWaPopup(activeTextarea);
        }
      };

      const onUp = () => {
        window.removeEventListener('mousemove', onMove);
        window.removeEventListener('mouseup', onUp);
        if (moved) scheduleSave();
      };

      window.addEventListener('mousemove', onMove);
      window.addEventListener('mouseup', onUp);
    });
  }

  function renderStampSvg(symbol, color) {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('width', '100%');
    svg.setAttribute('height', '100%');
    svg.style.display = 'block';

    if (symbol === 'cross') {
      const p = document.createElementNS(ns, 'path');
      p.setAttribute('d', 'M5 5 L19 19 M19 5 L5 19');
      p.setAttribute('stroke', color);
      p.setAttribute('stroke-width', '3');
      p.setAttribute('stroke-linecap', 'round');
      p.setAttribute('fill', 'none');
      svg.appendChild(p);
    } else if (symbol === 'circle') {
      const c = document.createElementNS(ns, 'circle');
      c.setAttribute('cx', '12');
      c.setAttribute('cy', '12');
      c.setAttribute('r', '8.5');
      c.setAttribute('stroke', color);
      c.setAttribute('stroke-width', '2.6');
      c.setAttribute('fill', 'none');
      svg.appendChild(c);
    } else {
      const p = document.createElementNS(ns, 'path');
      p.setAttribute('d', 'M4.5 12.8 L9.8 18.2 L19.8 6.2');
      p.setAttribute('stroke', color);
      p.setAttribute('stroke-width', '3');
      p.setAttribute('stroke-linecap', 'round');
      p.setAttribute('stroke-linejoin', 'round');
      p.setAttribute('fill', 'none');
      svg.appendChild(p);
    }
    return svg;
  }

  function renderPageLayer(pageNum, { focusId = null, preserveFocusId = null } = {}) {
    const entry = getPageSlots().get(pageNum);
    if (!entry?.annLayer) return;
    const layer = entry.annLayer;
    const scale = getPdfScale();
    const list = pagesData[pageNum] || [];

    layer.innerHTML = '';
    layer.classList.toggle('editing', active);
    layer.dataset.tool = tool;

    for (const ann of list) {
      if (ann.kind === 'highlight') {
        const div = document.createElement('div');
        div.className = 'ann-highlight';
        div.dataset.annId = ann.id;
        div.style.left = `${ann.x * scale}px`;
        div.style.top = `${ann.y * scale}px`;
        div.style.width = `${ann.w * scale}px`;
        div.style.height = `${ann.h * scale}px`;
        div.style.background = ann.color;

        const del = document.createElement('button');
        del.type = 'button';
        del.className = 'ann-mini-del';
        del.textContent = '✕';
        del.title = isEn() ? 'Remove highlight' : 'Supprimer le surlignage';
        del.addEventListener('mousedown', (e) => e.stopPropagation());
        del.addEventListener('click', (e) => {
          e.stopPropagation();
          deleteAnnotation(pageNum, ann.id);
        });
        div.appendChild(del);
        layer.appendChild(div);
        continue;
      }

      if (ann.kind === 'stamp') {
        const boxSize = ann.size * 1.3;
        const div = document.createElement('div');
        div.className = 'ann-stamp';
        div.dataset.annId = ann.id;
        div.style.left = `${(ann.x - boxSize / 2) * scale}px`;
        div.style.top = `${(ann.y - boxSize / 2) * scale}px`;
        div.style.width = `${boxSize * scale}px`;
        div.style.height = `${boxSize * scale}px`;
        div.appendChild(renderStampSvg(ann.symbol, ann.color));

        const del = document.createElement('button');
        del.type = 'button';
        del.className = 'ann-mini-del';
        del.textContent = '✕';
        del.title = isEn() ? 'Remove mark' : 'Supprimer la coche';
        del.addEventListener('mousedown', (e) => e.stopPropagation());
        del.addEventListener('click', (e) => {
          e.stopPropagation();
          deleteAnnotation(pageNum, ann.id);
        });
        div.appendChild(del);
        attachDragBehavior(div, pageNum, ann, div);
        layer.appendChild(div);
        continue;
      }

      if (ann.kind === 'text') {
        const wrap = document.createElement('div');
        wrap.className = `ann-textbox${ann.id === focusedAnnId ? ' focused' : ''}`;
        wrap.dataset.annId = ann.id;
        wrap.style.left = `${ann.x * scale}px`;
        wrap.style.top = `${ann.y * scale}px`;
        wrap.style.width = `${(ann.w || 210) * scale}px`;

        const controls = document.createElement('div');
        controls.className = 'ann-tb-controls';
        controls.addEventListener('mousedown', (e) => {
          // Allow drag handle to initiate dragging, keep focus for listen/delete clicks
          if (!e.target.classList.contains('ann-tb-drag')) e.preventDefault();
          e.stopPropagation();
        });

        const dragBtn = document.createElement('span');
        dragBtn.className = 'ann-tb-drag';
        dragBtn.textContent = '⋮⋮';
        dragBtn.title = isEn() ? 'Drag to move' : 'Glisser pour déplacer';
        attachDragBehavior(dragBtn, pageNum, ann, wrap);

        const listenBtn = document.createElement('button');
        listenBtn.type = 'button';
        listenBtn.className = 'ann-tb-btn';
        listenBtn.textContent = '🔊';
        listenBtn.title = isEn() ? 'Listen to my answer' : 'Écouter ma réponse';
        listenBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          const txt = (ann.text || '').trim();
          if (!txt) return;
          const langMode = getLanguageMode?.() || 'auto';
          chrome.runtime.sendMessage({
            type: 'LISEUR_READ_TEXT',
            text: txt,
            sourceType: 'web',
            overrideLang: langMode === 'auto' ? null : langMode
          }).catch(() => {});
        });

        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'ann-tb-btn danger';
        delBtn.textContent = '✕';
        delBtn.title = isEn() ? 'Delete answer' : 'Supprimer cette réponse';
        delBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          deleteAnnotation(pageNum, ann.id);
        });

        controls.append(dragBtn, listenBtn, delBtn);

        const ta = document.createElement('textarea');
        ta.className = 'ann-textarea';
        ta.rows = 1;
        ta.value = ann.text || '';
        ta.placeholder = isEn() ? 'Type your answer…' : 'Écris ta réponse…';
        ta.style.fontSize = `${ann.fontSize * scale}px`;
        ta.style.lineHeight = '1.28';
        ta.style.color = ann.color;
        ta.spellcheck = false;

        let textSnapshotTaken = false;

        ta.addEventListener('mousedown', (e) => {
          e.stopPropagation();
        });
        ta.addEventListener('focus', () => {
          focusedAnnId = ann.id;
          activeTextarea = ta;
          textSnapshotTaken = false;
          wrap.classList.add('focused');
          requestWaPredictions(ta);
        });
        ta.addEventListener('blur', () => {
          setTimeout(() => {
            if (document.activeElement === ta) return;
            wrap.classList.remove('focused');
            if (activeTextarea === ta) {
              activeTextarea = null;
              hideWaPopup();
            }
            if (focusedAnnId === ann.id) focusedAnnId = null;
            if (!ann.text.trim()) {
              const pageList = getPageList(pageNum);
              const idx = pageList.findIndex((a) => a.id === ann.id);
              if (idx !== -1) {
                pageList.splice(idx, 1);
                renderPageLayer(pageNum);
                updateToolbarState();
              }
            }
          }, 120);
        });
        ta.addEventListener('input', () => {
          if (!textSnapshotTaken) {
            pushUndo();
            textSnapshotTaken = true;
          }
          ann.text = ta.value;
          autoResizeTextarea(ta);
          requestWaPredictions(ta);
          maybeEchoSentence(ta);
          scheduleSave();
          updateToolbarState();
        });
        ta.addEventListener('keydown', (e) => {
          if (e.key === 'Escape') {
            if (waPredictions.length) {
              e.preventDefault();
              hideWaPopup();
            } else {
              ta.blur();
            }
            return;
          }
          if (e.altKey && !e.ctrlKey && !e.metaKey && waPredictions.length > 0) {
            const idx = Number(e.key) - 1;
            if (idx >= 0 && idx < waPredictions.length) {
              e.preventDefault();
              e.stopPropagation();
              insertWaWord(waPredictions[idx].displayWord);
            }
          }
        });
        ta.addEventListener('keyup', (e) => {
          if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
            requestWaPredictions(ta);
          }
        });

        // Right-edge width resizer
        const resizeHandle = document.createElement('div');
        resizeHandle.className = 'ann-tb-resize';
        resizeHandle.title = isEn() ? 'Drag to widen' : 'Étire pour élargir';
        resizeHandle.addEventListener('mousedown', (e) => {
          if (e.button !== 0 || !active) return;
          e.preventDefault();
          e.stopPropagation();
          const startX = e.clientX;
          const origW = ann.w || 210;
          const curScale = getPdfScale();
          pushUndo();
          const onMove = (mv) => {
            const nextW = Math.max(60, Math.min(680, origW + (mv.clientX - startX) / curScale));
            ann.w = nextW;
            wrap.style.width = `${nextW * curScale}px`;
            autoResizeTextarea(ta);
          };
          const onUp = () => {
            window.removeEventListener('mousemove', onMove);
            window.removeEventListener('mouseup', onUp);
            scheduleSave();
          };
          window.addEventListener('mousemove', onMove);
          window.addEventListener('mouseup', onUp);
        });

        wrap.append(controls, ta, resizeHandle);
        layer.appendChild(wrap);
        autoResizeTextarea(ta);

        if (ann.id === focusId || ann.id === preserveFocusId) {
          focusedAnnId = ann.id;
          activeTextarea = ta;
          wrap.classList.add('focused');
          setTimeout(() => ta.focus(), 0);
        }
      }
    }
  }

  function wirePageLayer(pageNum, layerEl) {
    layerEl.addEventListener('mousedown', (e) => {
      if (!active || e.button !== 0) return;
      if (e.target !== layerEl) return;

      const scale = getPdfScale();
      const rect = layerEl.getBoundingClientRect();
      const pdfX = Math.max(0, (e.clientX - rect.left) / scale);
      const pdfY = Math.max(0, (e.clientY - rect.top) / scale);

      if (tool === 'highlight') {
        e.preventDefault();
        const preview = document.createElement('div');
        preview.className = 'ann-highlight preview';
        preview.style.background = hlColor;
        preview.style.left = `${pdfX * scale}px`;
        preview.style.top = `${pdfY * scale}px`;
        preview.style.width = '0px';
        preview.style.height = '0px';
        layerEl.appendChild(preview);

        let curX = pdfX;
        let curY = pdfY;

        const onMove = (mv) => {
          curX = Math.max(0, (mv.clientX - rect.left) / scale);
          curY = Math.max(0, (mv.clientY - rect.top) / scale);
          const x = Math.min(pdfX, curX);
          const y = Math.min(pdfY, curY);
          const w = Math.abs(curX - pdfX);
          const h = Math.abs(curY - pdfY);
          preview.style.left = `${x * scale}px`;
          preview.style.top = `${y * scale}px`;
          preview.style.width = `${w * scale}px`;
          preview.style.height = `${h * scale}px`;
        };

        const onUp = () => {
          window.removeEventListener('mousemove', onMove);
          window.removeEventListener('mouseup', onUp);
          preview.remove();
          const w = Math.abs(curX - pdfX);
          const h = Math.abs(curY - pdfY);
          if (w >= 8 && h >= 5) {
            pushUndo();
            const ann = normalizeAnnotation({
              id: createAnnotationId(),
              kind: 'highlight',
              x: Math.min(pdfX, curX),
              y: Math.min(pdfY, curY),
              w,
              h: Math.max(10, h),
              color: hlColor
            });
            if (ann) {
              getPageList(pageNum).push(ann);
              renderPageLayer(pageNum);
              scheduleSave();
              updateToolbarState();
            }
          }
        };

        window.addEventListener('mousemove', onMove);
        window.addEventListener('mouseup', onUp);
        return;
      }

      if (tool === 'check' || tool === 'cross' || tool === 'circle') {
        e.preventDefault();
        pushUndo();
        const ann = normalizeAnnotation({
          id: createAnnotationId(),
          kind: 'stamp',
          symbol: tool,
          x: pdfX,
          y: pdfY,
          size: 16,
          color: inkColor
        });
        if (ann) {
          getPageList(pageNum).push(ann);
          renderPageLayer(pageNum);
          scheduleSave();
          updateToolbarState();
        }
        return;
      }

      // Default: 'text' tool — place answer box right where the student clicked
      e.preventDefault();
      pruneEmptyTextBoxes();
      const boxY = Math.max(0, pdfY - fontSize * 0.7);
      const boxX = Math.max(4, pdfX - 4);
      const ann = normalizeAnnotation({
        id: createAnnotationId(),
        kind: 'text',
        x: boxX,
        y: boxY,
        w: 220,
        text: '',
        fontSize,
        color: inkColor
      });
      if (ann) {
        getPageList(pageNum).push(ann);
        renderPageLayer(pageNum, { focusId: ann.id });
        updateToolbarState();
      }
    });
  }

  // =========================================================================
  // LOCAL OFFLINE PDF EXPORT (FULL OR ANNOTATED-PAGES-ONLY)
  // =========================================================================

  async function triggerExport({ onlyAnnotatedPages = false } = {}) {
    const pdfDoc = getPdfDoc();
    if (!pdfDoc) return;
    if (saveTimer) {
      clearTimeout(saveTimer);
      saveTimer = null;
      await saveWorkbookAnnotations(getWorkbookKey(), pagesData);
    }

    const annPages = getAnnotatedPageNumbers(pagesData);
    if (onlyAnnotatedPages && !annPages.length) {
      showNotice(
        isEn() ? 'Add at least one answer before exporting answered pages.' : 'Ajoute au moins une réponse avant d’exporter les pages répondues.',
        3500
      );
      return;
    }

    const busyMsg = onlyAnnotatedPages
      ? (isEn() ? `Preparing ${annPages.length} answered page(s)…` : `Préparation de ${annPages.length} page(s) répondue(s)…`)
      : (isEn() ? 'Building filled PDF locally…' : 'Création du PDF rempli (100 % local)…');
    showNotice(busyMsg);

    try {
      const sourceBytes = await pdfDoc.getData();
      const { bytes, exportedPages } = await exportAnnotatedPdfBytes(sourceBytes, pagesData, {
        onlyAnnotatedPages
      });

      const baseName = (getPdfTitle() || 'cahier').replace(/\.pdf$/i, '').trim() || 'cahier';
      const suffix = onlyAnnotatedPages
        ? (isEn() ? '-answered-pages.pdf' : '-pages-repondues.pdf')
        : (isEn() ? '-filled.pdf' : '-rempli.pdf');
      const filename = `${baseName}${suffix}`;

      const blob = new Blob([bytes], { type: 'application/pdf' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 15000);

      showNotice(
        isEn()
          ? `Saved "${filename}" (${exportedPages} page${exportedPages > 1 ? 's' : ''}) — ready to turn in!`
          : `« ${filename} » enregistré (${exportedPages} page${exportedPages > 1 ? 's' : ''}) — prêt à remettre !`,
        5000
      );
    } catch (err) {
      console.error('[Fluovox] PDF export error:', err);
      showNotice(
        isEn()
          ? `Could not export PDF (${err?.message || err}).`
          : `Impossible d’exporter le PDF (${err?.message || err}).`,
        5000
      );
    }
  }

  // =========================================================================
  // TOOLBAR EVENT WIRING
  // =========================================================================

  dom.toggleBtn?.addEventListener('click', () => {
    setActive(!active);
  });

  for (const btn of dom.toolBtns) {
    btn.addEventListener('click', () => {
      if (btn.dataset.tool) setTool(btn.dataset.tool);
    });
  }

  dom.fontDownBtn?.addEventListener('click', () => {
    fontSize = Math.max(9, fontSize - 1);
    updateToolbarState();
  });

  dom.fontUpBtn?.addEventListener('click', () => {
    fontSize = Math.min(28, fontSize + 1);
    updateToolbarState();
  });

  dom.undoBtn?.addEventListener('click', () => {
    if (!undoStack.length) return;
    pagesData = undoStack.pop();
    focusedAnnId = null;
    activeTextarea = null;
    hideWaPopup();
    for (const pno of getPageSlots().keys()) renderPageLayer(pno);
    scheduleSave();
    updateToolbarState();
  });

  dom.clearPageBtn?.addEventListener('click', () => {
    const pno = getCurrentPage();
    const cur = (pagesData[pno] || []).filter(isNonEmptyAnnotation);
    if (!cur.length) return;
    const msg = isEn()
      ? `Clear all ${cur.length} annotation(s) on page ${pno}?`
      : `Effacer les ${cur.length} réponse(s)/annotation(s) de la page ${pno} ?`;
    if (!window.confirm(msg)) return;
    pushUndo();
    delete pagesData[pno];
    focusedAnnId = null;
    activeTextarea = null;
    hideWaPopup();
    renderPageLayer(pno);
    scheduleSave();
    updateToolbarState();
  });

  dom.exportPagesBtn?.addEventListener('click', () => triggerExport({ onlyAnnotatedPages: true }));
  dom.exportFullBtn?.addEventListener('click', () => triggerExport({ onlyAnnotatedPages: false }));

  renderSwatches();

  return {
    isActive: () => active,
    setActive,
    wirePageLayer,
    renderPageLayer,
    onPageChanged: () => updateToolbarState(),
    onZoomChanged: () => {
      for (const pno of getPageSlots().keys()) {
        renderPageLayer(pno, { preserveFocusId: focusedAnnId });
      }
    },
    async loadForWorkbook(workbookKey) {
      undoStack = [];
      focusedAnnId = null;
      activeTextarea = null;
      hideWaPopup();
      pagesData = await loadWorkbookAnnotations(workbookKey);
      for (const pno of getPageSlots().keys()) renderPageLayer(pno);
      if (dom.saveStatus) {
        const cnt = countAnnotations(pagesData);
        dom.saveStatus.textContent = cnt > 0
          ? (isEn() ? '✓ Restored' : '✓ Restauré')
          : '';
      }
      updateToolbarState();
    },
    reset() {
      setActive(false);
      pagesData = {};
      undoStack = [];
      focusedAnnId = null;
      activeTextarea = null;
      hideWaPopup();
      if (saveTimer) {
        clearTimeout(saveTimer);
        saveTimer = null;
      }
      updateToolbarState();
    },
    applyI18n() {
      if (isEn()) {
        const labels = {
          text: 'T Text',
          check: '✓',
          cross: '✗',
          circle: '○',
          highlight: '🖍️ Highlight'
        };
        for (const btn of dom.toolBtns) {
          if (labels[btn.dataset.tool]) btn.textContent = labels[btn.dataset.tool];
        }
        if (dom.undoBtn) dom.undoBtn.title = 'Undo last edit';
        if (dom.clearPageBtn) {
          dom.clearPageBtn.textContent = '🗑️ Page';
          dom.clearPageBtn.title = 'Clear annotations on current page';
        }
      }
      updateToolbarState();
    },
    getAnnotationCount: () => countAnnotations(pagesData)
  };
}
