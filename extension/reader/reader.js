import * as pdfjsLib from '../vendor/pdfjs/pdf.min.mjs';
import { splitIntoSentences } from '../shared/text-cleaner.js';
import {
  extractSpatialBlocks,
  mapSentencesToWordBoxes,
  findBlockAtPoint,
  orderTextContentSpatially,
  extractMarginPageNumber,
  parsePrintedToc,
  computePrintedPageOffset
} from '../shared/pdf-layout.js';
import { loadSettings, saveSettings, resolveIsDarkMode, syncSystemDarkPreference } from '../shared/config.js';
import { resolvePdfOpenTarget } from '../shared/pdf-url.js';
import {
  buildLibraryId,
  formatBytes,
  saveWorkbookToLibrary,
  updateWorkbookMeta,
  listWorkbooks,
  findWorkbookByName,
  getWorkbookFromLibrary,
  deleteWorkbookFromLibrary
} from '../shared/pdf-library.js';
import { createPdfAnnotator } from './pdf-annotator.js';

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

  pdfToolbar: document.getElementById('pdfToolbar'),
  libraryHomeBtn: document.getElementById('libraryHomeBtn'),
  toggleSidebarBtn: document.getElementById('toggleSidebarBtn'),
  pdfTitleChip: document.getElementById('pdfTitleChip'),
  prevPageBtn: document.getElementById('prevPageBtn'),
  pageInput: document.getElementById('pageInput'),
  pageCountLabel: document.getElementById('pageCountLabel'),
  nextPageBtn: document.getElementById('nextPageBtn'),
  pdfSearchInput: document.getElementById('pdfSearchInput'),
  pdfSearchStatus: document.getElementById('pdfSearchStatus'),
  searchPrevBtn: document.getElementById('searchPrevBtn'),
  searchNextBtn: document.getElementById('searchNextBtn'),
  zoomWrap: document.getElementById('zoomWrap'),
  zoomOutBtn: document.getElementById('zoomOutBtn'),
  zoomLabel: document.getElementById('zoomLabel'),
  zoomInBtn: document.getElementById('zoomInBtn'),
  fitWidthBtn: document.getElementById('fitWidthBtn'),
  clickReadBtn: document.getElementById('clickReadBtn'),
  annotateModeBtn: document.getElementById('annotateModeBtn'),
  viewModeBtn: document.getElementById('viewModeBtn'),

  pdfSelBubble: document.getElementById('pdfSelBubble'),
  pdfSelReadBtn: document.getElementById('pdfSelReadBtn'),

  pdfViewer: document.getElementById('pdfViewer'),
  pdfSidebar: document.getElementById('pdfSidebar'),
  tabThumbsBtn: document.getElementById('tabThumbsBtn'),
  tabOutlineBtn: document.getElementById('tabOutlineBtn'),
  thumbList: document.getElementById('thumbList'),
  outlineList: document.getElementById('outlineList'),
  pdfStage: document.getElementById('pdfStage'),
  pdfPages: document.getElementById('pdfPages'),

  textPane: document.getElementById('textPane'),
  urlAccessCard: document.getElementById('urlAccessCard'),
  urlAccessTitle: document.getElementById('urlAccessTitle'),
  urlAccessBody: document.getElementById('urlAccessBody'),
  urlAccessActions: document.getElementById('urlAccessActions'),
  librarySection: document.getElementById('librarySection'),
  libraryTitle: document.getElementById('libraryTitle'),
  librarySub: document.getElementById('librarySub'),
  libraryGrid: document.getElementById('libraryGrid'),
  dropzone: document.getElementById('dropzone'),
  pickPdfBtn: document.getElementById('pickPdfBtn'),
  pdfFileInput: document.getElementById('pdfFileInput'),
  loadPasteBtn: document.getElementById('loadPasteBtn'),
  pasteArea: document.getElementById('pasteArea'),
  docCard: document.getElementById('docCard'),
  docTitle: document.getElementById('docTitle'),
  docMeta: document.getElementById('docMeta'),
  docBody: document.getElementById('docBody'),
  backToPdfBtn: document.getElementById('backToPdfBtn'),
  backDropBtn: document.getElementById('backDropBtn')
};

const THEMES = ['cream', 'light', 'dark'];
const THEME_LABELS = {
  fr: { cream: '🎨 Crème', light: '☀️ Clair', dark: '🌙 Sombre' },
  en: { cream: '🎨 Cream', light: '☀️ Light', dark: '🌙 Dark' }
};

let uiLang = 'fr';
let currentTheme = 'cream';
let fontSize = 21;
let wideSpacing = false;
let currentSettings = {};

// Mode: 'empty' | 'pdf' | 'calm'
let viewMode = 'empty';
let clickToRead = true;

// Calm-text / pasted-text state
let docText = '';
let docSentences = [];

// Visual PDF workbook state
let pdfDoc = null;
let pdfTitle = 'Document PDF';
let pdfStorageKey = '';
let activeLibraryId = null;
let coverThumbSavedForId = null;
let pdfNumPages = 0;
let currentPage = 1;
let pdfScale = 1.2;
let defaultPageDims = { width: 612, height: 792 };
const pageSlots = new Map(); // pageNum -> { slotEl, badgeEl, dims, rendered, renderTask, textLayer, hlLayer, hoverBox }
const pageMetaCache = new Map(); // pageNum -> { blocks, lowerText, dims }
const pageSearchTextCache = new Map(); // pageNum -> lowercase plain text (lightweight for fast search)
const thumbSlots = new Map(); // pageNum -> { cardEl, wrapEl, rendered, visible }
let pageObserver = null;
let thumbObserver = null;
let activeScrollSyncTimer = null;
let programmaticScrollUntil = 0;
let activeMainRenders = 0;
let searchActive = false;
let thumbPumpRunning = false;
let activeThumbRenderTask = null;
const thumbPendingSet = new Set();

// Active reading session (either on a PDF page or in Calm Text mode)
let readerSessionActive = false;
let activeReading = null; // { mode: 'pdf' | 'calm', pageNum?, sentenceBoxes?: Array }

// In-document search state
let searchSeq = 0;
let searchMatches = []; // Array<pageNum>
let searchMatchIdx = -1;

// Selection & outline state inside PDF viewer
let pendingPdfSelection = null; // { pageNum, text, selPdfRect }
let activeTextDrag = null; // { pageNum, textLayerEl, hoverBox, downX, downY, moved }
let outlineEntries = []; // Array<{ btn, pdfPage, printedPage, level }>
let printedPageOffset = 0; // pdfPage = printedPage + printedPageOffset
let outlineLoadSeq = 0;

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

const isEn = () => uiLang === 'en';

const annotator = createPdfAnnotator({
  getPdfDoc: () => pdfDoc,
  getPdfScale: () => pdfScale,
  getPdfTitle: () => pdfTitle,
  getWorkbookKey: () => pdfStorageKey,
  getCurrentPage: () => currentPage,
  getPrintedPageOffset: () => printedPageOffset,
  getPageSlots: () => pageSlots,
  getUiLang: () => uiLang,
  getSettings: () => currentSettings,
  getLanguageMode: () => state.languageMode || 'auto',
  showNotice: (msg, ms) => showNotice(msg, ms),
  onModeChanged: (isAnnotating) => {
    if (isAnnotating) {
      hidePdfSelectionBubble();
      window.getSelection()?.removeAllRanges();
      for (const entry of pageSlots.values()) {
        if (entry.hoverBox) entry.hoverBox.style.display = 'none';
      }
      el.clickReadBtn.classList.remove('active-toggle');
    } else {
      el.clickReadBtn.classList.toggle('active-toggle', clickToRead);
    }
  }
});

function showNotice(msg, autoHideMs = 0) {
  if (!msg) {
    el.noticeBar.classList.remove('show');
    return;
  }
  el.noticeBar.textContent = msg;
  el.noticeBar.classList.add('show');
  if (autoHideMs > 0) {
    setTimeout(() => {
      if (el.noticeBar.textContent === msg) el.noticeBar.classList.remove('show');
    }, autoHideMs);
  }
}

function applyTheme(theme) {
  currentTheme = THEMES.includes(theme) ? theme : 'cream';
  document.body.className = `theme-${currentTheme}`;
  const labels = THEME_LABELS[uiLang] || THEME_LABELS.fr;
  el.themeBtn.textContent = labels[currentTheme];
}

function updateToolbarVisibility() {
  const hasPdf = Boolean(pdfDoc);
  const inPdfVisual = hasPdf && viewMode === 'pdf';
  const inCalmText = viewMode === 'calm';

  el.pdfToolbar.classList.toggle('show', hasPdf);
  el.pdfViewer.classList.toggle('show', inPdfVisual);
  el.textPane.classList.toggle('hidden', inPdfVisual);
  el.zoomWrap.style.display = inPdfVisual ? 'inline-flex' : 'none';
  el.clickReadBtn.style.display = inPdfVisual ? 'inline-flex' : 'none';
  if (el.annotateModeBtn) el.annotateModeBtn.style.display = inPdfVisual ? 'inline-flex' : 'none';
  if (!inPdfVisual && annotator.isActive()) annotator.setActive(false);
  el.backToPdfBtn.style.display = hasPdf && inCalmText ? 'inline-flex' : 'none';

  document.querySelectorAll('.text-only-ctrl').forEach((btn) => {
    btn.classList.toggle('hidden', inPdfVisual);
  });

  if (hasPdf) {
    el.viewModeBtn.textContent = inPdfVisual
      ? (isEn() ? '📖 Calm Text' : '📖 Texte calme')
      : (isEn() ? '🖼️ PDF Page' : '🖼️ Page PDF');
  }
}

// =========================================================================
// PDF LAST-PAGE MEMORY (per workbook)
// =========================================================================

async function getSavedPdfPage(key) {
  if (!key) return 1;
  try {
    const res = await chrome.storage.local.get('fluovoxPdfLastPage');
    const map = res?.fluovoxPdfLastPage;
    const saved = Number(map?.[key]);
    if (Number.isFinite(saved) && saved >= 1 && saved <= pdfNumPages) return saved;
  } catch {
    // ignore
  }
  return 1;
}

let savePageTimer = null;
function scheduleSavePdfPage(pageNum) {
  if (!pdfStorageKey && !activeLibraryId) return;
  if (savePageTimer) clearTimeout(savePageTimer);
  savePageTimer = setTimeout(async () => {
    try {
      if (pdfStorageKey) {
        const res = await chrome.storage.local.get('fluovoxPdfLastPage');
        const map = { ...(res?.fluovoxPdfLastPage || {}) };
        map[pdfStorageKey] = pageNum;
        // Cap stored entries to 30 most recent PDFs
        const keys = Object.keys(map);
        if (keys.length > 30) {
          for (const oldKey of keys.slice(0, keys.length - 30)) delete map[oldKey];
        }
        await chrome.storage.local.set({ fluovoxPdfLastPage: map });
      }
      if (activeLibraryId) {
        await updateWorkbookMeta(activeLibraryId, { lastPage: pageNum });
      }
    } catch {
      // ignore
    }
  }, 450);
}

