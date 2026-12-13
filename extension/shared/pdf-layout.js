/**
 * Fluovox — Spatial PDF Text Grouping & Word Bounding-Box Mapper
 *
 * Converts raw PDF.js `getTextContent()` items into spatially coherent reading blocks
 * (preserving sidebars, speech bubbles, callout boxes, and multi-column layouts without
 * interleaving unrelated columns), and maps `splitIntoSentences()` word indices back to
 * exact PDF page coordinates for synchronized word-by-word highlight overlays.
 */
import { tokenizeWords } from './text-cleaner.js';

/**
 * Convert raw PDF.js textContent items into top-down PDF-point boxes.
 * Coordinate system: origin at top-left of page, units = unscaled PDF points (scale = 1).
 *
 * @param {object} textContent - Output of `page.getTextContent()`
 * @param {number} pageWidth - Unscaled page width in PDF points
 * @param {number} pageHeight - Unscaled page height in PDF points
 */
export function extractTextBoxes(textContent, pageWidth, pageHeight) {
  const items = textContent?.items || [];
  const boxes = [];

  for (const item of items) {
    const raw = typeof item?.str === 'string' ? item.str : '';
    if (!raw.trim()) continue;
    const t = item.transform || [12, 0, 0, 12, 0, 0];
    const fontH = Math.max(4, Math.hypot(t[2], t[3]) || Math.abs(item.height) || 12);
    const x = Number(t[4]) || 0;
    const baselineY = Number(t[5]) || 0;
    const w = Math.max(1, Number(item.width) || raw.length * fontH * 0.48);
    // Baseline is near the bottom of glyphs (~18% ascender/descender offset)
    const y = Math.max(0, pageHeight - baselineY - fontH * 0.88);
    const h = fontH * 1.15;

    // Skip far out-of-bounds artifacts
    if (x > pageWidth + 40 || x + w < -40 || y > pageHeight + 40 || y + h < -40) continue;

    // Deduplicate identical faux-bold / drop-shadow PDF text layers stacked within 3pt
    const normStr = raw.trim();
    const isDuplicateShadow = boxes.some(
      (b) => b.str.trim() === normStr && Math.abs(b.x - x) <= 3 && Math.abs(b.y - y) <= 3
    );
    if (isDuplicateShadow) continue;

    boxes.push({
      str: raw,
      x,
      y,
      w,
      h,
      right: x + w,
      bottom: y + h,
      fontH
    });
  }

  return boxes;
}

