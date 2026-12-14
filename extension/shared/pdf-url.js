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
 * Derive a clean filename/title from a PDF URL or browser tab title.
 * @param {string} rawUrl
 * @param {string} [rawTitle]
 * @returns {string}
 */
export function inferPdfTitle(rawUrl, rawTitle = '') {
  const cleanedTabTitle = String(rawTitle || '')
    .replace(/\s*[-–—]\s*(Google Drive|Chrome|Google Chrome)\s*$/i, '')
    .trim();
  if (cleanedTabTitle && /\.pdf$/i.test(cleanedTabTitle)) {
    return cleanedTabTitle;
  }
  try {
    const u = new URL(String(rawUrl || ''));
    const seg = decodeURIComponent((u.pathname.split('/').pop() || '').trim());
    if (seg && /\.pdf$/i.test(seg)) return seg;
  } catch {
    // ignore
  }
  if (cleanedTabTitle && cleanedTabTitle.length <= 120) return cleanedTabTitle;
  return 'Document PDF';
}

/**
 * Check whether a Chrome tab currently has a PDF loaded (excluding Fluovox's own reader page).
 * @param {{ url?: string, title?: string } | null | undefined} tab
 * @param {string} [ownExtensionId]
 * @returns {boolean}
 */
export function isPdfTab(tab, ownExtensionId = '') {
  const url = String(tab?.url || '').trim();
  if (!url) return false;
  // Already open in Fluovox's own reader!
  if (ownExtensionId && url.startsWith(`chrome-extension://${ownExtensionId}/reader/`)) {
    return false;
  }
  if (/^chrome(-extension)?:\/\//i.test(url)) {
    // Chrome's internal PDF viewer extension ID (mhjfbmdgcfjbbpaeojofohoefgiehjai)
    return url.startsWith('chrome-extension://mhjfbmdgcfjbbpaeojofohoefgiehjai/');
  }
  if (!/^(https?|file):\/\//i.test(url)) return false;

  if (/\.pdf(\?|#|$)/i.test(url)) return true;

  const title = String(tab?.title || '').trim();
  if (/\.pdf(\s*[-–—].*)?$/i.test(title)) return true;

  // Google Drive viewer tab showing a PDF
  const driveId = extractGoogleDriveFileId(url);
  if (driveId && (/\.pdf/i.test(title) || /pdf/i.test(url))) return true;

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
 *   kind: 'file' | 'gdrive' | 'web',
 *   fetchUrl: string,
 *   originalUrl: string,
 *   title: string,
 *   requiredOrigins: string[]
 * } | null}
 */
export function resolvePdfOpenTarget(rawUrl, rawTitle = '') {
  const url = String(rawUrl || '').trim();
  if (!url) return null;

  const title = inferPdfTitle(url, rawTitle);

  if (/^file:\/\//i.test(url)) {
    return {
      kind: 'file',
      fetchUrl: url,
      originalUrl: url,
      title,
      requiredOrigins: ['file:///*']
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
