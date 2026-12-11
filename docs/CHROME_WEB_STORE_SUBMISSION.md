# Chrome Web Store Submission Kit — Fluovox

Use this checklist and copy-paste responses when uploading `dist/fluovox-cws-v1.0.1.zip` in the **Chrome Web Store Developer Dashboard**.

---

## 1. Build a Clean Release Package (Never Includes Personal Keys)

```bash
bash ./scripts/pack-cws.sh
```

This creates `dist/fluovox-cws-v1.0.1.zip` (excluding `shared/local-defaults.json`) and automatically validates:
- Manifest V3 compliance & `_locales` description lengths (≤ 132 characters)
- Zero hardcoded API keys or `local-defaults.json` inside the `.zip`
- Zero unused `localhost` host permissions
- All unit tests & extension asset integrity

---

## 2. Live URLs (GitHub Pages)

- **Homepage / Documentation:** `https://alainmic.github.io/fluovox/`
- **Interactive Video Demos (with Azure Quebec & English Audio):** `https://alainmic.github.io/fluovox/demos.html`
- **Bilingual Privacy Policy URL:** `https://alainmic.github.io/fluovox/privacy.html`
- **Support / Source Code (GPL-3.0):** `https://github.com/alainmic/fluovox`

---

## 3. Ready-to-Paste Store Listing Descriptions

### Version française (`fr` — Langue par défaut)