// =========================================================================
// OFFLINE RECENT WORKBOOKS SHELF (INDEXEDDB)
// =========================================================================

async function renderLibraryShelf() {
  if (!el.librarySection || !el.libraryGrid) return;
  const books = await listWorkbooks(12);
  el.libraryGrid.innerHTML = '';
  if (!books.length) {
    el.librarySection.classList.remove('show');
    return;
  }
  for (const book of books) {
    const card = document.createElement('div');
    card.className = 'library-card';
    card.dataset.libId = book.id;

    const thumb = document.createElement('div');
    thumb.className = 'library-thumb';
    if (book.thumbDataUrl) {
      const img = document.createElement('img');
      img.src = book.thumbDataUrl;
      img.alt = book.name;
      thumb.appendChild(img);
    } else {
      thumb.textContent = '📕';
    }

    const nameEl = document.createElement('div');
    nameEl.className = 'library-name';
    nameEl.textContent = book.name.replace(/\.pdf$/i, '');
    nameEl.title = book.name;

    const metaEl = document.createElement('div');
    metaEl.className = 'library-meta';
    const pgSpan = document.createElement('span');
    pgSpan.textContent = `Page ${book.lastPage || 1} / ${book.numPages || '?'}`;
    const szSpan = document.createElement('span');
    szSpan.textContent = formatBytes(book.size, uiLang);
    metaEl.appendChild(pgSpan);
    metaEl.appendChild(szSpan);

    const delBtn = document.createElement('button');
    delBtn.className = 'library-del';
    delBtn.title = isEn() ? 'Remove from local library' : 'Retirer de Mes cahiers';
    delBtn.textContent = '✕';
    delBtn.addEventListener('click', async (ev) => {
      ev.stopPropagation();
      await deleteWorkbookFromLibrary(book.id);
      await renderLibraryShelf();
    });

    card.appendChild(delBtn);
    card.appendChild(thumb);
    card.appendChild(nameEl);
    card.appendChild(metaEl);
    card.addEventListener('click', () => openWorkbookById(book.id));
    el.libraryGrid.appendChild(card);
  }
  el.librarySection.classList.add('show');
}

async function openWorkbookById(libId) {
  showNotice(isEn() ? 'Opening saved workbook…' : 'Ouverture du cahier enregistré…');
  const found = await getWorkbookFromLibrary(libId);
  if (!found?.blob) {
    showNotice(
      isEn()
        ? 'This workbook is no longer in local storage. Choose the PDF file below.'
        : "Ce cahier n'est plus en mémoire locale. Choisis le fichier PDF ci-dessous.",
      4500
    );
    await renderLibraryShelf();
    return;
  }
  const buf = await found.blob.arrayBuffer();
  await loadPdfData({ data: new Uint8Array(buf) }, found.meta.name, {
    libraryId: found.meta.id,
    initialPage: found.meta.lastPage
  });
}

async function captureCoverThumbnail(libId) {
  if (!pdfDoc || !libId || coverThumbSavedForId === libId) return;
  coverThumbSavedForId = libId;
  try {
    const page = await pdfDoc.getPage(1);
    const vp1 = page.getViewport({ scale: 1 });
    const thumbScale = 160 / Math.max(1, vp1.width);
    const viewport = page.getViewport({ scale: thumbScale });
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.floor(viewport.width));
    c.height = Math.max(1, Math.floor(viewport.height));
    const ctx = c.getContext('2d', { alpha: false });
    await page.render({ canvasContext: ctx, viewport }).promise;
    const thumbDataUrl = c.toDataURL('image/jpeg', 0.72);
    await updateWorkbookMeta(libId, { thumbDataUrl });
  } catch {
    // ignore thumbnail generation error
  }
}

// =========================================================================
// VISUAL PDF WORKBOOK LOADER, VIRTUALIZED RENDERER & THUMBNAILS
// =========================================================================

function cleanupPdfViewer() {
  if (pageObserver) {
    pageObserver.disconnect();
    pageObserver = null;
  }
  if (thumbObserver) {
    thumbObserver.disconnect();
    thumbObserver = null;
  }
  for (const entry of pageSlots.values()) {
    try { entry.renderTask?.cancel(); } catch { /* ignore */ }
  }
  pageSlots.clear();
  pageMetaCache.clear();
  pageSearchTextCache.clear();
  thumbSlots.clear();
  thumbPendingSet.clear();
  try { activeThumbRenderTask?.cancel(); } catch { /* ignore */ }
  activeThumbRenderTask = null;
  activeMainRenders = 0;
  searchActive = false;
  thumbPumpRunning = false;
  el.pdfPages.innerHTML = '';
  el.thumbList.innerHTML = '';
  el.outlineList.innerHTML = '';
  outlineEntries = [];
  printedPageOffset = 0;
  outlineLoadSeq++;
  activeTextDrag = null;
  searchMatches = [];
  searchMatchIdx = -1;
  el.pdfSearchStatus.textContent = '';
  el.searchPrevBtn.disabled = true;
  el.searchNextBtn.disabled = true;
  hidePdfSelectionBubble();
  annotator.reset();
  if (pdfDoc) {
    try { pdfDoc.destroy(); } catch { /* ignore */ }
    pdfDoc = null;
  }
}

function computeFitWidthScale() {
  const stageW = Math.max(320, el.pdfStage.clientWidth - 44);
  const raw = stageW / (defaultPageDims.width || 612);
  return Math.max(0.5, Math.min(2.2, Math.round(raw * 20) / 20));
}

function updatePageNavUI() {
  el.pageInput.value = String(currentPage);
  el.pageInput.max = String(Math.max(1, pdfNumPages));
  el.pageCountLabel.textContent = `/ ${pdfNumPages}`;
  el.prevPageBtn.disabled = currentPage <= 1;
  el.nextPageBtn.disabled = currentPage >= pdfNumPages;
  el.zoomLabel.textContent = `${Math.round(pdfScale * 100)}%`;
  annotator.onPageChanged();

  for (const [pno, th] of thumbSlots.entries()) {
    th.cardEl.classList.toggle('active', pno === currentPage);
  }
  const activeThumb = thumbSlots.get(currentPage);
  if (activeThumb && !el.pdfSidebar.classList.contains('collapsed') && el.thumbList.style.display !== 'none') {
    activeThumb.cardEl.scrollIntoView({ block: 'nearest' });
  }

  // Highlight active chapter/section in the Chapitres tab
  if (outlineEntries.length) {
    let activeEntry = null;
    for (const item of outlineEntries) {
      if (item.pdfPage <= currentPage) activeEntry = item;
      else break;
    }
    for (const item of outlineEntries) {
      item.btn.classList.toggle('active', item === activeEntry);
    }
    if (activeEntry && !el.pdfSidebar.classList.contains('collapsed') && el.outlineList.style.display !== 'none') {
      activeEntry.btn.scrollIntoView({ block: 'nearest' });
    }
  }
}

function sizePageSlot(entry) {
  const w = Math.round(entry.dims.width * pdfScale);
  const h = Math.round(entry.dims.height * pdfScale);
  entry.slotEl.style.width = `${w}px`;
  entry.slotEl.style.height = `${h}px`;
  entry.slotEl.style.setProperty('--scale-factor', String(pdfScale));
}

async function ensurePageMetadata(pageNum) {
  if (pageMetaCache.has(pageNum)) return pageMetaCache.get(pageNum);
  const page = await pdfDoc.getPage(pageNum);
  const vp = page.getViewport({ scale: 1 });
  const tc = await page.getTextContent();
  const blocks = extractSpatialBlocks(tc, vp.width, vp.height, vp.transform);
  const lowerText = blocks.map((b) => b.text).join(' ').toLowerCase();
  const meta = {
    blocks,
    lowerText,
    dims: { width: vp.width, height: vp.height },
    transform: vp.transform,
    textContent: tc
  };
  pageMetaCache.set(pageNum, meta);
  return meta;
}

function evictFarPages(anchorPage) {
  for (const [pno, entry] of pageSlots.entries()) {
    if (!entry.rendered && !entry.rendering) continue;
    // Never evict the page currently being read aloud!
    if (activeReading?.mode === 'pdf' && activeReading.pageNum === pno && state.status !== 'idle') continue;
    if (Math.abs(pno - anchorPage) > 3) {
      try { entry.renderTask?.cancel(); } catch { /* ignore */ }
      entry.renderTask = null;
      entry.rendered = false;
      entry.rendering = false;
      entry.slotEl.removeAttribute('data-rendered');
      entry.slotEl.innerHTML = '';
      entry.slotEl.appendChild(entry.badgeEl);
      entry.hlLayer = null;
      entry.hoverBox = null;
      entry.textLayerEl = null;
      entry.annLayer = null;
    }
  }
}

