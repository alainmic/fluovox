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
> • Lecteur PDF illustré & cahiers scolaires interactifs (100 % local) :
>   - Affiche les pages PDF originales avec toutes leurs illustrations, cartes, encadrés et tableaux (y compris les cahiers de 250+ pages et les pages pivotées).
>   - Sélection fluide par colonne/encadré, clic-pour-lire, surlignage mot à mot directement sur la page, détection automatique de la table des matières, recherche plein texte et bibliothèque hors-ligne « Mes cahiers récents » avec reprise automatique à la dernière page.
>   - Mode « ✏️ Répondre » : tape tes réponses directement sur le cahier avec l'aide à l'écriture phonétique hors-ligne, coche (✓ / ✗ / ○), surligne et exporte uniquement les pages de la semaine en PDF prêt à remettre — 100 % hors-ligne, sans téléversement.
>   - Ouverture en 1 clic depuis un PDF déjà ouvert dans Chrome + mode Texte calme (Crème / Clair / Sombre).
>
> • Google Docs & confort de lecture :
>   - Barre flottante déplaçable (même lorsqu'elle est réduite en icône discrète à opacité réglable), bandeau karaoké flottant et mode sombre automatique aligné sur le thème système / Chrome.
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
> • Visual PDF Workbook Viewer & Interactive Answering (100% Local):
>   - Renders original illustrated PDF workbooks (250+ pages, diagrams, maps, rotated spreads) with crisp column-aware selection, click-to-read, synchronized word-by-word page highlighting, automatic Table of Contents chapter browsing, full-text search, and an offline "Recent Workbooks" library that resumes your last page.
>   - "✏️ Answer" mode: type directly on workbook lines with the offline phonetic writing helper, stamp checkmarks (✓ / ✗ / ○), highlight passages, and export only this week's assigned pages (or a custom range) as a clean PDF ready to turn in — 100% offline, zero uploads.
>   - One-click open from an active Chrome PDF tab + instant Calm Text view (Cream / Light / Dark).
>
> • Google Docs & Reading Comfort:
>   - Movable floating toolbar (draggable even when collapsed into a subtle adjustable-opacity icon), live karaoke strip, and automatic Dark Mode matching your system / Chrome theme.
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