> Fluovox est une extension Chrome 100 % gratuite, libre (GNU GPL v3.0) et respectueuse de la vie privée qui offre une lecture vocale IA fluide (français québécois fr-CA et anglais) ainsi qu'une aide à l'écriture phonétique 100 % hors-ligne.
>
> Conçue pour les élèves, les familles, les enseignants et les orthopédagogues sur Mac, Windows, Chromebook et GoogleBook — sur les pages web, Google Docs et les documents PDF.
>
> ✨ FONCTIONNALITÉS PRINCIPALES
>
> • Voix neuronales fluides (Québec fr-CA & Anglais) :
>   - Azure Neural TTS (Sylvie, Thierry, Antoine, Jean, Clara, Liam…) avec surlignage mot à mot exact à la milliseconde et quota gratuit de 500 000 caractères/mois (F0).
>   - IA Locale intégrée dans Chrome (Piper WebAssembly) : aucune installation externe, 100 % hors-ligne après un premier téléchargement.
>   - Voix système de l'appareil en secours automatique, sans compte requis.
>
> • Contrôle rapide de la vitesse par langue :
>   - Curseur fluide (0,60x à 1,80x) et préréglages en un clic, avec vitesses mémorisées séparément pour le français (1,00x) et l'anglais langue seconde (0,85x).
>
> • Aide à l'écriture phonétique 100 % hors-ligne :
>   - Reconnaît l'orthographe phonétique en moins de 5 ms (ex. farmasi → pharmacie, wazo → oiseau, bikoz → because, frend → friend).
>   - Indices visuels pour les homophones (ex. ver 🪱 / verre 🥛 / vert 🟩 / vers ➡️), écoute au survol (🔊), écho de phrase après un point et interrupteur rapide dans le menu de l'extension.
>
> • Google Docs & Lecteur PDF apaisant intégré :
>   - Barre flottante déplaçable (même lorsqu'elle est réduite en icône discrète à opacité réglable), bandeau karaoké flottant et lecteur PDF.js intégré (thèmes Crème / Clair / Sombre, réparation automatique des césures et pauses après les titres).
>   - Mode sombre automatique aligné sur le thème système / Chrome.
>
> • Prêt pour les écoles et respectueux de la vie privée (Loi 25) :
>   - Zéro compte élève, zéro publicité, zéro télémétrie.
>   - Déploiement scolaire via Google Admin Console / MDM (clés Azure scolaires verrouillées et mode examen 100 % hors-ligne).
>
> 🔊 Écouter les démos vidéo : https://alainmic.github.io/fluovox/demos.html
> 🏫 Guides écoles & déploiement TI : https://alainmic.github.io/fluovox/

### English Version (`en`)

> Fluovox is a 100% free, open-source (GNU GPL v3.0), privacy-first bilingual Chrome extension (Canadian French fr-CA & English) providing fluent AI read-aloud and 100% offline phonetic writing support.
>
> Built for students, families, educators, and learning specialists on Mac, Windows, Chromebook, and GoogleBook — across web pages, Google Docs, and PDFs.
>
> ✨ KEY FEATURES
>
> • Fluent AI Voices (Canadian French & English):
>   - Azure Neural TTS (Sylvie, Thierry, Antoine, Clara, Liam, Jenny, Ava…) with exact millisecond word-by-word highlighting and 500,000 free characters/month (Free F0 tier).
>   - Built-in In-Browser Local AI (Piper WebAssembly): zero external software to install, 100% offline after a one-time download.
>   - Automatic fallback to built-in device system voices — works immediately with no account.
>
> • Per-Language Reading Speed Memory:
>   - Smooth speed slider (0.60x–1.80x) and one-click presets with separate saved speeds for French (1.00x) and English / ESL (0.85x).
>
> • 100% Offline Phonetic Writing Helper:
>   - Instant (<5 ms) phonetic spelling suggestions (e.g., bikoz → because, frend → friend, farmasi → pharmacie, wazo → oiseau).
>   - Visual emoji homophone clues (their / there / they're, ver / verre / vert / vers), hover-to-hear (🔊), optional sentence echo-back on punctuation, and a one-click ON/OFF switch right in the extension menu.
>
> • Google Docs & Built-in Calm PDF Reader:
>   - Movable floating toolbar (draggable even when collapsed into a subtle adjustable-opacity icon), live karaoke strip, and vendored PDF.js reader with Calm Cream / Light / Dark themes, hyphenation repair, and natural heading pauses.
>   - Automatic Dark Mode matching your system / Chrome theme.
>
> • School-Ready & Privacy-First:
>   - Zero student accounts, zero ads, zero telemetry or tracking.
>   - Chrome Enterprise / Google Admin Console MDM support (locked school Azure keys and 100% offline Exam Mode).
>
> 🔊 Watch audio demos: https://alainmic.github.io/fluovox/demos.html
> 🏫 School & IT deployment guides: https://alainmic.github.io/fluovox/

---

## 4. Copy-Paste Answers for Privacy Practices Tab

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

## 5. Store Listing Visual Assets Checklist (Ready to Upload)

All assets below are updated with the **Flowing `F` (Option A)** icon and saved as 24-bit RGB PNGs (no alpha channel on screenshots/promo tiles):

- **Store icon (`128×128` PNG):** `extension/icons/icon128.png`
- **French screenshots (`1280×800` PNG):**
  1. `docs/screenshots/fr/01-lecture-web-fr.png`
  2. `docs/screenshots/fr/02-ecriture-phonetique-fr.png`
  3. `docs/screenshots/fr/03-lecteur-pdf-fr.png`
  4. `docs/screenshots/fr/04-parametres-fr.png`
- **English screenshots (`1280×800` PNG):**
  1. `docs/screenshots/en/01-web-reading-en.png`
  2. `docs/screenshots/en/02-phonetic-writing-en.png`
  3. `docs/screenshots/en/03-pdf-reader-en.png`
  4. `docs/screenshots/en/04-settings-en.png`
- **Small promo tile (`440×280` PNG):**
  - French: `docs/screenshots/store/promo-tile-440x280-fr.png`
  - English: `docs/screenshots/store/promo-tile-440x280-en.png`
- **Category:** *Accessibility* (or *Education*)
- **Visibility:**
  - **Private** (specific Google accounts or a Google Workspace school domain) — fastest way to share exclusively with a specific family, classroom, or school
  - **Unlisted** (anyone with the direct link can install, hidden from public search)
  - **Public** (discoverable by everyone on the Chrome Web Store)