async function renderPdfPage(pageNum) {
  if (!pdfDoc) return;
  const entry = pageSlots.get(pageNum);
  if (!entry || entry.rendered || entry.rendering) return;
  entry.rendering = true;
  activeMainRenders += 1;
  // Preempt any low-priority background thumbnail render immediately so the main page gets 100% worker priority
  try { activeThumbRenderTask?.cancel(); } catch { /* ignore */ }
  activeThumbRenderTask = null;

  try {
    const page = await pdfDoc.getPage(pageNum);
    const unscaled = page.getViewport({ scale: 1 });
    entry.dims = { width: unscaled.width, height: unscaled.height };
    sizePageSlot(entry);

    const viewport = page.getViewport({ scale: pdfScale });
    const dpr = Math.min(2, window.devicePixelRatio || 1);

    const canvas = document.createElement('canvas');
    canvas.className = 'pdf-canvas';
    canvas.width = Math.floor(viewport.width * dpr);
    canvas.height = Math.floor(viewport.height * dpr);
    canvas.style.width = `${Math.floor(viewport.width)}px`;
    canvas.style.height = `${Math.floor(viewport.height)}px`;

    const loadingEl = document.createElement('div');
    loadingEl.className = 'pdf-page-loading';
    loadingEl.textContent = isEn() ? `⏳ Loading page ${pageNum}…` : `⏳ Chargement page ${pageNum}…`;

    const hlLayer = document.createElement('div');
    hlLayer.className = 'pdf-hl-layer';

    const hoverBox = document.createElement('div');
    hoverBox.className = 'pdf-hover-box';

    const textLayerEl = document.createElement('div');
    textLayerEl.className = `textLayer${clickToRead ? ' click-read-on' : ''}`;
    pdfjsLib.setLayerDimensions(textLayerEl, viewport);

    const annLayer = document.createElement('div');
    annLayer.className = 'pdf-ann-layer';

    entry.slotEl.removeAttribute('data-rendered');
    entry.slotEl.innerHTML = '';
    entry.slotEl.appendChild(loadingEl);
    entry.slotEl.appendChild(canvas);
    entry.slotEl.appendChild(hoverBox);
    entry.slotEl.appendChild(hlLayer);
    entry.slotEl.appendChild(textLayerEl);
    entry.slotEl.appendChild(annLayer);
    entry.slotEl.appendChild(entry.badgeEl);
    entry.hlLayer = hlLayer;
    entry.hoverBox = hoverBox;
    entry.textLayerEl = textLayerEl;
    entry.annLayer = annLayer;
    annotator.wirePageLayer(pageNum, annLayer);
    annotator.renderPageLayer(pageNum);

    // Extract text layer & spatial blocks FIRST (fast ~30-90ms) so selection & click-to-read
    // become interactive immediately while heavy page graphics render on canvas.
    const meta = await ensurePageMetadata(pageNum);
    const tcForLayer = meta.textContent || (await page.getTextContent());
    delete meta.textContent;
    const orderedTc = orderTextContentSpatially(
      tcForLayer,
      unscaled.width,
      unscaled.height,
      unscaled.transform
    );

    wirePageInteractions(pageNum, entry);
    const tl = new pdfjsLib.TextLayer({
      textContentSource: orderedTc,
      container: textLayerEl,
      viewport
    });

    const ctx = canvas.getContext('2d', { alpha: false });
    const renderContext = {
      canvasContext: ctx,
      viewport,
      transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : null
    };
    entry.renderTask = page.render(renderContext);

    await Promise.all([
      tl.render().then(() => {
        // Official PDF.js selection stabilizer: prevents dragging over whitespace/margins from collapsing selection
        const endOfContent = document.createElement('div');
        endOfContent.className = 'endOfContent';
        textLayerEl.appendChild(endOfContent);
      }),
      entry.renderTask.promise
    ]);
    entry.renderTask = null;
    entry.rendered = true;
    entry.slotEl.setAttribute('data-rendered', '1');

    // If this page has active reading highlights, repaint them at current scale
    if (activeReading?.mode === 'pdf' && activeReading.pageNum === pageNum) {
      renderPdfHighlightOverlay(state.currentSentenceIndex, state.currentWordIndex);
    }

    evictFarPages(currentPage);
  } catch (err) {
    if (err?.name !== 'RenderingCancelledException') {
      console.warn(`[Fluovox] Page ${pageNum} render error:`, err);
    }
  } finally {
    entry.rendering = false;
    activeMainRenders = Math.max(0, activeMainRenders - 1);
    if (activeMainRenders === 0) pumpThumbQueue();
  }
}

function wirePageInteractions(pageNum, entry) {
  const { textLayerEl, hoverBox } = entry;
  if (!textLayerEl) return;

  textLayerEl.addEventListener('mousedown', (e) => {
    if (e.button !== 0) return;
    // Enable PDF.js .endOfContent stabilizer during drag so whitespace never collapses selection
    textLayerEl.classList.add('selecting');
    activeTextDrag = {
      pageNum,
      textLayerEl,
      hoverBox,
      downX: e.clientX,
      downY: e.clientY,
      moved: false
    };
  });

  textLayerEl.addEventListener('mousemove', (e) => {
    if (!clickToRead || !hoverBox) return;
    if (activeTextDrag) {
      hoverBox.style.display = 'none';
      return;
    }
    const selTxt = (window.getSelection()?.toString() || '').trim();
    if (selTxt.length >= 2) {
      hoverBox.style.display = 'none';
      return;
    }
    const meta = pageMetaCache.get(pageNum);
    if (!meta?.blocks?.length) return;
    const rect = textLayerEl.getBoundingClientRect();
    const pdfX = (e.clientX - rect.left) / pdfScale;
    const pdfY = (e.clientY - rect.top) / pdfScale;
    const blk = findBlockAtPoint(meta.blocks, pdfX, pdfY, 6);
    if (blk) {
      hoverBox.style.left = `${blk.bbox.x * pdfScale - 3}px`;
      hoverBox.style.top = `${blk.bbox.y * pdfScale - 2}px`;
      hoverBox.style.width = `${blk.bbox.w * pdfScale + 6}px`;
      hoverBox.style.height = `${blk.bbox.h * pdfScale + 4}px`;
      hoverBox.style.display = 'block';
    } else {
      hoverBox.style.display = 'none';
    }
  });

  textLayerEl.addEventListener('mouseleave', () => {
    if (hoverBox) hoverBox.style.display = 'none';
  });
}

// Track drag distance & finalize selection globally (so releasing outside page margins still works cleanly!)
window.addEventListener('mousemove', (e) => {
  if (!activeTextDrag) return;
  const dist = Math.hypot(e.clientX - activeTextDrag.downX, e.clientY - activeTextDrag.downY);
  if (dist >= 5) {
    activeTextDrag.moved = true;
    if (activeTextDrag.hoverBox) activeTextDrag.hoverBox.style.display = 'none';
  }
});

function capturePdfSelectionFromWindow(fallbackPageNum) {
  const sel = window.getSelection();
  const txt = (sel?.toString() || '').replace(/\s+/g, ' ').trim();
  if (txt.length < 2 || !sel || sel.rangeCount === 0) return null;

  const range = sel.getRangeAt(0);
  const startEl =
    range.startContainer.nodeType === 1
      ? range.startContainer
      : range.startContainer.parentElement;
  const slotEl = startEl?.closest?.('.pdf-page-slot');
  if (!slotEl) return null;

  const pageNum = Number(slotEl.dataset.page) || fallbackPageNum;
  const rangeRect = range.getBoundingClientRect();
  if (rangeRect.width <= 0 && rangeRect.height <= 0) return null;

  const entry = pageSlots.get(pageNum);
  let selPdfRect = null;
  if (entry?.textLayerEl) {
    const tlRect = entry.textLayerEl.getBoundingClientRect();
    selPdfRect = {
      x: (rangeRect.left - tlRect.left) / pdfScale,
      y: (rangeRect.top - tlRect.top) / pdfScale,
      w: rangeRect.width / pdfScale,
      h: rangeRect.height / pdfScale
    };
  }
  return { pageNum, text: txt, rangeRect, selPdfRect };
}

window.addEventListener('mouseup', (e) => {
  if (!activeTextDrag) return;
  const drag = activeTextDrag;
  activeTextDrag = null;
  drag.textLayerEl?.classList.remove('selecting');

  const releaseX = e.clientX;
  const releaseY = e.clientY;
  const dist = Math.hypot(releaseX - drag.downX, releaseY - drag.downY);
  const wasDrag = drag.moved || dist >= 6;
  const isMultiClick = e.detail >= 2;
  const targetInLayer = drag.textLayerEl?.contains(e.target);

  // Let Chromium finalize selection range on the next tick
  setTimeout(() => {
    const captured = capturePdfSelectionFromWindow(drag.pageNum);
    if (captured) {
      pendingPdfSelection = {
        pageNum: captured.pageNum,
        text: captured.text,
        selPdfRect: captured.selPdfRect
      };
      showPdfSelectionBubble(captured.rangeRect);
      return;
    }

    hidePdfSelectionBubble();
    // NEVER trigger Click-to-Read after a drag or double/triple-click!
    if (wasDrag || isMultiClick || !clickToRead || e.button !== 0 || !targetInLayer) return;

    const meta = pageMetaCache.get(drag.pageNum);
    if (!meta?.blocks?.length) return;
    const rect = drag.textLayerEl.getBoundingClientRect();
    const pdfX = (releaseX - rect.left) / pdfScale;
    const pdfY = (releaseY - rect.top) / pdfScale;
    const blk = findBlockAtPoint(meta.blocks, pdfX, pdfY, 8);
    if (blk) {
      startPdfReadingFromBlock(drag.pageNum, blk.id, { pdfX, pdfY });
    }
  }, 10);
});

function showPdfSelectionBubble(rangeRect) {
  const preferAbove = rangeRect.top - 48 >= 92;
  const top = preferAbove ? rangeRect.top - 44 : Math.min(window.innerHeight - 48, rangeRect.bottom + 8);
  const left = Math.min(window.innerWidth - 180, Math.max(12, rangeRect.left + rangeRect.width / 2 - 78));
  el.pdfSelBubble.style.top = `${top}px`;
  el.pdfSelBubble.style.left = `${left}px`;
  el.pdfSelBubble.classList.add('show');
}

function hidePdfSelectionBubble() {
  el.pdfSelBubble.classList.remove('show');
  pendingPdfSelection = null;
}

async function pumpThumbQueue() {
  if (thumbPumpRunning || !pdfDoc || activeMainRenders > 0 || searchActive) return;
  if (el.pdfSidebar.classList.contains('collapsed')) return;
  thumbPumpRunning = true;
  try {
    while (pdfDoc && activeMainRenders === 0 && !searchActive && thumbPendingSet.size > 0) {
      // Pick the queued visible thumbnail closest to currentPage
      let nextPage = null;
      let bestDist = Infinity;
      for (const pno of thumbPendingSet) {
        const th = thumbSlots.get(pno);
        if (!th || th.rendered || !th.visible) {
          thumbPendingSet.delete(pno);
          continue;
        }
        const d = Math.abs(pno - currentPage);
        if (d < bestDist) {
          bestDist = d;
          nextPage = pno;
        }
      }
      if (nextPage === null) break;
      thumbPendingSet.delete(nextPage);
      await renderThumbnail(nextPage);
      // Yield briefly to keep UI & PDF.js worker responsive for user clicks/scrolls
      await new Promise((r) => setTimeout(r, 15));
    }
  } finally {
    thumbPumpRunning = false;
  }
}

async function renderThumbnail(pageNum) {
  if (!pdfDoc) return;
  const th = thumbSlots.get(pageNum);
  if (!th || th.rendered || th.rendering) return;
  th.rendering = true;
  try {
    const page = await pdfDoc.getPage(pageNum);
    const vp1 = page.getViewport({ scale: 1 });
    const thumbScale = 136 / vp1.width;
    const viewport = page.getViewport({ scale: thumbScale });
    const canvas = document.createElement('canvas');
    canvas.width = Math.floor(viewport.width);
    canvas.height = Math.floor(viewport.height);
    const ctx = canvas.getContext('2d', { alpha: false });
    const task = page.render({ canvasContext: ctx, viewport });
    activeThumbRenderTask = task;
    await task.promise;
    if (activeThumbRenderTask === task) activeThumbRenderTask = null;
    th.wrapEl.innerHTML = '';
    th.wrapEl.appendChild(canvas);
    th.rendered = true;
  } catch (err) {
    if (err?.name === 'RenderingCancelledException' && th.visible && !th.rendered) {
      // Re-queue cancelled thumbnail so it finishes once main page completes
      thumbPendingSet.add(pageNum);
    }
  } finally {
    th.rendering = false;
  }
}

