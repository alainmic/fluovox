import {
  AZURE_VOICES,
  LOCAL_AI_VOICES,
  AZURE_REGIONS,
  loadSettings,
  saveSettings,
  applyDocumentTheme,
  syncSystemDarkPreference,
  clampCollapsedOpacity
} from '../shared/config.js';

const el = {
  saveStatus: document.getElementById('saveStatus'),
  engineCards: document.querySelectorAll('.engine-card'),
  fallbackToWebSpeech: document.getElementById('fallbackToWebSpeech'),

  azureKey: document.getElementById('azureKey'),
  azureRegion: document.getElementById('azureRegion'),
  azureVoiceFr: document.getElementById('azureVoiceFr'),
  azureVoiceEn: document.getElementById('azureVoiceEn'),
  testAzureFrBtn: document.getElementById('testAzureFrBtn'),
  testAzureEnBtn: document.getElementById('testAzureEnBtn'),
  azureTestStatus: document.getElementById('azureTestStatus'),

  localVoiceFr: document.getElementById('localVoiceFr'),
  localVoiceEn: document.getElementById('localVoiceEn'),
  clearLocalBtn: document.getElementById('clearLocalBtn'),
  testLocalFrBtn: document.getElementById('testLocalFrBtn'),
  testLocalEnBtn: document.getElementById('testLocalEnBtn'),
  localTestStatus: document.getElementById('localTestStatus'),

  testMacFrBtn: document.getElementById('testMacFrBtn'),
  testMacEnBtn: document.getElementById('testMacEnBtn'),
  macTestStatus: document.getElementById('macTestStatus'),

  speedFr: document.getElementById('speedFr'),
  speedFrVal: document.getElementById('speedFrVal'),
  speedEn: document.getElementById('speedEn'),
  speedEnVal: document.getElementById('speedEnVal'),
  sentencePauseMs: document.getElementById('sentencePauseMs'),
  sentencePauseVal: document.getElementById('sentencePauseVal'),
  highlightOffsetMs: document.getElementById('highlightOffsetMs'),
  highlightOffsetVal: document.getElementById('highlightOffsetVal'),
  uiLanguage: document.getElementById('uiLanguage'),
  uiTheme: document.getElementById('uiTheme'),

  showFloatingBar: document.getElementById('showFloatingBar'),
  showSelectionBubble: document.getElementById('showSelectionBubble'),
  inlineHighlight: document.getElementById('inlineHighlight'),
  showKaraokeStrip: document.getElementById('showKaraokeStrip'),
  collapsedBarOpacity: document.getElementById('collapsedBarOpacity'),
  collapsedBarOpacityVal: document.getElementById('collapsedBarOpacityVal'),
  collapsedOpacityPreview: document.getElementById('collapsedOpacityPreview'),
  enableWritingAssist: document.getElementById('enableWritingAssist'),
  speakCandidateOnHover: document.getElementById('speakCandidateOnHover'),
  echoSentenceOnPeriod: document.getElementById('echoSentenceOnPeriod'),
  managedBanner: document.getElementById('managedBanner'),
  managedDetails: document.getElementById('managedDetails'),
  exportProfileBtn: document.getElementById('exportProfileBtn'),
  importProfileBtn: document.getElementById('importProfileBtn'),
  importProfileInput: document.getElementById('importProfileInput'),
  profileStatus: document.getElementById('profileStatus')
};

