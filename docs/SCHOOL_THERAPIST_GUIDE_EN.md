# Fluovox — Guide for Schools, Speech-Language Pathologists & Learning Specialists

## 1. Overview

**Fluovox** is a **100% free, open-source (GNU GPL v3.0)**, bilingual (**Quebec French / English**) assistive technology Chrome extension designed to support students with speech disabilities, reading difficulties (dyslexia), writing/spelling challenges (dysorthography), and reading comprehension barriers.

Built as a modern, calm, zero-install assistive solution, Fluovox takes full advantage of **modern AI speech advancements** (natural neural prosody, authentic Quebec French and English fluency, and millisecond-accurate word highlighting) **while strictly protecting student privacy** (zero student accounts, zero tracking or telemetry, no document storage, and a built-in **100% offline mode**).

**Zero licensing fees, zero per-seat subscriptions, and zero vendor lock-in:** the extension, built-in PDF reader, offline phonetic word predictor, in-browser Local AI voices (Piper), and OS system voices are **completely free** for families, therapists, and entire school districts. Install directly from the **[Chrome Web Store](https://chromewebstore.google.com/detail/ckdnehlghpfiiebppplbifodfcbihbaa)**, or audit the full open-source code at [github.com/alainmic/fluovox](https://github.com/alainmic/fluovox).

It runs directly inside **Google Chrome** across **Mac, Windows, Chromebook, and GoogleBook**—with no desktop companion apps required—supporting **web pages, Google Docs, Google Classroom, and PDFs**.

### Pedagogical Guardrails — What Fluovox Does and Does NOT Do

| What Fluovox DOES (Compensatory Assistive Support) | What Fluovox DOES NOT Do |
| :--- | :--- |
| Reads selected text aloud using natural, fluent Quebec French (`fr-CA`) and English (`en-CA` / `en-US`) neural voices | Never generates essays, summaries, or answers to assignments |
| Highlights the active sentence and spoken word in real time (dual auditory + visual channel) | Never rewrites or alters a student's own ideas |
| Gives instant speed control, per-language speed memory, and 1-click sentence replay | Contains no generative chatbot or conversational AI |
| Provides a **100% offline phonetic word predictor** with hear-before-picking audio (`🔊`) and visual homophone clues | Never requires a student account or stores student work in the cloud |

> **IEP / Intervention Plan (*Plan d'intervention*) Alignment:** Fluovox serves strictly as a text-to-speech reader and phonetic spelling aid—fitting the standard accommodation category used for schoolwork and exams. A **100% offline mode** is built in for restricted exam environments.

---

## 2. Clinical & Educational Benefits

### A. Reading Fluency & Comprehension

![Animated demo: web reading with live word-by-word highlighting and speed control](gifs/en/01-web-reading-en.gif)

> 🔊 **[Watch & listen to this demo with Azure Neural audio (`en-CA-ClaraNeural`) →](https://alainmic.github.io/fluovox/demos.html#en-web)**

- **Natural Neural Prosody (`fr-CA` & `en-CA`/`en-US`):** Legacy robotic TTS voices increase listening effort and fatigue. Fluovox's neural voices (*Sylvie*, *Thierry*, *Antoine*, *Jean* in Canadian French; *Clara*, *Liam*, *Jenny*, *Ava* in English) deliver natural phrasing, punctuation pauses, and clean pauses after headings—freeing working memory for comprehension.
- **Exact Dual Highlighting (Sentence + Millisecond Word Sync):** Synchronized visual tracking reinforces grapheme-phoneme correspondence and sustains visual focus.
- **Per-Language Speed Memory (Built for Bilingual / ESL Students):** Students adjust speed effortlessly (`0.60x`–`1.80x` or 1-tap presets `0.75x`, `0.90x`, `1.00x`, `1.20x`). Fluovox remembers separate defaults for **French** (e.g., `1.00x`) and **English as a Second Language** (e.g., `0.85x`) while keeping the UI in the student's primary language.
- **Zero-Friction Sentence Replay (`⏮` / `⏭`):** Lets students re-hear a tricky sentence immediately without re-selecting text.
- **Distraction-Free PDF Reader:** Built-in PDF.js reader repairs broken PDF hyphens and awkward line wraps, offers gentle visual themes (*Cream / Light / Dark*), scalable typography (`A+`), extra spacing, and click-any-sentence reading.

### B. Writing & Phonetic Spelling Support

![Animated demo: offline phonetic predictor and visual homophone clues beside Google Docs](gifs/en/02-phonetic-writing-en.gif)

> 🔊 **[Watch & listen to this demo (hear-before-picking 🔊 + sentence echo-back) →](https://alainmic.github.io/fluovox/demos.html#en-write)**

- **100% Offline Phonetic Predictor (FR + EN):** Matches phonetic spellings to true orthography in under 5 milliseconds:
  - *French:* `farmasi` → **pharmacie**, `wazo` / `oizo` → **oiseau**, `bato` → **bateau**, `kestion` → **question**, `boku` → **beaucoup**, `ojordui` → **aujourd'hui**.
  - *English (ESL-tuned):* `bikoz` → **because**, `frend` → **friend**, `nolij` → **knowledge**, `woter` → **water**, `thot` → **thought**.
- **Visual Homophone Clues:** Displays an icon and 3-word meaning cue beside sound-alike words (e.g., *their* 👥 leur / *there* 📍 là-bas / *they're* 💬 they are; *verre* 🥛 un verre d'eau / *vert* 🟩 la couleur verte / *ver* 🪱 un ver de terre).
- **Hear-Before-Picking (`🔊` & Hover-to-Hear):** Hovering or clicking `🔊` pronounces each candidate word aloud so the student confirms the right word by ear before inserting it.
- **Optional Sentence Echo-Back (`. ! ?`):** Automatically reads back each completed sentence so missing words and grammar slips become immediately audible.
- **Google Docs Workflow:** The docked Chrome Side Panel (**✍️ Writing** tab) sits right beside Google Docs for distraction-free phonetic drafting or quick word lookup with 1-click copy.

---

## 3. Recommended Configuration Profiles

![Animated demo: built-in calm PDF reader with word-by-word highlighting and theme switching](gifs/en/03-pdf-reader-en.gif)

> 🔊 **[Watch & listen to this PDF reader demo with Azure Neural audio →](https://alainmic.github.io/fluovox/demos.html#en-pdf)**

*(For IT admins deploying hidden school Azure keys or offline exam mode via Google Admin Console / MDM, see [ADMIN_DEPLOYMENT_GUIDE.md](ADMIN_DEPLOYMENT_GUIDE.md).)*

| Student Profile | Recommended Voice Engine | Key Settings |
| :--- | :--- | :--- |
| **Reading Comprehension & Speech Support** | Azure Neural TTS (`Sylvie` FR-CA + `Clara` EN-CA) | FR speed `0.95x–1.00x`, inline word highlight ON, PDF *Cream* theme |
| **Writing / Dysorthography Support** | Azure Neural TTS | Enable **Phonetic Predictor**, **Hover-to-Hear (`🔊`)**, and **Sentence Echo-Back (`. ! ?`)** |
| **Bilingual / ESL Reading** | Azure Neural TTS (`Auto` language) | UI in primary language (FR or EN), second-language speed `0.80x–0.85x` |
| **Offline / Exam Accommodation Mode** | **Local AI (Chrome Piper)** or **System Voices** (*Amélie Premium* on Mac) | Pre-cache local voices once; toggle Writing Assist on/off per exam rules |

---

## 4. Privacy, Security, Open-Source Transparency & School IT Compliance

- **100% Free & Open Source (GNU GPL v3.0):** Fluovox's entire source code is publicly available on [GitHub](https://github.com/alainmic/fluovox). School IT teams and privacy officers can audit every line of code directly—with no black-box binaries and zero annual per-student licensing fees.
- **Zero Student Accounts, Ads, or Telemetry:** Fluovox collects no personal information, tracks no browsing activity, and stores no student documents on remote servers.
- **100% Local Phonetic Dictionary:** The ~18,500-word FR/EN school lexicon and phonetic matcher run exclusively inside the browser with zero network requests.
- **Network Behavior by Engine:**
  - **Offline Mode (In-Browser Piper WASM / OS System Voices):** **Zero bytes sent over the internet** once voice files are cached locally.
  - **Azure Neural TTS Mode (Default):** Only the active sentence is sent over encrypted TLS to **Microsoft Azure Canada Central (Toronto)** for immediate audio synthesis. No student text is stored by Fluovox.
- **Cross-Platform & Zero Admin Install:** Runs identically in Chrome on **macOS, Windows, Chromebook, and GoogleBook** (loadable via Chrome Extension policies or developer mode).

> **Note on Chrome Web Store Installs (Enhanced Safe Browsing):** On personal Chrome profiles with *Enhanced Safe Browsing* enabled, Chrome may show a standard prompt stating *"This extension is not trusted by Enhanced Safe Browsing."* Google automatically displays this notice for all newly created Chrome Web Store publisher accounts during their first few months—it does not indicate malware or a security issue. Simply click **Continue to install** to proceed. Devices managed by a school via **Google Admin Console** do not see this prompt.

---

## 5. School Administration & Centralized Deployment (Google Admin Console & MDM)

![Fluovox Settings and school-managed configuration](screenshots/en/04-settings-en.png)

Fluovox ships a native Chrome Enterprise policy schema (`chrome.storage.managed`) recognized automatically by **Google Admin Console** (Chromebooks, GoogleBooks, and managed Chrome), **macOS MDM** (Jamf, Kandji, Intune), and **Windows Group Policy / Intune**. School administrators and IT teams can configure Fluovox per Organizational Unit (OU)—such as *Students* or *Exam Accommodations*—with zero manual setup on student devices.

### Admin Portal Capabilities

| Admin Capability | Policy Controls | Benefit for Schools |
| :--- | :--- | :--- |
| **Silent Force-Install & Toolbar Pinning** | Force-install + pin to Chrome toolbar via Chrome Web Store in Google Admin Console | Fluovox appears pinned and ready automatically on every managed Chromebook, GoogleBook, Mac, or Windows PC in the target OU |
| **Hidden & Locked School Azure Credentials** | `azureKey`, `azureKeyBackup`, `azureRegion` (`canadacentral`), `lockAzureConfig: true` | Deploy the school's Azure Speech account silently; the key is masked (`••••••`) and locked in Settings (displaying a *“🏫 Managed by Your School / Organization”* banner) so students cannot view or alter school credentials, with backup-key failover for zero-downtime key rotation |
| **100% Offline Exam Mode** | `engine: "local"`, `allowedEngines: ["local", "webspeech"]`, `lockEngine: true` | Locks devices to offline speech engines during ministry or standardized exams so zero network requests leave the device while read-aloud remains available |
| **Spelling Assessment Controls** | `forceDisableWritingAssist: true` | Disables the inline phonetic word predictor and the Side Panel **✍️ Writing** pad during spelling tests while keeping text-to-speech active for reading comprehension |
| **School-Wide Pedagogical Defaults** | `defaultUiLanguage`, `defaultAzureVoiceFr`, `defaultAzureVoiceEn`, `defaultSpeedFr`, `defaultSpeedEn` | Pre-sets interface language, Canadian French/English neural voices, and starting speeds (e.g., `1.00x` FR and `0.85x` ESL) while still letting students adjust their personal reading pace |
| **Zero-MDM Profile Sharing** | *Settings → 5. Profile Sharing* (**Export / Import JSON**) | Lets SLPs, learning specialists, and smaller schools without central MDM export a tuned student profile (voices, speeds, highlight preferences—personal API keys automatically stripped for safety) and import it on another device in seconds |

> **School Azure Speech Budget Reference:** Small pilots (1–5 students) run free on Azure Speech **Free `F0`** (500,000 neural characters/month, hard-capped at $0). For school-wide deployments on **Standard `S0`** in **Canada Central**, typical daily use averages roughly **US$0.20–$0.60 per student per month** thanks to local in-memory caching of re-read sentences.

➡️ **Full Technical Setup Guide (copy-paste JSON templates for Google Admin Console, macOS `.plist`, and Windows Registry/GPO):** [ADMIN_DEPLOYMENT_GUIDE.md](ADMIN_DEPLOYMENT_GUIDE.md).

---

## 6. Printable Student Quick-Start Sheet

### 📖 Listening to Text
1. **Web pages:** Highlight text and click **▶ Listen** (or press **`⌥ Option + Space`** on Mac / **`Alt + R`** or **`Ctrl + Shift + Y`** on Windows, Chromebook & GoogleBook).
2. **Google Docs:** Highlight your text and click **▶ Listen** on the floating bar at the bottom right.
3. **PDFs:** Click the **Fluovox** icon → **📄 Open PDF in Fluovox**, then click any sentence to start reading right there.
4. **Too fast or too slow?** Move the 🐢 / 🐇 slider or click the speed number (`0.75x`, `0.90x`, `1.00x`, `1.20x`).
5. **Missed a sentence?** Click **⏮** to hear it again immediately.

### ✍️ Writing with Phonetic Help
1. Open **Fluovox → Side Panel → ✍️ Writing** (or type directly into Google Classroom / web forms).
2. Type the word **how it sounds** (e.g., `bikoz`, `frend`, `farmasi`, `wazo`).
3. Hover over a suggestion or click **🔊** to hear it, check the small icon/clue to pick the right homophone, then click it (or press **`Alt + 1`–`6`**) to insert it.
4. Click **▶ Read All** to listen back to your paragraph before turning it in!