async function buildOutlineTree() {
  const seq = ++outlineLoadSeq;
  el.outlineList.innerHTML = '';
  outlineEntries = [];
  printedPageOffset = 0;

  const appendOutlineButton = (title, pdfPage, level = 0, printedPage = null) => {
    const btn = document.createElement('button');
    btn.className = `outline-item level-${Math.min(1, level)}`;
    const titleSpan = document.createElement('span');
    titleSpan.className = 'outline-title';
    titleSpan.textContent = title || 'Section';
    btn.appendChild(titleSpan);

    if (printedPage !== null || pdfPage !== null) {
      const pgSpan = document.createElement('span');
      pgSpan.className = 'outline-pg';
      pgSpan.textContent = printedPage !== null ? `p. ${printedPage}` : `${pdfPage}`;
      btn.appendChild(pgSpan);
    }

    btn.addEventListener('click', () => {
      if (pdfPage !== null) goToPage(pdfPage);
    });
    el.outlineList.appendChild(btn);
    if (pdfPage !== null) {
      outlineEntries.push({ btn, pdfPage, printedPage, level });
    }
    return btn;
  };

  try {
    const outline = await pdfDoc.getOutline();
    if (seq !== outlineLoadSeq || !pdfDoc) return;

    if (outline && outline.length) {
      const addItems = async (items, depth = 0) => {
        for (const item of items) {
          if (seq !== outlineLoadSeq || !pdfDoc) return;
          let targetPage = null;
          try {
            let dest = item.dest;
            if (typeof dest === 'string') dest = await pdfDoc.getDestination(dest);
            if (Array.isArray(dest) && dest[0]) {
              const pageIdx = await pdfDoc.getPageIndex(dest[0]);
              targetPage = pageIdx + 1;
            }
          } catch {
            // ignore broken bookmark
          }
          const btn = appendOutlineButton(item.title || 'Section', targetPage, depth > 0 ? 1 : 0);
          if (depth > 1) btn.style.paddingLeft = `${18 + Math.min(2, depth - 1) * 12}px`;
          if (item.items?.length) await addItems(item.items, depth + 1);
        }
      };
      await addItems(outline);
      updatePageNavUI();
      return;
    }

    // No embedded PDF bookmarks (very common in school workbooks):
    // Automatically scan the early pages for a printed Table of Contents!
    const statusEl = document.createElement('div');
    statusEl.className = 'outline-empty';
    statusEl.textContent = isEn()
      ? 'Scanning table of contents…'
      : 'Analyse de la table des matières…';
    el.outlineList.appendChild(statusEl);

    const maxScan = Math.min(12, pdfNumPages);
    const earlyPages = [];
    for (let p = 1; p <= maxScan; p++) {
      if (seq !== outlineLoadSeq || !pdfDoc) return;
      const page = await pdfDoc.getPage(p);
      const vp = page.getViewport({ scale: 1 });
      const tc = await page.getTextContent();
      earlyPages.push({
        pageNum: p,
        textContent: tc,
        width: vp.width,
        height: vp.height,
        transform: vp.transform
      });
    }

    const { entries, tocPages } = parsePrintedToc(earlyPages, pdfNumPages);
    if (seq !== outlineLoadSeq || !pdfDoc) return;

    if (entries.length > 0) {
      // Sample margin page numbers right after the TOC to map printed workbook pages -> exact PDF pages
      const afterToc = (tocPages[tocPages.length - 1] || 2) + 1;
      const samples = [];
      const sampleEnd = Math.min(pdfNumPages, afterToc + 14);
      for (let p = afterToc; p <= sampleEnd; p++) {
        if (seq !== outlineLoadSeq || !pdfDoc) return;
        const page = await pdfDoc.getPage(p);
        const vp = page.getViewport({ scale: 1 });
        const tc = await page.getTextContent();
        samples.push({
          pdfPage: p,
          printedPage: extractMarginPageNumber(tc, vp.width, vp.height, pdfNumPages, vp.transform)
        });
      }
      printedPageOffset = computePrintedPageOffset(samples);

      // Enrich page hover badges with printed workbook page number when offset > 0
      if (printedPageOffset > 0) {
        for (const [pno, entry] of pageSlots.entries()) {
          const printed = pno - printedPageOffset;
          if (printed >= 1 && entry.badgeEl) {
            entry.badgeEl.textContent = isEn()
              ? `PDF ${pno}/${pdfNumPages} · Book p. ${printed}`
              : `PDF ${pno}/${pdfNumPages} · Cahier p. ${printed}`;
          }
        }
      }

      el.outlineList.innerHTML = '';
      const hdr = document.createElement('div');
      hdr.className = 'outline-header';
      hdr.textContent = isEn()
        ? `Table of Contents (${entries.length})`
        : `Table des matières (${entries.length})`;
      el.outlineList.appendChild(hdr);

      for (const item of entries) {
        const pdfPage = Math.max(1, Math.min(pdfNumPages, item.printedPage + printedPageOffset));
        appendOutlineButton(item.title, pdfPage, item.level, item.printedPage);
      }
      updatePageNavUI();
      return;
    }

    el.outlineList.innerHTML = '';
    const empty = document.createElement('div');
    empty.className = 'outline-empty';
    empty.textContent = isEn()
      ? 'No chapter list found in this PDF. Use the Pages thumbnails, page jumper, or 🔍 Search above to navigate.'
      : 'Aucune table des matières détectée dans ce PDF. Utilise les miniatures « Pages », le numéro de page ou la recherche 🔍 ci-dessus.';
    el.outlineList.appendChild(empty);
  } catch {
    // ignore
  }
}

async function loadPdfData(source, title = 'Document PDF', { blobForLibrary = null, libraryId = null, initialPage = null } = {}) {
  showNotice(isEn() ? 'Opening PDF…' : 'Ouverture du PDF en cours…');
  chrome.runtime.sendMessage({ type: 'LISEUR_STOP' }).catch(() => {});
  readerSessionActive = false;
  activeReading = null;
  activeLibraryId = libraryId || (blobForLibrary ? buildLibraryId(title, blobForLibrary.size) : null);
  coverThumbSavedForId = null;

  try {
    cleanupPdfViewer();
    const loadingTask = pdfjsLib.getDocument(source);
    pdfDoc = await loadingTask.promise;
    pdfTitle = title;
    pdfNumPages = pdfDoc.numPages;
    pdfStorageKey = `${title}::${pdfNumPages}`;

    // Read page 1 dimensions once to instantly lay out all N virtualized slots
    const firstPage = await pdfDoc.getPage(1);
    const vp1 = firstPage.getViewport({ scale: 1 });
    defaultPageDims = { width: vp1.width, height: vp1.height };

    el.pdfTitleChip.textContent = title;
    el.pdfTitleChip.title = title;
    el.urlAccessCard?.classList.remove('show');
    el.dropzone.style.display = 'none';
    el.docCard.classList.remove('show');
    viewMode = 'pdf';
    updateToolbarVisibility();

    // Auto-collapse sidebar on narrow screens so the page fills the screen
    if (window.innerWidth < 960) {
      el.pdfSidebar.classList.add('collapsed');
    } else {
      el.pdfSidebar.classList.remove('collapsed');
    }

    pdfScale = computeFitWidthScale();

    // Create lightweight virtualized page slots & thumbnail placeholders
    const frag = document.createDocumentFragment();
    const thumbFrag = document.createDocumentFragment();
    for (let p = 1; p <= pdfNumPages; p++) {
      const slotEl = document.createElement('div');
      slotEl.className = 'pdf-page-slot';
      slotEl.dataset.page = String(p);
      const badgeEl = document.createElement('span');
      badgeEl.className = 'page-badge';
      badgeEl.textContent = `Page ${p} / ${pdfNumPages}`;
      slotEl.appendChild(badgeEl);

      const entry = {
        slotEl,
        badgeEl,
        dims: { ...defaultPageDims },
        rendered: false,
        rendering: false,
        renderTask: null,
        hlLayer: null,
        hoverBox: null,
        textLayerEl: null,
        annLayer: null
      };
      sizePageSlot(entry);
      pageSlots.set(p, entry);
      frag.appendChild(slotEl);

      const cardEl = document.createElement('div');
      cardEl.className = 'thumb-card';
      cardEl.dataset.page = String(p);
      const wrapEl = document.createElement('div');
      wrapEl.className = 'thumb-canvas-wrap';
      wrapEl.textContent = String(p);
      const lbl = document.createElement('span');
      lbl.className = 'thumb-label';
      lbl.textContent = `${p}`;
      cardEl.appendChild(wrapEl);
      cardEl.appendChild(lbl);
      cardEl.addEventListener('click', () => goToPage(p));
      thumbSlots.set(p, { cardEl, wrapEl, rendered: false, rendering: false, visible: false });
      thumbFrag.appendChild(cardEl);
    }
    el.pdfPages.appendChild(frag);
    el.thumbList.appendChild(thumbFrag);

    // Lazy page rendering via IntersectionObserver (rootMargin pre-renders ±1 adjacent page)
    pageObserver = new IntersectionObserver(
      (entries) => {
        if (Date.now() < programmaticScrollUntil) return;
        for (const io of entries) {
          if (io.isIntersecting) {
            const pno = Number(io.target.dataset.page);
            if (Math.abs(pno - currentPage) <= 3) {
              renderPdfPage(pno);
            }
          }
        }
      },
      { root: el.pdfStage, rootMargin: '600px 0px' }
    );
    for (const entry of pageSlots.values()) pageObserver.observe(entry.slotEl);

    // Priority-queued lazy sidebar thumbnail rendering (never starves main PDF page!)
    thumbObserver = new IntersectionObserver(
      (entries) => {
        for (const io of entries) {
          const pno = Number(io.target.dataset.page);
          const th = thumbSlots.get(pno);
          if (!th) continue;
          th.visible = io.isIntersecting;
          if (io.isIntersecting && !th.rendered) {
            thumbPendingSet.add(pno);
          } else if (!io.isIntersecting) {
            thumbPendingSet.delete(pno);
          }
        }
        pumpThumbQueue();
      },
      { root: el.pdfSidebar.querySelector('.sidebar-body'), rootMargin: '180px 0px' }
    );
    for (const th of thumbSlots.values()) thumbObserver.observe(th.cardEl);

    buildOutlineTree();
    annotator.loadForWorkbook(pdfStorageKey);

    const storedPage = await getSavedPdfPage(pdfStorageKey);
    const savedPage = Math.max(
      1,
      Math.min(pdfNumPages, Number(initialPage) > 1 ? Number(initialPage) : storedPage)
    );
    currentPage = savedPage;
    updatePageNavUI();
    el.playBtn.disabled = false;

    await goToPage(savedPage, { instant: true });

    // Cache workbook locally in IndexedDB in the background so it reopens in 1 click next time!
    if (blobForLibrary) {
      const targetId = activeLibraryId;
      saveWorkbookToLibrary({
        id: targetId,
        name: title,
        blob: blobForLibrary,
        numPages: pdfNumPages,
        lastPage: savedPage
      }).then((saved) => {
        if (saved?.id) {
          activeLibraryId = saved.id;
          if (!saved.thumbDataUrl) captureCoverThumbnail(saved.id);
        }
      }).catch(() => {});
    } else if (activeLibraryId) {
      updateWorkbookMeta(activeLibraryId, { numPages: pdfNumPages, lastPage: savedPage })
        .then((meta) => {
          if (meta && !meta.thumbDataUrl) captureCoverThumbnail(meta.id);
        })
        .catch(() => {});
    }

    if (savedPage > 1) {
      showNotice(
        isEn()
          ? `Resumed at page ${savedPage} / ${pdfNumPages} — click any paragraph or select text to listen.`
          : `Reprise à la page ${savedPage} / ${pdfNumPages} — clique sur un paragraphe ou sélectionne du texte pour écouter.`,
        4500
      );
    } else {
      showNotice(null);
    }
  } catch (err) {
    showNotice(
      isEn()
        ? `Could not open this PDF directly (${err?.message || err}). Drag the PDF file into this window or click "Choose a PDF file".`
        : `Impossible d'ouvrir ce PDF directement (${err?.message || err}). Glisse le fichier PDF dans cette fenêtre ou clique « Choisir un fichier PDF »!`
    );
  }
}

