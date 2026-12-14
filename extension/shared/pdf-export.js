/**
 * Fluovox — 100% Local Offline Filled-PDF Exporter
 *
 * Bakes student workbook annotations (typed text answers, ✓/✗/○ checkmarks, and study
 * highlights) directly onto the PDF pages using vendored `pdf-lib` — zero servers, zero uploads.
 * Supports:
 *   - Full workbook export OR annotated-pages-only export (lightweight hand-in for Google Classroom)
 *   - All page rotations (0°, 90°, 180°, 270°) & non-zero CropBox origins
 *   - Full Quebec French accented character set (é, è, ê, ç, à, œ, « », ’)
 */

import { PDFDocument, StandardFonts, rgb, degrees } from '../vendor/pdf-lib/pdf-lib.esm.min.js';
import { sanitizePagesMap, getAnnotatedPageNumbers } from './pdf-annotations.js';

export function hexToRgbComponents(hex, fallback = [0.11, 0.31, 0.85]) {
  const m = String(hex || '').trim().match(/^#([0-9a-fA-F]{2})([0-9a-fA-F]{2})([0-9a-fA-F]{2})$/);
  if (!m) return fallback;
  return [
    parseInt(m[1], 16) / 255,
    parseInt(m[2], 16) / 255,
    parseInt(m[3], 16) / 255
  ];
}

/**
 * Sanitize user text for WinAnsi (StandardFonts.Helvetica) while preserving all French
 * accented characters (é, è, ê, ë, à, â, ç, ù, û, ô, î, ï, œ, Œ, «, », €).
 */
export function sanitizeForWinAnsi(str) {
  let s = String(str || '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .replace(/\u00A0/g, ' ')
    .replace(/\u2026/g, '...')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"');

  // Filter any character outside WinAnsi representable codepoints so pdf-lib never throws
  let out = '';
  for (const ch of s) {
    const code = ch.charCodeAt(0);
    if (
      ch === '\n' ||
      (code >= 0x20 && code <= 0x7e) ||
      (code >= 0xa0 && code <= 0xff) ||
      ch === 'Œ' ||
      ch === 'œ' ||
      ch === 'Ÿ' ||
      ch === '€' ||
      ch === '•' ||
      ch === 'Š' ||
      ch === 'š' ||
      ch === 'Ž' ||
      ch === 'ž'
    ) {
      out += ch;
    } else {
      out += ' ';
    }
  }
  return out;
}

/**
 * Map a point `(vx, vy)` in unscaled visual PDF viewport space (origin top-left of rendered page)
 * back to raw unrotated PDF page coordinates `(px, py)` for pdf-lib drawing primitives.
 */
export function viewportPointToPdf(vx, vy, cropBox, rotationAngle = 0) {
  const cx = Number(cropBox?.x) || 0;
  const cy = Number(cropBox?.y) || 0;
  const rawW = Number(cropBox?.width) || 612;
  const rawH = Number(cropBox?.height) || 792;
  const rot = ((Math.round(Number(rotationAngle) || 0) % 360) + 360) % 360;

  if (rot === 90) {
    return { x: cx + vy, y: cy + vx };
  }
  if (rot === 180) {
    return { x: cx + rawW - vx, y: cy + vy };
  }
  if (rot === 270) {
    return { x: cx + rawW - vy, y: cy + rawH - vx };
  }
  // 0 deg (standard portrait / landscape)
  return { x: cx + vx, y: cy + rawH - vy };
}

/**
 * Word-wrap multiline text to fit within `maxWidth` using exact font glyph widths.
 */
export function wrapTextForPdfWidth(text, maxWidth, font, fontSize) {
  const safe = sanitizeForWinAnsi(text);
  const paragraphs = safe.split('\n');
  const lines = [];
  const limit = Math.max(36, Number(maxWidth) || 200);

  for (const para of paragraphs) {
    if (!para) {
      lines.push('');
      continue;
    }
    const words = para.split(/(\s+)/);
    let current = '';
    for (const token of words) {
      const candidate = current + token;
      const width = font.widthOfTextAtSize(candidate, fontSize);
      if (current && width > limit && token.trim()) {
        lines.push(current.trimEnd());
        current = token.trimStart();
      } else {
        current = candidate;
      }
    }
    if (current || !para.trim()) lines.push(current.trimEnd());
  }
  return lines;
}

function drawAnnotationsOnPage(page, annotations, font) {
  if (!annotations || !annotations.length) return;
  const cropBox = page.getCropBox ? page.getCropBox() : { x: 0, y: 0, ...page.getSize() };
  const rot = ((Math.round(page.getRotation()?.angle || 0) % 360) + 360) % 360;

  // Draw highlights first (underneath text & checkmarks), then stamps, then text answers
  const highlights = annotations.filter((a) => a.kind === 'highlight');
  const stamps = annotations.filter((a) => a.kind === 'stamp');
  const texts = annotations.filter((a) => a.kind === 'text');

  for (const hl of highlights) {
    const p1 = viewportPointToPdf(hl.x, hl.y, cropBox, rot);
    const p2 = viewportPointToPdf(hl.x + hl.w, hl.y + hl.h, cropBox, rot);
    const minX = Math.min(p1.x, p2.x);
    const minY = Math.min(p1.y, p2.y);
    const width = Math.abs(p2.x - p1.x);
    const height = Math.abs(p2.y - p1.y);
    const [r, g, b] = hexToRgbComponents(hl.color, [0.99, 0.88, 0.28]);
    page.drawRectangle({
      x: minX,
      y: minY,
      width,
      height,
      color: rgb(r, g, b),
      opacity: 0.36
    });
  }

  for (const st of stamps) {
    const [r, g, b] = hexToRgbComponents(st.color, [0.11, 0.31, 0.85]);
    const color = rgb(r, g, b);
    const s = st.size || 16;
    const stroke = Math.max(1.6, s * 0.14);

    if (st.symbol === 'cross') {
      const rOff = s * 0.36;
      const a1 = viewportPointToPdf(st.x - rOff, st.y - rOff, cropBox, rot);
      const a2 = viewportPointToPdf(st.x + rOff, st.y + rOff, cropBox, rot);
      const b1 = viewportPointToPdf(st.x + rOff, st.y - rOff, cropBox, rot);
      const b2 = viewportPointToPdf(st.x - rOff, st.y + rOff, cropBox, rot);
      page.drawLine({ start: a1, end: a2, thickness: stroke, color });
      page.drawLine({ start: b1, end: b2, thickness: stroke, color });
    } else if (st.symbol === 'circle') {
      const center = viewportPointToPdf(st.x, st.y, cropBox, rot);
      page.drawCircle({
        x: center.x,
        y: center.y,
        size: s * 0.44,
        borderColor: color,
        borderWidth: stroke
      });
    } else {
      // Crisp vector checkmark ✓
      const pStart = viewportPointToPdf(st.x - s * 0.38, st.y + s * 0.04, cropBox, rot);
      const pMid = viewportPointToPdf(st.x - s * 0.08, st.y + s * 0.34, cropBox, rot);
      const pEnd = viewportPointToPdf(st.x + s * 0.42, st.y - s * 0.34, cropBox, rot);
      page.drawLine({ start: pStart, end: pMid, thickness: stroke, color });
      page.drawLine({ start: pMid, end: pEnd, thickness: stroke, color });
    }
  }

  for (const tb of texts) {
    const content = String(tb.text || '').trim();
    if (!content) continue;
    const [r, g, b] = hexToRgbComponents(tb.color, [0.11, 0.31, 0.85]);
    const color = rgb(r, g, b);
    const fontSize = tb.fontSize || 13;
    const lineHeight = fontSize * 1.28;
    const innerPadX = 3;
    const innerPadTop = 2;
    const lines = wrapTextForPdfWidth(content, Math.max(40, (tb.w || 210) - innerPadX * 2), font, fontSize);

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (!line) continue;
      const baselineVy = tb.y + innerPadTop + fontSize * 0.92 + i * lineHeight;
      const pt = viewportPointToPdf(tb.x + innerPadX, baselineVy, cropBox, rot);
      page.drawText(line, {
        x: pt.x,
        y: pt.y,
        size: fontSize,
        font,
        color,
        rotate: rot ? degrees(rot) : undefined
      });
    }
  }
}

/**
 * Parse a user-entered page range string (e.g. "44-47, 52" or "1, 3-5") into sorted unique
 * 1-based PDF page numbers. When `usePrintedNumbers` is true and `printedOffset > 0`,
 * entered numbers are treated as printed workbook page numbers and shifted by `printedOffset`.
 */
export function parsePageRangeInput(inputStr, totalPages, printedOffset = 0, usePrintedNumbers = false) {
  const maxPage = Math.max(1, Math.round(Number(totalPages) || 1));
  const offset = usePrintedNumbers && Number(printedOffset) > 0 ? Math.round(Number(printedOffset)) : 0;
  const raw = String(inputStr || '').trim();
  if (!raw) return { pages: [], invalidTokens: [] };

  const tokens = raw.split(/[,;]+/).map((t) => t.trim()).filter(Boolean);
  const pageSet = new Set();
  const invalidTokens = [];

  for (const tok of tokens) {
    const rangeMatch = tok.match(/^(\d{1,4})\s*[-–—]\s*(\d{1,4})$/);
    if (rangeMatch) {
      let a = Number(rangeMatch[1]) + offset;
      let b = Number(rangeMatch[2]) + offset;
      if (a > b) [a, b] = [b, a];
      const clampedStart = Math.max(1, a);
      const clampedEnd = Math.min(maxPage, b);
      if (clampedStart > clampedEnd) {
        invalidTokens.push(tok);
      } else {
        for (let p = clampedStart; p <= clampedEnd; p++) pageSet.add(p);
      }
      continue;
    }

    const singleMatch = tok.match(/^(\d{1,4})$/);
    if (singleMatch) {
      const p = Number(singleMatch[1]) + offset;
      if (p >= 1 && p <= maxPage) pageSet.add(p);
      else invalidTokens.push(tok);
      continue;
    }

    invalidTokens.push(tok);
  }

  return {
    pages: [...pageSet].sort((a, b) => a - b),
    invalidTokens
  };
}

/**
 * Bake annotations onto the original PDF bytes and return a ready-to-download `Uint8Array`.
 *
 * @param {Uint8Array|ArrayBuffer} sourceBytes - Raw bytes of the open PDF
 * @param {Record<number, Array>} pagesMap - Map of 1-based pageNum -> annotations array
 * @param {{ onlyAnnotatedPages?: boolean, pageNumbers?: number[] | null }} [options]
 * @returns {Promise<{ bytes: Uint8Array, exportedPages: number }>}
 */
export async function exportAnnotatedPdfBytes(
  sourceBytes,
  pagesMap,
  { onlyAnnotatedPages = false, pageNumbers = null } = {}
) {
  const cleanPages = sanitizePagesMap(pagesMap);
  const annotatedPageNums = getAnnotatedPageNumbers(cleanPages);
  const raw = sourceBytes instanceof Uint8Array ? sourceBytes : new Uint8Array(sourceBytes);
  const srcDoc = await PDFDocument.load(raw, { ignoreEncryption: true });
  const totalPages = srcDoc.getPageCount();

  // Explicit page subset (e.g. current page, selected answered pages, or custom weekly range)
  let targetSubset = null;
  if (Array.isArray(pageNumbers) && pageNumbers.length > 0) {
    const uniq = [...new Set(pageNumbers.map((p) => Math.round(Number(p))))]
      .filter((p) => Number.isFinite(p) && p >= 1 && p <= totalPages)
      .sort((a, b) => a - b);
    if (uniq.length > 0) targetSubset = uniq;
  } else if (onlyAnnotatedPages && annotatedPageNums.length > 0) {
    targetSubset = annotatedPageNums.filter((p) => p >= 1 && p <= totalPages);
  }

  if (targetSubset && targetSubset.length > 0) {
    const outDoc = await PDFDocument.create();
    const validZeroBased = targetSubset.map((p) => p - 1);
    const copiedPages = await outDoc.copyPages(srcDoc, validZeroBased);
    const font = await outDoc.embedFont(StandardFonts.Helvetica);

    for (let i = 0; i < copiedPages.length; i++) {
      const page = copiedPages[i];
      outDoc.addPage(page);
      const origPageNum = validZeroBased[i] + 1;
      drawAnnotationsOnPage(page, cleanPages[origPageNum], font);
    }
    const bytes = await outDoc.save();
    return { bytes, exportedPages: copiedPages.length };
  }

  const font = await srcDoc.embedFont(StandardFonts.Helvetica);
  for (const pageNum of annotatedPageNums) {
    if (pageNum < 1 || pageNum > totalPages) continue;
    drawAnnotationsOnPage(srcDoc.getPage(pageNum - 1), cleanPages[pageNum], font);
  }
  const bytes = await srcDoc.save();
  return { bytes, exportedPages: totalPages };
}
