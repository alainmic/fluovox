/**
 * Fluovox — Digital Workbook Annotation Store (IndexedDB)
 *
 * Persists student workbook answers (typed text boxes, ✓/✗/○ checkboxes, and study highlights)
 * 100% locally per workbook so students can close Chrome and pick up right where they left off.
 * Coordinates are stored in unscaled visual PDF viewport points (scale = 1, origin top-left),
 * so annotations stay pixel-aligned at every zoom level and on rotated pages.
 */

const DB_NAME = 'fluovox_annotations_v1';
const DB_VERSION = 1;
const STORE_NAME = 'workbooks';

const VALID_KINDS = new Set(['text', 'stamp', 'highlight']);
const VALID_SYMBOLS = new Set(['check', 'cross', 'circle']);

// Fallback map for non-browser environments (e.g. Node unit tests)
const memoryFallback = new Map();

export function createAnnotationId() {
  return `ann_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export function normalizeHexColor(color, fallback = '#1d4ed8') {
  const s = String(color || '').trim();
  return /^#[0-9a-fA-F]{6}$/.test(s) ? s.toLowerCase() : fallback;
}

export function normalizeAnnotation(raw) {
  if (!raw || typeof raw !== 'object' || !VALID_KINDS.has(raw.kind)) return null;
  const id = typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim() : createAnnotationId();
  const x = Number(raw.x);
  const y = Number(raw.y);
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;

  if (raw.kind === 'text') {
    const w = Math.max(40, Math.min(720, Number(raw.w) || 210));
    const fontSize = Math.max(8, Math.min(36, Number(raw.fontSize) || 13));
    return {
      id,
      kind: 'text',
      x,
      y,
      w,
      text: typeof raw.text === 'string' ? raw.text : '',
      fontSize,
      color: normalizeHexColor(raw.color, '#1d4ed8')
    };
  }

  if (raw.kind === 'stamp') {
    const symbol = VALID_SYMBOLS.has(raw.symbol) ? raw.symbol : 'check';
    const size = Math.max(10, Math.min(44, Number(raw.size) || 16));
    return {
      id,
      kind: 'stamp',
      symbol,
      x,
      y,
      size,
      color: normalizeHexColor(raw.color, '#1d4ed8')
    };
  }

  // highlight
  const w = Number(raw.w);
  const h = Number(raw.h);
  if (!Number.isFinite(w) || !Number.isFinite(h) || Math.abs(w) < 4 || Math.abs(h) < 4) return null;
  return {
    id,
    kind: 'highlight',
    x: w >= 0 ? x : x + w,
    y: h >= 0 ? y : y + h,
    w: Math.abs(w),
    h: Math.abs(h),
    color: normalizeHexColor(raw.color, '#fde047')
  };
}

export function isNonEmptyAnnotation(ann) {
  if (!ann) return false;
  if (ann.kind === 'text') return Boolean(String(ann.text || '').trim());
  return ann.kind === 'stamp' || ann.kind === 'highlight';
}

export function sanitizePagesMap(pagesMap) {
  const out = {};
  if (!pagesMap || typeof pagesMap !== 'object') return out;
  for (const [key, list] of Object.entries(pagesMap)) {
    const pageNum = Math.round(Number(key));
    if (!Number.isFinite(pageNum) || pageNum < 1 || !Array.isArray(list)) continue;
    const cleaned = [];
    for (const item of list) {
      const norm = normalizeAnnotation(item);
      if (norm && isNonEmptyAnnotation(norm)) cleaned.push(norm);
    }
    if (cleaned.length) out[pageNum] = cleaned;
  }
  return out;
}

export function getAnnotatedPageNumbers(pagesMap) {
  const clean = sanitizePagesMap(pagesMap);
  return Object.keys(clean)
    .map((k) => Number(k))
    .filter((n) => Number.isFinite(n) && n >= 1)
    .sort((a, b) => a - b);
}

export function countAnnotations(pagesMap) {
  const clean = sanitizePagesMap(pagesMap);
  let total = 0;
  for (const list of Object.values(clean)) total += list.length;
  return total;
}

function openDb() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      resolve(null);
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'workbookKey' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('IndexedDB open failed'));
  });
}

export async function saveWorkbookAnnotations(workbookKey, pagesMap) {
  if (!workbookKey) return false;
  const pages = sanitizePagesMap(pagesMap);
  const record = { workbookKey, updatedAt: Date.now(), pages };

  try {
    const db = await openDb();
    if (!db) {
      memoryFallback.set(workbookKey, record);
      return true;
    }
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      if (Object.keys(pages).length === 0) {
        tx.objectStore(STORE_NAME).delete(workbookKey);
      } else {
        tx.objectStore(STORE_NAME).put(record);
      }
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
    db.close();
    return true;
  } catch {
    memoryFallback.set(workbookKey, record);
    return false;
  }
}

export async function loadWorkbookAnnotations(workbookKey) {
  if (!workbookKey) return {};
  try {
    const db = await openDb();
    if (!db) {
      return sanitizePagesMap(memoryFallback.get(workbookKey)?.pages);
    }
    const rec = await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(workbookKey);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return sanitizePagesMap(rec?.pages);
  } catch {
    return sanitizePagesMap(memoryFallback.get(workbookKey)?.pages);
  }
}

export async function deleteWorkbookAnnotations(workbookKey) {
  if (!workbookKey) return;
  memoryFallback.delete(workbookKey);
  try {
    const db = await openDb();
    if (!db) return;
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(workbookKey);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // ignore
  }
}
