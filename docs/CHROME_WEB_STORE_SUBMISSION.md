# Chrome Web Store Submission Kit — Fluovox

Use this checklist and copy-paste responses when uploading `dist/fluovox-cws-v1.1.0.zip` in the **Chrome Web Store Developer Dashboard**.

---

## 1. Build a Clean Release Package (Never Includes Personal Keys)

```bash
bash ./scripts/pack-cws.sh
```

This creates `dist/fluovox-cws-v1.1.0.zip` (excluding `shared/local-defaults.json`) and automatically validates:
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

> Fluovox est une extension Chrome 100 % gratuite, libre (GNU GPL v3.0) et respectueuse de la vie privée qui offre une lecture vocale IA naturelle (français québécois fr-CA et anglais) ainsi qu'une aide à l'écriture phonétique hors-ligne.
>
> Conçue pour les élèves, les familles, les enseignants et les orthopédagogues dans Chrome — sur les pages web, Google Docs et les cahiers PDF.
>
> FONCTIONNALITÉS PRINCIPALES
>
> • Voix neuronales naturelles (français québécois et anglais) :
>   - Synthèse vocale Azure Neural TTS (avec sa propre clé gratuite F0 de 500 000 caractères/mois) et surlignage mot à mot synchronisé à la milliseconde.
>   - IA locale intégrée dans Chrome (Piper WebAssembly) fonctionnant entièrement hors-ligne après un premier téléchargement, avec secours automatique sur les voix système.
>
> • Vitesse réglable et mémorisée par langue :
>   - Curseur fluide (0,60x à 1,80x) et préréglages rapides, avec vitesses enregistrées séparément pour le français et l'anglais langue seconde.
>
> • Aide à l'écriture phonétique hors-ligne :
>   - Suggère instantanément la bonne orthographe à partir d'une écriture phonétique (ex. « farmasi » → « pharmacie »), avec indices visuels pour distinguer les homophones, écoute au survol, écho de phrase après un point et interrupteur rapide dans le menu.
>
> • Lecteur PDF illustré et cahiers interactifs (100 % local) :
>   - Affiche les pages PDF originales avec leurs illustrations, cartes, encadrés, tableaux et pages pivotées.
>   - Sélection fluide par colonne, clic-pour-lire, surlignage mot à mot directement sur la page, table des matières automatique, recherche plein texte et bibliothèque hors-ligne « Mes cahiers récents ».
>   - Mode « Répondre » : tape tes réponses directement sur le cahier avec le prédicteur phonétique, ajoute des coches ou du surlignage et exporte les pages choisies en PDF prêt à remettre, sans aucun téléversement.
>   - Ouverture en un clic depuis un PDF ouvert dans Chrome et mode Texte calme (Crème / Clair / Sombre).
>
> • Prêt pour les écoles et respectueux de la vie privée (Loi 25) :
>   - Zéro compte élève, zéro publicité, zéro télémétrie.
>   - Prise en charge de Google Admin Console et des stratégies MDM (clés Azure scolaires verrouillées et mode examen hors-ligne).
>
> Démonstrations vidéo avec audio : https://alainmic.github.io/fluovox/demos.html
> Guides écoles et déploiement TI : https://alainmic.github.io/fluovox/

### English Version (`en`)

> Fluovox is a 100% free, open-source (GNU GPL v3.0), privacy-first bilingual Chrome extension (Canadian French and English) providing natural AI read-aloud and offline phonetic writing support.
>
> Built for students, families, educators, and learning specialists in Chrome — across web pages, Google Docs, and PDF workbooks.
>
> KEY FEATURES
>
> • Natural AI Voices (Canadian French and English):
>   - Supports Azure Neural TTS (using your own free F0 tier key with 500,000 characters/month) with exact millisecond word-by-word highlighting.
>   - Built-in local AI inside Chrome (Piper WebAssembly) that works completely offline after a one-time voice download, plus automatic fallback to device system voices.
>
> • Per-Language Reading Speed Memory:
>   - Smooth speed slider (0.60x to 1.80x) and quick presets with separate saved speeds for French and English / ESL.
>
> • Offline Phonetic Writing Helper:
>   - Instant phonetic spelling suggestions (e.g., "bikoz" → "because"), visual meaning clues for common homophones, hover-to-hear pronunciation, optional sentence echo-back on punctuation, and a quick toggle in the extension menu.
>
> • Visual PDF Workbook Viewer and Interactive Answering (100% Local):
>   - Renders original illustrated PDF workbooks with column-aware text selection, click-to-read, synchronized word-by-word page highlighting, automatic Table of Contents navigation, full-text search, and an offline "Recent Workbooks" library.
>   - "Answer" mode lets students type directly on workbook lines with phonetic word prediction, place checkmarks, highlight passages, and export selected pages as a clean PDF ready to submit — entirely offline with zero uploads.
>   - One-click open from an active Chrome PDF tab plus a Calm Text view (Cream / Light / Dark).
>
> • School-Ready and Privacy-First:
>   - Zero student accounts, zero ads, and zero telemetry or tracking.
>   - Chrome Enterprise and Google Admin Console policy support for locked school Azure credentials and offline Exam Mode.
>
> Watch audio demos: https://alainmic.github.io/fluovox/demos.html
> School and IT deployment guides: https://alainmic.github.io/fluovox/

