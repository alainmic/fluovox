/**
 * Fluovox — Active PDF Tab Detection & Direct URL Resolver
 *
 * Detects when the active Chrome tab has a PDF loaded (web http/https PDF,
 * local file:// PDF, or Google Drive PDF viewer) and resolves the fetchable
 * URL, friendly document title, and any optional host permissions needed.
 */

const DRIVE_FILE_PATH_RE = /^https?:\/\/drive\.google\.com\/(?:file\/d|u\/\d+\/file\/d)\/([a-zA-Z0-9_-]{10,})/;

/**
 * Extract a Google Drive file ID from common Drive viewer / download URLs.
 * @param {string} url
 * @returns {string | null}
 */
export function extractGoogleDriveFileId(url) {
  const s = String(url || '').trim();
  if (!s) return null;
  const pathMatch = s.match(DRIVE_FILE_PATH_RE);
  if (pathMatch) return pathMatch[1];
  try {
    const u = new URL(s);
    if (u.hostname === 'drive.google.com' || u.hostname === 'drive.usercontent.google.com') {
      const id = u.searchParams.get('id');
      if (id && /^[a-zA-Z0-9_-]{10,}$/.test(id)) return id;
    }
  } catch {
    // ignore invalid URL
  }
  return null;
}

/**
 * Unwrap Chrome's built-in Android / GoogleBook native PDF viewer URL:
 * e.g. `chrome-native://pdf/link?url=https%3A%2F%2F...` or `chrome-native://pdf/link?url=file%3A%2F%2F...`
 * @param {string} rawUrl
 * @returns {string}
 */
export function unwrapChromeNativePdfUrl(rawUrl) {
  let s = String(rawUrl || '').trim();
  if (!/^chrome-native:\/\/pdf\b/i.test(s)) return s;
  try {
    const u = new URL(s);
    let inner = u.searchParams.get('url') || u.searchParams.get('src') || '';
    if (inner && /^(https?|file|content)%3A/i.test(inner)) {
      try { inner = decodeURIComponent(inner); } catch { /* keep inner */ }
    }
    if (inner) return inner.trim();
  } catch {
    // fallback manual query parse if chrome-native:// URL parsing differs
    const m = s.match(/[?&](?:url|src)=([^&]+)/i);
    if (m) {
      try { return decodeURIComponent(m[1]).trim(); } catch { return m[1].trim(); }
    }
  }
  return s;
}

/**
 * Derive a clean filename/title from a PDF URL or browser tab title.
 * @param {string} rawUrl
 * @param {string} [rawTitle]
 * @returns {string}
 */
export function inferPdfTitle(rawUrl, rawTitle = '') {
  const unwrapped = unwrapChromeNativePdfUrl(rawUrl);
  const cleanedTabTitle = String(rawTitle || '')
    .replace(/\s*[-–—]\s*(Google Drive|Chrome|Google Chrome)\s*$/i, '')
    .trim();
  if (cleanedTabTitle && /\.pdf$/i.test(cleanedTabTitle)) {
    return cleanedTabTitle;
  }
  try {
    const u = new URL(unwrapped);
    const seg = decodeURIComponent((u.pathname.split('/').pop() || '').trim());
    if (seg && /\.pdf$/i.test(seg)) return seg;
  } catch {
    // ignore
  }
  if (cleanedTabTitle && cleanedTabTitle.length <= 120 && !/^chrome-native:/i.test(cleanedTabTitle)) {
    return cleanedTabTitle;
  }
  return 'Document PDF';
}

/**
 * Check whether a Chrome tab currently has a PDF loaded (excluding Fluovox's own reader page).
 * Supports Desktop Chrome, Android/GoogleBook `chrome-native://pdf/...`, `file://`, `content://`,
 * web `http(s)://`, and Google Drive file viewers.
 * @param {{ url?: string, title?: string } | null | undefined} tab
 * @param {string} [ownExtensionId]
 * @returns {boolean}
 */
