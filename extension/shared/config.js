/**
 * Fluovox — Shared configuration, voice catalogs, and bilingual UI strings (FR default / EN).
 */

export const AZURE_VOICES = {
  fr: [
    {
      id: 'fr-CA-SylvieNeural',
      label: 'Sylvie (Québec — Claire & naturelle)',
      locale: 'fr-CA',
      gender: 'F',
      recommended: true
    },
    {
      id: 'fr-CA-ThierryNeural',
      label: 'Thierry (Québec — Chaleureux)',
      locale: 'fr-CA',
      gender: 'M'
    },
    {
      id: 'fr-CA-AntoineNeural',
      label: 'Antoine (Québec — Narration)',
      locale: 'fr-CA',
      gender: 'M'
    },
    {
      id: 'fr-CA-JeanNeural',
      label: 'Jean (Québec — Classique)',
      locale: 'fr-CA',
      gender: 'M'
    },
    {
      id: 'fr-FR-DeniseNeural',
      label: 'Denise (France — Standard)',
      locale: 'fr-FR',
      gender: 'F'
    },
    {
      id: 'fr-FR-HenriNeural',
      label: 'Henri (France — Standard)',
      locale: 'fr-FR',
      gender: 'M'
    }
  ],
  en: [
    {
      id: 'en-CA-ClaraNeural',
      label: 'Clara (Canada — Clear & natural)',
      locale: 'en-CA',
      gender: 'F',
      recommended: true
    },
    {
      id: 'en-CA-LiamNeural',
      label: 'Liam (Canada — Natural)',
      locale: 'en-CA',
      gender: 'M'
    },
    {
      id: 'en-US-JennyNeural',
      label: 'Jenny (US — Friendly & clear ESL)',
      locale: 'en-US',
      gender: 'F'
    },
    {
      id: 'en-US-AvaMultilingualNeural',
      label: 'Ava (US — Ultra-fluent Multilingual)',
      locale: 'en-US',
      gender: 'F'
    },
    {
      id: 'en-US-AndrewMultilingualNeural',
      label: 'Andrew (US — Warm Multilingual)',
      locale: 'en-US',
      gender: 'M'
    },
    {
      id: 'en-GB-SoniaNeural',
      label: 'Sonia (UK — Clear British)',
      locale: 'en-GB',
      gender: 'F'
    }
  ]
};

export const LOCAL_AI_VOICES = {
  fr: [
    {
      id: 'fr_FR-siwis-medium',
      label: 'Siwis (Français — Claire & naturelle, ~60 Mo)',
      path: 'fr/fr_FR/siwis/medium/fr_FR-siwis-medium.onnx'
    },
    {
      id: 'fr_FR-siwis-low',
      label: 'Siwis Rapide (Français — Ultra-légère, ~18 Mo)',
      path: 'fr/fr_FR/siwis/low/fr_FR-siwis-low.onnx'
    },
    {
      id: 'fr_FR-upmc-medium',
      label: 'UPMC (Français — Voix naturelle, ~60 Mo)',
      path: 'fr/fr_FR/upmc/medium/fr_FR-upmc-medium.onnx'
    },
    {
      id: 'fr_FR-tom-medium',
      label: 'Tom (Français — Voix masculine, ~60 Mo)',
      path: 'fr/fr_FR/tom/medium/fr_FR-tom-medium.onnx'
    }
  ],
  en: [
    {
      id: 'en_US-lessac-medium',
      label: 'Lessac (English US — Clear & natural, ~60 Mo)',
      path: 'en/en_US/lessac/medium/en_US-lessac-medium.onnx'
    },
    {
      id: 'en_US-hfc_female-medium',
      label: 'HFC Female (English US — Friendly ESL, ~60 Mo)',
      path: 'en/en_US/hfc_female/medium/en_US-hfc_female-medium.onnx'
    },
    {
      id: 'en_US-ryan-medium',
      label: 'Ryan (English US — Clear male, ~60 Mo)',
      path: 'en/en_US/ryan/medium/en_US-ryan-medium.onnx'
    },
    {
      id: 'en_GB-alba-medium',
      label: 'Alba (English UK — Clear British, ~60 Mo)',
      path: 'en/en_GB/alba/medium/en_GB-alba-medium.onnx'
    }
  ]
};

