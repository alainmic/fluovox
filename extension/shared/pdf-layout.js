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
 * Multiply two 6-element PDF affine transform matrices (equivalent to pdfjsLib.Util.transform).
 */
function multiplyTransform(m1, m2) {
  return [
    m1[0] * m2[0] + m1[2] * m2[1],
    m1[1] * m2[0] + m1[3] * m2[1],
    m1[0] * m2[2] + m1[2] * m2[3],
    m1[1] * m2[2] + m1[3] * m2[3],
    m1[0] * m2[4] + m1[2] * m2[5] + m1[4],
    m1[1] * m2[4] + m1[3] * m2[5] + m1[5]
  ];
}

/**
 * Project a raw PDF.js textContent item into top-down unscaled viewport coordinates.
 * Handles page rotation (0, 90, 180, 270 deg), non-zero viewBox origins, and 90-deg rotated text runs.
 */
function projectItemToViewport(item, pageHeight, viewportTransform = null) {
  const raw = typeof item?.str === 'string' ? item.str : '';
  const vpT = Array.isArray(viewportTransform) && viewportTransform.length === 6
    ? viewportTransform
    : [1, 0, 0, -1, 0, pageHeight];
  const itemT = Array.isArray(item?.transform) && item.transform.length === 6
    ? item.transform
    : [12, 0, 0, 12, 0, 0];

  const tx = multiplyTransform(vpT, itemT);
  // In viewport space (Y increases downward):
  // - Normal horizontal text has |tx[0]| >= |tx[1]| (baseline advances along +X)
  // - 90-degree vertical text (e.g. arXiv margin stamp) has |tx[1]| > |tx[0]| * 1.5
  const isVertical = Math.abs(tx[1]) > Math.abs(tx[0]) * 1.5;
  const fontH = Math.max(
    4,
    (isVertical ? Math.hypot(tx[0], tx[1]) : Math.hypot(tx[2], tx[3])) || Math.abs(item?.height) || 12
  );
  const vx = Number(tx[4]) || 0;
  const vy = Number(tx[5]) || 0;
  const advLen = Math.max(1, Number(item?.width) || raw.length * fontH * 0.48);

  let x, y, w, h;
  if (isVertical) {
    w = fontH * 1.15;
    h = advLen;
    // tx[1] < 0 means text advances upward in viewport space; tx[1] > 0 means downward
    x = Math.max(0, tx[1] < 0 ? vx - fontH * 0.88 : vx);
    y = Math.max(0, tx[1] < 0 ? vy - advLen : vy);
  } else {
    w = advLen;
    h = fontH * 1.15;
    x = Math.max(0, tx[0] < 0 ? vx - advLen : vx);
    // Baseline vy sits near the bottom of glyphs (~12% descender below baseline)
    y = Math.max(0, vy - fontH * 0.88);
  }
  return { x, y, w, h, right: x + w, bottom: y + h, fontH, isVertical };
}

/**
 * Convert raw PDF.js textContent items into top-down PDF-point boxes.
 * Coordinate system: origin at top-left of rendered viewport, units = unscaled PDF points (scale = 1).
 *
 * @param {object} textContent - Output of `page.getTextContent()`
 * @param {number} pageWidth - Unscaled viewport width in PDF points
 * @param {number} pageHeight - Unscaled viewport height in PDF points
 * @param {number[] | null} [viewportTransform] - Optional 6-element `viewport.transform` for rotated pages
 */