export function isPdfTab(tab, ownExtensionId = '') {
  const rawUrl = String(tab?.url || '').trim();
  if (!rawUrl) return false;
  // Already open in Fluovox's own reader!
  if (ownExtensionId && rawUrl.startsWith(`chrome-extension://${ownExtensionId}/reader/`)) {
    return false;
  }
  // Android / GoogleBook Chrome native PDF viewer (`chrome-native://pdf/link?url=...`)
  if (/^chrome-native:\/\/pdf\b/i.test(rawUrl)) return true;

  if (/^chrome(-extension)?:\/\//i.test(rawUrl)) {
    // Desktop Chrome's internal PDF viewer extension ID (mhjfbmdgcfjbbpaeojofohoefgiehjai)
    return rawUrl.startsWith('chrome-extension://mhjfbmdgcfjbbpaeojofohoefgiehjai/');
  }

  const url = unwrapChromeNativePdfUrl(rawUrl);
  const title = String(tab?.title || '').trim();

  if (/^content:\/\//i.test(url)) {
    return /\.pdf\b/i.test(url) || /\.pdf\b/i.test(title) || /pdf/i.test(url);
  }
  if (!/^(https?|file):\/\//i.test(url)) return false;

  if (/\.pdf(\?|#|$)/i.test(url)) return true;

  if (/\.pdf(\s*[-–—].*)?$/i.test(title)) return true;

  // Google Drive file viewer tab (many Drive PDFs don't have ".pdf" in their display name!)
  const driveId = extractGoogleDriveFileId(url);
  if (driveId) return true;

  // Common CMS/LMS PDF streaming endpoints (e.g. /pdf/12345 or ?format=pdf)
  try {
    const u = new URL(url);
    if (/[?&](format|type|mime)=pdf\b/i.test(u.search)) return true;
    if (/\/pdf\/[^/]+$/i.test(u.pathname)) return true;
  } catch {
    // ignore
  }
  return false;
}

/**
 * Resolve an active PDF tab URL into a fetchable target + required optional host origins.
 * @param {string} rawUrl
 * @param {string} [rawTitle]
 * @returns {{
 *   kind: 'file' | 'content' | 'gdrive' | 'web',
 *   fetchUrl: string,
 *   originalUrl: string,
 *   title: string,
 *   requiredOrigins: string[]
 * } | null}
 */
export function resolvePdfOpenTarget(rawUrl, rawTitle = '') {
  const original = String(rawUrl || '').trim();
  if (!original) return null;

  const url = unwrapChromeNativePdfUrl(original);
  const title = inferPdfTitle(url, rawTitle);

  if (/^file:\/\//i.test(url)) {
    return {
      kind: 'file',
      fetchUrl: url,
      originalUrl: original,
      title,
      requiredOrigins: ['file:///*']
    };
  }

  if (/^content:\/\//i.test(url) || /^chrome-native:\/\/pdf\b/i.test(url)) {
    return {
      kind: 'content',
      fetchUrl: url,
      originalUrl: original,
      title,
      requiredOrigins: []
    };
  }

  const driveId = extractGoogleDriveFileId(url);
  if (driveId) {
    return {
      kind: 'gdrive',
      fetchUrl: `https://drive.usercontent.google.com/download?id=${encodeURIComponent(driveId)}&export=download&confirm=t`,
      originalUrl: url,
      title,
      requiredOrigins: [
        'https://drive.google.com/*',
        'https://drive.usercontent.google.com/*'
      ]
    };
  }

  try {
    const u = new URL(url);
    if (u.protocol === 'http:' || u.protocol === 'https:') {
      return {
        kind: 'web',
        fetchUrl: url,
        originalUrl: url,
        title,
        requiredOrigins: [`${u.origin}/*`]
      };
    }
  } catch {
    // ignore
  }
  return null;
}
