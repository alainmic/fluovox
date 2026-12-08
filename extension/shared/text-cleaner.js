/**
 * Text normalization, PDF hyphen/line-wrap repair, smart FR/EN sentence splitting,
 * and word tokenization with exact character offsets for synchronized highlighting.
 */

// Common French & English abbreviations that should NOT split sentences.
const ABBREVIATIONS = new Set([
  'm', 'mme', 'mmes', 'mlle', 'mlles', 'mr', 'mrs', 'ms', 'dr', 'dre', 'prof',
  'st', 'ste', 'jr', 'sr', 'inc', 'ltée', 'ltee', 'etc', 'ex', 'fig', 'no', 'nos',
  'p', 'pp', 'vol', 'ch', 'chap', 'art', 'al', 'cf', 'vs', 'av', 'boul', 'env',
  'janv', 'févr', 'fevr', 'avr', 'juil', 'sept', 'oct', 'nov', 'déc', 'dec',
  'jan', 'feb', 'mar', 'apr', 'jun', 'jul', 'aug', 'sep'
]);

// Trailing connector words that indicate a wrapped prose line rather than a standalone title
const TRAILING_CONNECTORS = new Set([
  'le', 'la', 'les', 'un', 'une', 'des', 'du', 'de', 'au', 'aux', 'à', 'a',
  'et', 'ou', 'mais', 'donc', 'car', 'ni', 'que', 'qui', 'dont', 'où',
  'dans', 'sur', 'sous', 'avec', 'sans', 'pour', 'par', 'chez', 'vers', 'entre',
  'ce', 'cet', 'cette', 'ces', 'mon', 'ma', 'mes', 'son', 'sa', 'ses', 'notre', 'votre', 'leur',
  'the', 'an', 'of', 'to', 'in', 'on', 'at', 'by', 'for', 'with', 'from', 'into',
  'and', 'or', 'but', 'that', 'this', 'these', 'those', 'is', 'are', 'was', 'were'
]);

/**
 * Decide whether a single newline between two non-empty lines represents a real
 * break (heading/title, finished paragraph, or bullet item) vs. a soft PDF line wrap.
 */
