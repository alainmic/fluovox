# Fluovox — Bilingual AI Reading Assistant (FR-QC / EN)

[![Install on Chrome Web Store](https://img.shields.io/badge/Chrome%20Web%20Store-Install%20Fluovox-1a73e8?style=for-the-badge&logo=googlechrome&logoColor=white)](https://chromewebstore.google.com/detail/ckdnehlghpfiiebppplbifodfcbihbaa)
[![License: GPL v3](https://img.shields.io/badge/License-GPLv3-blue?style=for-the-badge)](LICENSE)

A **100% free, open-source (GNU GPL v3.0)**, privacy-first bilingual AI reading and writing assistant built as a zero-install Chrome Extension (Manifest V3) that works across **Mac, Windows, and GoogleBook / ChromeOS** — on web pages, **Google Docs**, and **PDFs**. Fluovox takes full advantage of modern neural AI speech while protecting student privacy (no licensing fees, no accounts, no telemetry, and a built-in 100% offline mode).

## Key Features

- **Fluent AI Voices (Quebec French `fr-CA` & English `en-CA` / `en-US`):**
  - **Azure Neural TTS (Default):** Authentic Québécois voices (`Sylvie`, `Thierry`, `Antoine`, `Jean`) and crisp English voices (`Clara`, `Liam`, `Jenny`, `Ava`) with **exact millisecond word-by-word highlighting** and **500,000 free neural characters/month** on Azure's `Free F0` tier.
  - **Built-in Local AI (Chrome WASM):** Runs **Piper VITS** neural models (`Siwis`, `UPMC`, `Tom`, `Lessac`, `HFC Female`, `Ryan`) 100% locally inside Chrome via ONNX Runtime WebAssembly — zero Python, zero local server, works offline on any OS after a one-time voice download.
  - **System Voice Fallback:** Automatically falls back to OS voices (e.g., Apple's `Amélie (Premium)` `fr-CA` on macOS) with synchronized word tracking so reading never cuts out if Wi-Fi drops.
- **Instant Speed Control + Per-Language Speed Memory:**
  - Smooth slider (`0.60x`–`1.80x`) and 1-tap presets (`0.75x`, `0.90x`, `1.00x`, `1.20x`).
  - Remembers separate speeds for **French** (default `1.00x`) and **English as a Second Language** (default `0.85x`).
- **French-First Bilingual UI & Auto Language Detection:**
  - Auto-detects French vs. English per selection with a 1-click manual override (`Auto / FR-QC / EN`).
- **Smart Structure & Comprehension Tools:**
  - Non-destructive inline sentence + word highlighting on web pages (`CSS.highlights`).
  - Floating **Karaoke Caption Strip** + dedicated selection bridge for **Google Docs**.
  - **Visual PDF Workbook Viewer & Digital Answering (100% Local):** Vendored PDF.js visual reader built for 250+ page illustrated school workbooks — crisp column/callout-aware text selection, Click-to-Read, live word-by-word highlight overlay directly on the PDF page, automatic printed Table of Contents chapter browsing, offline **Recent Workbooks** library (auto-resumes last page), one-click **Open active Chrome PDF**, Calm Text mode (Crème / Clair / Sombre), AND **✏️ Answer mode** (type answers with offline phonetic assist, stamp ✓/✗/○, highlight, and export specific weekly pages or custom ranges locally via vendored `pdf-lib`).
  - Highlight sync fine-tuner (`-200 ms` to `+350 ms`) for speakers or Bluetooth headphones.
  - OS-aware shortcuts (`⌘C` / `⌥ Option + Space` / `⌥R` on Mac; `Ctrl+C` / `Alt + R` / `Ctrl+Shift+Y` on Windows, Chromebook & GoogleBook).
- **Phonetic Writing Assist (100% Offline):**
  - Fast (< 5 ms) bilingual French & English **phonetic word predictor** (`farmasi` → `pharmacie`, `wazo` → `oiseau`, `bikoz` → `because`, `frend` → `friend`) backed by an 18,500+ word school frequency lexicon.
  - **Visual homophone clues** (emoji + 3-word cue for `verre/vert/ver/vers`, `a/à`, `ces/ses/c'est`, `their/there/they're`, etc.).
  - **Hear-before-picking (`🔊` & hover-to-hear)** + optional **sentence echo-back** when typing `.`, `!`, or `?`.
  - Works inline on web forms/Google Classroom AND in the docked **Side Panel Writing Pad** alongside Google Docs.

## Interactive Demos (English & Français)

> 🎧 **Hear the authentic Quebec French (`fr-CA`) & English (`en-CA`) Azure Neural voices in action:** [Watch all 6 voice-synced video demos with audio →](https://alainmic.github.io/fluovox/demos.html)

| Live Web Reading & Word-by-Word Highlighting (FR) | Offline Phonetic Writing & Homophones beside Google Docs (FR) |
| :---: | :---: |
| <img src="docs/gifs/fr/01-lecture-web-fr.gif" alt="Fluovox Live Web Reading FR" width="420" /><br />[🔊 Écouter la vidéo avec voix IA Québec (FR)](https://alainmic.github.io/fluovox/demos.html#fr-web) · [EN](https://alainmic.github.io/fluovox/demos.html#en-web) | <img src="docs/gifs/fr/02-ecriture-phonetique-fr.gif" alt="Fluovox Phonetic Writing FR" width="420" /><br />[🔊 Écouter la vidéo avec pré-écoute & écho (FR)](https://alainmic.github.io/fluovox/demos.html#fr-write) · [EN](https://alainmic.github.io/fluovox/demos.html#en-write) |
| **Distraction-Free PDF Reader & Calm Themes (EN)** | **Bilingual & School-Managed Settings (EN)** |
| <img src="docs/gifs/en/03-pdf-reader-en.gif" alt="Fluovox PDF Reader EN" width="420" /><br />[🔊 Watch & listen with Azure Neural voice (EN)](https://alainmic.github.io/fluovox/demos.html#en-pdf) · [FR](https://alainmic.github.io/fluovox/demos.html#fr-pdf) | <img src="docs/screenshots/en/04-settings-en.png" alt="Fluovox Settings EN" width="420" /><br />[🎬 All Audio/Video Demos](https://alainmic.github.io/fluovox/demos.html) |

## Documentation for Schools, Therapists & IT Admins

- **Français (Québec — Écoles, orthopédagogues, orthothérapeutes & orthophonistes) :** [docs/GUIDE_ECOLE_ORTHOTHERAPEUTE_FR.md](docs/GUIDE_ECOLE_ORTHOTHERAPEUTE_FR.md)
- **English (Schools, SLPs & Learning Specialists):** [docs/SCHOOL_THERAPIST_GUIDE_EN.md](docs/SCHOOL_THERAPIST_GUIDE_EN.md)
- **Administrateurs TI (Français — Google Admin Console / MDM / Mode Examen) :** [docs/GUIDE_DEPLOIEMENT_ADMIN_FR.md](docs/GUIDE_DEPLOIEMENT_ADMIN_FR.md)
- **IT Admins (English — Chrome Enterprise / Google Admin Console / Exam Mode):** [docs/ADMIN_DEPLOYMENT_GUIDE.md](docs/ADMIN_DEPLOYMENT_GUIDE.md)

---

## Install in Chrome (Mac, Windows, Chromebook, or GoogleBook)

### Option 1 — Chrome Web Store (Recommended)
1. Open **[Fluovox on the Chrome Web Store](https://chromewebstore.google.com/detail/ckdnehlghpfiiebppplbifodfcbihbaa)** and click **Add to Chrome**.
2. *(Recommended for local PDFs)* Open `chrome://extensions` → **Details** on Fluovox → enable **Allow access to file URLs**.
3. Pin **Fluovox** in the Chrome toolbar.

### Option 2 — Load Unpacked from Source (Developers — No Build Step)
1. Clone this repository:
   ```bash
   git clone https://github.com/alainmic/fluovox.git
   ```
2. Open Chrome and go to `chrome://extensions`.
3. Enable **Developer mode** (top right).
4. Click **Load unpacked** and select the `fluovox/extension` folder.
5. *(Recommended for local PDFs)* Click **Details** on Fluovox and enable **Allow access to file URLs**.
6. Pin **Fluovox** in the Chrome toolbar.

---

## Configuring Azure Speech Voices (Free F0 — 500k chars/month)

Either enter your Azure Speech `Key 1` and region (`canadacentral`) in **Fluovox → Paramètres**, or copy `extension/shared/local-defaults.example.json` to `extension/shared/local-defaults.json` (gitignored) before loading the extension:

```json
{
  "azureKey": "YOUR_AZURE_SPEECH_KEY_1",
  "azureKeyBackup": "YOUR_AZURE_SPEECH_KEY_2",
  "azureRegion": "canadacentral"
}
```

## Running Tests

```bash
node tests/unit_tests.mjs
python3 tests/verify_extension.py
```

## License

Fluovox is licensed under the **GNU General Public License v3.0** — see [LICENSE](LICENSE) and [THIRD_PARTY_LICENSES.md](THIRD_PARTY_LICENSES.md) for bundled open-source attributions.