const OPTIONS_I18N = {
  fr: {
    title: 'Paramètres — Fluovox',
    subtitle: 'Voix IA québécoises (fr-CA) et anglaises (EN), vitesse adaptative et moteur IA local',
    autoSaved: '✓ Enregistrement automatique',
    savedNow: '✓ Enregistré',
    managedTitle: '🏫 Géré par votre établissement scolaire',
    collapsedOpacityLabel: 'Opacité du bouton quand la barre est réduite',
    collapsedOpacitySub: 'Reste discret au repos (redevient 100 % opaque au survol ou pendant la lecture)',
    echoLabel: 'Écho de phrase automatique après un point (. ! ?)',
    echoSub: "Relit immédiatement chaque phrase terminée pour repérer les mots manquants à l'oreille",
    profileTitle: '🏫 5. Partage de profil (Écoles & Orthopédagogues)',
    profileSub: 'Exporte ou importe un profil JSON (voix, vitesses, préférences) pour configurer rapidement plusieurs appareils sans console MDM.',
    uiLangLabel: "Langue de l'interface",
    uiThemeLabel: 'Thème / Apparence',
    themeAuto: '🌓 Automatique (système / Chrome)',
    themeLight: '☀️ Clair',
    themeDark: '🌙 Sombre',
    exportBtn: '📤 Exporter le profil (JSON)',
    importBtn: '📥 Importer un profil (JSON)',
    h1: '🎙️ 1. Moteur de voix IA',
    h2a: '☁️ Configuration Azure Neural TTS (Voix Québécoises)',
    h2b: '🧠 IA Locale intégrée dans Chrome (Mac, Windows, GoogleBook)',
    h2c: '🎧 Tester la voix système hors-ligne',
    h3: '🐢 2. Vitesse, synchronisation et préférences bilingues',
    h4: '✨ 3. Barre flottante & Surlignage',
    h5: "✍️ 4. Aide à l'écriture (Prédicteur phonétique & Homophones)"
  },
  en: {
    title: 'Settings — Fluovox',
    subtitle: 'Fluent Canadian French (fr-CA) & English AI voices, per-language speed, and built-in offline AI',
    autoSaved: '✓ Auto-saved',
    savedNow: '✓ Saved',
    managedTitle: '🏫 Managed by Your School / Organization',
    collapsedOpacityLabel: 'Collapsed bar button opacity',
    collapsedOpacitySub: 'Stays subtle at rest (returns to 100% opacity on hover or while reading)',
    echoLabel: 'Automatic sentence echo-back on period (. ! ?)',
    echoSub: 'Immediately reads back each finished sentence so missing words are easy to catch by ear',
    profileTitle: '🏫 5. Profile Sharing (Schools & Therapists)',
    profileSub: 'Export or import a JSON profile (voices, speeds, preferences) to configure multiple student devices in seconds without MDM.',
    uiLangLabel: 'Interface language',
    uiThemeLabel: 'Theme / Appearance',
    themeAuto: '🌓 Automatic (System / Chrome)',
    themeLight: '☀️ Light',
    themeDark: '🌙 Dark',
    exportBtn: '📤 Export Profile (JSON)',
    importBtn: '📥 Import Profile (JSON)',
    h1: '🎙️ 1. AI Voice Engine',
    h2a: '☁️ Azure Neural TTS Setup (Canadian French & English)',
    h2b: '🧠 Built-in Local AI in Chrome (Mac, Windows, GoogleBook)',
    h2c: '🎧 Test Offline System Voices',
    h3: '🐢 2. Reading Speed, Highlight Sync & Bilingual Defaults',
    h4: '✨ 3. Floating Bar & Highlighting',
    h5: '✍️ 4. Writing Assist (Offline Phonetic Predictor & Homophones)'
  }
};

