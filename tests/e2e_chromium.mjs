/**
 * Fluovox — Comprehensive Real Chromium MV3 End-to-End Test Suite
 *
 * Loads the actual unpacked `extension/` inside Chromium (`--load-extension`) and verifies:
 *  1. Manifest V3 + managed_schema.json + Service Worker startup
 *  2. Content script auto-injection (Floating Bar + Inline Writing Assist)
 *  3. Floating Bar live interactions (speed preset cycle, language toggle, minimize/expand)
 *  4. Live inline phonetic prediction (FR "farmasi" -> "pharmacie", EN "bikoz" -> "because", Alt+1 insertion)
 *  5. Settings page instant auto-save + EN/FR live UI switch + persistence across reload
 *  6. Side Panel Writing Pad live homophone clues (ver / verre / vert / vers)
 *  7. Built-in PDF.js Reader with a REAL binary .pdf upload + theme & font size controls
 *  8. Popup + Offscreen MV3 CSP verification (Azure Speech SDK + ONNX Runtime Web)
 */
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const EXT_PATH = path.join(ROOT, 'extension');

// Resolve playwright-core from either local node_modules (CI) or VM cache
function loadPlaywright() {
  const candidates = [
    path.join(ROOT, 'node_modules/playwright-core'),
    path.join(process.env.HOME || '', '.cache/fluovox-playwright/node_modules/playwright-core'),
    'playwright-core',
    'playwright'
  ];
  for (const c of candidates) {
    try {
      return require(c);
    } catch {
      // try next
    }
  }
  throw new Error('playwright-core not found. Install it or run inside CI.');
}

/**
 * Generate a valid minimal binary PDF 1.4 file containing extractable text for PDF.js E2E testing.
 */
function buildMinimalPdfBuffer(lines) {
  const escaped = lines.map((l) => l.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)'));
  const streamLines = ['BT', '/F1 14 Tf', '50 720 Td', '20 TL'];
  escaped.forEach((l, i) => {
    streamLines.push(i === 0 ? `(${l}) Tj` : `T* (${l}) Tj`);
  });
  streamLines.push('ET');
  const stream = streamLines.join('\n');

  const objects = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>\nendobj\n',
    `4 0 obj\n<< /Length ${Buffer.byteLength(stream, 'utf8')} >>\nstream\n${stream}\nendstream\nendobj\n`,
    '5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n'
  ];

  let pdf = '%PDF-1.4\n';
  const offsets = [0];
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(pdf, 'utf8'));
    pdf += obj;
  }
  const xrefOffset = Buffer.byteLength(pdf, 'utf8');
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= objects.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  return Buffer.from(pdf, 'utf8');
}

const { chromium } = loadPlaywright();
const USER_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'fluovox-e2e-'));
const SAMPLE_PDF_PATH = path.join(USER_DATA_DIR, 'sample-school-reading.pdf');
fs.writeFileSync(
  SAMPLE_PDF_PATH,
  buildMinimalPdfBuffer([
    'Science Reading Guide',
    'Whales travel thousands of kilometres every summer.',
    'Students can listen at their own comfortable speed.'
  ])
);