export const AZURE_REGIONS = [
  { id: 'canadacentral', label: 'Canada Central (Toronto — Recommandé Québec)' },
  { id: 'canadaeast', label: 'Canada East (Québec)' },
  { id: 'eastus', label: 'East US' },
  { id: 'eastus2', label: 'East US 2' },
  { id: 'westus2', label: 'West US 2' },
  { id: 'francecentral', label: 'France Central' }
];

export const DEFAULT_SETTINGS = {
  uiLanguage: 'fr',
  engine: 'azure', // 'azure' | 'local' | 'webspeech'
  fallbackToWebSpeech: true,

  // Azure Neural TTS settings (Canada Central — Quebec fr-CA & en-CA)
  // Personal keys can be entered in Options or placed in gitignored shared/local-defaults.json
  azureKey: '',
  azureKeyBackup: '',
  azureRegion: 'canadacentral',
  azureVoiceFr: 'fr-CA-SylvieNeural',
  azureVoiceEn: 'en-CA-ClaraNeural',

  // Built-in In-Browser Local AI (Piper ONNX / WASM — zero install, works on Mac/Windows/GoogleBook)
  localVoiceFr: 'fr_FR-siwis-medium',
  localVoiceEn: 'en_US-lessac-medium',

  // Reading preferences
  languageMode: 'auto', // 'auto' | 'fr' | 'en'
  speedFr: 1.0,
  speedEn: 0.85, // Slightly slower default for English as a second language!
  sentencePauseMs: 220,
  highlightOffsetMs: 60, // Gentle lead time in ms to cancel MP3 priming + IPC latency

  // Writing Assist preferences (Lexibar-inspired phonetic predictor + echo-back)
  enableWritingAssist: true,
  echoSentenceOnPeriod: false, // Read back each completed sentence when typing '.', '!', '?'
  speakCandidateOnHover: true, // Pronounce hovered/focused prediction word automatically

  // UI & Accessibility preferences
  showFloatingBar: true,
  showSelectionBubble: true,
  showKaraokeStrip: true,
  inlineHighlight: true,
  barPosition: { right: 24, bottom: 24 },
  readerTheme: 'cream', // 'light' | 'cream' | 'dark'
  readerFont: 'lexend', // 'lexend' | 'system' | 'mono'
  readerFontSize: 22
};

export const SPEED_PRESETS = [0.75, 0.9, 1.0, 1.2];

export function isMacPlatform() {
  try {
    const plat = String(
      navigator.userAgentData?.platform || navigator.platform || navigator.userAgent || ''
    ).toLowerCase();
    return plat.includes('mac') && !plat.includes('android');
  } catch {
    return false;
  }
}

export function getPlatformShortcuts() {
  const mac = isMacPlatform();
  return {
    isMac: mac,
    copy: mac ? '⌘C' : 'Ctrl+C',
    readQuick: mac ? '⌥ Option + Espace' : 'Alt + Espace',
    readGlobal: mac ? '⌥⇧L' : 'Alt+Shift+L',
    pauseGlobal: mac ? '⌥⇧P' : 'Alt+Shift+P',
    stopGlobal: mac ? '⌥⇧S' : 'Alt+Shift+S'
  };
}