function applyOptionsLanguage(lang) {
  const dict = OPTIONS_I18N[lang] || OPTIONS_I18N.fr;
  const isEn = lang === 'en';
  document.documentElement.lang = isEn ? 'en' : 'fr';
  document.querySelectorAll('[data-i18n]').forEach((node) => {
    const k = node.getAttribute('data-i18n');
    if (dict[k]) node.textContent = dict[k];
  });
  const headings = document.querySelectorAll('section.card > h2');
  const keys = ['h1', 'h2a', 'h2b', 'h2c', 'h3', 'h4', 'h5'];
  keys.forEach((k, i) => {
    if (headings[i] && dict[k]) headings[i].textContent = dict[k];
  });

  if (isEn) {
    const subs = document.querySelectorAll('section.card > p.subtitle');
    if (subs[0]) subs[0].textContent = 'Choose your primary voice engine. If unavailable, Fluovox can automatically fall back to system voices so reading never stops.';
    const cards = document.querySelectorAll('.engine-card');
    if (cards[0]) {
      cards[0].querySelector('.engine-title').innerHTML = 'Azure Neural TTS <span class="pill">Default</span>';
      cards[0].querySelector('.engine-desc').innerHTML = 'Authentic Canadian French (Sylvie, Thierry, Antoine) &amp; clear English voices, exact millisecond word highlighting, <strong>500,000 free chars/month (F0)</strong>.';
    }
    if (cards[1]) {
      cards[1].querySelector('.engine-title').innerHTML = 'Local AI (Chrome) <span class="pill green">Zero install</span>';
      cards[1].querySelector('.engine-desc').innerHTML = '<strong>Piper neural voices</strong> running directly inside Chrome (Mac, Windows, GoogleBook). Downloaded once, then <strong>100% offline</strong>.';
    }
    if (cards[2]) {
      cards[2].querySelector('.engine-title').innerHTML = 'System Voices <span class="pill green">No account</span>';
      cards[2].querySelector('.engine-desc').innerHTML = 'Uses your device’s built-in voices (e.g., <strong>Amélie Premium</strong> on macOS). Works immediately with no API key.';
    }
    const fbSpan = el.fallbackToWebSpeech?.closest('.toggle-row')?.querySelector('span');
    const fbSmall = el.fallbackToWebSpeech?.closest('.toggle-row')?.querySelector('small');
    if (fbSpan) fbSpan.textContent = 'Automatically fall back to system voice when offline';
    if (fbSmall) fbSmall.textContent = 'Ensures reading keeps working smoothly even without Wi-Fi';

    const guide = document.querySelector('#azureSection .guide-box');
    if (guide) {
      guide.innerHTML = '<strong>Free 5-minute setup (one-time):</strong><ol><li>Sign in at <a href="https://portal.azure.com" target="_blank" rel="noopener">portal.azure.com</a>.</li><li>Click <strong>Create a resource</strong> → search <strong>Speech</strong> → <strong>Create</strong>.</li><li>Choose region <strong>Canada Central</strong> and tier <strong>Free F0</strong> (500,000 free chars/month, hard-capped at $0).</li><li>Open <strong>Keys and Endpoint</strong> and paste <strong>Key 1</strong> below.</li></ol>';
    }
    const lbl = (id, text) => { const n = document.querySelector(`label[for="${id}"]`); if (n) n.textContent = text; };
    lbl('azureKey', 'Azure Speech API Key (Key 1)');
    lbl('azureRegion', 'Azure Region');
    lbl('azureVoiceFr', 'French Voice (Canadian French recommended)');
    lbl('azureVoiceEn', 'English Voice (Clear / ESL)');
    lbl('localVoiceFr', 'In-Browser Local AI Voice — French');
    lbl('localVoiceEn', 'In-Browser Local AI Voice — English');
    lbl('speedFr', 'Default Speed — French');
    lbl('speedEn', 'Default Speed — English (ESL)');
    lbl('sentencePauseMs', 'Natural pause between sentences');
    lbl('highlightOffsetMs', 'Highlight lead time (audio / Bluetooth sync)');
    lbl('uiLanguage', 'Interface Language');
    el.testAzureFrBtn.textContent = '▶ Test French Voice';
    el.testAzureEnBtn.textContent = '▶ Test English Voice';
    el.testLocalFrBtn.textContent = '▶ Download / Test Local FR';
    el.testLocalEnBtn.textContent = '▶ Download / Test Local EN';
    el.clearLocalBtn.textContent = '🗑️ Clear Cache';
    el.testMacFrBtn.textContent = '▶ Test System Voice FR';
    el.testMacEnBtn.textContent = '▶ Test System Voice EN';
  }
}

function populateSelect(selectEl, items) {
  selectEl.innerHTML = '';
  for (const item of items) {
    const opt = document.createElement('option');
    opt.value = item.id;
    opt.textContent = item.label;
    selectEl.appendChild(opt);
  }
}

function setStatus(targetEl, type, msg) {
  targetEl.className = `status-msg ${type}`;
  targetEl.textContent = msg;
}

function getSelectedEngine() {
  const checked = document.querySelector('input[name="engine"]:checked');
  return checked ? checked.value : 'azure';
}

function selectEngineCard(engine) {
  el.engineCards.forEach((card) => {
    const isMatch = card.dataset.engine === engine;
    card.classList.toggle('selected', isMatch);
    const radio = card.querySelector('input[type="radio"]');
    if (radio) radio.checked = isMatch;
  });
}