async function goToPage(pageNum, { instant = false } = {}) {
  if (!pdfDoc) return;
  const prevPage = currentPage;
  const target = Math.max(1, Math.min(pdfNumPages, Math.round(Number(pageNum) || 1)));
  currentPage = target;
  updatePageNavUI();
  scheduleSavePdfPage(target);

  if (viewMode === 'calm') {
    await renderCalmPageFromPdf(target);
    return;
  }

  const entry = pageSlots.get(target);
  if (entry) {
    const useInstant = instant || Math.abs(target - prevPage) > 2;
    programmaticScrollUntil = Date.now() + (useInstant ? 180 : 650);
    evictFarPages(target);
    entry.slotEl.scrollIntoView({ behavior: useInstant ? 'auto' : 'smooth', block: 'start' });
    await renderPdfPage(target);
    // Warm next page smoothly in the background
    if (target < pdfNumPages) renderPdfPage(target + 1);
  }
}

function rerenderVisiblePagesForZoom() {
  if (!pdfDoc) return;
  const anchorPage = currentPage;
  programmaticScrollUntil = Date.now() + 350;
  for (const entry of pageSlots.values()) {
    sizePageSlot(entry);
    if (entry.rendered || entry.rendering) {
      try { entry.renderTask?.cancel(); } catch { /* ignore */ }
      entry.renderTask = null;
      entry.rendered = false;
      entry.rendering = false;
      entry.slotEl.removeAttribute('data-rendered');
      entry.slotEl.innerHTML = '';
      entry.slotEl.appendChild(entry.badgeEl);
      entry.hlLayer = null;
      entry.hoverBox = null;
      entry.textLayerEl = null;
      entry.annLayer = null;
    }
  }
  currentPage = anchorPage;
  updatePageNavUI();
  const entry = pageSlots.get(anchorPage);
  if (entry) {
    entry.slotEl.scrollIntoView({ behavior: 'auto', block: 'start' });
  }
  renderPdfPage(anchorPage);
  if (anchorPage > 1) renderPdfPage(anchorPage - 1);
  if (anchorPage < pdfNumPages) renderPdfPage(anchorPage + 1);
}

// Track current page as user scrolls continuously through the workbook
el.pdfStage.addEventListener('scroll', () => {
  hidePdfSelectionBubble();
  if (!pdfDoc || viewMode !== 'pdf') return;
  if (Date.now() < programmaticScrollUntil) return;
  if (activeScrollSyncTimer) return;
  activeScrollSyncTimer = setTimeout(() => {
    activeScrollSyncTimer = null;
    const stageRect = el.pdfStage.getBoundingClientRect();
    const midY = stageRect.top + stageRect.height * 0.35;
    let closestPage = currentPage;
    let bestDist = Infinity;
    for (const [pno, entry] of pageSlots.entries()) {
      const r = entry.slotEl.getBoundingClientRect();
      if (r.bottom < stageRect.top - 100 || r.top > stageRect.bottom + 100) continue;
      const dist = Math.abs(r.top - midY);
      if (r.top <= midY && r.bottom >= midY) {
        closestPage = pno;
        break;
      }
      if (dist < bestDist) {
        bestDist = dist;
        closestPage = pno;
      }
    }
    if (closestPage !== currentPage) {
      currentPage = closestPage;
      updatePageNavUI();
      scheduleSavePdfPage(currentPage);
    }
  }, 90);
});

// =========================================================================
// IN-DOCUMENT WORKBOOK SEARCH (LAZY & CACHED ACROSS ALL PAGES)
// =========================================================================

async function getPageSearchText(pageNum) {
  if (pageSearchTextCache.has(pageNum)) return pageSearchTextCache.get(pageNum);
  const cachedMeta = pageMetaCache.get(pageNum);
  if (cachedMeta?.lowerText != null) {
    pageSearchTextCache.set(pageNum, cachedMeta.lowerText);
    return cachedMeta.lowerText;
  }
  const page = await pdfDoc.getPage(pageNum);
  const tc = await page.getTextContent();
  const txt = (tc.items || []).map((it) => it.str || '').join(' ').replace(/\s+/g, ' ').toLowerCase();
  pageSearchTextCache.set(pageNum, txt);
  return txt;
}

async function runPdfSearch(query) {
  const q = String(query || '').trim().toLowerCase();
  const seq = ++searchSeq;
  searchMatches = [];
  searchMatchIdx = -1;
  el.searchPrevBtn.disabled = true;
  el.searchNextBtn.disabled = true;

  if (!q || !pdfDoc) {
    searchActive = false;
    el.pdfSearchStatus.textContent = '';
    pumpThumbQueue();
    return;
  }

  searchActive = true;
  el.pdfSearchStatus.textContent = isEn() ? 'Searching…' : 'Recherche…';

  try {
    // Pipeline lightweight text-only extraction in batches of 4 pages (no spatial clustering!)
    const BATCH = 4;
    for (let start = 1; start <= pdfNumPages; start += BATCH) {
      if (seq !== searchSeq) return;
      const end = Math.min(pdfNumPages, start + BATCH - 1);
      const batchPages = [];
      for (let p = start; p <= end; p++) batchPages.push(p);
      const texts = await Promise.all(batchPages.map((p) => getPageSearchText(p)));
      if (seq !== searchSeq) return;

      for (let i = 0; i < batchPages.length; i++) {
        if (texts[i].includes(q)) {
          searchMatches.push(batchPages[i]);
          if (searchMatches.length === 1) {
            searchMatchIdx = 0;
            goToPage(batchPages[i]);
          }
          if (searchMatches.length >= 2) {
            el.searchPrevBtn.disabled = false;
            el.searchNextBtn.disabled = false;
          }
        }
      }

      if (end % 16 === 0 || end === pdfNumPages) {
        el.pdfSearchStatus.textContent =
          end < pdfNumPages
            ? `${searchMatches.length} (${end}/${pdfNumPages})`
            : (searchMatches.length ? `${searchMatchIdx + 1}/${searchMatches.length}` : '0');
        await new Promise((r) => setTimeout(r, 0));
      }
    }

    if (seq !== searchSeq) return;
    el.searchPrevBtn.disabled = searchMatches.length < 2;
    el.searchNextBtn.disabled = searchMatches.length < 2;
    if (!searchMatches.length) {
      el.pdfSearchStatus.textContent = '0';
    }
  } finally {
    if (seq === searchSeq) {
      searchActive = false;
      pumpThumbQueue();
    }
  }
}

function stepSearchMatch(delta) {
  if (!searchMatches.length) return;
  searchMatchIdx = (searchMatchIdx + delta + searchMatches.length) % searchMatches.length;
  el.pdfSearchStatus.textContent = `${searchMatchIdx + 1}/${searchMatches.length}`;
  goToPage(searchMatches[searchMatchIdx]);
}

// =========================================================================
// VISUAL PDF READING & LIVE SYNCHRONIZED WORD HIGHLIGHTING ON CANVAS
// =========================================================================

function clearAllPdfHighlights() {
  for (const entry of pageSlots.values()) {
    if (entry.hlLayer) entry.hlLayer.innerHTML = '';
  }
}

function renderPdfHighlightOverlay(sentIdx, wordIdx) {
  clearAllPdfHighlights();
  if (!readerSessionActive || activeReading?.mode !== 'pdf') return;
  const active = state.status === 'playing' || state.status === 'paused' || state.status === 'loading';
  if (!active) return;

  const entry = pageSlots.get(activeReading.pageNum);
  const hlLayer = entry?.hlLayer;
  const mapping = activeReading.sentenceBoxes?.[sentIdx];
  if (!hlLayer || !mapping) return;

  let firstRectTop = null;

  for (const r of mapping.sentenceRects || []) {
    const div = document.createElement('div');
    div.className = 'pdf-hl-sent';
    div.style.left = `${r.x * pdfScale - 2}px`;
    div.style.top = `${r.y * pdfScale - 1}px`;
    div.style.width = `${r.w * pdfScale + 4}px`;
    div.style.height = `${r.h * pdfScale + 2}px`;
    hlLayer.appendChild(div);
    if (firstRectTop === null) firstRectTop = r.y * pdfScale;
  }

  const wRects = wordIdx >= 0 ? mapping.wordRects?.get(wordIdx) : null;
  if (wRects?.length) {
    for (const r of wRects) {
      const wDiv = document.createElement('div');
      wDiv.className = 'pdf-hl-word';
      wDiv.style.left = `${r.x * pdfScale - 3}px`;
      wDiv.style.top = `${r.y * pdfScale - 2}px`;
      wDiv.style.width = `${r.w * pdfScale + 6}px`;
      wDiv.style.height = `${r.h * pdfScale + 4}px`;
      hlLayer.appendChild(wDiv);
    }
  }

  // Gently keep active sentence in view ONLY when the user is still on the active page
  // and only when advancing to a new sentence (never yank the viewport if they flipped pages!)
  if (
    firstRectTop !== null &&
    entry.slotEl &&
    activeReading.pageNum === currentPage &&
    activeReading.lastScrolledSentIdx !== sentIdx
  ) {
    activeReading.lastScrolledSentIdx = sentIdx;
    const slotRect = entry.slotEl.getBoundingClientRect();
    const stageRect = el.pdfStage.getBoundingClientRect();
    const absY = slotRect.top + firstRectTop;
    if (absY < stageRect.top + 60 || absY > stageRect.bottom - 90) {
      el.pdfStage.scrollBy({
        top: absY - (stageRect.top + stageRect.height * 0.42),
        behavior: 'smooth'
      });
    }
  }
}

