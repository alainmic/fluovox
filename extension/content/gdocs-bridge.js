/**
 * Fluovox — Google Docs Canvas Selection Bridge
 *
 * Google Docs renders document text on <canvas>, so `window.getSelection().toString()`
 * returns empty for document selections. This bridge extracts the active Docs selection
 * via Google Docs's hidden text-event iframe (`docs-texteventtarget-iframe`) copy command
 * and falls back smoothly to clipboard read if the user pressed Cmd+C.
 */

(function () {
  if (window.__liseurGDocs) return;

  function isGoogleDocs() {
    return (
      location.hostname === 'docs.google.com' &&
      /^\/document\//.test(location.pathname)
    );
  }

  async function readClipboardSafe() {
    try {
      if (navigator.clipboard && navigator.clipboard.readText) {
        return (await navigator.clipboard.readText()) || '';
      }
    } catch {
      // Clipboard read may fail if document is not focused
    }
    return '';
  }

  function triggerDocsCopy() {
    const iframe = document.querySelector('.docs-texteventtarget-iframe');
    if (iframe && iframe.contentDocument) {
      try {
        const editable = iframe.contentDocument.querySelector('[contenteditable="true"]');
        if (editable) editable.focus();
        const ok = iframe.contentDocument.execCommand('copy');
        if (ok) return true;
      } catch {
        // Fall through to document copy
      }
    }
    try {
      return document.execCommand('copy');
    } catch {
      return false;
    }
  }

  /**
   * Attempt to extract currently selected text in Google Docs.
   * Returns `{ text, fromClipboardFallback }` or `{ text: '' }`.
   */
  async function getSelectedText() {
    // 1. Check standard selection first (works in comments, suggestions, dialogs)
    const standard = (window.getSelection()?.toString() || '').trim();
    if (standard) {
      return { text: standard, fromClipboardFallback: false };
    }

    if (!isGoogleDocs()) {
      return { text: '', fromClipboardFallback: false };
    }

    // 2. Snapshot clipboard before triggering Docs copy
    const sentinel = `__LISEUR_SENTINEL_${Date.now()}__`;
    const previousClipboard = await readClipboardSafe();

    // Try writing a sentinel briefly ONLY if clipboard is empty, otherwise compare before/after
    let usedSentinel = false;
    try {
      if (navigator.clipboard && navigator.clipboard.writeText && !previousClipboard) {
        await navigator.clipboard.writeText(sentinel);
        usedSentinel = true;
      }
    } catch {
      // Ignore write failures
    }

    // Trigger Google Docs internal copy command
    triggerDocsCopy();

    // Brief tick for Docs canvas handler to populate clipboard
    await new Promise((r) => setTimeout(r, 70));

    const afterCopy = (await readClipboardSafe()).trim();

    // Restore sentinel if nothing was selected
    if (usedSentinel && afterCopy === sentinel) {
      try {
        await navigator.clipboard.writeText('');
      } catch {
        // ignore
      }
      return { text: '', fromClipboardFallback: false };
    }

    if (afterCopy && afterCopy !== sentinel) {
      const changed = afterCopy !== previousClipboard.trim();
      return {
        text: afterCopy,
        fromClipboardFallback: !changed
      };
    }

    return { text: '', fromClipboardFallback: false };
  }

  window.__liseurGDocs = {
    isGoogleDocs,
    getSelectedText,
    readClipboardSafe
  };
})();
