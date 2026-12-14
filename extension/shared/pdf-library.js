/**
 * Fluovox — Local Offline Workbook Library (IndexedDB)
 *
 * Stores recently opened PDF workbooks locally on the device (100% private, never uploaded)
 * using Chrome's `unlimitedStorage` permission so students can reopen their school workbooks
 * in 1 click from the popup or reader without navigating Android/ChromeOS file pickers every time.
 *
 * Metadata (`meta` store) is kept separate from raw PDF blobs (`blobs` store) so listing
 * workbooks in the popup takes < 2ms and never loads multi-hundred-MB PDFs into memory.
 */

const DB_NAME = 'fluovox-pdf-library';
const DB_VERSION = 1;
const STORE_META = 'meta';
const STORE_BLOBS = 'blobs';
const MAX_SAVED_BOOKS = 12;

let dbPromise = null;

function openLibraryDb() {
  if (typeof indexedDB === 'undefined') {
    return Promise.reject(new Error('IndexedDB unavailable'));
  }
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_META)) {
        db.createObjectStore(STORE_META, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_BLOBS)) {
        db.createObjectStore(STORE_BLOBS, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => {
      dbPromise = null;
      reject(req.error || new Error('IndexedDB open failed'));
    };
  });
  return dbPromise;
}

/**
 * Build a stable deterministic library ID from filename & byte size.
 * @param {string} name
 * @param {number} size
 * @returns {string}
 */
export function buildLibraryId(name, size) {
  const cleanName = String(name || 'document.pdf').trim().toLowerCase().replace(/\s+/g, ' ');
  const byteSize = Math.max(0, Math.round(Number(size) || 0));
  return `${cleanName}::${byteSize}`;
}

/**
 * Format byte sizes concisely for workbook cards ("138 Mo" / "138 MB").
 * @param {number} bytes
 * @param {string} [lang]
 * @returns {string}
 */
export function formatBytes(bytes, lang = 'fr') {
  const n = Number(bytes) || 0;
  const mb = lang === 'en' ? 'MB' : 'Mo';
  const kb = lang === 'en' ? 'KB' : 'Ko';
  if (n >= 1024 * 1024) {
    const val = n / (1024 * 1024);
    return `${val >= 10 ? Math.round(val) : val.toFixed(1)} ${mb}`;
  }
  return `${Math.max(1, Math.round(n / 1024))} ${kb}`;
}

/**
 * Save or update a PDF workbook (blob + lightweight metadata) in the local offline library.
 * Automatically trims oldest entries beyond MAX_SAVED_BOOKS.
 *
 * @param {{
 *   id?: string,
 *   name: string,
 *   blob: Blob,
 *   numPages?: number,
 *   lastPage?: number,
 *   thumbDataUrl?: string
 * }} entry
 * @returns {Promise<object | null>}
 */
export async function saveWorkbookToLibrary(entry) {
  if (!entry?.blob || !entry?.name) return null;
  try {
    const db = await openLibraryDb();
    const size = entry.blob.size || 0;
    const id = entry.id || buildLibraryId(entry.name, size);
    const now = Date.now();

    // Preserve existing addedAt / thumbDataUrl / lastPage when re-opening the same workbook
    const existing = await getWorkbookMeta(id).catch(() => null);
    const metaRecord = {
      id,
      name: String(entry.name).trim(),
      size,
      numPages: Math.max(1, Number(entry.numPages) || existing?.numPages || 1),
      lastPage: Math.max(1, Number(entry.lastPage) || existing?.lastPage || 1),
      thumbDataUrl: entry.thumbDataUrl || existing?.thumbDataUrl || '',
      addedAt: existing?.addedAt || now,
      lastOpenedAt: now
    };

    await new Promise((resolve, reject) => {
      const tx = db.transaction([STORE_META, STORE_BLOBS], 'readwrite');
      tx.objectStore(STORE_META).put(metaRecord);
      tx.objectStore(STORE_BLOBS).put({ id, blob: entry.blob });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('Failed to save workbook'));
    });

    await pruneOldWorkbooks(MAX_SAVED_BOOKS).catch(() => {});
    return metaRecord;
  } catch (err) {
    console.warn('[Fluovox] Could not cache workbook locally:', err?.message || err);
    return null;
  }
}

/**
 * Update lightweight metadata fields (such as lastPage, numPages, or cover thumbnail)
 * without touching the PDF blob store.
 *
 * @param {string} id
 * @param {Partial<{ lastPage: number, numPages: number, thumbDataUrl: string, lastOpenedAt: number }>} patch
 * @returns {Promise<object | null>}
 */