function findSentenceIndexAtPoint(sentenceBoxes, clickPoint, maxSentencesToCheck = 20) {
  if (!clickPoint || !sentenceBoxes?.length) return 0;
  const { pdfX, pdfY } = clickPoint;
  const limit = Math.min(sentenceBoxes.length, maxSentencesToCheck);
  let bestIdx = 0;
  let bestDist = Infinity;

  for (let i = 0; i < limit; i++) {
    const rects = sentenceBoxes[i]?.sentenceRects || [];
    for (const r of rects) {
      const dx = pdfX < r.x ? r.x - pdfX : pdfX > r.x + r.w ? pdfX - (r.x + r.w) : 0;
      const dy = pdfY < r.y ? r.y - pdfY : pdfY > r.y + r.h ? pdfY - (r.y + r.h) : 0;
      if (dx === 0 && dy === 0) return i;
      const dist = dx + dy * 2.5;
      if (dist < bestDist) {
        bestDist = dist;
        bestIdx = i;
      }
    }
  }
  return bestDist <= 28 ? bestIdx : 0;
}

async function startPdfReadingFromBlock(pageNum, startBlockId = 0, clickPoint = null) {
  if (!pdfDoc) return;
  const meta = await ensurePageMetadata(pageNum);
  if (!meta.blocks.length) {
    showNotice(
      isEn()
        ? `Page ${pageNum} has no selectable text layer.`
        : `La page ${pageNum} ne contient pas de texte sélectionnable.`,
      4000
    );
    return;
  }

  const startIdx = Math.max(0, meta.blocks.findIndex((b) => b.id === startBlockId));
  const sliceBlocks = meta.blocks.slice(startIdx);
  const text = sliceBlocks.map((b) => b.text).join('\n\n');
  const wordBoxes = sliceBlocks.flatMap((b) => b.wordBoxes);
  const sentences = splitIntoSentences(text);
  const sentenceBoxes = mapSentencesToWordBoxes(sentences, wordBoxes);

  // If the student clicked a specific sentence inside a multi-sentence block, start right there!
  const firstBlockSentCount = splitIntoSentences(sliceBlocks[0]?.text || '').length;
  const startSentenceIndex = clickPoint
    ? findSentenceIndexAtPoint(sentenceBoxes, clickPoint, Math.max(1, firstBlockSentCount))
    : 0;

  currentPage = pageNum;
  updatePageNavUI();
  readerSessionActive = true;
  activeReading = { mode: 'pdf', pageNum, sentenceBoxes };
  // Instant 0ms visual feedback on click before background TTS round-trip completes
  state.status = 'loading';
  state.currentSentenceIndex = startSentenceIndex;
  state.currentWordIndex = -1;
  renderPdfHighlightOverlay(startSentenceIndex, -1);

  chrome.runtime.sendMessage({
    type: 'LISEUR_READ_TEXT',
    text,
    startIndex: startSentenceIndex,
    sourceType: 'reader'
  });
}

async function startPdfReadingSelection(pageNum, selectedText, selPdfRect = null) {
  const clean = String(selectedText || '').replace(/\s+/g, ' ').trim();
  if (!clean || !pdfDoc) return;
  const meta = await ensurePageMetadata(pageNum);
  const allWordBoxes = meta.blocks.flatMap((b) => b.wordBoxes);
  const sentences = splitIntoSentences(clean);

  // Anchor word-box matching near the user's actual selected bounding box on the page
  // so duplicate phrases earlier on the page never steal the highlight!
  let candidateBoxes = allWordBoxes;
  if (selPdfRect && selPdfRect.w > 0 && selPdfRect.h > 0) {
    const pad = 14;
    const x1 = selPdfRect.x - pad;
    const y1 = selPdfRect.y - pad;
    const x2 = selPdfRect.x + selPdfRect.w + pad;
    const y2 = selPdfRect.y + selPdfRect.h + pad;
    const nearby = allWordBoxes.filter((wb) => {
      const cx = wb.x + wb.w / 2;
      const cy = wb.y + wb.h / 2;
      return cx >= x1 && cx <= x2 && cy >= y1 && cy <= y2;
    });
    if (nearby.length > 0) {
      candidateBoxes = nearby;
    }
  }

  let sentenceBoxes = mapSentencesToWordBoxes(sentences, candidateBoxes);
  // Fallback to full page wordBoxes if the cropped box missed too many words
  const matchedRectCount = sentenceBoxes.reduce((n, sb) => n + (sb.sentenceRects?.length || 0), 0);
  if (candidateBoxes !== allWordBoxes && matchedRectCount === 0) {
    sentenceBoxes = mapSentencesToWordBoxes(sentences, allWordBoxes);
  }

  readerSessionActive = true;
  activeReading = { mode: 'pdf', pageNum, sentenceBoxes };
  state.status = 'loading';
  state.currentSentenceIndex = 0;
  state.currentWordIndex = -1;
  renderPdfHighlightOverlay(0, -1);

  chrome.runtime.sendMessage({
    type: 'LISEUR_READ_TEXT',
    text: clean,
    startIndex: 0,
    sourceType: 'reader'
  });
}

// =========================================================================
// CALM TEXT MODE (CURRENT PDF PAGE OR PASTED TEXT)
// =========================================================================

async function renderCalmPageFromPdf(pageNum) {
  const meta = await ensurePageMetadata(pageNum);
  const text = meta.blocks.map((b) => b.text).join('\n\n');
  if (!text.trim()) {
    renderDocumentPages(
      [{ pageNumber: pageNum, text: isEn() ? '(No selectable text on this page)' : '(Aucun texte sélectionnable sur cette page)' }],
      `${pdfTitle} — Page ${pageNum}/${pdfNumPages}`
    );
    return;
  }
  renderDocumentPages(
    [{ pageNumber: pageNum, text }],
    `${pdfTitle} — Page ${pageNum} / ${pdfNumPages}`
  );
}

function renderDocumentPages(pageEntries, title, metaPrefix = '') {
  const combinedText = pageEntries.map((p) => p.text).join('\n\n');
  docText = combinedText;
  docSentences = splitIntoSentences(combinedText);

  el.docTitle.textContent = title;
  el.docMeta.textContent = `${metaPrefix ? metaPrefix + ' · ' : ''}${docSentences.length} ${isEn() ? 'sentences — click any sentence to listen from there.' : "phrases — clique sur n'importe quelle phrase pour lire à partir de là."}`;
  el.docBody.innerHTML = '';

  let lastPara = -1;
  let paraEl = null;

  for (const s of docSentences) {
    if (s.paragraphIndex !== lastPara) {
      paraEl = document.createElement('p');
      paraEl.className = 'doc-para';
      el.docBody.appendChild(paraEl);
      lastPara = s.paragraphIndex;
    }

    const sentSpan = document.createElement('span');
    sentSpan.className = 'sent';
    sentSpan.dataset.sidx = String(s.index);
    sentSpan.addEventListener('click', () => startCalmFromSentence(s.index));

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

  viewMode = 'calm';
  el.dropzone.style.display = 'none';
  el.docCard.classList.add('show');
  el.playBtn.disabled = docSentences.length === 0;
  updateToolbarVisibility();
}

function startCalmFromSentence(startIndex = 0) {
  if (!docText) return;
  readerSessionActive = true;
  activeReading = { mode: 'calm' };
  chrome.runtime.sendMessage({
    type: 'LISEUR_READ_TEXT',
    text: docText,
    startIndex,
    sourceType: 'reader'
  });
}

function updateCalmHighlight(sentIdx, wordIdx) {
  if (!readerSessionActive || activeReading?.mode !== 'calm') return;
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

function updateHighlight(sentIdx, wordIdx) {
  if (activeReading?.mode === 'pdf') {
    renderPdfHighlightOverlay(sentIdx, wordIdx);
  } else {
    updateCalmHighlight(sentIdx, wordIdx);
  }
}

// =========================================================================
// CONTROLS & PLAYBACK
// =========================================================================

function renderControls() {
  const active = state.status === 'playing' || state.status === 'paused' || state.status === 'loading';

  if (state.status === 'loading') {
    el.playBtn.textContent = isEn() ? '⏳ Preparing…' : '⏳ Préparation…';
    el.playBtn.classList.add('playing');
  } else if (state.status === 'playing') {
    el.playBtn.textContent = '⏸ Pause';
    el.playBtn.classList.add('playing');
  } else if (state.status === 'paused') {
    el.playBtn.textContent = isEn() ? '▶ Resume' : '▶ Reprendre';
    el.playBtn.classList.remove('playing');
  } else {
    el.playBtn.textContent = isEn() ? '▶ Listen' : '▶ Lire';
    el.playBtn.classList.remove('playing');
  }

  const hasReadableContent = Boolean(pdfDoc) || docSentences.length > 0;
  el.playBtn.disabled = !hasReadableContent && !active;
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
  updateHighlight(state.currentSentenceIndex, state.currentWordIndex);
}

function triggerPrimaryPlay() {
  if (state.status === 'playing') {
    chrome.runtime.sendMessage({ type: 'LISEUR_PAUSE' });
    return;
  }
  if (state.status === 'paused') {
    chrome.runtime.sendMessage({ type: 'LISEUR_RESUME' });
    return;
  }
  if (viewMode === 'pdf' && pdfDoc) {
    const liveSel = capturePdfSelectionFromWindow(pendingPdfSelection?.pageNum || currentPage);
    const chosen = liveSel || pendingPdfSelection;
    if (chosen?.text && chosen.text.length >= 2) {
      const { pageNum, text, selPdfRect } = chosen;
      hidePdfSelectionBubble();
      startPdfReadingSelection(pageNum || currentPage, text, selPdfRect || null);
    } else {
      startPdfReadingFromBlock(currentPage, 0);
    }
  } else if (docSentences.length) {
    startCalmFromSentence(0);
  }
}

// Keep user's text selection intact when clicking Play or "Lire la sélection"!
el.playBtn.addEventListener('mousedown', (e) => e.preventDefault());
el.pdfSelReadBtn.addEventListener('mousedown', (e) => e.preventDefault());

el.playBtn.addEventListener('click', triggerPrimaryPlay);
el.stopBtn.addEventListener('click', () => chrome.runtime.sendMessage({ type: 'LISEUR_STOP' }));
el.prevBtn.addEventListener('click', () => chrome.runtime.sendMessage({ type: 'LISEUR_PREV_SENTENCE' }));
el.nextBtn.addEventListener('click', () => chrome.runtime.sendMessage({ type: 'LISEUR_NEXT_SENTENCE' }));

el.pdfSelReadBtn.addEventListener('click', () => {
  const chosen = capturePdfSelectionFromWindow(pendingPdfSelection?.pageNum || currentPage) || pendingPdfSelection;
  if (chosen?.text) {
    const { pageNum, text, selPdfRect } = chosen;
    hidePdfSelectionBubble();
    startPdfReadingSelection(pageNum || currentPage, text, selPdfRect || null);
  }
});

document.addEventListener('mousedown', (e) => {
  if (!el.pdfSelBubble.contains(e.target) && !el.playBtn.contains(e.target)) {
    hidePdfSelectionBubble();
  }
});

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

// PDF navigation & zoom controls
el.toggleSidebarBtn.addEventListener('click', () => {
  el.pdfSidebar.classList.toggle('collapsed');
  if (!el.pdfSidebar.classList.contains('collapsed')) {
    pumpThumbQueue();
  }
});

el.tabThumbsBtn.addEventListener('click', () => {
  el.tabThumbsBtn.classList.add('active-toggle');
  el.tabOutlineBtn.classList.remove('active-toggle');
  el.thumbList.style.display = 'flex';
  el.outlineList.style.display = 'none';
});

el.tabOutlineBtn.addEventListener('click', () => {
  el.tabOutlineBtn.classList.add('active-toggle');
  el.tabThumbsBtn.classList.remove('active-toggle');
  el.thumbList.style.display = 'none';
  el.outlineList.style.display = 'flex';
  updatePageNavUI();
});

el.prevPageBtn.addEventListener('click', () => goToPage(currentPage - 1));
el.nextPageBtn.addEventListener('click', () => goToPage(currentPage + 1));
el.pageInput.addEventListener('change', () => {
  const val = Math.max(1, Math.min(pdfNumPages, Math.round(Number(el.pageInput.value) || 1)));
  if (val !== currentPage) goToPage(val);
});
el.pageInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') {
    e.preventDefault();
    goToPage(el.pageInput.value);
    el.pageInput.blur();
  }
});