---

## 4. Copy-Paste Answers for Privacy Practices Tab

### Single Purpose Statement
> Fluovox is a bilingual (French / English) assistive reading and phonetic writing extension that reads selected text aloud with synchronized word highlighting and offers offline phonetic word prediction for students.

### Permission Justifications (Privacy Practices Tab)

| Permission | Copy-Paste Justification |
| :--- | :--- |
| **`storage` & `unlimitedStorage`** | Stores user preferences locally (preferred voices, reading speed per language, reader theme, and optional user-provided Azure Speech key), caches optional offline neural voice models (Piper ONNX, ~18–60 MB each), and stores recently opened PDF workbooks locally in IndexedDB ("Recent Workbooks") so students can resume school PDFs offline in 1 click without cloud upload. |
| **`activeTab`** | Allows toolbar popup actions (reading selected text or opening the current PDF URL in Fluovox's built-in PDF.js reader) when the user clicks the extension icon. |
| **`tabs`** | Allows the toolbar popup to detect when the active tab is a PDF inside Chrome's built-in PDF viewer (including `chrome-native://pdf` on Android/GoogleBook Chrome) so the user can open that PDF directly in Fluovox in 1 click, and syncs settings changes across open tabs. No browsing history is ever collected or transmitted. |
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

---

## 6. Automated Releases via GitHub Actions (Chrome Web Store API v2)

Fluovox includes a zero-dependency Chrome Web Store API v2 script (`scripts/cws-publish.mjs`) and GitHub Actions workflow (`.github/workflows/release.yml`).

Once the 5 GitHub secrets below are configured, releasing a new version (`v1.0.2`, `v1.1.0`, etc.) is fully automatic:
1. Update `"version"` in `extension/manifest.json` (e.g., `"1.0.2"`), commit, and push.
2. Push the matching git tag: `git tag v1.0.2 && git push origin v1.0.2`.
3. GitHub Actions automatically runs all checks + Chromium E2E tests, builds the verified `.zip`, creates the GitHub Release, uploads the `.zip` to Chrome Web Store API v2, and submits it for review.

You can also run **Actions → Fluovox Release & Chrome Web Store Publish → Run workflow** anytime to check live review status (`status-only`), upload a draft without submitting (`upload-only`), or trigger a staged release.

### One-Time 5-Minute OAuth Setup

1. **Find your Publisher ID and Item ID** in the [Chrome Web Store Developer Dashboard](https://chrome.google.com/webstore/devconsole):
   - **`CWS_PUBLISHER_ID`**: Open **Account** (left sidebar) → copy your **Publisher ID** (UUID).
   - **`CWS_ITEM_ID`**: Open **Items → Fluovox** → copy the 32-character extension ID from the URL or top of the page.
2. **Create OAuth credentials in Google Cloud Console** ([console.cloud.google.com](https://console.cloud.google.com)):
   - Create or select a project (e.g., `fluovox-cws`).
   - Go to **APIs & Services → Library** → search **Chrome Web Store API** → click **Enable**.
   - Go to **Google Auth Platform → Branding / Audience** → set App Name (`Fluovox CWS Uploader`), set User Type to **External**, and add your Chrome Web Store publisher Google email under **Test users** *(keep status in Testing or Publish to Production so refresh tokens don't expire after 7 days — **tip:** publishing the OAuth app in Production avoids the 7-day test-token expiry!)*.
   - Go to **Clients → Create Client** → **Web application**:
     - Under **Authorized redirect URIs**, add: `https://developers.google.com/oauthplayground`
     - Copy your **`CWS_CLIENT_ID`** and **`CWS_CLIENT_SECRET`**.
3. **Generate your Refresh Token (`CWS_REFRESH_TOKEN`):**
   - Open [Google OAuth 2.0 Playground](https://developers.google.com/oauthplayground).
   - Click the gear icon (**⚙**, top right) → check **Use your own OAuth credentials** → paste your `CWS_CLIENT_ID` and `CWS_CLIENT_SECRET`.
   - In Step 1 (left panel), enter scope: `https://www.googleapis.com/auth/chromewebstore` → click **Authorize APIs** and sign in with your Fluovox publisher Google account.
   - In Step 2, click **Exchange authorization code for tokens** → copy the **Refresh token** (`CWS_REFRESH_TOKEN`).
4. **Add the 5 secrets to your GitHub repository** (**Settings → Secrets and variables → Actions → New repository secret** — or via `gh secret set`):
   - `CWS_PUBLISHER_ID`
   - `CWS_ITEM_ID`
   - `CWS_CLIENT_ID`
   - `CWS_CLIENT_SECRET`
   - `CWS_REFRESH_TOKEN`