export async function updateWorkbookMeta(id, patch = {}) {
  if (!id) return null;
  try {
    const db = await openLibraryDb();
    const existing = await getWorkbookMeta(id);
    if (!existing) return null;
    const updated = {
      ...existing,
      ...patch,
      id,
      lastOpenedAt: patch.lastOpenedAt || Date.now()
    };
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_META, 'readwrite');
      tx.objectStore(STORE_META).put(updated);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    return updated;
  } catch {
    return null;
  }
}

/**
 * Get lightweight metadata for a single workbook by ID.
 * @param {string} id
 * @returns {Promise<object | null>}
 */
export async function getWorkbookMeta(id) {
  if (!id) return null;
  try {
    const db = await openLibraryDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_META, 'readonly');
      const req = tx.objectStore(STORE_META).get(id);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

/**
 * List all saved workbook metadata entries sorted by most recently opened first.
 * Fast (<2ms) — never reads PDF blobs.
 * @param {number} [limit]
 * @returns {Promise<Array<object>>}
 */
export async function listWorkbooks(limit = MAX_SAVED_BOOKS) {
  try {
    const db = await openLibraryDb();
    const all = await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_META, 'readonly');
      const req = tx.objectStore(STORE_META).getAll();
      req.onsuccess = () => resolve(Array.isArray(req.result) ? req.result : []);
      req.onerror = () => reject(req.error);
    });
    all.sort((a, b) => (b.lastOpenedAt || 0) - (a.lastOpenedAt || 0));
    return limit > 0 ? all.slice(0, limit) : all;
  } catch {
    return [];
  }
}

/**
 * Find a saved workbook matching a display filename (case-insensitive, ignoring .pdf suffix differences).
 * Helpful when Android Chrome opens a previously saved workbook via `chrome-native://pdf/link?url=content://...`.
 * @param {string} name
 * @returns {Promise<object | null>}
 */
export async function findWorkbookByName(name) {
  const norm = String(name || '')
    .trim()
    .toLowerCase()
    .replace(/\.pdf$/i, '')
    .replace(/\s+/g, ' ');
  if (!norm || norm === 'document pdf' || norm === 'document') return null;
  const all = await listWorkbooks(MAX_SAVED_BOOKS);
  return (
    all.find(
      (item) =>
        String(item.name || '')
          .trim()
          .toLowerCase()
          .replace(/\.pdf$/i, '')
          .replace(/\s+/g, ' ') === norm
    ) || null
  );
}

/**
 * Load a saved workbook's metadata and PDF Blob by ID.
 * @param {string} id
 * @returns {Promise<{ meta: object, blob: Blob } | null>}
 */
export async function getWorkbookFromLibrary(id) {
  if (!id) return null;
  try {
    const db = await openLibraryDb();
    const [meta, blobRow] = await new Promise((resolve, reject) => {
      const tx = db.transaction([STORE_META, STORE_BLOBS], 'readonly');
      const r1 = tx.objectStore(STORE_META).get(id);
      const r2 = tx.objectStore(STORE_BLOBS).get(id);
      let m = null;
      let b = null;
      r1.onsuccess = () => { m = r1.result || null; };
      r2.onsuccess = () => { b = r2.result || null; };
      tx.oncomplete = () => resolve([m, b]);
      tx.onerror = () => reject(tx.error);
    });
    if (!meta || !blobRow?.blob) return null;
    return { meta, blob: blobRow.blob };
  } catch {
    return null;
  }
}

/**
 * Delete a workbook (both metadata and PDF blob) from local storage.
 * @param {string} id
 * @returns {Promise<boolean>}
 */
export async function deleteWorkbookFromLibrary(id) {
  if (!id) return false;
  try {
    const db = await openLibraryDb();
    await new Promise((resolve, reject) => {
      const tx = db.transaction([STORE_META, STORE_BLOBS], 'readwrite');
      tx.objectStore(STORE_META).delete(id);
      tx.objectStore(STORE_BLOBS).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    return true;
  } catch {
    return false;
  }
}

async function pruneOldWorkbooks(maxCount) {
  const all = await listWorkbooks(0);
  if (all.length <= maxCount) return;
  for (const old of all.slice(maxCount)) {
    await deleteWorkbookFromLibrary(old.id);
  }
}