let searchDebounce = null;
el.pdfSearchInput.addEventListener('input', () => {
  if (searchDebounce) clearTimeout(searchDebounce);
  searchDebounce = setTimeout(() => runPdfSearch(el.pdfSearchInput.value), 260);
});
el.pdfSearchInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') {
    e.preventDefault();
    if (searchMatches.length) stepSearchMatch(e.shiftKey ? -1 : 1);
    else runPdfSearch(el.pdfSearchInput.value);
  }
});
el.searchPrevBtn.addEventListener('click', () => stepSearchMatch(-1));
el.searchNextBtn.addEventListener('click', () => stepSearchMatch(1));

el.zoomOutBtn.addEventListener('click', () => {
  pdfScale = Math.max(0.5, Math.round((pdfScale - 0.15) * 20) / 20);
  rerenderVisiblePagesForZoom();
});
el.zoomInBtn.addEventListener('click', () => {
  pdfScale = Math.min(2.5, Math.round((pdfScale + 0.15) * 20) / 20);
  rerenderVisiblePagesForZoom();
});
el.fitWidthBtn.addEventListener('click', () => {
  pdfScale = computeFitWidthScale();
  rerenderVisiblePagesForZoom();
});

el.clickReadBtn.addEventListener('click', () => {
  if (annotator.isActive()) {
    annotator.setActive(false);
    clickToRead = true;
  } else {
    clickToRead = !clickToRead;
  }
  el.clickReadBtn.classList.toggle('active-toggle', clickToRead);
  for (const entry of pageSlots.values()) {
    entry.textLayerEl?.classList.toggle('click-read-on', clickToRead);
    if (!clickToRead && entry.hoverBox) entry.hoverBox.style.display = 'none';
  }
});

const togglePdfCalmMode = async () => {
  if (!pdfDoc) return;
  if (viewMode === 'pdf') {
    await renderCalmPageFromPdf(currentPage);
  } else {
    el.docCard.classList.remove('show');
    viewMode = 'pdf';
    updateToolbarVisibility();
    goToPage(currentPage, { instant: true });
  }
};
el.viewModeBtn.addEventListener('click', togglePdfCalmMode);
el.backToPdfBtn.addEventListener('click', togglePdfCalmMode);

// Calm text controls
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

const returnToLibraryHome = () => {
  chrome.runtime.sendMessage({ type: 'LISEUR_STOP' });
  readerSessionActive = false;
  activeReading = null;
  activeLibraryId = null;
  cleanupPdfViewer();
  viewMode = 'empty';
  el.docCard.classList.remove('show');
  el.dropzone.style.display = 'block';
  updateToolbarVisibility();
  annotator.applyI18n();
  renderLibraryShelf();
};

el.backDropBtn.addEventListener('click', returnToLibraryHome);
el.libraryHomeBtn?.addEventListener('click', returnToLibraryHome);

el.pdfFileInput.addEventListener('change', async (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  const buf = await file.arrayBuffer();
  await loadPdfData({ data: new Uint8Array(buf) }, file.name, { blobForLibrary: file });
  e.target.value = '';
});

el.loadPasteBtn.addEventListener('click', () => {
  const txt = el.pasteArea.value.trim();
  if (!txt) return;
  cleanupPdfViewer();
  renderDocumentPages([{ pageNumber: 1, text: txt }], isEn() ? 'Pasted text' : 'Texte collé');
  startCalmFromSentence(0);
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
    await loadPdfData({ data: new Uint8Array(buf) }, file.name, { blobForLibrary: file });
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

  // Ctrl+F / Cmd+F focuses workbook search when a PDF is loaded
  if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && isKey('f') && pdfDoc) {
    e.preventDefault();
    el.pdfSearchInput.focus();
    el.pdfSearchInput.select();
    return;
  }

  // Arrow / PageUp / PageDown page navigation when a PDF is open
  if (pdfDoc && !inTextField && !e.altKey && !e.ctrlKey && !e.metaKey) {
    if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
      e.preventDefault();
      goToPage(currentPage - 1);
      return;
    }
    if (e.key === 'ArrowRight' || e.key === 'PageDown') {
      e.preventDefault();
      goToPage(currentPage + 1);
      return;
    }
  }

  const isPlayShortcut =
    (e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey && (isSpace || isKey('r'))) ||
    (e.altKey && e.shiftKey && !e.ctrlKey && !e.metaKey && isKey('l')) ||
    (e.ctrlKey && e.shiftKey && !e.altKey && !e.metaKey && isKey('y'));

  if (isPlayShortcut && !inTextField) {
    e.preventDefault();
    triggerPrimaryPlay();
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
    updateHighlight(msg.sentenceIndex, msg.wordIndex);
  } else if (msg?.type === 'LISEUR_SETTINGS_SYNC' && msg.settings) {
    currentSettings = { ...currentSettings, ...msg.settings };
    if (!msg.settings._userSetReaderTheme) {
      applyTheme(resolveIsDarkMode(msg.settings.uiTheme || 'auto') ? 'dark' : 'cream');
    }
  }
});

function hideUrlAccessCard() {
  el.urlAccessCard?.classList.remove('show');
}

function showUrlAccessCard({ title, body, buttons = [] }) {
  if (!el.urlAccessCard) return;
  el.urlAccessTitle.textContent = title;
  el.urlAccessBody.textContent = body;
  el.urlAccessActions.innerHTML = '';
  for (const cfg of buttons) {
    const btn = document.createElement('button');
    if (cfg.primary) btn.className = 'btn-primary';
    btn.textContent = cfg.label;
    btn.addEventListener('click', cfg.onClick);
    el.urlAccessActions.appendChild(btn);
  }
  el.urlAccessCard.classList.add('show');
}

function looksLikePdfBytes(u8) {
  if (!u8 || u8.length < 5) return false;
  const maxScan = Math.min(u8.length - 5, 1024);
  for (let i = 0; i <= maxScan; i++) {
    if (u8[i] === 0x25 && u8[i + 1] === 0x50 && u8[i + 2] === 0x44 && u8[i + 3] === 0x46 && u8[i + 4] === 0x2d) {
      return true; // "%PDF-"
    }
  }
  return false;
}