function readFormSettings() {
  return {
    engine: getSelectedEngine(),
    fallbackToWebSpeech: el.fallbackToWebSpeech.checked,
    azureKey: el.azureKey.value.trim(),
    azureRegion: el.azureRegion.value,
    azureVoiceFr: el.azureVoiceFr.value,
    azureVoiceEn: el.azureVoiceEn.value,
    localVoiceFr: el.localVoiceFr.value,
    localVoiceEn: el.localVoiceEn.value,
    speedFr: Number(el.speedFr.value),
    speedEn: Number(el.speedEn.value),
    sentencePauseMs: Number(el.sentencePauseMs.value),
    highlightOffsetMs: Number(el.highlightOffsetMs.value),
    uiLanguage: el.uiLanguage.value,
    uiTheme: el.uiTheme.value,
    showFloatingBar: el.showFloatingBar.checked,
    showSelectionBubble: el.showSelectionBubble.checked,
    inlineHighlight: el.inlineHighlight.checked,
    showKaraokeStrip: el.showKaraokeStrip.checked,
    collapsedBarOpacity: clampCollapsedOpacity(Number(el.collapsedBarOpacity.value) / 100),
    enableWritingAssist: el.enableWritingAssist.checked,
    speakCandidateOnHover: el.speakCandidateOnHover.checked,
    echoSentenceOnPeriod: el.echoSentenceOnPeriod.checked
  };
}

let saveStatusTimer = null;

async function persistForm(showConfirmation = true) {
  const patch = readFormSettings();
  await saveSettings(patch);
  chrome.runtime.sendMessage({ type: 'LISEUR_SETTINGS_UPDATED' }).catch(() => {});
  if (showConfirmation) {
    const dict = OPTIONS_I18N[el.uiLanguage.value] || OPTIONS_I18N.fr;
    setStatus(el.saveStatus, 'ok', dict.savedNow);
    if (saveStatusTimer) clearTimeout(saveStatusTimer);
    saveStatusTimer = setTimeout(() => {
      setStatus(el.saveStatus, 'ok', dict.autoSaved);
    }, 1800);
  }
  return patch;
}

async function runVoiceTest(engineOverride, lang, statusEl) {
  const draft = { ...(await persistForm(false)), engine: engineOverride };
  setStatus(statusEl, 'info', '⏳ Synthèse de la voix en cours…');

  chrome.runtime.sendMessage(
    {
      type: 'LISEUR_TEST_VOICE',
      lang,
      speed: lang === 'en' ? draft.speedEn : draft.speedFr,
      settings: draft
    },
    (resp) => {
      if (chrome.runtime.lastError) {
        setStatus(statusEl, 'err', `Erreur : ${chrome.runtime.lastError.message}`);
        return;
      }
      if (resp?.ok) {
        const extra = resp.exactTimings ? ' · Surlignage mot à mot exact ✓' : '';
        setStatus(statusEl, 'ok', `✓ Lecture réussie (${resp.voice || resp.engineUsed}${extra})`);
      } else {
        let errMsg = resp?.error || 'Échec du test';
        if (errMsg === 'AZURE_KEY_MISSING') {
          errMsg = 'Colle d’abord ta clé Azure Speech (Key 1) ci-dessus.';
        }
        setStatus(statusEl, 'err', `✗ ${errMsg}`);
      }
    }
  );
}

// --- Wire Events ---
el.engineCards.forEach((card) => {
  card.addEventListener('click', () => {
    selectEngineCard(card.dataset.engine);
    persistForm(true);
  });
});

let keySaveTimer = null;
el.azureKey.addEventListener('input', () => {
  if (keySaveTimer) clearTimeout(keySaveTimer);
  keySaveTimer = setTimeout(() => persistForm(true), 400);
});
el.azureKey.addEventListener('change', () => persistForm(true));

el.speedFr.addEventListener('input', () => {
  el.speedFrVal.textContent = `${Number(el.speedFr.value).toFixed(2)}x`;
});
el.speedEn.addEventListener('input', () => {
  el.speedEnVal.textContent = `${Number(el.speedEn.value).toFixed(2)}x`;
});
el.sentencePauseMs.addEventListener('input', () => {
  el.sentencePauseVal.textContent = `${el.sentencePauseMs.value} ms`;
});
function updateCollapsedOpacityUI(pct) {
  const clamped = Math.min(100, Math.max(20, Math.round(Number(pct) || 55)));
  el.collapsedBarOpacityVal.textContent = `${clamped} %`;
  if (el.collapsedOpacityPreview) {
    el.collapsedOpacityPreview.style.opacity = String(clamped / 100);
  }
}

el.highlightOffsetMs.addEventListener('input', () => {
  const v = Number(el.highlightOffsetMs.value);
  el.highlightOffsetVal.textContent = `${v >= 0 ? '+' : ''}${v} ms`;
});
el.collapsedBarOpacity.addEventListener('input', () => {
  updateCollapsedOpacityUI(el.collapsedBarOpacity.value);
});

