# Chrome Web Store Submission Kit — Fluovox

Use this checklist and copy-paste responses when submitting `dist/fluovox-cws-v1.0.0.zip` in the **Chrome Web Store Developer Dashboard**.

---

## 1. Build a Clean Release Package (Never Includes Personal Keys)

```bash
./scripts/pack-cws.sh
```

This creates `dist/fluovox-cws-v1.0.0.zip` (excluding `shared/local-defaults.json`) and automatically validates:
- Manifest V3 compliance & `_locales` description lengths (≤ 132 characters)
- Zero hardcoded API keys or `local-defaults.json` inside the `.zip`
- Zero unused `localhost` host permissions
- All unit tests & extension asset integrity

---

## 2. Host Your Privacy Policy URL (Free on GitHub Pages)

The Chrome Web Store requires a public `https://` Privacy Policy URL.
`docs/privacy.html` is already bilingual (French + English) and ready to publish:

1. Either enable **GitHub Pages** on a public docs repo (or make `docs/privacy.html` publicly reachable via GitHub Pages) at e.g. `https://<username>.github.io/fluovox-privacy/privacy.html`.
2. Paste that HTTPS URL into **Privacy practices → Privacy policy URL** in the Developer Dashboard.

---

## 3. Copy-Paste Answers for the Developer Dashboard

### Single Purpose Statement
> Fluovox is a bilingual (French / English) assistive reading and phonetic writing extension that reads selected text aloud with synchronized word highlighting and offers offline phonetic word prediction for students.

### Permission Justifications (Privacy Practices Tab)

| Permission | Copy-Paste Justification |
| :--- | :--- |
| **`storage` & `unlimitedStorage`** | Stores user preferences locally (preferred voices, reading speed per language, reader theme, and optional user-provided Azure Speech key) and caches optional offline neural voice models (Piper ONNX, ~18–60 MB each) in Chrome local cache storage so the extension works offline. |
| **`activeTab`** | Allows toolbar popup actions (reading selected text or opening the current PDF URL in Fluovox's built-in PDF.js reader) only when the user clicks the extension icon. |
| **`contextMenus`** | Adds two right-click menu options: "Read with Fluovox" (for selected text, including inside Chrome's native PDF viewer) and "Open PDF in Fluovox". |
| **`offscreen`** | Plays synthesized speech audio and runs the vendored speech/ONNX engines inside an isolated MV3 offscreen document so playback is unaffected by webpage CSP restrictions and continues smoothly across pages. |
| **`sidePanel`** | Provides a docked companion panel showing synchronized word-by-word karaoke highlighting (essential for PDFs and Google Docs) and an offline phonetic writing pad. |
| **`clipboardRead`** | Used strictly when the user explicitly clicks "Listen" inside Google Docs (whose canvas editor does not expose text to `window.getSelection()`) or clicks "Read clipboard" in the Side Panel. Clipboard data is never read in the background or stored. |
| **`scripting`** | Re-initializes the floating assistive toolbar cleanly on already-open tabs after extension install or update so students do not lose functionality on open pages. |
| **Host permissions (`microsoft.com`, `huggingface.co`, `hf.co`)** | Connects directly to the user's configured Microsoft Azure Speech endpoint (when Azure Neural TTS is enabled) and downloads public Piper ONNX voice models from Hugging Face once into Chrome's local cache (when in-browser Local AI is enabled). |
| **Optional host permissions (`<all_urls>`)** | Requested only if the user chooses to fetch a remote PDF directly by URL inside Fluovox's built-in PDF.js reader. |
| **Content scripts (`http://*/*`, `https://*/*`)** | Displays the draggable assistive reading bar, performs non-destructive inline word highlighting (`CSS.highlights`), and provides the optional offline phonetic word predictor on web text inputs. |

### Data Usage Certification (Checkboxes)
- **Website content / Text:** Only processed ephemerally to synthesize speech when triggered by the user; **not** collected, stored, or sold.
- Check all three **Limited Use** certifications:
  - [x] I do not sell or transfer user data to third parties, outside of the approved use cases
  - [x] I do not use or transfer user data for purposes that are unrelated to my item's single purpose
  - [x] I do not use or transfer user data to determine creditworthiness or for lending purposes

---

## 4. Store Listing Visual Assets Checklist

- **Store icon (`128×128` PNG):** `extension/icons/icon128.png`
- **Screenshots (`1280×800` PNG or JPEG, no alpha transparency):** Capture 3–4 clean screenshots:
  1. Floating bar + inline word-by-word highlighting on a French article
  2. Side Panel `✍️ Écriture` phonetic predictor showing `farmasi → pharmacie` / `ver → verre 🥛 / vert 🟩`
  3. Built-in PDF.js Reader in warm Cream theme with dual highlighting
  4. Settings screen showing Quebec (`fr-CA`) & English voices + Offline Local AI option
- **Small promo tile (`440×280` PNG/JPEG):** Optional for Unlisted/Private, recommended for Public listing.
- **Category:** *Accessibility* (or *Education*)
- **Visibility:**
  - **Private** (specific Google accounts or a Google Workspace school domain) — fastest way to share exclusively with a specific family, classroom, or school
  - **Unlisted** (anyone with the direct link can install, hidden from public search)
  - **Public** (discoverable by everyone on the Chrome Web Store)