async function fetchPdfBytes(fetchUrl, withCredentials = false) {
  const res = await fetch(fetchUrl, {
    credentials: withCredentials ? 'include' : 'omit',
    redirect: 'follow'
  });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status}`);
  }
  const buf = await res.arrayBuffer();
  const u8 = new Uint8Array(buf);
  if (!looksLikePdfBytes(u8)) {
    throw new Error('NOT_A_PDF');
  }
  return u8;
}

async function openPdfFromActiveUrl(rawUrl, rawTitle = '') {
  const target = resolvePdfOpenTarget(rawUrl, rawTitle);
  if (!target) {
    showNotice(
      isEn()
        ? 'Could not read this URL. Choose or drag-and-drop your PDF file below.'
        : "Impossible de lire cette adresse. Choisis ou glisse ton fichier PDF ci-dessous."
    );
    return;
  }

  hideUrlAccessCard();

  // Case 0: Android / GoogleBook content:// URI (unwrapped from chrome-native://pdf/link?url=content://...)
  if (target.kind === 'content') {
    // If this workbook was already opened once before, auto-open it instantly from the local offline library!
    const cachedBook = await findWorkbookByName(target.title);
    if (cachedBook?.id) {
      await openWorkbookById(cachedBook.id);
      return;
    }

    showNotice(isEn() ? `Opening "${target.title}"…` : `Ouverture de « ${target.title} »…`);
    try {
      const data = await fetchPdfBytes(target.fetchUrl, false);
      const blob = new Blob([data], { type: 'application/pdf' });
      await loadPdfData({ data }, target.title, { blobForLibrary: blob });
      return;
    } catch {
      showNotice(null);
      showUrlAccessCard({
        title: isEn()
          ? `📄 Open "${target.title}" in Fluovox`
          : `📄 Ouvrir « ${target.title} » dans Fluovox`,
        body: isEn()
          ? 'Android Chrome prevents extensions from reading local content:// downloads directly. Pick the file once below — Fluovox will save it locally in "Recent Workbooks" so next time it opens in 1 click from the popup!'
          : 'Chrome sur Android empêche les extensions de lire directement un téléchargement local « content:// ». Choisis le fichier une seule fois ci-dessous : Fluovox le mémorisera localement dans « Mes cahiers récents » pour l’ouvrir en 1 clic la prochaine fois !',
        buttons: [
          {
            label: isEn() ? '📄 Choose PDF file (saved for 1-click next time)' : '📄 Choisir le PDF (mémorisé pour 1 clic ensuite)',
            primary: true,
            onClick: () => el.pdfFileInput.click()
          }
        ]
      });
      return;
    }
  }

  // Case 1: Local file:// PDF currently open in Chrome
  if (target.kind === 'file') {
    let allowed = false;
    try {
      allowed = await new Promise((resolve) => {
        if (typeof chrome.extension?.isAllowedFileSchemeAccess === 'function') {
          chrome.extension.isAllowedFileSchemeAccess((res) => resolve(Boolean(res)));
        } else {
          resolve(false);
        }
      });
    } catch {
      allowed = false;
    }

    if (!allowed) {
      showNotice(null);
      showUrlAccessCard({
        title: isEn()
          ? `📄 Ready to open "${target.title}" directly`
          : `📄 Prêt à ouvrir « ${target.title} » directement`,
        body: isEn()
          ? 'Chrome requires a one-time switch so Fluovox can open local PDF tabs automatically: open Fluovox settings below, turn ON "Allow access to file URLs", then come back and click Retry.'
          : 'Chrome demande d’activer un seul réglage (une seule fois) pour que Fluovox ouvre directement tes PDF locaux : clique sur le bouton ci-dessous, active « Autoriser l’accès aux URL de fichier », puis reviens cliquer « Réessayer ».',
        buttons: [
          {
            label: isEn() ? '⚙ Enable local PDF access (one-time)' : '⚙ Activer l’accès aux PDF locaux (1 fois)',
            primary: true,
            onClick: () => {
              chrome.tabs.create({ url: `chrome://extensions/?id=${chrome.runtime.id}` });
            }
          },
          {
            label: isEn() ? '🔄 Retry now' : '🔄 Réessayer',
            onClick: () => openPdfFromActiveUrl(rawUrl, rawTitle)
          },
          {
            label: isEn() ? '📄 Pick file instead' : '📄 Choisir le fichier manuellement',
            onClick: () => el.pdfFileInput.click()
          }
        ]
      });
      return;
    }

    // Check if optional host permission for file:///* is already granted
    let hasFilePerm = false;
    if (chrome.permissions?.contains) {
      try {
        hasFilePerm = await chrome.permissions.contains({ origins: ['file:///*'] });
      } catch {
        hasFilePerm = false;
      }
    }

    if (!hasFilePerm && chrome.permissions?.request) {
      showNotice(null);
      showUrlAccessCard({
        title: isEn()
          ? `📄 Open local PDF "${target.title}" in Fluovox`
          : `📄 Ouvrir le PDF local « ${target.title} » dans Fluovox`,
        body: isEn()
          ? 'Click once below to let Fluovox open local PDF files directly from Chrome tabs without re-selecting them.'
          : 'Clique une seule fois ci-dessous pour permettre à Fluovox d’ouvrir directement tes fichiers PDF locaux depuis Chrome sans les re-sélectionner.',
        buttons: [
          {
            label: isEn() ? '🔓 Allow & open local PDF' : '🔓 Autoriser et ouvrir ce PDF local',
            primary: true,
            onClick: async () => {
              try {
                const granted = await chrome.permissions.request({ origins: ['file:///*'] });
                if (granted) {
                  await openPdfFromActiveUrl(rawUrl, rawTitle);
                }
              } catch {
                el.pdfFileInput.click();
              }
            }
          },
          {
            label: isEn() ? '📄 Pick file instead' : '📄 Choisir le fichier manuellement',
            onClick: () => el.pdfFileInput.click()
          }
        ]
      });
      return;
    }

    showNotice(isEn() ? `Opening "${target.title}"…` : `Ouverture de « ${target.title} »…`);
    try {
      const data = await fetchPdfBytes(target.fetchUrl, false);
      const blob = new Blob([data], { type: 'application/pdf' });
      await loadPdfData({ data }, target.title, { blobForLibrary: blob });
    } catch {
      showNotice(null);
      showUrlAccessCard({
        title: isEn()
          ? `📄 Could not read "${target.title}" directly`
          : `📄 Impossible d’accéder directement à « ${target.title} »`,
        body: isEn()
          ? 'Chrome blocked direct access to this local file path. Make sure "Allow access to file URLs" is enabled for Fluovox, or choose the PDF below.'
          : 'Chrome a bloqué l’accès direct à ce fichier local. Vérifie que « Autoriser l’accès aux URL de fichier » est activé pour Fluovox, ou choisis le fichier ci-dessous.',
        buttons: [
          {
            label: isEn() ? '📄 Choose PDF file' : '📄 Choisir le fichier PDF',
            primary: true,
            onClick: () => el.pdfFileInput.click()
          },
          {
            label: isEn() ? '⚙ Chrome extension settings' : '⚙ Paramètres Chrome de Fluovox',
            onClick: () => chrome.tabs.create({ url: `chrome://extensions/?id=${chrome.runtime.id}` })
          }
        ]
      });
    }
    return;
  }

  // Case 2: Web (http/https) or Google Drive PDF
  let hasOriginPerm = false;
  if (target.requiredOrigins.length && chrome.permissions?.contains) {
    try {
      hasOriginPerm = await chrome.permissions.contains({ origins: target.requiredOrigins });
    } catch {
      hasOriginPerm = false;
    }
  }

  if (hasOriginPerm) {
    showNotice(isEn() ? `Loading "${target.title}"…` : `Chargement de « ${target.title} »…`);
    try {
      const data = await fetchPdfBytes(target.fetchUrl, true);
      const blob = new Blob([data], { type: 'application/pdf' });
      await loadPdfData({ data }, target.title, { blobForLibrary: blob });
      return;
    } catch (err) {
      showNotice(
        isEn()
          ? `Could not fetch "${target.title}" directly (${err?.message || 'access denied'}). Download it and drag-and-drop it below.`
          : `Impossible de récupérer « ${target.title} » directement (${err?.message || 'accès refusé'}). Télécharge-le puis glisse-le ci-dessous.`
      );
      return;
    }
  }

  // For normal web PDFs, try an instant zero-prompt CORS fetch first (works on many public CDNs & schools)
  if (target.kind === 'web') {
    showNotice(isEn() ? `Opening "${target.title}"…` : `Ouverture de « ${target.title} »…`);
    try {
      const data = await fetchPdfBytes(target.fetchUrl, false);
      const blob = new Blob([data], { type: 'application/pdf' });
      await loadPdfData({ data }, target.title, { blobForLibrary: blob });
      return;
    } catch {
      // Blocked by CORS or login cookies — offer clean 1-click host permission grant below!
    }
  }

  // Offer a 1-click button to grant access ONLY to this PDF's website (stored by Chrome for future PDFs from the same site!)
  showNotice(null);
  const hostLabel = (() => {
    try { return new URL(target.originalUrl).hostname; } catch { return target.originalUrl; }
  })();
  showUrlAccessCard({
    title: isEn()
      ? `📄 Open "${target.title}" in Fluovox`
      : `📄 Ouvrir « ${target.title} » dans Fluovox`,
    body: isEn()
      ? `Click below to allow Fluovox to read PDFs from ${hostLabel}. You only need to allow this site once — future PDFs from ${hostLabel} will open automatically.`
      : `Clique ci-dessous pour autoriser Fluovox à lire les PDF provenant de ${hostLabel}. Cette autorisation n’est demandée qu’une seule fois pour ce site.`,
    buttons: [
      {
        label: isEn() ? '🔓 Allow & open this PDF' : '🔓 Autoriser et ouvrir ce PDF',
        primary: true,
        onClick: async () => {
          try {
            const granted = await chrome.permissions.request({ origins: target.requiredOrigins });
            if (granted) {
              await openPdfFromActiveUrl(rawUrl, rawTitle);
            }
          } catch (err) {
            showNotice(
              isEn()
                ? `Permission was not granted (${err?.message || err}). You can still drag-and-drop the PDF below.`
                : `Autorisation non accordée (${err?.message || err}). Tu peux toujours glisser le PDF ci-dessous.`
            );
          }
        }
      },
      {
        label: isEn() ? '📄 Pick file instead' : '📄 Choisir un fichier local',
        onClick: () => el.pdfFileInput.click()
      }
    ]
  });
}

// Boot
(async function init() {
  syncSystemDarkPreference();
  const settings = await loadSettings();
  currentSettings = settings;
  uiLang = settings.uiLanguage === 'en' ? 'en' : 'fr';

  const initialTheme = settings._userSetReaderTheme
    ? (settings.readerTheme || 'cream')
    : (resolveIsDarkMode(settings.uiTheme || 'auto') ? 'dark' : 'cream');
  applyTheme(initialTheme);
  fontSize = settings.readerFontSize || 21;
  el.docBody.style.fontSize = `${fontSize}px`;

  if (isEn()) {
    document.documentElement.lang = 'en';
    el.spacingBtn.textContent = '↔ Comfort';
    el.loadNewBtn.textContent = '📄 Open PDF';
    el.pickPdfBtn.textContent = '📄 Choose a PDF file';
    el.loadPasteBtn.textContent = '📝 Read pasted text below';
    el.backDropBtn.textContent = 'Load another document';
    el.backToPdfBtn.textContent = '🖼️ Back to PDF page';
    if (el.libraryHomeBtn) el.libraryHomeBtn.textContent = '📚 My Workbooks';
    if (el.libraryTitle) el.libraryTitle.textContent = '📚 Recent Workbooks';
    if (el.librarySub) el.librarySub.textContent = 'Stored locally on this device · auto-resumes last page';
    el.toggleSidebarBtn.textContent = '📑 Pages';
    el.tabThumbsBtn.textContent = '🖼️ Pages';
    el.tabOutlineBtn.textContent = '📑 Chapters';
    el.pdfSearchInput.placeholder = 'Search inside PDF…';
    el.clickReadBtn.textContent = '👆 Click = Read';
    el.pdfSelReadBtn.textContent = '▶ Read selection';
  }
  updateToolbarVisibility();
  annotator.applyI18n();
  renderLibraryShelf();

  chrome.runtime.sendMessage({ type: 'LISEUR_GET_STATE' }, (resp) => {
    if (resp?.ok && resp.state) {
      state = { ...state, ...resp.state };
      renderControls();
    }
  });

  const params = new URLSearchParams(location.search);
  const libIdParam = params.get('libId');
  const urlParam = params.get('url');
  const titleParam = params.get('title') || '';
  const fromParam = params.get('from');

  if (libIdParam) {
    await openWorkbookById(libIdParam);
  } else if (urlParam) {
    await openPdfFromActiveUrl(urlParam, titleParam);
  } else if (fromParam === 'selection') {
    const stored = await chrome.storage.session.get('liseurReaderText');
    const txt = stored?.liseurReaderText || '';
    if (txt) {
      renderDocumentPages([{ pageNumber: 1, text: txt }], isEn() ? 'Selected passage' : 'Passage sélectionné');
    }
  }
})();
