import {
  AZURE_VOICES,
  LOCAL_AI_VOICES,
  AZURE_REGIONS,
  loadSettings,
  saveSettings
} from '../shared/config.js';

const el = {
  saveBtn: document.getElementById('saveBtn'),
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

  showFloatingBar: document.getElementById('showFloatingBar'),
  showSelectionBubble: document.getElementById('showSelectionBubble'),
  inlineHighlight: document.getElementById('inlineHighlight'),
  showKaraokeStrip: document.getElementById('showKaraokeStrip'),
  enableWritingAssist: document.getElementById('enableWritingAssist'),
  speakCandidateOnHover: document.getElementById('speakCandidateOnHover'),
  echoSentenceOnPeriod: document.getElementById('echoSentenceOnPeriod')
};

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
    showFloatingBar: el.showFloatingBar.checked,
    showSelectionBubble: el.showSelectionBubble.checked,
    inlineHighlight: el.inlineHighlight.checked,
    showKaraokeStrip: el.showKaraokeStrip.checked,
    enableWritingAssist: el.enableWritingAssist.checked,
    speakCandidateOnHover: el.speakCandidateOnHover.checked,
    echoSentenceOnPeriod: el.echoSentenceOnPeriod.checked
  };
}

async function persistForm(showConfirmation = true) {
  const patch = readFormSettings();
  await saveSettings(patch);
  chrome.runtime.sendMessage({ type: 'LISEUR_SETTINGS_UPDATED' }).catch(() => {});
  if (showConfirmation) {
    setStatus(el.saveStatus, 'ok', '✓ Paramètres enregistrés!');
    setTimeout(() => { el.saveStatus.className = 'status-msg'; }, 2600);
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
    persistForm(false);
  });
});

el.saveBtn.addEventListener('click', () => persistForm(true));

el.speedFr.addEventListener('input', () => {
  el.speedFrVal.textContent = `${Number(el.speedFr.value).toFixed(2)}x`;
});
el.speedEn.addEventListener('input', () => {
  el.speedEnVal.textContent = `${Number(el.speedEn.value).toFixed(2)}x`;
});
el.sentencePauseMs.addEventListener('input', () => {
  el.sentencePauseVal.textContent = `${el.sentencePauseMs.value} ms`;
});
el.highlightOffsetMs.addEventListener('input', () => {
  const v = Number(el.highlightOffsetMs.value);
  el.highlightOffsetVal.textContent = `${v >= 0 ? '+' : ''}${v} ms`;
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

// Auto-save toggles and voice dropdowns smoothly
[
  el.fallbackToWebSpeech,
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
  el.uiLanguage
].forEach((ctrl) => ctrl.addEventListener('change', () => persistForm(false)));

// --- Boot ---
(async function init() {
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

  el.showFloatingBar.checked = s.showFloatingBar !== false;
  el.showSelectionBubble.checked = s.showSelectionBubble !== false;
  el.inlineHighlight.checked = s.inlineHighlight !== false;
  el.showKaraokeStrip.checked = s.showKaraokeStrip !== false;
  el.enableWritingAssist.checked = s.enableWritingAssist !== false;
  el.speakCandidateOnHover.checked = s.speakCandidateOnHover !== false;
  el.echoSentenceOnPeriod.checked = Boolean(s.echoSentenceOnPeriod);
})();