[el.speedFr, el.speedEn, el.sentencePauseMs, el.highlightOffsetMs, el.collapsedBarOpacity].forEach((slider) => {
  slider.addEventListener('change', () => persistForm(true));
});

el.testAzureFrBtn.addEventListener('click', () => runVoiceTest('azure', 'fr', el.azureTestStatus));
el.testAzureEnBtn.addEventListener('click', () => runVoiceTest('azure', 'en', el.azureTestStatus));

el.testLocalFrBtn.addEventListener('click', () => runVoiceTest('local', 'fr', el.localTestStatus));
el.testLocalEnBtn.addEventListener('click', () => runVoiceTest('local', 'en', el.localTestStatus));

function refreshLocalCacheStatus() {
  chrome.runtime.sendMessage({ type: 'LISEUR_LOCAL_STATUS' }, (resp) => {
    if (chrome.runtime.lastError || !resp?.ok) return;
    const count = resp.cachedVoices?.length || 0;
    if (count > 0) {
      setStatus(el.localTestStatus, 'ok', `✓ ${count} voix IA en cache hors-ligne (${resp.cachedVoices.join(', ')})`);
    }
  });
}

el.clearLocalBtn.addEventListener('click', () => {
  chrome.runtime.sendMessage({ type: 'LISEUR_CLEAR_LOCAL' }, (resp) => {
    if (resp?.ok) {
      setStatus(el.localTestStatus, 'info', 'Cache IA local vidé.');
    }
  });
});

chrome.runtime.onMessage.addListener((msg) => {
  if (msg?.type === 'LISEUR_LOCAL_PROGRESS') {
    const pct = msg.percent != null ? `${msg.percent}%` : '…';
    setStatus(el.localTestStatus, 'info', `⬇ Téléchargement du modèle ${msg.voiceId} : ${pct} (une seule fois)`);
  }
});

el.testMacFrBtn.addEventListener('click', () => runVoiceTest('webspeech', 'fr', el.macTestStatus));
el.testMacEnBtn.addEventListener('click', () => runVoiceTest('webspeech', 'en', el.macTestStatus));

// Auto-save all toggles, selects, and preferences smoothly
[
  el.fallbackToWebSpeech,
  el.azureRegion,
  el.azureVoiceFr,
  el.azureVoiceEn,
  el.localVoiceFr,
  el.localVoiceEn,
  el.showFloatingBar,
  el.showSelectionBubble,
  el.inlineHighlight,
  el.showKaraokeStrip,
  el.enableWritingAssist,
  el.speakCandidateOnHover,
  el.echoSentenceOnPeriod,
  el.uiLanguage,
  el.uiTheme
].forEach((ctrl) => ctrl.addEventListener('change', () => {
  if (ctrl === el.uiLanguage) applyOptionsLanguage(el.uiLanguage.value);
  if (ctrl === el.uiTheme) applyDocumentTheme(el.uiTheme.value);
  persistForm(true);
}));