export const I18N = {
  fr: {
    listen: 'Lire',
    pause: 'Pause',
    resume: 'Reprendre',
    stop: 'Arrêter',
    prevSentence: 'Phrase précédente',
    nextSentence: 'Phrase suivante',
    speed: 'Vitesse',
    langAuto: 'Auto',
    langFr: 'FR-QC',
    langEn: 'EN',
    readerMode: 'Mode Lecture',
    settings: 'Paramètres',
    loading: 'Préparation…',
    reading: 'Lecture en cours',
    paused: 'En pause',
    ready: 'Sélectionne du texte puis clique Lire',
    noSelection: 'Sélectionne d’abord du texte à lire (ou fais {COPY} dans Google Docs).',
    gdocsHint: 'Dans Google Docs : sélectionne ton texte puis clique Lire (ou {COPY} puis Lire).',
    clipboardRead: 'Lire presse-papiers',
    openPdfReader: 'Ouvrir ce PDF dans Fluovox',
    openSidePanel: 'Panneau latéral (Karaoké)',
    engineAzure: 'Azure IA (Québec)',
    engineLocal: 'IA Locale',
    engineWebSpeech: 'Voix système',
    fallbackNotice: 'Mode secours (voix système) — vérifie ta clé Azure dans les Paramètres pour les voix IA québécoises.',
    localErrorNotice: 'Erreur IA locale dans Chrome — passage temporaire aux voix système.',
    azureErrorNotice: 'Erreur Azure — vérifie ta clé/région dans les Paramètres.'
  },
  en: {
    listen: 'Listen',
    pause: 'Pause',
    resume: 'Resume',
    stop: 'Stop',
    prevSentence: 'Previous sentence',
    nextSentence: 'Next sentence',
    speed: 'Speed',
    langAuto: 'Auto',
    langFr: 'FR-QC',
    langEn: 'EN',
    readerMode: 'Reader Mode',
    settings: 'Settings',
    loading: 'Preparing…',
    reading: 'Reading',
    paused: 'Paused',
    ready: 'Select text then click Listen',
    noSelection: 'Select some text first (or press {COPY} in Google Docs).',
    gdocsHint: 'In Google Docs: select text then click Listen (or {COPY} then Listen).',
    clipboardRead: 'Read clipboard',
    openPdfReader: 'Open PDF in Fluovox',
    openSidePanel: 'Side Panel (Karaoke)',
    engineAzure: 'Azure AI (Quebec)',
    engineLocal: 'Local AI',
    engineWebSpeech: 'System Voices',
    fallbackNotice: 'Fallback mode (system voice) — check your Azure key in Settings for Quebec AI voices.',
    localErrorNotice: 'In-browser local AI error — temporarily using system voice.',
    azureErrorNotice: 'Azure error — check your key/region in Settings.'
  }
};

export function t(key, uiLang = 'fr') {
  const dict = I18N[uiLang] || I18N.fr;
  const raw = dict[key] || I18N.fr[key] || key;
  return raw.replace(/\{COPY\}/g, getPlatformShortcuts().copy);
}

let localDefaultsPromise = null;

async function fetchLocalDefaults() {
  if (localDefaultsPromise) return localDefaultsPromise;
  localDefaultsPromise = (async () => {
    try {
      const url = typeof chrome !== 'undefined' && chrome.runtime?.getURL
        ? chrome.runtime.getURL('shared/local-defaults.json')
        : new URL('./local-defaults.json', import.meta.url).href;
      const resp = await fetch(url);
      if (!resp.ok) return {};
      const data = await resp.json();
      return data && typeof data === 'object' ? data : {};
    } catch {
      return {};
    }
  })();
  return localDefaultsPromise;
}

export async function loadSettings() {
  const localDefaults = await fetchLocalDefaults();
  const baseDefaults = { ...DEFAULT_SETTINGS, ...localDefaults };
  try {
    const stored = typeof chrome !== 'undefined' && chrome.storage?.local
      ? await chrome.storage.local.get('liseurSettings')
      : null;
    const merged = { ...baseDefaults, ...(stored?.liseurSettings || {}) };
    if (!merged.azureKey?.trim() && baseDefaults.azureKey) {
      merged.azureKey = baseDefaults.azureKey;
    }
    if (!merged.azureKeyBackup?.trim() && baseDefaults.azureKeyBackup) {
      merged.azureKeyBackup = baseDefaults.azureKeyBackup;
    }
    // Migrate legacy server voice IDs ('quebec', 'af_heart') to built-in Piper WASM voice IDs
    const validFr = new Set(LOCAL_AI_VOICES.fr.map((v) => v.id));
    const validEn = new Set(LOCAL_AI_VOICES.en.map((v) => v.id));
    if (!validFr.has(merged.localVoiceFr)) merged.localVoiceFr = DEFAULT_SETTINGS.localVoiceFr;
    if (!validEn.has(merged.localVoiceEn)) merged.localVoiceEn = DEFAULT_SETTINGS.localVoiceEn;
    return merged;
  } catch {
    return baseDefaults;
  }
}

export async function saveSettings(patch) {
  const current = await loadSettings();
  const next = { ...current, ...patch };
  await chrome.storage.local.set({ liseurSettings: next });
  return next;
}