function approxCharWidth(ch) {
  if (ch === ' ' || ch === '\u00a0') return 0.52;
  if (/[ilIjtfr.,:;!|'"`’‘()]/.test(ch)) return 0.54;
  if (/[mwMW]/.test(ch)) return 1.48;
  if (/[A-ZÀ-Ý]/.test(ch)) return 1.18;
  return 1.0;
}

function buildCharWeightOffsets(str) {
  const offsets = new Float64Array(str.length + 1);
  let total = 0;
  for (let i = 0; i < str.length; i++) {
    total += approxCharWidth(str[i]);
    offsets[i + 1] = total;
  }
  return { offsets, total: Math.max(1, total) };
}

/**
 * Group boxes into horizontal line segments, splitting across large horizontal column gaps
 * so sidebars, callouts, and parallel columns never interleave.
 */
function buildLineSegments(boxes) {
  if (!boxes.length) return [];

  // Sort top-to-bottom (quantized slightly), then left-to-right
  const sorted = [...boxes].sort((a, b) => {
    const yTol = Math.max(3, Math.min(a.fontH, b.fontH) * 0.42);
    if (Math.abs(a.y - b.y) > yTol) return a.y - b.y;
    return a.x - b.x;
  });

  const rows = [];
  for (const box of sorted) {
    let placed = false;
    // Search recent rows for a vertically aligned line segment close horizontally
    for (let i = rows.length - 1; i >= Math.max(0, rows.length - 8); i--) {
      const row = rows[i];
      const avgH = row.avgH;
      const yTol = Math.max(3.5, avgH * 0.5);
      if (Math.abs(box.y - row.y) > yTol) continue;

      const gap = box.x - row.right;
      // Allow slight negative overlap (kerning/superscripts) up to ~2.4x font height horizontal gap
      const maxGap = Math.max(16, avgH * 2.4);
      if (gap >= -avgH * 1.2 && gap <= maxGap) {
        row.items.push(box);
        row.x = Math.min(row.x, box.x);
        row.y = Math.min(row.y, box.y);
        row.right = Math.max(row.right, box.right);
        row.bottom = Math.max(row.bottom, box.bottom);
        row.w = row.right - row.x;
        row.h = row.bottom - row.y;
        row.avgH = (row.avgH * (row.items.length - 1) + box.fontH) / row.items.length;
        placed = true;
        break;
      }
    }
    if (!placed) {
      rows.push({
        items: [box],
        x: box.x,
        y: box.y,
        w: box.w,
        h: box.h,
        right: box.right,
        bottom: box.bottom,
        avgH: box.fontH
      });
    }
  }

  // Sort items within each line left-to-right and build line text + per-word boxes
  for (const row of rows) {
    row.items.sort((a, b) => a.x - b.x);
    const parts = [];
    const wordBoxes = [];
    let prevRight = null;

    for (const item of row.items) {
      const cleaned = item.str.replace(/[\u200B-\u200D\uFEFF]/g, '');
      if (!cleaned.trim()) continue;

      if (prevRight !== null) {
        const gap = item.x - prevRight;
        const lastPart = parts[parts.length - 1] || '';
        const needsSpace = gap > item.fontH * 0.14 && !/\s$/.test(lastPart) && !/^\s/.test(cleaned);
        if (needsSpace) parts.push(' ');
      }
      parts.push(cleaned);

      // Slice item into proportional word boxes weighted by approximate glyph widths
      const tokens = tokenizeWords(cleaned);
      const { offsets, total } = buildCharWeightOffsets(cleaned);
      for (const tok of tokens) {
        const wx = item.x + (offsets[tok.start] / total) * item.w;
        const ww = Math.max(4, ((offsets[tok.end] - offsets[tok.start]) / total) * item.w);
        wordBoxes.push({
          text: tok.text,
          x: wx,
          y: item.y,
          w: ww,
          h: item.h,
          lineY: row.y,
          lineH: row.h
        });
      }
      prevRight = Math.max(prevRight ?? item.right, item.right);
    }

    row.text = parts.join('').replace(/\s{2,}/g, ' ').trim();
    row.wordBoxes = wordBoxes;
  }

  return rows.filter((r) => r.text.length > 0);
}

/**
 * Group spatially adjacent line segments into natural reading blocks
 * (paragraphs, sidebars, glossary boxes, questions, speech bubbles).
 *
 * @param {object} textContent - Output of `page.getTextContent()`
 * @param {number} pageWidth
 * @param {number} pageHeight
 * @returns {Array<{
 *   id: number,
 *   text: string,
 *   bbox: { x: number, y: number, w: number, h: number },
 *   lines: Array<{ x: number, y: number, w: number, h: number, text: string }>,
 *   wordBoxes: Array<{ text: string, x: number, y: number, w: number, h: number, lineY: number, lineH: number }>
 * }>}
 */
export function extractSpatialBlocks(textContent, pageWidth, pageHeight) {
  const boxes = extractTextBoxes(textContent, pageWidth, pageHeight);
  const lines = buildLineSegments(boxes);
  if (!lines.length) return [];

  lines.sort((a, b) => (Math.abs(a.y - b.y) > 4 ? a.y - b.y : a.x - b.x));

  const blocks = [];
  for (const line of lines) {
    let bestBlock = null;
    let bestScore = Infinity;

    for (const blk of blocks) {
      const lastLine = blk.lines[blk.lines.length - 1];
      const vGap = line.y - lastLine.bottom;
      const avgH = (blk.avgH + line.avgH) / 2;

      // Must sit directly below the block's previous line (within tight paragraph leading)
      if (vGap < -avgH * 0.45 || vGap > Math.max(10, avgH * 1.05)) continue;

      // Require meaningful horizontal overlap so adjacent columns stay separate
      const overlap = Math.min(blk.right, line.right) - Math.max(blk.x, line.x);
      const minW = Math.min(blk.w, line.w);
      if (overlap < Math.min(10, minW * 0.25)) continue;

      // Don't merge headings with body text when font size changes noticeably
      const sizeRatio = Math.max(blk.avgH, line.avgH) / Math.max(1, Math.min(blk.avgH, line.avgH));
      if (sizeRatio > 1.18) continue;

      // Don't merge across an indented/shifted separate box
      const leftDiff = Math.abs(line.x - blk.x);
      const centerDiff = Math.abs((line.x + line.right) / 2 - (blk.x + blk.right) / 2);
      const maxAllowedShift = Math.max(36, avgH * 3.5);
      if (leftDiff > maxAllowedShift && centerDiff > maxAllowedShift) continue;

      const score = Math.abs(vGap) + leftDiff * 0.25;
      if (score < bestScore) {
        bestScore = score;
        bestBlock = blk;
      }
    }

    if (bestBlock) {
      bestBlock.lines.push(line);
      bestBlock.x = Math.min(bestBlock.x, line.x);
      bestBlock.y = Math.min(bestBlock.y, line.y);
      bestBlock.right = Math.max(bestBlock.right, line.right);
      bestBlock.bottom = Math.max(bestBlock.bottom, line.bottom);
      bestBlock.w = bestBlock.right - bestBlock.x;
      bestBlock.h = bestBlock.bottom - bestBlock.y;
      bestBlock.avgH = (bestBlock.avgH * (bestBlock.lines.length - 1) + line.avgH) / bestBlock.lines.length;
    } else {
      blocks.push({
        lines: [line],
        x: line.x,
        y: line.y,
        w: line.w,
        h: line.h,
        right: line.right,
        bottom: line.bottom,
        avgH: line.avgH
      });
    }
  }

  // Sort blocks in natural reading order (top-to-bottom bands, left-to-right within band)
  blocks.sort((a, b) => {
    const yBand = Math.abs(a.y - b.y);
    if (yBand > 24) return a.y - b.y;
    return a.x - b.x;
  });

  return blocks.map((blk, idx) => {
    const joinedLines = [];
    const wordBoxes = [];

    for (let i = 0; i < blk.lines.length; i++) {
      const ln = blk.lines[i];
      const wb = ln.wordBoxes.map((w) => ({ ...w }));

      // Join hyphenated PDF line breaks smoothly (e.g., "com-" + "préhension" -> "compréhension")
      if (
        joinedLines.length > 0 &&
        /[\p{L}]-$/u.test(joinedLines[joinedLines.length - 1]) &&
        /^[\p{Ll}]/u.test(ln.text)
      ) {
        joinedLines[joinedLines.length - 1] =
          joinedLines[joinedLines.length - 1].slice(0, -1) + ln.text;
        // Merge the trailing hyphenated wordBox with the next line's first wordBox as a multi-rect word
        if (wordBoxes.length && wb.length) {
          const prevWord = wordBoxes[wordBoxes.length - 1];
          const nextWord = wb.shift();
          prevWord.text = prevWord.text.replace(/-$/, '') + nextWord.text;
          prevWord.extraRects = [...(prevWord.extraRects || []), { x: nextWord.x, y: nextWord.y, w: nextWord.w, h: nextWord.h }];
        }
      } else {
        joinedLines.push(ln.text);
      }

      for (const w of wb) wordBoxes.push(w);
    }

    return {
      id: idx,
      text: joinedLines.join(' ').replace(/\s{2,}/g, ' ').trim(),
      bbox: { x: blk.x, y: blk.y, w: blk.w, h: blk.h },
      lines: blk.lines.map((l) => ({ x: l.x, y: l.y, w: l.w, h: l.h, text: l.text })),
      wordBoxes
    };
  });
}

function normalizeToken(str) {
  return String(str || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[’']/g, "'")
    .replace(/[^\p{L}\p{N}']/gu, '');
}

/**
 * Merge adjacent word boxes on the same visual line into clean horizontal sentence bars.
 */
export function mergeRectsByLine(rects) {
  if (!rects || !rects.length) return [];
  const sorted = [...rects].sort((a, b) => (Math.abs(a.y - b.y) > 4 ? a.y - b.y : a.x - b.x));
  const merged = [];
  for (const r of sorted) {
    const prev = merged[merged.length - 1];
    if (prev && Math.abs(prev.y - r.y) <= Math.max(5, Math.min(prev.h, r.h) * 0.6) && r.x <= prev.x + prev.w + 26) {
      const right = Math.max(prev.x + prev.w, r.x + r.w);
      const bottom = Math.max(prev.y + prev.h, r.y + r.h);
      prev.x = Math.min(prev.x, r.x);
      prev.y = Math.min(prev.y, r.y);
      prev.w = right - prev.x;
      prev.h = bottom - prev.y;
    } else {
      merged.push({ x: r.x, y: r.y, w: r.w, h: r.h });
    }
  }
  return merged;
}

/**
 * Align `splitIntoSentences()` output to a flat list of PDF wordBoxes so every
 * `(sentenceIndex, wordIndex)` tick resolves in O(1) to exact page bounding rects.
 *
 * @param {Array} sentences - Output of `splitIntoSentences()`
 * @param {Array} wordBoxes - Flat wordBoxes from one or more spatial blocks
 * @returns {Array<{ sentenceRects: Array, wordRects: Map<number, Array> }>}
 */
export function mapSentencesToWordBoxes(sentences, wordBoxes) {
  const normBoxes = (wordBoxes || []).map((b) => ({
    box: b,
    norm: normalizeToken(b.text)
  }));

  let cursor = 0;
  return (sentences || []).map((sent) => {
    const wordRects = new Map();
    const allSentRects = [];

    for (const w of sent.words || []) {
      const target = normalizeToken(w.text);
      if (!target) continue;

      // Search forward in a local window first so repeated common words match in order
      let matchIdx = -1;
      const limit = Math.min(normBoxes.length, cursor + 24);
      for (let i = cursor; i < limit; i++) {
        const cand = normBoxes[i].norm;
        if (!cand) continue;
        if (cand === target || (target.length >= 3 && (cand.includes(target) || target.includes(cand)))) {
          matchIdx = i;
          break;
        }
      }

      if (matchIdx !== -1) {
        const b = normBoxes[matchIdx].box;
        const rects = [{ x: b.x, y: b.y, w: b.w, h: b.h }, ...(b.extraRects || [])];
        wordRects.set(w.index, rects);
        for (const r of rects) allSentRects.push(r);
        cursor = matchIdx + 1;
      }
    }

    return {
      sentenceRects: mergeRectsByLine(allSentRects),
      wordRects
    };
  });
}

/**
 * Find the spatial block containing a PDF-point coordinate `(pdfX, pdfY)` (with a small hit padding).
 */
export function findBlockAtPoint(blocks, pdfX, pdfY, pad = 6) {
  if (!blocks || !blocks.length) return null;
  for (const blk of blocks) {
    const b = blk.bbox;
    if (pdfX >= b.x - pad && pdfX <= b.x + b.w + pad && pdfY >= b.y - pad && pdfY <= b.y + b.h + pad) {
      return blk;
    }
  }
  return null;
}