el.exportProfileBtn.addEventListener('click', () => {
  const profile = readFormSettings();
  // Strip personal API key by default from exported shareable student profiles
  delete profile.azureKey;
  delete profile.azureKeyBackup;
  const blob = new Blob([JSON.stringify(profile, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'fluovox-profile.json';
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  setStatus(el.profileStatus, 'ok', el.uiLanguage.value === 'en' ? '✓ Profile exported (API key omitted for safety)' : '✓ Profil exporté (clé API exclue par sécurité)');
});

el.importProfileBtn.addEventListener('click', () => el.importProfileInput.click());
el.importProfileInput.addEventListener('change', async (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  try {
    const parsed = JSON.parse(await file.text());
    if (!parsed || typeof parsed !== 'object') throw new Error('Invalid JSON');
    await saveSettings(parsed);
    chrome.runtime.sendMessage({ type: 'LISEUR_SETTINGS_UPDATED' }).catch(() => {});
    setStatus(el.profileStatus, 'ok', el.uiLanguage.value === 'en' ? '✓ Profile imported! Reloading…' : '✓ Profil importé! Rechargement…');
    setTimeout(() => location.reload(), 650);
  } catch (err) {
    setStatus(el.profileStatus, 'err', `✗ ${err?.message || 'JSON invalide'}`);
  }
  e.target.value = '';
});

// --- Boot ---
(async function init() {
  syncSystemDarkPreference();
  populateSelect(el.azureRegion, AZURE_REGIONS);
  populateSelect(el.azureVoiceFr, AZURE_VOICES.fr);
  populateSelect(el.azureVoiceEn, AZURE_VOICES.en);
  populateSelect(el.localVoiceFr, LOCAL_AI_VOICES.fr);
  populateSelect(el.localVoiceEn, LOCAL_AI_VOICES.en);

  const s = await loadSettings();
  selectEngineCard(s.engine || 'azure');
  el.fallbackToWebSpeech.checked = s.fallbackToWebSpeech !== false;

  el.azureKey.value = s.azureKey || '';
  el.azureRegion.value = s.azureRegion || 'canadacentral';
  el.azureVoiceFr.value = s.azureVoiceFr || 'fr-CA-SylvieNeural';
  el.azureVoiceEn.value = s.azureVoiceEn || 'en-CA-ClaraNeural';

  el.localVoiceFr.value = s.localVoiceFr || 'fr_FR-siwis-medium';
  el.localVoiceEn.value = s.localVoiceEn || 'en_US-lessac-medium';
  refreshLocalCacheStatus();

  el.speedFr.value = String(s.speedFr ?? 1.0);
  el.speedFrVal.textContent = `${Number(s.speedFr ?? 1.0).toFixed(2)}x`;
  el.speedEn.value = String(s.speedEn ?? 0.85);
  el.speedEnVal.textContent = `${Number(s.speedEn ?? 0.85).toFixed(2)}x`;
  el.sentencePauseMs.value = String(s.sentencePauseMs ?? 220);
  el.sentencePauseVal.textContent = `${s.sentencePauseMs ?? 220} ms`;
  const off = Number(s.highlightOffsetMs ?? 60);
  el.highlightOffsetMs.value = String(off);
  el.highlightOffsetVal.textContent = `${off >= 0 ? '+' : ''}${off} ms`;
  el.uiLanguage.value = s.uiLanguage || 'fr';
  el.uiTheme.value = s.uiTheme || 'auto';
  applyDocumentTheme(el.uiTheme.value);

  el.showFloatingBar.checked = s.showFloatingBar !== false;
  el.showSelectionBubble.checked = s.showSelectionBubble !== false;
  el.inlineHighlight.checked = s.inlineHighlight !== false;
  el.showKaraokeStrip.checked = s.showKaraokeStrip !== false;
  const collapsedPct = Math.round(clampCollapsedOpacity(s.collapsedBarOpacity) * 100);
  el.collapsedBarOpacity.value = String(collapsedPct);
  updateCollapsedOpacityUI(collapsedPct);
  el.enableWritingAssist.checked = s.enableWritingAssist !== false;
  el.speakCandidateOnHover.checked = s.speakCandidateOnHover !== false;
  el.echoSentenceOnPeriod.checked = Boolean(s.echoSentenceOnPeriod);

  applyOptionsLanguage(s.uiLanguage || 'fr');

  // Enforce & surface Chrome Enterprise / School MDM managed policies cleanly
  const m = s._managed;
  if (m?.isManaged) {
    const notes = [];
    if (m.lockAzureConfig) {
      el.azureKey.value = '••••••••••••••••••••••••••••';
      el.azureKey.disabled = true;
      el.azureRegion.disabled = true;
      notes.push(s.uiLanguage === 'en' ? 'School Azure key configured & locked.' : 'Clé Azure scolaire configurée et verrouillée.');
    }
    if (m.lockEngine || (m.allowedEngines && m.allowedEngines.length < 3)) {
      el.engineCards.forEach((card) => {
        const eng = card.dataset.engine;
        const blocked = m.lockEngine || (m.allowedEngines && !m.allowedEngines.includes(eng));
        if (blocked && eng !== s.engine) {
          card.style.opacity = '0.45';
          card.style.pointerEvents = 'none';
        }
      });
      notes.push(s.uiLanguage === 'en' ? `Allowed engines: ${m.allowedEngines.join(', ')}.` : `Moteurs autorisés : ${m.allowedEngines.join(', ')}.`);
    }
    if (m.forceDisableWritingAssist) {
      el.enableWritingAssist.checked = false;
      el.enableWritingAssist.disabled = true;
      notes.push(s.uiLanguage === 'en' ? 'Writing Assist disabled by exam policy.' : 'Aide à l’écriture désactivée (mode examen).');
    }
    el.managedDetails.textContent = notes.join(' ');
    el.managedBanner.classList.remove('hidden');
  }
})();