const server = http.createServer((req, res) => {
  if (req.url === '/sample-school-reading.pdf') {
    res.writeHead(200, {
      'Content-Type': 'application/pdf',
      'Access-Control-Allow-Origin': '*'
    });
    res.end(fs.readFileSync(SAMPLE_PDF_PATH));
    return;
  }
  if (req.url === '/restricted.pdf') {
    res.writeHead(200, { 'Content-Type': 'application/pdf' });
    res.end(fs.readFileSync(SAMPLE_PDF_PATH));
    return;
  }
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
  res.end(`<!DOCTYPE html><html lang="fr"><head><meta charset="UTF-8"><title>Fluovox E2E</title></head><body>
    <h1>Les baleines du Saint-Laurent</h1>
    <p id="p1">Aujourd'hui en classe de sciences, nous explorons le fleuve Saint-Laurent.</p>
    <textarea id="editorFr" rows="4" cols="50"></textarea>
    <textarea id="editorEn" rows="4" cols="50"></textarea>
  </body></html>`);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const TEST_URL = `http://127.0.0.1:${server.address().port}/`;

let context;
try {
  console.log('Running Fluovox Chromium MV3 End-to-End Tests...\n');
  context = await chromium.launchPersistentContext(USER_DATA_DIR, {
    channel: 'chromium',
    headless: true,
    args: [
      `--disable-extensions-except=${EXT_PATH}`,
      `--load-extension=${EXT_PATH}`,
      '--no-sandbox',
      '--disable-setuid-sandbox'
    ]
  });

  // 1. Extension Service Worker
  let [sw] = context.serviceWorkers();
  if (!sw) sw = await context.waitForEvent('serviceworker', { timeout: 10000 });
  const extId = new URL(sw.url()).host;
  assert.ok(extId && extId.length >= 16);
  console.log(`  ✓ 1. Extension + managed_schema loaded cleanly in Chromium (${extId})`);

  const pageErrors = [];
  const consoleErrors = [];
  const monitor = (p, label) => {
    p.on('pageerror', (e) => pageErrors.push(`[${label}] ${e.message}`));
    p.on('console', (m) => {
      if (m.type() === 'error') {
        const loc = m.location()?.url || '';
        consoleErrors.push(`[${label}] ${m.text()}${loc ? ` (${loc})` : ''}`);
      }
    });
  };

  // 2. Content scripts & Floating Bar interactions
  const webPage = await context.newPage();
  monitor(webPage, 'webpage');
  await webPage.goto(TEST_URL, { waitUntil: 'networkidle' });
  await webPage.waitForSelector('#fluovox-root', { state: 'attached', timeout: 8000 });
  await webPage.waitForSelector('#fluovox-writing-root', { state: 'attached', timeout: 8000 });

  // Helper to wait cleanly for a persisted liseurSettings field in chrome.storage.local
  const waitForSetting = async (key, expected) => {
    const ok = await sw.evaluate(async ({ k, exp }) => {
      for (let i = 0; i < 60; i++) {
        const res = await chrome.storage.local.get('liseurSettings');
        if (res?.liseurSettings?.[k] === exp) return true;
        await new Promise((r) => setTimeout(r, 50));
      }
      return false;
    }, { k: key, exp: expected });
    assert.equal(ok, true, `Timed out waiting for liseurSettings.${key} === ${JSON.stringify(expected)}`);
  };

  // Cycle speed preset, language mode, and collapse floating bar (single monotonic transition)
  const barChecks = await webPage.evaluate(() => {
    const sr = document.getElementById('fluovox-root').shadowRoot;
    const speedVal = sr.getElementById('speedVal');
    const langBtn = sr.getElementById('langBtn');
    const minBtn = sr.getElementById('minBtn');
    const miniFab = sr.getElementById('miniFab');
    const beforeSpeed = speedVal.textContent;
    speedVal.click();
    const afterSpeed = speedVal.textContent;
    langBtn.click();
    const afterLang = langBtn.textContent;
    minBtn.click();
    const fabShown = !miniFab.classList.contains('hidden') && sr.getElementById('bar').classList.contains('hidden');
    return { beforeSpeed, afterSpeed, afterLang, fabShown };
  });
  assert.notEqual(barChecks.beforeSpeed, barChecks.afterSpeed);
  assert.ok(barChecks.afterLang.includes('FR-QC'));
  assert.equal(barChecks.fabShown, true);

  // Wait until background confirms barMinimized=true is persisted, then verify reload persistence
  await waitForSetting('barMinimized', true);
  await webPage.reload({ waitUntil: 'networkidle' });
  await webPage.waitForSelector('#fluovox-root', { state: 'attached', timeout: 8000 });
  await webPage.waitForFunction(() => {
    const sr = document.getElementById('fluovox-root')?.shadowRoot;
    return sr && !sr.getElementById('dock').classList.contains('hidden');
  }, { timeout: 5000 });
  const stayedCollapsed = await webPage.evaluate(() => {
    const sr = document.getElementById('fluovox-root').shadowRoot;
    const fab = sr.getElementById('miniFab');
    return {
      collapsed: sr.getElementById('bar').classList.contains('hidden') && !fab.classList.contains('hidden'),
      opacity: parseFloat(getComputedStyle(fab).opacity)
    };
  });
  assert.equal(stayedCollapsed.collapsed, true, 'Floating bar should stay collapsed after reload');
  assert.ok(Math.abs(stayedCollapsed.opacity - 0.55) < 0.02, `Expected default collapsed opacity ~0.55, got ${stayedCollapsed.opacity}`);

  // Drag the collapsed icon directly and verify it moves WITHOUT expanding and persists position
  const fabBox = await webPage.evaluate(() => {
    const r = document.getElementById('fluovox-root').shadowRoot.getElementById('miniFab').getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  });
  await webPage.mouse.move(fabBox.x, fabBox.y);
  await webPage.mouse.down();
  await webPage.mouse.move(fabBox.x - 120, fabBox.y - 80, { steps: 6 });
  await webPage.mouse.up();
  const afterDrag = await webPage.evaluate(() => {
    const sr = document.getElementById('fluovox-root').shadowRoot;
    const dock = sr.getElementById('dock');
    return {
      stillCollapsed: sr.getElementById('bar').classList.contains('hidden') && !sr.getElementById('miniFab').classList.contains('hidden'),
      right: parseInt(dock.style.right || '24', 10),
      bottom: parseInt(dock.style.bottom || '24', 10)
    };
  });
  assert.equal(afterDrag.stillCollapsed, true, 'Dragging collapsed icon should NOT expand the bar');
  assert.ok(afterDrag.right >= 120, `Expected collapsed icon right >= 120 after drag, got ${afterDrag.right}`);
  assert.ok(afterDrag.bottom >= 85, `Expected collapsed icon bottom >= 85 after drag, got ${afterDrag.bottom}`);

  // Wait past click-suppression window, then click collapsed icon to expand back cleanly
  await webPage.waitForTimeout(280);
  const barRestored = await webPage.evaluate(() => {
    const sr = document.getElementById('fluovox-root').shadowRoot;
    sr.getElementById('miniFab').click();
    return !sr.getElementById('bar').classList.contains('hidden');
  });
  assert.equal(barRestored, true);
  await waitForSetting('barMinimized', false);
  console.log(`  ✓ 2. Floating bar controls, collapsed-icon drag (${afterDrag.right}px, ${afterDrag.bottom}px), & reload persistence verified`);

  // Reset language mode back to 'auto' via clicks & verify GoogleBook/Android empty-e.code shortcuts
  const shortcutChecks = await webPage.evaluate(async () => {
    const sr = document.getElementById('fluovox-root').shadowRoot;
    sr.getElementById('langBtn').click(); // en
    sr.getElementById('langBtn').click(); // auto
    const toast = sr.getElementById('toast');
    const fireAndCheck = async (init) => {
      toast.classList.add('hidden');
      toast.textContent = '';
      window.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init }));
      await new Promise((r) => setTimeout(r, 80));
      const fired = !toast.classList.contains('hidden') && toast.textContent.length > 0;
      await new Promise((r) => setTimeout(r, 380)); // past 350ms debounce
      return fired;
    };
    return {
      altR: await fireAndCheck({ altKey: true, key: 'r', code: '' }),
      altSpaceEmptyCode: await fireAndCheck({ altKey: true, key: ' ', code: '' }),
      altShiftLEmptyCode: await fireAndCheck({ altKey: true, shiftKey: true, key: 'L', code: '' }),
      ctrlShiftY: await fireAndCheck({ ctrlKey: true, shiftKey: true, key: 'Y', code: 'KeyY' })
    };
  });
  assert.deepEqual(shortcutChecks, {
    altR: true,
    altSpaceEmptyCode: true,
    altShiftLEmptyCode: true,
    ctrlShiftY: true
  });
  console.log('  ✓ 2b. GoogleBook/Android keyboard shortcuts verified (Alt+R, Alt+Space, Alt+Shift+L, Ctrl+Shift+Y)');

  // 3. Inline Phonetic Writing Assist — French ("farmasi" -> "pharmacie")
  await webPage.click('#editorFr');
  await webPage.type('#editorFr', 'Je vais a la farmasi', { delay: 12 });
  await webPage.waitForFunction(() => {
    const sr = document.getElementById('fluovox-writing-root')?.shadowRoot;
    return sr && sr.querySelectorAll('.item').length > 0;
  }, { timeout: 6000 });
  const frTop = await webPage.evaluate(() =>
    document.getElementById('fluovox-writing-root').shadowRoot.querySelector('.item .w')?.textContent?.trim()
  );
  assert.equal(frTop, 'pharmacie');
  await webPage.evaluate(() =>
    document.getElementById('fluovox-writing-root').shadowRoot.querySelector('.item').click()
  );
  assert.ok((await webPage.inputValue('#editorFr')).includes('pharmacie'));

  // Inline Phonetic Writing Assist — English ESL ("bikoz" -> "because") via Alt+1 shortcut
  await webPage.click('#editorEn');
  await webPage.type('#editorEn', 'I like reading stories bikoz', { delay: 12 });
  await webPage.waitForFunction(() => {
    const sr = document.getElementById('fluovox-writing-root')?.shadowRoot;
    return sr && sr.querySelector('.item .w')?.textContent?.trim() === 'because';
  }, { timeout: 6000 });
  await webPage.keyboard.press('Alt+1');
  assert.ok((await webPage.inputValue('#editorEn')).includes('because'));
  console.log('  ✓ 3. Inline phonetic predictor E2E verified (FR "farmasi"->"pharmacie", EN "bikoz"->"because" via Alt+1)');

  // 4. Options Page instant auto-save + live EN/FR UI language persistence
  const optPage = await context.newPage();
  monitor(optPage, 'options');
  await optPage.goto(`chrome-extension://${extId}/options/options.html`, { waitUntil: 'networkidle' });
  await optPage.selectOption('#uiLanguage', 'en');
  await optPage.waitForTimeout(200);
  assert.ok((await optPage.textContent('h1')).includes('Settings'));
  await optPage.reload({ waitUntil: 'networkidle' });
  assert.equal(await optPage.inputValue('#uiLanguage'), 'en');
  assert.ok((await optPage.textContent('h1')).includes('Settings'));
  // Restore French default & verify system Dark Mode default + manual override
  await optPage.selectOption('#uiLanguage', 'fr');
  assert.equal(await optPage.inputValue('#uiTheme'), 'auto');
  await optPage.emulateMedia({ colorScheme: 'dark' });
  const darkBgAuto = await optPage.evaluate(() => getComputedStyle(document.body).backgroundColor);
  assert.equal(darkBgAuto, 'rgb(15, 23, 42)', `Options should follow system dark mode by default, got ${darkBgAuto}`);
  await optPage.selectOption('#uiTheme', 'light');
  await optPage.waitForTimeout(150);
  const lightOverrideBg = await optPage.evaluate(() => getComputedStyle(document.body).backgroundColor);
  assert.equal(lightOverrideBg, 'rgb(241, 245, 249)', `Explicit light override should apply, got ${lightOverrideBg}`);
  await optPage.selectOption('#uiTheme', 'auto');
  await optPage.emulateMedia({ colorScheme: 'light' });
  await optPage.waitForTimeout(150);

  // Verify collapsed bar opacity slider default, persistence, and live sync to open web tab
  assert.equal(await optPage.inputValue('#collapsedBarOpacity'), '55');
  await optPage.evaluate(() => {
    const slider = document.getElementById('collapsedBarOpacity');
    slider.value = '35';
    slider.dispatchEvent(new Event('input', { bubbles: true }));
    slider.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await waitForSetting('collapsedBarOpacity', 0.35);
  assert.equal(await optPage.textContent('#collapsedBarOpacityVal'), '35 %');
  await optPage.reload({ waitUntil: 'networkidle' });
  assert.equal(await optPage.inputValue('#collapsedBarOpacity'), '35');
  await webPage.waitForFunction(() => {
    const fab = document.getElementById('fluovox-root')?.shadowRoot?.getElementById('miniFab');
    return fab?.style.getPropertyValue('--fv-fab-opacity') === '0.35';
  }, { timeout: 5000 });
  // Restore default 55%
  await optPage.evaluate(() => {
    const slider = document.getElementById('collapsedBarOpacity');
    slider.value = '55';
    slider.dispatchEvent(new Event('input', { bubbles: true }));
    slider.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await waitForSetting('collapsedBarOpacity', 0.55);
  console.log('  ✓ 4. Options instant auto-save, live EN/FR UI, dark mode, & collapsed opacity verified');

  // 5. Side Panel Writing Pad (FR homophones)
  const spPage = await context.newPage();
  monitor(spPage, 'sidepanel');
  await spPage.goto(`chrome-extension://${extId}/sidepanel/sidepanel.html`, { waitUntil: 'networkidle' });
  await spPage.click('#tabWrite');
  await spPage.fill('#writeInput', 'Je bois un ver');
  await spPage.dispatchEvent('#writeInput', 'input');
  await spPage.waitForSelector('.pred-item', { timeout: 6000 });
  const spWords = await spPage.$$eval('.pred-item .pred-word', (els) => els.map((e) => e.textContent.trim()));
  assert.ok(spWords.includes('verre') && spWords.includes('vert'));
  console.log(`  ✓ 5. Side Panel Writing Pad homophones verified (${spWords.slice(0, 4).join(', ')})`);

  // 6. Real Binary PDF Upload inside Built-in Visual PDF.js Workbook Viewer + Calm Text toggle
  const readerPage = await context.newPage();
  monitor(readerPage, 'reader');
  await readerPage.goto(`chrome-extension://${extId}/reader/reader.html`, { waitUntil: 'networkidle' });
  await readerPage.setInputFiles('#pdfFileInput', SAMPLE_PDF_PATH);
  await readerPage.waitForSelector('#pdfViewer.show .pdf-page-slot[data-page="1"] canvas', { timeout: 8000 });
  await readerPage.waitForSelector('.pdf-page-slot[data-page="1"] .textLayer span', { timeout: 8000 });
  const visualPdfInfo = await readerPage.evaluate(() => {
    const canvas = document.querySelector('.pdf-page-slot[data-page="1"] canvas');
    const tl = document.querySelector('.pdf-page-slot[data-page="1"] .textLayer');
    const spans = [...(tl?.querySelectorAll('span') || [])];
    const firstSpan = spans.find((s) => (s.textContent || '').trim().length >= 10);
    const r = firstSpan?.getBoundingClientRect();
    return {
      w: canvas?.width || 0,
      h: canvas?.height || 0,
      hasEndOfContent: Boolean(tl?.querySelector('.endOfContent')),
      cursor: tl ? getComputedStyle(tl).cursor : '',
      firstRect: r ? { left: r.left, right: r.right, top: r.top, height: r.height } : null,
      text: spans.map((s) => s.textContent).join(' ')
    };
  });
  assert.ok(visualPdfInfo.w > 200 && visualPdfInfo.h > 200, `Expected rendered PDF canvas, got ${visualPdfInfo.w}x${visualPdfInfo.h}`);
  assert.ok(visualPdfInfo.text.includes('Whales travel thousands'), `Expected PDF TextLayer text, got: ${visualPdfInfo.text}`);
  assert.equal(visualPdfInfo.hasEndOfContent, true, 'PDF TextLayer must include .endOfContent selection stabilizer');
  assert.equal(visualPdfInfo.cursor, 'text', 'PDF TextLayer must keep cursor: text for smooth drag selection');

  // Verify real mouse drag-selection inside PDF TextLayer shows selection bubble without triggering Click-to-Read,
  // and clicking #playBtn preserves selection and highlights the selected passage!
  assert.ok(visualPdfInfo.firstRect, 'Expected measurable span rect in PDF TextLayer');
  const dragY = visualPdfInfo.firstRect.top + visualPdfInfo.firstRect.height / 2;
  await readerPage.mouse.move(visualPdfInfo.firstRect.left + 4, dragY);
  await readerPage.mouse.down();
  await readerPage.mouse.move(visualPdfInfo.firstRect.right + 12, dragY, { steps: 6 });
  await readerPage.mouse.up();
  await readerPage.waitForTimeout(80);
  const dragSelState = await readerPage.evaluate(() => ({
    sel: (window.getSelection()?.toString() || '').trim(),
    bubble: document.getElementById('pdfSelBubble')?.classList.contains('show'),
    hlCount: document.querySelectorAll('.pdf-hl-sent').length
  }));
  assert.ok(dragSelState.sel.length >= 6, `Expected PDF drag selection text, got "${dragSelState.sel}"`);
  assert.equal(dragSelState.bubble, true, 'Expected floating selection bubble after PDF drag');
  assert.equal(dragSelState.hlCount, 0, 'Drag selection must not accidentally trigger Click-to-Read');
  await readerPage.click('#playBtn');
  await readerPage.waitForSelector('.pdf-hl-sent', { timeout: 5000 });
  await readerPage.click('#stopBtn').catch(() => {});

  await readerPage.click('#zoomInBtn');
  await readerPage.click('#viewModeBtn'); // Switch to Calm Text mode for current page
  await readerPage.waitForSelector('#docCard.show .sent', { timeout: 8000 });
  const pdfSents = await readerPage.$$eval('.sent', (els) => els.map((e) => e.textContent.trim()));
  assert.ok(pdfSents.length >= 2, `Expected >=2 extracted PDF sentences, got: ${pdfSents}`);
  assert.ok(pdfSents.join(' ').includes('Whales travel thousands'));
  await readerPage.click('#themeBtn');
  assert.ok((await readerPage.getAttribute('body', 'class')).includes('theme-light'));
  await readerPage.click('#fontUpBtn');

  // 6a. Phase 2: Digital Workbook Answering (text + offline phonetic predictor, checkmark, highlight, IndexedDB restore, local PDF export)
  await readerPage.click('#backToPdfBtn');
  await readerPage.waitForSelector('.pdf-page-slot[data-page="1"] .pdf-ann-layer', { timeout: 8000 });
  await readerPage.click('#annotateModeBtn');
  await readerPage.waitForSelector('#annToolbar.show', { timeout: 4000 });

  const annLayerBox = await readerPage.locator('.pdf-page-slot[data-page="1"] .pdf-ann-layer').boundingBox();
  assert.ok(annLayerBox && annLayerBox.width > 200, 'Expected visible annotation layer');

  // Click on page to drop a text box and test offline FR phonetic prediction ("farmasi" -> "pharmacie" via Alt+1)
  await readerPage.mouse.click(annLayerBox.x + 120, annLayerBox.y + 220);
  await readerPage.waitForSelector('.ann-textarea', { timeout: 4000 });
  await readerPage.keyboard.type('Je vais a la farmasi', { delay: 10 });
  await readerPage.waitForSelector('#readerWaPopup.show .rwa-word', { timeout: 6000 });
  const rwaTop = await readerPage.textContent('#readerWaPopup .rwa-word');
  assert.equal(rwaTop.trim(), 'pharmacie');
  await readerPage.keyboard.press('Alt+1');
  const typedAnswer = await readerPage.inputValue('.ann-textarea');
  assert.ok(typedAnswer.includes('pharmacie'), `Expected phonetic prediction insertion, got "${typedAnswer}"`);

  // Stamp a checkmark ✓
  await readerPage.click('.ann-tool-btn[data-tool="check"]');
  await readerPage.mouse.click(annLayerBox.x + 80, annLayerBox.y + 300);
  await readerPage.waitForSelector('.ann-stamp', { timeout: 4000 });

  // Draw a translucent study highlight
  await readerPage.click('.ann-tool-btn[data-tool="highlight"]');
  await readerPage.mouse.move(annLayerBox.x + 100, annLayerBox.y + 360);
  await readerPage.mouse.down();
  await readerPage.mouse.move(annLayerBox.x + 260, annLayerBox.y + 382, { steps: 6 });
  await readerPage.mouse.up();
  await readerPage.waitForSelector('.ann-highlight', { timeout: 4000 });

  // Wait for automatic IndexedDB persistence, return to library shelf, reopen, and verify all 3 annotations restore!
  await readerPage.waitForFunction(() => /Enregistré|Saved/.test(document.getElementById('annSaveStatus')?.textContent || ''), { timeout: 6000 });
  await readerPage.click('#libraryHomeBtn');
  await readerPage.waitForSelector('#librarySection.show .library-card', { timeout: 8000 });
  await readerPage.click('#libraryGrid .library-card');
  await readerPage.waitForSelector('.pdf-page-slot[data-page="1"][data-rendered="1"]', { timeout: 10000 });
  await readerPage.waitForSelector('.ann-textarea', { timeout: 6000 });
  const restoredCounts = await readerPage.evaluate(() => ({
    text: document.querySelector('.ann-textarea')?.value || '',
    stamps: document.querySelectorAll('.ann-stamp').length,
    highlights: document.querySelectorAll('.ann-highlight').length
  }));
  assert.ok(restoredCounts.text.includes('pharmacie'), `Restored answer text missing: ${JSON.stringify(restoredCounts)}`);
  assert.equal(restoredCounts.stamps, 1);
  assert.equal(restoredCounts.highlights, 1);

  // Trigger offline filled-PDF export via the flexible Export Modal and verify valid %PDF- bytes download
  await readerPage.click('#annotateModeBtn');
  await readerPage.waitForSelector('#annExportModalBtn:not([disabled])', { timeout: 4000 });
  await readerPage.click('#annExportModalBtn');
  await readerPage.waitForSelector('#exportPdfModal.show', { timeout: 4000 });
  const [download] = await Promise.all([
    readerPage.waitForEvent('download', { timeout: 15000 }),
    readerPage.click('#exportConfirmBtn')
  ]);
  const dlPath = await download.path();
  assert.ok(dlPath, 'Expected downloaded filled PDF path');
  const dlHeader = fs.readFileSync(dlPath).subarray(0, 5).toString('ascii');
  assert.equal(dlHeader, '%PDF-', `Downloaded file must start with %PDF-, got "${dlHeader}"`);
  console.log(`  ✓ 6a. Phase 2 Digital Workbook Answering verified (phonetic Alt+1, ✓ stamp, highlight, IndexedDB restore, ${download.suggestedFilename()})`);

  // 6b. Direct-open active Chrome PDF URLs (HTTP CORS-open, HTTP CORS-restricted auto-load, and local file:// 1-click grant card)
  const directPdfPage = await context.newPage();
  monitor(directPdfPage, 'reader-direct-url');
  await directPdfPage.goto(
    `chrome-extension://${extId}/reader/reader.html?url=${encodeURIComponent(`${TEST_URL}sample-school-reading.pdf`)}`,
    { waitUntil: 'domcontentloaded' }
  );
  await directPdfPage.waitForSelector('.pdf-page-slot[data-page="1"][data-rendered="1"]', { timeout: 10000 });
  const directText = await directPdfPage.evaluate(() =>
    [...document.querySelectorAll('.pdf-page-slot[data-page="1"] .textLayer span')].map((s) => s.textContent).join(' ')
  );
  assert.ok(directText.includes('Whales travel thousands'), `Direct HTTP PDF URL did not auto-render: ${directText}`);

  const restrictedPdfPage = await context.newPage();
  monitor(restrictedPdfPage, 'reader-restricted-url');
  await restrictedPdfPage.goto(
    `chrome-extension://${extId}/reader/reader.html?url=${encodeURIComponent(`${TEST_URL}restricted.pdf`)}`,
    { waitUntil: 'domcontentloaded' }
  );
  await restrictedPdfPage.waitForSelector('.pdf-page-slot[data-page="1"][data-rendered="1"]', { timeout: 10000 });
  const restrictedText = await restrictedPdfPage.evaluate(() =>
    [...document.querySelectorAll('.pdf-page-slot[data-page="1"] .textLayer span')].map((s) => s.textContent).join(' ')
  );
  assert.ok(restrictedText.includes('Whales travel thousands'), `CORS-restricted HTTP PDF did not auto-render: ${restrictedText}`);

  // Also verify Android/GoogleBook chrome-native://pdf/link?url=... unwrapping & direct auto-load!
  const nativePdfPage = await context.newPage();
  monitor(nativePdfPage, 'reader-chrome-native');
  const nativeUrl = `chrome-native://pdf/link?url=${encodeURIComponent(`${TEST_URL}restricted.pdf`)}`;
  await nativePdfPage.goto(
    `chrome-extension://${extId}/reader/reader.html?url=${encodeURIComponent(nativeUrl)}&title=${encodeURIComponent('restricted.pdf')}`,
    { waitUntil: 'domcontentloaded' }
  );
  await nativePdfPage.waitForSelector('.pdf-page-slot[data-page="1"][data-rendered="1"]', { timeout: 10000 });

  const filePdfPage = await context.newPage();
  monitor(filePdfPage, 'reader-file-url');
  await filePdfPage.goto(
    `chrome-extension://${extId}/reader/reader.html?url=${encodeURIComponent(`file://${SAMPLE_PDF_PATH}`)}`,
    { waitUntil: 'domcontentloaded' }
  );
  await filePdfPage.waitForSelector('#urlAccessCard.show button.btn-primary', { timeout: 10000 });
  const fileCardTitle = await filePdfPage.textContent('#urlAccessTitle');
  assert.ok(fileCardTitle.includes('sample-school-reading.pdf'), `Expected filename in local PDF helper, got: ${fileCardTitle}`);

  // 6c. Offline Recent Workbooks library (IndexedDB auto-save, shelf card, popup quick-resume, & Android content:// auto-match!)
  await directPdfPage.click('#libraryHomeBtn');
  await directPdfPage.waitForSelector('#librarySection.show .library-card', { timeout: 8000 });
  const shelfInfo = await directPdfPage.evaluate(() => {
    const cards = [...document.querySelectorAll('#libraryGrid .library-card')];
    return {
      count: cards.length,
      names: cards.map((c) => c.querySelector('.library-name')?.textContent?.trim() || '')
    };
  });
  assert.ok(shelfInfo.count >= 1, 'Expected at least 1 saved workbook card in #libraryGrid');
  assert.ok(
    shelfInfo.names.some((n) => n.includes('sample-school-reading')),
    `Expected sample-school-reading in Recent Workbooks shelf, got: ${shelfInfo.names}`
  );

  // Verify Android chrome-native://pdf/link?url=content://... auto-opens the matching saved workbook from IndexedDB!
  const contentMatchPage = await context.newPage();
  monitor(contentMatchPage, 'reader-content-match');
  const contentNativeUrl = `chrome-native://pdf/link?url=${encodeURIComponent('content://media/external/downloads/66092')}`;
  await contentMatchPage.goto(
    `chrome-extension://${extId}/reader/reader.html?url=${encodeURIComponent(contentNativeUrl)}&title=${encodeURIComponent('sample-school-reading.pdf')}`,
    { waitUntil: 'domcontentloaded' }
  );
  await contentMatchPage.waitForSelector('.pdf-page-slot[data-page="1"][data-rendered="1"]', { timeout: 10000 });

  console.log(`  ✓ 6. Visual PDF.js Viewer (${visualPdfInfo.w}x${visualPdfInfo.h} canvas + TextLayer + direct HTTP/CORS/chrome-native open + Offline Library) & Calm Text mode (${pdfSents.length} sentences) verified`);

  // 7. Popup page + quick inline writing helper toggle + Recent Workbooks list (syncs live to open web tabs)
  const popupPage = await context.newPage();
  monitor(popupPage, 'popup');
  await popupPage.goto(`chrome-extension://${extId}/popup/popup.html`, { waitUntil: 'networkidle' });
  assert.ok((await popupPage.textContent('body')).includes('Fluovox'));
  await popupPage.waitForSelector('#recentBooksSection:not(.hidden) .recent-book-btn', { timeout: 6000 });
  const popupRecentText = await popupPage.textContent('#recentBooksList');
  assert.ok(popupRecentText.includes('sample-school-reading'), `Expected recent workbook in popup, got: ${popupRecentText}`);
  assert.equal(await popupPage.isChecked('#writingAssistToggle'), true);
  // Confirm zero switch animation on popup open (no .animate class until user clicks)
  const noOpenAnimOn = await popupPage.evaluate(() => {
    const row = document.getElementById('writingToggleRow');
    const slider = row.querySelector('.slider');
    return row.classList.contains('ready') && !row.classList.contains('animate') && getComputedStyle(slider).transitionDuration === '0s';
  });
  assert.equal(noOpenAnimOn, true, 'Writing toggle should never animate on popup open when ON');
  await popupPage.click('#writingToggleRow');
  await waitForSetting('enableWritingAssist', false);
  assert.equal(await popupPage.isChecked('#writingAssistToggle'), false);
  await popupPage.reload({ waitUntil: 'networkidle' });
  assert.equal(await popupPage.isChecked('#writingAssistToggle'), false);
  const noOpenAnimOff = await popupPage.evaluate(() => {
    const row = document.getElementById('writingToggleRow');
    const slider = row.querySelector('.slider');
    return row.classList.contains('ready') && !row.classList.contains('animate') && getComputedStyle(slider).transitionDuration === '0s';
  });
  assert.equal(noOpenAnimOff, true, 'Writing toggle should never animate on popup open when OFF');

  // Confirm inline writing popup stays hidden on the already-open webpage tab
  await webPage.bringToFront();
  await webPage.fill('#editorFr', '');
  await webPage.type('#editorFr', 'farmasi', { delay: 10 });
  await webPage.waitForTimeout(220);
  const popupHiddenWhileOff = await webPage.evaluate(() => {
    const sr = document.getElementById('fluovox-writing-root')?.shadowRoot;
    return sr?.getElementById('card')?.classList.contains('hidden');
  });
  assert.equal(popupHiddenWhileOff, true, 'Inline writing helper should stay hidden when toggled OFF in popup');

  // Re-enable from popup cleanly
  await popupPage.bringToFront();
  await popupPage.click('#writingToggleRow');
  await waitForSetting('enableWritingAssist', true);
  assert.equal(await popupPage.isChecked('#writingAssistToggle'), true);

  // Verify popup dark mode works both via native prefers-color-scheme AND via tab-synced fallback (GoogleBook/Android Chrome)
  await popupPage.emulateMedia({ colorScheme: 'dark' });
  const popupDarkNative = await popupPage.evaluate(() => getComputedStyle(document.body).backgroundColor);
  assert.equal(popupDarkNative, 'rgb(15, 23, 42)', `Popup should render dark with native dark media, got ${popupDarkNative}`);
  await popupPage.emulateMedia({ colorScheme: 'light' });
  await sw.evaluate(() => chrome.storage.local.set({ fluovoxSystemDark: true }));
  await popupPage.reload({ waitUntil: 'networkidle' });
  const popupDarkFallback = await popupPage.evaluate(() => getComputedStyle(document.body).backgroundColor);
  assert.equal(popupDarkFallback, 'rgb(15, 23, 42)', `Popup should render dark via tab-synced fluovoxSystemDark fallback, got ${popupDarkFallback}`);
  await sw.evaluate(() => chrome.storage.local.set({ fluovoxSystemDark: false }));
  console.log('  ✓ 7. Toolbar Popup + writing toggle + native/tab-synced dark mode verified');

  // 8. Offscreen Document MV3 CSP + Vendored SDKs
  const offPage = await context.newPage();
  monitor(offPage, 'offscreen');
  await offPage.goto(`chrome-extension://${extId}/offscreen/offscreen.html`, { waitUntil: 'networkidle' });
  const sdks = await offPage.evaluate(() => ({
    azure: Boolean(window.SpeechSDK && window.SpeechSDK.SpeechSynthesisBoundaryType?.Word === 'WordBoundary'),
    ort: Boolean(window.ort && window.ort.InferenceSession)
  }));
  assert.equal(sdks.azure, true);
  assert.equal(sdks.ort, true);
  console.log('  ✓ 8. Offscreen MV3 CSP verified (Azure Speech SDK + ONNX Runtime Web loaded)');

  assert.equal(pageErrors.length, 0, `Uncaught page errors:\n${pageErrors.join('\n')}`);
  const realConsoleErrors = consoleErrors.filter((e) => !e.includes('local-defaults.json'));
  assert.equal(realConsoleErrors.length, 0, `Console errors:\n${realConsoleErrors.join('\n')}`);

  console.log('\nAll 8 real Chromium MV3 end-to-end validations passed with zero errors!');
} finally {
  if (context) await context.close();
  server.close();
  fs.rmSync(USER_DATA_DIR, { recursive: true, force: true });
}