export function extractTextBoxes(textContent, pageWidth, pageHeight, viewportTransform = null) {
  const items = textContent?.items || [];
  const boxes = [];

  for (let itemIdx = 0; itemIdx < items.length; itemIdx++) {
    const item = items[itemIdx];
    const raw = typeof item?.str === 'string' ? item.str : '';
    if (!raw.trim()) continue;
    const { x, y, w, h, right, bottom, fontH } = projectItemToViewport(item, pageHeight, viewportTransform);

    // Skip far out-of-bounds artifacts
    if (x > pageWidth + 40 || right < -40 || y > pageHeight + 40 || bottom < -40) continue;

    // Deduplicate faux-bold / drop-shadow / double-exported PDF text layers stacked at the same (x, y)
    // (including split runs like "Le" + "premier mot" stacked directly over "Le premier mot")
    const normStr = raw.replace(/\s+/g, ' ').trim().toLowerCase();
    const isDuplicateShadow = boxes.some((b) => {
      if (Math.abs(b.y - y) > 3) return false;
      const bNorm = b.str.replace(/\s+/g, ' ').trim().toLowerCase();
      if (bNorm === normStr && Math.abs(b.x - x) <= 3) return true;
      const overlapX = Math.min(b.right, right) - Math.max(b.x, x);
      const minW = Math.min(b.w, w);
      if (minW >= 3 && overlapX >= minW * 0.7) {
        return bNorm.includes(normStr) || normStr.includes(bNorm);
      }
      return false;
    });
    if (isDuplicateShadow) continue;

    boxes.push({
      str: raw,
      itemIdx,
      x,
      y,
      w,
      h,
      right,
      bottom,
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
    for (let i = rows.length - 1; i >= Math.max(0, rows.length - 10); i--) {
      const row = rows[i];
      const avgH = row.avgH;
      const minH = Math.min(avgH, box.fontH);
      // Tight vertical tolerance so staggered lines in adjacent columns never bridge
      const yTol = Math.max(2.6, minH * 0.36);
      if (Math.abs(box.y - row.y) > yTol) continue;

      const gap = box.x - row.right;
      // Normal word spacing is ~0.3-0.6x fontH; column/sidebar gutters are typically >= 16-24pt.
      // Cap max horizontal join gap so adjacent columns/sideboxes NEVER merge into one line!
      const maxGap = Math.min(18, Math.max(9.5, avgH * 1.15));
      if (gap >= -avgH * 1.1 && gap <= maxGap) {
        // Never glue tiny margin/gutter line numbers (e.g., 6pt "5, 10, 25" in reading passages) onto prose lines
        const isTinyLineNum = box.fontH <= avgH * 0.72 && /^\d{1,3}$/.test(box.str.trim()) && gap >= 4;
        if (isTinyLineNum) continue;
        // Keep standalone circled/boxed section & question badges (e.g. [1]  Montre..., [A]  La gestion...)
        // separate from the paragraph/heading text so clicking or reading a paragraph starts cleanly at the text
        const isLeadingBadge =
          row.items.length === 1 &&
          /^(\d{1,2}|[A-Z])$/.test(row.items[0].str.trim()) &&
          row.avgH >= 8 &&
          gap >= Math.max(6.5, box.fontH * 0.62);
        if (isLeadingBadge) continue;
        // Avoid gluing a tiny caption onto a big display heading across a noticeable gap
        const sizeRatio = Math.max(avgH, box.fontH) / Math.max(1, minH);
        if (sizeRatio > 1.75 && gap > minH * 0.6) continue;
        row.items.push(box);
        row.x = Math.min(row.x, box.x);
        row.y = Math.min(row.y, box.y);
        row.right = Math.max(row.right, box.right);
        row.bottom = Math.max(row.bottom, box.bottom);
        row.w = row.right - row.x;
        row.h = row.bottom - row.y;
        // Weight line font height by character count so a 1-char large question number ("1" 15pt)
        // or tiny superscript ("³" 6pt) never biases the line's font height and splits line 1 from line 2!
        const boxWeight = Math.max(1, box.str.trim().length);
        row.avgH = (row.avgH * row.charWeight + box.fontH * boxWeight) / (row.charWeight + boxWeight);
        row.charWeight += boxWeight;
        placed = true;
        break;
      }
    }
    if (!placed) {
      const boxWeight = Math.max(1, box.str.trim().length);
      rows.push({
        items: [box],
        x: box.x,
        y: box.y,
        w: box.w,
        h: box.h,
        right: box.right,
        bottom: box.bottom,
        avgH: box.fontH,
        charWeight: boxWeight
      });
    }
  }

  // Merge fill-in-the-blank sentence fragments split by a blank answer line ("___") on the exact same
  // baseline (e.g. "a) Montréal est située au _____ de Laval."), while NEVER bridging aligned 2-column
  // prose or right-aligned multi-line photo captions!
  const countAlignedAtLeft = (targetX, targetY) => {
    let cnt = 0;
    for (const r of rows) {
      if (Math.abs(r.x - targetX) <= 4 && Math.abs(r.y - targetY) <= 140) cnt++;
    }
    return cnt;
  };
  const countAlignedAtRight = (targetRight, targetY) => {
    let cnt = 0;
    for (const r of rows) {
      if (Math.abs(r.right - targetRight) <= 4 && Math.abs(r.y - targetY) <= 140) cnt++;
    }
    return cnt;
  };
  const hasTightStackedCaptionAbove = (row, prev) => {
    for (const r of rows) {
      if (r === row || r === prev) continue;
      const vGap = row.y - r.bottom;
      if (vGap < -2 || vGap > Math.max(5.5, row.avgH * 0.5)) continue;
      const overlap = Math.min(r.right, row.right) - Math.max(r.x, row.x);
      if (overlap >= Math.min(r.w, row.w) * 0.45 && r.x > prev.right + 10) return true;
    }
    return false;
  };
  rows.sort((a, b) => (Math.abs(a.y - b.y) > 2.2 ? a.y - b.y : a.x - b.x));
  const mergedRows = [];
  for (const row of rows) {
    const prev = mergedRows[mergedRows.length - 1];
    if (prev && Math.abs(prev.y - row.y) <= 2.2) {
      const gap = row.x - prev.right;
      const sizeRatio = Math.max(prev.avgH, row.avgH) / Math.max(1, Math.min(prev.avgH, row.avgH));
      const prevStr = prev.items.map((it) => it.str).join('').trim();
      const nextStr = row.items.map((it) => it.str).join('').trim();
      const isFillBlankContinuation =
        gap > 14 &&
        gap <= 115 &&
        sizeRatio <= 1.15 &&
        prevStr.length >= 8 &&
        !/[.!?:;»)"]$/.test(prevStr) &&
        /^[\p{Ll}]/u.test(nextStr) &&
        countAlignedAtLeft(row.x, row.y) < 3 &&
        countAlignedAtRight(row.right, row.y) < 3 &&
        !hasTightStackedCaptionAbove(row, prev);
      if (isFillBlankContinuation) {
        prev.items.push(...row.items);
        prev.x = Math.min(prev.x, row.x);
        prev.y = Math.min(prev.y, row.y);
        prev.right = Math.max(prev.right, row.right);
        prev.bottom = Math.max(prev.bottom, row.bottom);
        prev.w = prev.right - prev.x;
        prev.h = prev.bottom - prev.y;
        prev.avgH = (prev.avgH * prev.charWeight + row.avgH * row.charWeight) / (prev.charWeight + row.charWeight);
        prev.charWeight += row.charWeight;
        continue;
      }
    }
    mergedRows.push(row);
  }

  // Sort items within each line left-to-right and build line text + per-word boxes
  for (const row of mergedRows) {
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

  return mergedRows.filter((r) => r.text.length > 0);
}

function hasVerticalCut(blocks) {
  if (blocks.length < 2) return false;
  const byX = [...blocks].sort((a, b) => a.x - b.x || a.y - b.y);
  let maxRight = byX[0].right;
  for (let i = 1; i < byX.length; i++) {
    if (byX[i].x >= maxRight + 6) return true;
    if (byX[i].right > maxRight) maxRight = byX[i].right;
  }
  return false;
}

/**
 * Recursively order spatial blocks using Column-First Binary XY-Cut so sidebars,
 * margin notes, glossary boxes, and multi-column body paragraphs ALWAYS stay 100%
 * contiguous in both reading order and PDF.js TextLayer DOM selection order!
 */
function orderBlocksByLayout(blocks, depth = 0) {
  if (blocks.length <= 1 || depth > 24) return blocks;

  // 1. Try vertical cuts FIRST (left-to-right columns separated by a clean vertical gutter)
  //    so stacked paragraphs in a column are NEVER interleaved with adjacent sidebar boxes!
  const byX = [...blocks].sort((a, b) => a.x - b.x || a.y - b.y);
  const vCols = [];
  let curCol = [byX[0]];
  let maxRight = byX[0].right;
  for (let i = 1; i < byX.length; i++) {
    const blk = byX[i];
    if (blk.x >= maxRight + 6) {
      vCols.push(curCol);
      curCol = [blk];
      maxRight = blk.right;
    } else {
      curCol.push(blk);
      if (blk.right > maxRight) maxRight = blk.right;
    }
  }
  vCols.push(curCol);
  if (vCols.length > 1) {
    return vCols.flatMap((col) => orderBlocksByLayout(col, depth + 1));
  }

  // 2. When a wide header/banner/divider bridges across columns, find horizontal cut points
  //    and make ONE binary split at the cut that best unlocks column structure (so we never
  //    chop a multi-column region into thin horizontal strips!).
  const byY = [...blocks].sort((a, b) => a.y - b.y || a.x - b.x);
  const cuts = [];
  let maxBottom = byY[0].bottom;
  for (let i = 1; i < byY.length; i++) {
    const blk = byY[i];
    if (blk.y >= maxBottom - 1) {
      cuts.push({ idx: i, gap: blk.y - maxBottom });
      maxBottom = blk.bottom;
    } else if (blk.bottom > maxBottom) {
      maxBottom = blk.bottom;
    }
  }
  if (cuts.length > 0) {
    let bestCut = cuts[0];
    let bestScore = -Infinity;
    for (const c of cuts) {
      const top = byY.slice(0, c.idx);
      const bot = byY.slice(c.idx);
      const unlocksV = (hasVerticalCut(top) ? top.length : 0) + (hasVerticalCut(bot) ? bot.length : 0);
      const score = unlocksV * 100 + c.gap;
      if (score > bestScore) {
        bestScore = score;
        bestCut = c;
      }
    }
    const topHalf = byY.slice(0, bestCut.idx);
    const botHalf = byY.slice(bestCut.idx);
    return [
      ...orderBlocksByLayout(topHalf, depth + 1),
      ...orderBlocksByLayout(botHalf, depth + 1)
    ];
  }

  // 3. Fallback when blocks interlock in an L-shape: sort top-to-bottom, left-to-right
  return byY.sort((a, b) => {
    const yBand = Math.abs(a.y - b.y);
    if (yBand > 18) return a.y - b.y;
    return a.x - b.x;
  });
}

/**
 * Group spatially adjacent line segments into natural reading blocks
 * (paragraphs, sidebars, glossary boxes, questions, speech bubbles).
 *
 * @param {object} textContent - Output of `page.getTextContent()`
 * @param {number} pageWidth
 * @param {number} pageHeight
 * @param {number[] | null} [viewportTransform] - Optional 6-element `viewport.transform` for rotated pages
 * @returns {Array<{
 *   id: number,
 *   text: string,
 *   bbox: { x: number, y: number, w: number, h: number },
 *   lines: Array<{ x: number, y: number, w: number, h: number, text: string, itemIndices: number[] }>,
 *   wordBoxes: Array<{ text: string, x: number, y: number, w: number, h: number, lineY: number, lineH: number }>
 * }>}
 */
export function extractSpatialBlocks(textContent, pageWidth, pageHeight, viewportTransform = null) {
  const boxes = extractTextBoxes(textContent, pageWidth, pageHeight, viewportTransform);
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

      // Must sit directly below the block's previous line (within tight paragraph leading;
      // keeps separate questions, checkbox choices, and document headings cleanly separated!)
      if (vGap < -avgH * 0.45 || vGap > Math.max(7.6, avgH * 0.72)) continue;

      // Require meaningful horizontal overlap so adjacent columns stay separate
      const overlap = Math.min(blk.right, line.right) - Math.max(blk.x, line.x);
      const minW = Math.min(blk.w, line.w);
      if (overlap < Math.min(10, minW * 0.25)) continue;

      // Don't merge headings with body text when font size changes noticeably
      const sizeRatio = Math.max(blk.avgH, line.avgH) / Math.max(1, Math.min(blk.avgH, line.avgH));
      if (sizeRatio > 1.18) continue;

      // Prevent a wide table title / section banner from merging vertically into a narrow
      // column-1 table cell across a cell-border gap (which would block column XY-Cut!)
      if (blk.w > 180 && line.w < blk.w * 0.52 && vGap > avgH * 0.55) continue;

      // Don't merge across an indented/shifted separate box (supports left-, center-, right-aligned,
      // and image-wrap continuations aligned with the immediately preceding line!)
      const leftDiff = Math.min(Math.abs(line.x - blk.x), Math.abs(line.x - lastLine.x));
      const rightDiff = Math.min(Math.abs(line.right - blk.right), Math.abs(line.right - lastLine.right));
      const centerDiff = Math.abs((line.x + line.right) / 2 - (blk.x + blk.right) / 2);
      const maxAllowedShift = Math.max(36, avgH * 3.5);
      if (leftDiff > maxAllowedShift && rightDiff > maxAllowedShift && centerDiff > maxAllowedShift) continue;

      const alignDiff = Math.min(leftDiff, rightDiff, centerDiff);
      const score = Math.abs(vGap) + alignDiff * 0.25;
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

  // Separate running page headers & footers first so they never block body column gutters
  const topHeaders = [];
  const bodyBlocks = [];
  const bottomFooters = [];
  for (const blk of blocks) {
    if (pageHeight > 0 && blk.y >= pageHeight * 0.92) bottomFooters.push(blk);
    else if (pageHeight > 0 && blk.bottom <= pageHeight * 0.065) topHeaders.push(blk);
    else bodyBlocks.push(blk);
  }

  // Order blocks via column-first XY-Cut so sidebars & multi-column layouts never interleave
  const orderedBlocks = [
    ...orderBlocksByLayout(topHeaders),
    ...orderBlocksByLayout(bodyBlocks),
    ...orderBlocksByLayout(bottomFooters)
  ];

  return orderedBlocks.map((blk, idx) => {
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
      lines: blk.lines.map((l) => ({
        x: l.x,
        y: l.y,
        w: l.w,
        h: l.h,
        text: l.text,
        itemIndices: l.items.map((it) => it.itemIdx)
      })),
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
 * Checks exact individual lines first so a speech bubble or tilted caption tucked inside a
 * concave paragraph's outer bounding box is accurately targeted instead of the surrounding block.
 */
export function findBlockAtPoint(blocks, pdfX, pdfY, pad = 6) {
  if (!blocks || !blocks.length) return null;
  for (const blk of blocks) {
    for (const ln of blk.lines || []) {
      if (
        pdfX >= ln.x - pad &&
        pdfX <= ln.x + ln.w + pad &&
        pdfY >= ln.y - pad &&
        pdfY <= ln.y + ln.h + pad
      ) {
        return blk;
      }
    }
  }
  let best = null;
  let bestArea = Infinity;
  for (const blk of blocks) {
    const b = blk.bbox;
    if (pdfX >= b.x - pad && pdfX <= b.x + b.w + pad && pdfY >= b.y - pad && pdfY <= b.y + b.h + pad) {
      const area = Math.max(1, b.w * b.h);
      if (area < bestArea) {
        bestArea = area;
        best = blk;
      }
    }
  }
  return best;
}

/**
 * Reorder raw PDF.js `textContent.items` into spatial block reading order so browser
 * drag-selection inside PDF.js's TextLayer flows naturally within each column/callout box
 * instead of jumping to footers, adjacent columns, or nested captions.
 *
 * Uses exact `itemIdx -> (blockIdx, lineIdx)` membership from `extractSpatialBlocks()` so
 * callouts and captions sitting inside concave cutouts of surrounding paragraphs are NEVER
 * stolen into the outer block, and supports rotated pages (`viewportTransform`).
 */
export function orderTextContentSpatially(textContent, pageWidth, pageHeight, viewportTransform = null) {
  const items = textContent?.items || [];
  if (!items.length) return textContent;

  const blocks = extractSpatialBlocks(textContent, pageWidth, pageHeight, viewportTransform);
  if (!blocks.length) return textContent;

  // Build exact 1-to-1 lookup from raw textContent item index -> (blockIdx, lineIdx)
  const itemIdxToLoc = new Map();
  const blockLineBuckets = blocks.map((blk) =>
    blk.lines.map((ln) => ({ line: ln, items: [] }))
  );

  for (let bi = 0; bi < blocks.length; bi++) {
    const lines = blocks[bi].lines || [];
    for (let li = 0; li < lines.length; li++) {
      for (const itemIdx of lines[li].itemIndices || []) {
        itemIdxToLoc.set(itemIdx, { bi, li });
      }
    }
  }

  const unassigned = [];

  for (let itemIdx = 0; itemIdx < items.length; itemIdx++) {
    const item = items[itemIdx];
    const raw = typeof item?.str === 'string' ? item.str : '';
    if (!raw) continue;

    const proj = projectItemToViewport(item, pageHeight, viewportTransform);
    const wrapped = { item, x: proj.x, y: proj.y, w: proj.w, fontH: proj.fontH };

    const exactLoc = itemIdxToLoc.get(itemIdx);
    if (exactLoc) {
      blockLineBuckets[exactLoc.bi][exactLoc.li].items.push(wrapped);
      continue;
    }

    // Whitespace-only spacer items (e.g. " " between words): attach to an adjacent mapped item's
    // exact visual line so spaces stay inside their true block and never bridge across cutouts.
    if (!raw.trim()) {
      const neighborLoc = itemIdxToLoc.get(itemIdx - 1) || itemIdxToLoc.get(itemIdx + 1);
      if (neighborLoc) {
        const bucket = blockLineBuckets[neighborLoc.bi][neighborLoc.li];
        const ln = bucket.line;
        if (
          Math.abs(proj.y - ln.y) <= Math.max(4.5, proj.fontH * 0.7) &&
          proj.x >= ln.x - 12 &&
          proj.x <= ln.x + ln.w + 20
        ) {
          bucket.items.push(wrapped);
        }
      }
      continue;
    }

    // Skip far out-of-bounds artifacts
    if (proj.x > pageWidth + 40 || proj.right < -40 || proj.y > pageHeight + 40 || proj.bottom < -40) {
      continue;
    }

    // Remaining non-empty unmapped items are either duplicate faux-bold/stacked layers (skip so selection
    // never duplicates words like "l’l’espèce") or edge items matched against closest exact line.
    const normStr = raw.replace(/\s+/g, ' ').trim().toLowerCase();
    let isShadowDup = false;
    let bestBucket = null;
    let bestDist = Infinity;

    const cx = proj.x + proj.w / 2;
    const cy = proj.y + proj.h * 0.5;
    for (let bi = 0; bi < blockLineBuckets.length; bi++) {
      for (const bucket of blockLineBuckets[bi]) {
        const ln = bucket.line;
        const dx = cx < ln.x ? ln.x - cx : cx > ln.x + ln.w ? cx - (ln.x + ln.w) : 0;
        const dy = cy < ln.y ? ln.y - cy : cy > ln.y + ln.h ? cy - (ln.y + ln.h) : 0;
        const dist = dx + dy * 2;
        if (dist <= 6) {
          for (const existing of bucket.items) {
            if (Math.abs(existing.y - proj.y) > 3) continue;
            const eNorm = existing.item.str.replace(/\s+/g, ' ').trim().toLowerCase();
            if (eNorm === normStr && Math.abs(existing.x - proj.x) <= 3) {
              isShadowDup = true;
              break;
            }
            const eRight = existing.x + (existing.w || 0);
            const overlapX = Math.min(eRight, proj.right) - Math.max(existing.x, proj.x);
            const minW = Math.min(existing.w || 0, proj.w);
            if (minW >= 3 && overlapX >= minW * 0.7 && (eNorm.includes(normStr) || normStr.includes(eNorm))) {
              isShadowDup = true;
              break;
            }
          }
          if (isShadowDup) break;
        }
        if (dist < bestDist) {
          bestDist = dist;
          bestBucket = bucket;
        }
      }
      if (isShadowDup) break;
    }

    if (isShadowDup) continue;
    if (bestBucket && bestDist <= 14) {
      bestBucket.items.push(wrapped);
    } else {
      unassigned.push(wrapped);
    }
  }

  const ordered = [];
  for (const lines of blockLineBuckets) {
    for (const bucket of lines) {
      if (!bucket.items.length) continue;
      bucket.items.sort((a, b) => a.x - b.x);
      for (let i = 0; i < bucket.items.length; i++) {
        const isLineEnd = i === bucket.items.length - 1;
        // Preserve clean line breaks (<br>) in PDF.js TextLayer so multi-line copy/selection
        // never glues the last word of line N directly onto the first word of line N+1!
        ordered.push(
          isLineEnd ? { ...bucket.items[i].item, hasEOL: true } : { ...bucket.items[i].item, hasEOL: false }
        );
      }
    }
  }

  if (unassigned.length) {
    unassigned.sort((a, b) => {
      const yTol = Math.max(3.5, Math.min(a.fontH, b.fontH) * 0.45);
      if (Math.abs(a.y - b.y) > yTol) return a.y - b.y;
      return a.x - b.x;
    });
    for (let i = 0; i < unassigned.length; i++) {
      const cur = unassigned[i];
      const next = unassigned[i + 1];
      const isLineEnd =
        !next || Math.abs(next.y - cur.y) > Math.max(3.5, Math.min(cur.fontH, next.fontH) * 0.45);
      ordered.push(isLineEnd ? { ...cur.item, hasEOL: true } : { ...cur.item, hasEOL: false });
    }
  }

  return { ...textContent, items: ordered };
}

/**
 * Extract standalone printed page number from the top/bottom margins of a PDF page's textContent.
 */
export function extractMarginPageNumber(
  textContent,
  pageWidth,
  pageHeight,
  maxPageNum = 2000,
  viewportTransform = null
) {
  const boxes = extractTextBoxes(textContent, pageWidth, pageHeight, viewportTransform);
  const candidates = [];
  for (const b of boxes) {
    const trimmed = b.str.trim();
    if (!/^\d{1,4}$/.test(trimmed)) continue;
    const num = Number(trimmed);
    if (num < 1 || num > maxPageNum) continue;
    const inTopMargin = b.y < pageHeight * 0.12;
    const inBottomMargin = b.y > pageHeight * 0.88;
    if (!inTopMargin && !inBottomMargin) continue;
    candidates.push({ num, y: b.y, inBottom: inBottomMargin });
  }
  if (!candidates.length) return null;
  // Prefer bottom-margin page numbers (standard in textbooks)
  candidates.sort((a, b) => Number(b.inBottom) - Number(a.inBottom));
  return candidates[0].num;
}

/**
 * Detect a clean 2-column vertical gutter on a Table of Contents page.
 * Returns the split X coordinate if both left and right halves contain TOC entries, else null.
 */
function findTocColumnSplit(boxes, pageWidth, pageHeight) {
  const body = boxes.filter(
    (b) => b.y >= pageHeight * 0.12 && b.y <= pageHeight * 0.90 && b.fontH >= 6.5 && b.fontH <= 26
  );
  if (body.length < 12) return null;

  let bestX = null;
  let bestScore = -1;
  const startX = Math.round(pageWidth * 0.36);
  const endX = Math.round(pageWidth * 0.64);

  for (let x = startX; x <= endX; x += 6) {
    let crossing = 0;
    let leftDotsOrNums = 0;
    let rightDotsOrNums = 0;
    for (const b of body) {
      if (b.x < x - 2 && b.x + b.w > x + 2) {
        crossing++;
      } else if (b.x + b.w <= x + 2) {
        if (/\.{3,}|^\d{1,4}$/.test(b.str.trim())) leftDotsOrNums++;
      } else {
        if (/\.{3,}|^\d{1,4}$/.test(b.str.trim())) rightDotsOrNums++;
      }
    }
    if (crossing === 0 && leftDotsOrNums >= 4 && rightDotsOrNums >= 4) {
      const score = Math.min(leftDotsOrNums, rightDotsOrNums) * 10 - Math.abs(x - pageWidth * 0.5) * 0.05;
      if (score > bestScore) {
        bestScore = score;
        bestX = x;
      }
    }
  }
  return bestX;
}

/**
 * Group boxes within a single column into horizontal visual rows by BASELINE
 * (so large display titles like 24pt "IT'S MY LIFE" align cleanly with 8pt dot leaders & 10pt page numbers).
 */
function groupTocColumnRows(colBoxes) {
  const withBase = colBoxes.map((b) => ({ ...b, baseline: b.y + b.h }));
  withBase.sort((a, b) => (Math.abs(a.baseline - b.baseline) > 4 ? a.baseline - b.baseline : a.x - b.x));

  const rows = [];
  for (const box of withBase) {
    let placed = false;
    for (let i = rows.length - 1; i >= Math.max(0, rows.length - 4); i--) {
      const r = rows[i];
      const tol = Math.max(5.5, Math.min(11, Math.max(r.maxH, box.fontH) * 0.32));
      if (Math.abs(box.baseline - r.baseline) <= tol) {
        r.items.push(box);
        r.baseline = (r.baseline * (r.items.length - 1) + box.baseline) / r.items.length;
        r.minY = Math.min(r.minY, box.y);
        r.maxH = Math.max(r.maxH, box.fontH);
        placed = true;
        break;
      }
    }
    if (!placed) {
      rows.push({ baseline: box.baseline, minY: box.y, maxH: box.fontH, items: [box] });
    }
  }
  rows.sort((a, b) => a.baseline - b.baseline);
  return rows;
}

/**
 * Count how many visual rows on a page look like tab-aligned (dot-free) Table of Contents entries:
 * left-hand title text + right-aligned standalone page number on the same baseline.
 */
function countTabAlignedTocRows(boxes, pageWidth, pageHeight, totalPages) {
  const body = boxes.filter((b) => b.y >= pageHeight * 0.04 && b.y <= pageHeight * 0.93 && b.fontH >= 7);
  const rows = groupTocColumnRows(body);
  let count = 0;
  for (const vr of rows) {
    if (vr.items.length < 2) continue;
    vr.items.sort((a, b) => a.x - b.x);
    const last = vr.items[vr.items.length - 1];
    const first = vr.items[0];
    const numStr = last.str.trim();
    if (!/^\d{1,4}$/.test(numStr)) continue;
    const num = Number(numStr);
    if (num < 1 || num > totalPages) continue;
    // Must sit noticeably to the right of the title text (tab-aligned page number column)
    const prev = vr.items[vr.items.length - 2];
    if (last.x - (prev.x + prev.w) >= 20 && last.x >= pageWidth * 0.45 && first.x <= pageWidth * 0.45) {
      count++;
    }
  }
  return count;
}

/**
 * Detect printed Table of Contents entries (chapters & sections) from early pages of a PDF
 * that lacks embedded PDF outline bookmarks (common in school textbooks & workbooks).
 * Supports BOTH classic dotted-leader TOCs ("Chapitre 1 ...... 36") AND modern tab-aligned
 * dot-free TOCs ("PREMIÈRE PARTIE    5") in single-column or 2-column layouts.
 *
 * @param {Array<{ pageNum: number, textContent: object, width: number, height: number }>} earlyPages
 * @param {number} totalPages
 * @returns {{ entries: Array<{ title: string, printedPage: number, level: number }>, tocPages: number[] }}
 */
export function parsePrintedToc(earlyPages, totalPages = 1000) {
  const TOC_HEADING_RE = /\b(table\s+des\s+mati[èe]res|table\s+of\s+contents|sommaire|contents)\b/i;
  const SKIP_PAGE_RE = /\b(organisation\s+du\s+cahier|pr[ée]sentation\s+de\b|mode\s+d['’]emploi|how\s+to\s+use)\b/i;
  const NOISE_RE = /^(reproduction\s+(interdite|prohibited)|table\s+des\s+mati[èe]res|table\s+of\s+contents|sommaire|contents|units|©|[ivxlc]{1,5})$/i;

  const tocPages = [];
  const entries = [];
  const seen = new Set();

  for (const pg of earlyPages || []) {
    // Ignore tiny decorative preview graphics (< 6.5pt) such as mini page thumbnails in "Organisation du cahier"
    const boxes = extractTextBoxes(pg.textContent, pg.width, pg.height, pg.transform || null).filter((b) => b.fontH >= 6.5);
    const fullText = boxes.map((b) => b.str).join(' ');
    const fullLower = fullText.toLowerCase();

    const hasHeading = TOC_HEADING_RE.test(fullLower);
    const dotNumCount = (fullText.match(/\.{3,}\s*\d{1,4}\b/g) || []).length;
    const dotLeaderCount = (fullText.match(/\.{4,}/g) || []).length;
    const tabRowCount = hasHeading || tocPages.length > 0
      ? countTabAlignedTocRows(boxes, pg.width, pg.height, totalPages)
      : 0;
    const hasTocStructure = dotNumCount >= 2 || dotLeaderCount >= 3 || tabRowCount >= 4;

    // A book's Table of Contents is always one contiguous block of pages — once it ends, stop scanning!
    if (tocPages.length > 0 && pg.pageNum > tocPages[tocPages.length - 1] + 1) break;

    if (SKIP_PAGE_RE.test(fullLower) && !(hasHeading && hasTocStructure)) continue;

    const isContinuation = tocPages.length > 0 && pg.pageNum === tocPages[tocPages.length - 1] + 1 && hasTocStructure;

    if (!hasHeading && !isContinuation) continue;
    // Skip cover/title pages or "Organisation du cahier" spreads without actual TOC entries
    if (hasHeading && !hasTocStructure) continue;

    tocPages.push(pg.pageNum);

    // Filter out running header/footer bands
    const bodyBoxes = boxes.filter((b) => b.y >= pg.height * 0.035 && b.y <= pg.height * 0.93);

    // Split 2-column TOCs cleanly so left & right columns never merge across the gutter
    const colSplitX = findTocColumnSplit(bodyBoxes, pg.width, pg.height);
    const columns = colSplitX
      ? [
          bodyBoxes.filter((b) => b.x + b.w <= colSplitX + 2),
          bodyBoxes.filter((b) => b.x >= colSplitX - 2)
        ]
      : [bodyBoxes];

    for (const colBoxes of columns) {
      const visualRows = groupTocColumnRows(colBoxes);
      const colMinX = colBoxes.length ? Math.min(...colBoxes.map((b) => b.x)) : 0;
      let pendingHeading = null; // { text, baseline, isChapterLabel }

      for (const vr of visualRows) {
        vr.items.sort((a, b) => a.x - b.x);
        const rowText = vr.items.map((it) => it.str).join(' ').replace(/\s+/g, ' ').trim();
        if (!rowText || NOISE_RE.test(rowText)) continue;
        // Skip big page title banner ("table des matières", "Table of Contents")
        if (vr.maxH >= 13 && TOC_HEADING_RE.test(rowText) && rowText.length <= 32) continue;

        // Capture standalone "Chapitre N" / "Unit N" / "Module N" BEFORE page-number regex
        // so "Chapitre 2" is NEVER misparsed as title="Chapitre", page=2!
        if (/^(chapitre|unit|module|partie)\s+\d{1,2}$/i.test(rowText)) {
          pendingHeading = { text: rowText, baseline: vr.baseline, x: vr.items[0].x, isChapterLabel: true };
          continue;
        }

        // Match either dotted leaders + trailing page number ("Title ........ 36")
        // OR a title with a right-aligned trailing page number on the same visual row
        const match = rowText.match(/^(.+?)(?:\s*\.{2,}\s*|\s{1,})(\d{1,4})$/);
        if (!match) {
          // Capture wrapped 1st line of a chapter or section title directly above a numbered row
          if (
            rowText.length >= 3 &&
            rowText.length <= 78 &&
            !/^(grammar|project|extra|reading|vocabulary|l['’]univers\b|c['’]est\s+le\s+temps|compl[èe]tement\s+chrono)/i.test(rowText) &&
            vr.maxH < 18
          ) {
            const isChapterLabel = /^(chapitre|unit|module|partie)\s+\d{1,2}\b/i.test(rowText);
            if (
              pendingHeading &&
              vr.baseline - pendingHeading.baseline <= 32 &&
              (pendingHeading.isChapterLabel || Math.abs(vr.items[0].x - pendingHeading.x) <= 14)
            ) {
              const sep = /^(chapitre|unit|module|partie)\s+\d{1,2}$/i.test(pendingHeading.text) ? ' — ' : ' ';
              pendingHeading = {
                text: `${pendingHeading.text}${sep}${rowText}`,
                baseline: vr.baseline,
                x: pendingHeading.x,
                isChapterLabel: isChapterLabel || pendingHeading.isChapterLabel
              };
            } else {
              pendingHeading = { text: rowText, baseline: vr.baseline, x: vr.items[0].x, isChapterLabel };
            }
          } else {
            pendingHeading = null;
          }
          continue;
        }

        const printedPage = Number(match[2]);
        if (!Number.isFinite(printedPage) || printedPage < 1 || printedPage > totalPages) {
          pendingHeading = null;
          continue;
        }

        let title = match[1]
          .replace(/[\s.·…•]+$/g, '')
          .replace(/^[\s.·…•]+/g, '')
          .replace(/\s{2,}/g, ' ')
          .trim();

        if (!title || title.length < 2 || NOISE_RE.test(title)) {
          pendingHeading = null;
          continue;
        }
        if (/^\d+$/.test(title)) {
          pendingHeading = null;
          continue;
        }

        // Normalize Snapshot-style badge prefix: "UNIT 1 IT'S MY LIFE" -> "Unit 1 — IT'S MY LIFE"
        title = title.replace(/^(UNIT|CHAPITRE|MODULE|PARTIE)\s+(\d{1,2})\s+([A-ZÀ-Ý])/i, (_, kw, num, ch) => {
          const cap = kw.charAt(0).toUpperCase() + kw.slice(1).toLowerCase();
          return `${cap} ${num} — ${ch}`;
        });

        // Attach pending wrapped chapter/section heading if directly above & column-aligned with this row
        if (
          pendingHeading &&
          vr.baseline - pendingHeading.baseline <= 48 &&
          (pendingHeading.isChapterLabel || Math.abs(vr.items[0].x - pendingHeading.x) <= 14)
        ) {
          const prefix = pendingHeading.text.trim();
          if (!title.toLowerCase().startsWith(prefix.toLowerCase())) {
            const isBareLabel = /^(chapitre|unit|module|partie)\s+\d{1,2}$/i.test(prefix);
            title = isBareLabel ? `${prefix} — ${title}` : `${prefix} ${title}`;
          }
        }
        pendingHeading = null;

        // Normalize "Chapitre 1 La diversité..." -> "Chapitre 1 — La diversité..."
        title = title.replace(/^(Chapitre|Unit|Module|Partie)\s+(\d{1,2})\s+(?!—|-|:)/i, '$1 $2 — ');

        // Determine hierarchy level (0 = chapter/unit/major section, 1 = subsection)
        const isIndented = vr.items[0].x - colMinX >= 18;
        const isMajor =
          /^(chapitre|unit|partie|premi[èe]re\s+partie|deuxi[èe]me\s+partie|troisi[èe]me\s+partie|module|introduction|pr[ée]sentation|progression|la\s+bo[îi]te|grammar|reference|tout\s+a\s+commenc|carte\s*:|glossaire|sources|annexe|outils|index\b)/i.test(title) ||
          /^[A-ZÀ-Ý0-9\s'’!?:-]{5,}$/.test(title) ||
          vr.maxH >= 14;
        const isSub = isIndented || /^(\d+\.\d+|\d+\.\s|gros\s+plan|outil\s+\d|investigation|synth[èe]se|faire\s+le\s+point|[àa]\s+l['’][ée]preuve|le\s+vrai\s+du\s+faux|et\s+l['’]histoire|les\s+faits)/i.test(title);
        const level = isMajor && !isSub ? 0 : 1;

        const dedupKey = `${title.toLowerCase()}::${printedPage}`;
        if (seen.has(dedupKey)) continue;
        seen.add(dedupKey);

        entries.push({ title, printedPage, level });
      }
    }
  }

  // Sort entries in ascending printed-page order when units were laid out out-of-order in PDF stream
  // (e.g., Snapshot p.4 has Unit 1, Unit 3, Unit 2, Unit 4 in raw stream order!)
  if (entries.length >= 3) {
    let inversions = 0;
    for (let i = 1; i < entries.length; i++) {
      if (entries[i].printedPage < entries[i - 1].printedPage) inversions++;
    }
    if (inversions > 0) {
      entries.sort((a, b) => a.printedPage - b.printedPage);
    }
  }

  return { entries, tocPages };
}

/**
 * Compute consensus printed-page -> PDF-page offset (`pdfPage = printedPage + offset`)
 * from margin page numbers sampled right after the Table of Contents.
 *
 * @param {Array<{ pdfPage: number, printedPage: number | null }>} samples
 * @returns {number}
 */
export function computePrintedPageOffset(samples) {
  const counts = new Map();
  for (const s of samples || []) {
    if (typeof s?.printedPage !== 'number' || !Number.isFinite(s.printedPage)) continue;
    const off = s.pdfPage - s.printedPage;
    if (off < -5 || off > 40) continue;
    counts.set(off, (counts.get(off) || 0) + 1);
  }
  let bestOff = 0;
  let bestCount = 0;
  for (const [off, cnt] of counts.entries()) {
    if (cnt > bestCount) {
      bestCount = cnt;
      bestOff = off;
    }
  }
  return bestOff;
}