function shouldKeepLineBreak(prevLine, nextLine) {
  if (!prevLine || !nextLine) return true;

  // 1. Previous line already ends a complete sentence or heading colon
  if (/[.!?…:»”"']$/.test(prevLine) && !/\b(?:m|mme|mr|mrs|ms|dr|st|ste|boul|etc|no|p|vol|fig|ex)\.$/i.test(prevLine)) {
    return true;
  }

  // 2. Next line starts a bullet point or numbered list item
  if (/^(?:[•▪◦‣▸►\-–—*]|\d+[.)]|[a-zA-Z][.)])\s+/.test(nextLine)) {
    return true;
  }

  // 3. Heading / title line (no terminal period) followed by a capitalized new sentence
  const nextStartsCap = /^[A-ZÀ-ÖØ-Þ«"“\d]/.test(nextLine);
  const prevStartsCap = /^[A-ZÀ-ÖØ-Þ«"“\d]/.test(prevLine);
  if (!nextStartsCap || !prevStartsCap) return false;

  // Don't split if previous line clearly continues mid-clause
  if (/[,;(\[\-–—'’]$/.test(prevLine)) return false;

  const lastWordMatch = prevLine.match(/([A-Za-zÀ-ÖØ-öø-ÿ]+)$/);
  if (lastWordMatch && TRAILING_CONNECTORS.has(lastWordMatch[1].toLowerCase())) {
    return false;
  }

  // Multi-clause prose line with a comma is usually a wrapped sentence, not a title
  if (/,\s+\S+\s+\S+/.test(prevLine)) {
    return false;
  }

  const wordCount = prevLine.split(/\s+/).length;
  if (prevLine.length <= 95 && (prevLine.length <= 65 || wordCount <= 10 || nextLine.length > prevLine.length * 1.15)) {
    return true;
  }

  return false;
}

/**
 * Clean messy web / PDF / Google Docs text so AI TTS reads fluently.
 * - Joins hyphenated words broken across PDF line wraps (e.g. "com-\npréhension" -> "compréhension")
 * - Normalizes curly quotes / non-breaking spaces / invisible zero-width characters
 * - Preserves headings/titles without periods and real paragraph breaks while joining soft PDF wraps
 */
export function cleanTextForSpeech(rawText) {
  if (!rawText || typeof rawText !== 'string') return '';

  let text = rawText
    // Remove zero-width & soft-hyphen control characters
    .replace(/[\u200B-\u200D\uFEFF\u00AD]/g, '')
    // Normalize line endings
    .replace(/\r\n?/g, '\n')
    // Replace non-breaking spaces & odd whitespace with normal space
    .replace(/[\u00A0\u202F\u2007\u2009]/g, ' ')
    // Repair hyphenated line wraps from PDFs: "com-\npréhension" -> "compréhension"
    .replace(/([A-Za-zÀ-ÖØ-öø-ÿ])-\s*\n\s*([a-zà-öø-ÿ])/g, '$1$2')
    // Replace raw URLs with a spoken-friendly short pause or strip long query strings
    .replace(/https?:\/\/[^\s)]+/g, (url) => {
      try {
        return new URL(url).hostname.replace(/^www\./, '');
      } catch {
        return '';
      }
    });

  // Preserve intentional paragraph breaks (\n\n) AND detect title/heading lines on single \n
  const rawBlocks = text.split(/\n{2,}/);
  const paragraphs = [];

  for (const block of rawBlocks) {
    const lines = block
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean);
    if (!lines.length) continue;

    let current = lines[0];
    for (let i = 1; i < lines.length; i++) {
      const next = lines[i];
      if (shouldKeepLineBreak(current, next)) {
        paragraphs.push(current.replace(/\s{2,}/g, ' ').trim());
        current = next;
      } else {
        current = `${current} ${next}`;
      }
    }
    if (current) {
      paragraphs.push(current.replace(/\s{2,}/g, ' ').trim());
    }
  }

  return paragraphs.filter(Boolean).join('\n\n');
}

/**
 * Split cleaned text into speakable sentences while respecting French/English
 * abbreviations, decimals ("3.14"), ellipses ("..."), and dialogue punctuation.
 *
 * Returns an array of `{ index, text, paragraphIndex, words }`.
 */
export function splitIntoSentences(rawText) {
  const cleaned = cleanTextForSpeech(rawText);
  if (!cleaned) return [];

  const paragraphs = cleaned.split(/\n{2,}/);
  const sentences = [];

  paragraphs.forEach((paragraph, paragraphIndex) => {
    const parts = splitParagraph(paragraph);
    for (const part of parts) {
      const trimmed = part.trim();
      if (!trimmed) continue;
      // If a sentence is extremely long (>320 chars, e.g., unpunctuated bullet list), split gently on semicolons or commas
      const chunks = splitOverlongSentence(trimmed, 320);
      for (const chunk of chunks) {
        sentences.push({
          index: sentences.length,
          text: chunk,
          paragraphIndex,
          words: tokenizeWords(chunk)
        });
      }
    }
  });

  return sentences;
}

function splitParagraph(paragraph) {
  const results = [];
  let start = 0;
  const len = paragraph.length;

  for (let i = 0; i < len; i++) {
    const ch = paragraph[i];
    if (ch !== '.' && ch !== '!' && ch !== '?') continue;

    // Handle ellipsis "..." — stay together until the last dot
    if (ch === '.' && paragraph[i + 1] === '.') continue;

    // Skip decimal numbers like 3.14 or 12.5
    if (ch === '.' && i > 0 && /\d/.test(paragraph[i - 1]) && /\d/.test(paragraph[i + 1] || '')) {
      continue;
    }

    // Skip numbered list markers at the start of a sentence (e.g. "1. Relire sa phrase")
    if (ch === '.' && /^\s*\d{1,3}$/.test(paragraph.slice(start, i))) {
      continue;
    }

    // Consume any immediately following closing quotes/brackets (including French spaced " »")
    let end = i + 1;
    while (end < len) {
      if (/["'»”’)\]]/.test(paragraph[end])) {
        end++;
      } else if (paragraph[end] === ' ' && paragraph[end + 1] === '»') {
        end += 2;
      } else {
        break;
      }
    }

    // In French dialogue ("« Oui! » dit-il."), keep short dialogue attribution attached if lowercase follows
    if (end < len && paragraph[end - 1] === '»' && /^\s+[a-zà-öø-ÿ]/.test(paragraph.slice(end))) {
      continue;
    }

    // Must be end-of-paragraph or followed by whitespace
    if (end < len && !/\s/.test(paragraph[end])) {
      continue;
    }

    // Check abbreviation before a single period
    if (ch === '.') {
      const before = paragraph.slice(start, i);
      const match = before.match(/([A-Za-zÀ-ÖØ-öø-ÿ]+)$/);
      if (match) {
        const word = match[1].toLowerCase();
        // Single capital initial (e.g. "J. K. Rowling") or known abbreviation
        const isSingleInitial = word.length === 1 && /[A-ZÀ-ÖØ-Þ]/.test(match[1]);
        if (ABBREVIATIONS.has(word) || isSingleInitial) {
          continue;
        }
      }
    }

    const candidate = paragraph.slice(start, end).trim();
    if (candidate) {
      results.push(candidate);
    }
    start = end;
    while (start < len && /\s/.test(paragraph[start])) start++;
    i = start - 1;
  }

  const tail = paragraph.slice(start).trim();
  if (tail) results.push(tail);
  return results;
}

function splitOverlongSentence(sentence, maxLen) {
  if (sentence.length <= maxLen) return [sentence];

  const chunks = [];
  let remaining = sentence;

  while (remaining.length > maxLen) {
    // Prefer splitting near a semicolon, colon, em-dash, or comma within [maxLen*0.5, maxLen]
    const slice = remaining.slice(0, maxLen);
    let cut = -1;
    for (const sep of ['; ', ': ', ' — ', ' - ', ', ']) {
      const idx = slice.lastIndexOf(sep);
      if (idx >= Math.floor(maxLen * 0.45)) {
        cut = idx + sep.length;
        break;
      }
    }
    if (cut === -1) {
      const spaceIdx = slice.lastIndexOf(' ');
      cut = spaceIdx > 0 ? spaceIdx + 1 : maxLen;
    }
    chunks.push(remaining.slice(0, cut).trim());
    remaining = remaining.slice(cut).trim();
  }

  if (remaining) chunks.push(remaining);
  return chunks;
}

/**
 * Tokenize a sentence into words with exact start/end character indices.
 * Keeps French contractions and hyphenated words intuitive for highlighting
 * (e.g. "l'école", "aujourd'hui", "peut-être", "don't").
 */
export function tokenizeWords(sentence) {
  const words = [];
  const regex = /[A-Za-zÀ-ÖØ-öø-ÿ0-9]+(?:['’\-][A-Za-zÀ-ÖØ-öø-ÿ0-9]+)*/g;
  let m;
  while ((m = regex.exec(sentence)) !== null) {
    words.push({
      index: words.length,
      text: m[0],
      start: m.index,
      end: m.index + m[0].length
    });
  }
  return words;
}

/**
 * Align Azure/WebSpeech spoken word boundary events sequentially to our tokenized words.
 * Handles contractions ("l'école" -> Azure may emit "l'" then "école") without ever drifting.
 */
export function mapWordBoundariesToTokens(words, rawBoundaries) {
  if (!words.length || !rawBoundaries?.length) return [];

  const norm = (s) =>
    String(s || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]/g, '');

  const mapped = [];
  let cursor = 0;

  for (const b of rawBoundaries) {
    const bNorm = norm(b.text);
    if (!bNorm) continue;

    // Look ahead within a small window of tokens for an exact or substring match
    let matchedIdx = -1;
    const windowEnd = Math.min(words.length, cursor + 4);

    for (let i = cursor; i < windowEnd; i++) {
      const wNorm = norm(words[i].text);
      const isContractionPrefix =
        bNorm.length === 1 &&
        wNorm.startsWith(bNorm) &&
        (/['’]$/.test(String(b.text || '').trim()) || /['’]/.test(words[i].text));
      if (
        wNorm === bNorm ||
        isContractionPrefix ||
        (bNorm.length >= 2 && wNorm.includes(bNorm)) ||
        (wNorm.length >= 2 && bNorm.includes(wNorm))
      ) {
        matchedIdx = i;
        break;
      }
    }

    if (matchedIdx !== -1) {
      mapped.push({
        wordIndex: matchedIdx,
        startMs: b.audioOffsetMs,
        durationMs: Math.max(b.durationMs || 120, 60)
      });
      // Only advance cursor past the token if we matched the end of it (handles "l'" + "école")
      const wNorm = norm(words[matchedIdx].text);
      if (wNorm === bNorm || wNorm.endsWith(bNorm)) {
        cursor = matchedIdx + 1;
      } else {
        cursor = matchedIdx;
      }
    }
  }

  return mapped;
}

/**
 * Fallback weighted timing estimator (used for Local AI engines that return pure audio
 * without word-level timestamps). Weights each word by length + punctuation pause.
 */
export function estimateWordTimings(sentence, words, totalDurationMs) {
  if (!words.length || !totalDurationMs || totalDurationMs <= 0) return [];

  const weights = words.map((w, i) => {
    const base = Math.max(2, w.text.length);
    const nextStart = i + 1 < words.length ? words[i + 1].start : sentence.length;
    const gap = sentence.slice(w.end, nextStart);
    let pause = 0;
    if (/[,;:]/.test(gap)) pause = 2.8;
    else if (/[.!?]/.test(gap)) pause = 4.0;
    return base + pause;
  });

  const sum = weights.reduce((a, b) => a + b, 0) || 1;
  let elapsed = 0;
  return words.map((w, i) => {
    const dur = (weights[i] / sum) * totalDurationMs;
    const entry = {
      wordIndex: i,
      startMs: elapsed,
      durationMs: dur
    };
    elapsed += dur;
    return entry;
  });
}
