/**
 * Fluovox — Manifest V3 Background Service Worker
 *
 * Central coordinator for:
 *  - Playback session state, sentence queue, and per-language speed memory (FR vs EN)
 *  - Offscreen document lifecycle (immune to page CSP / CORS)
 *  - Context menus ("Lire avec Fluovox", "Ouvrir ce PDF dans Fluovox")
 *  - Keyboard shortcuts (Alt+Shift+L, Alt+Shift+P, Alt+Shift+S)
 *  - Broadcasting synchronized state + word-by-word highlight ticks to tabs, side panel, and PDF reader
 */

import { loadSettings, saveSettings, t } from './shared/config.js';
import { splitIntoSentences } from './shared/text-cleaner.js';
import { detectLanguage } from './shared/lang-detect.js';
import { sharedPredictor } from './shared/phonetic-predictor.js';

const OFFSCREEN_PATH = 'offscreen/offscreen.html';
let offscreenCreating = null;

let sessionCounter = 0;
let sentencePauseTimer = null;

const state = {
  sessionId: 0,
  status: 'idle', // 'idle' | 'loading' | 'playing' | 'paused'
  sentences: [],
  currentSentenceIndex: 0,
  currentWordIndex: -1,
  detectedLang: 'fr',
  languageMode: 'auto',
  speed: 1.0,
  engineUsed: 'azure',
  voiceName: '',
  sourceTabId: null,
  sourceType: 'web', // 'web' | 'gdocs' | 'pdf' | 'reader' | 'clipboard'
  notice: null
};

async function ensureOffscreen() {
  if (chrome.runtime.getContexts) {
    const existing = await chrome.runtime.getContexts({
      contextTypes: ['OFFSCREEN_DOCUMENT'],
      documentUrls: [chrome.runtime.getURL(OFFSCREEN_PATH)]
    });
    if (existing.length > 0) return;
  }

  if (offscreenCreating) {
    await offscreenCreating;
    return;
  }

  offscreenCreating = chrome.offscreen.createDocument({
    url: OFFSCREEN_PATH,
    reasons: ['AUDIO_PLAYBACK'],
    justification: 'Lecture audio IA fluide (Azure Neural TTS / IA Locale / Web Speech) pour Fluovox.'
  }).catch((err) => {
    // Ignore "Only a single offscreen document may be created" race
    if (!String(err?.message || err).includes('single offscreen')) {
      throw err;
    }
  }).finally(() => {
    offscreenCreating = null;
  });

  await offscreenCreating;
}

async function sendToOffscreen(payload) {
  await ensureOffscreen();
  return await chrome.runtime.sendMessage({ target: 'offscreen', ...payload });
}

function getPublicState() {
  const currentSentence = state.sentences[state.currentSentenceIndex] || null;
  return {
    sessionId: state.sessionId,
    status: state.status,
    totalSentences: state.sentences.length,
    currentSentenceIndex: state.currentSentenceIndex,
    currentWordIndex: state.currentWordIndex,
    currentSentence,
    sentences: state.sentences,
    detectedLang: state.detectedLang,
    languageMode: state.languageMode,
    speed: state.speed,
    engineUsed: state.engineUsed,
    voiceName: state.voiceName,
    sourceType: state.sourceType,
    notice: state.notice
  };
}

function broadcastState(includeFullSentences = true) {
  const payload = getPublicState();
  if (!includeFullSentences) {
    delete payload.sentences;
  }
  const msg = { type: 'LISEUR_STATE_UPDATE', state: payload };

  // Broadcast to extension views (side panel, reader, popup)
  chrome.runtime.sendMessage(msg).catch(() => {});

  // Broadcast to active / source tab content script
  if (state.sourceTabId != null) {
    chrome.tabs.sendMessage(state.sourceTabId, msg).catch(() => {});
  }
}

function broadcastWordTick(sentenceIndex, wordIndex) {
  const msg = {
    type: 'LISEUR_WORD_TICK',
    sessionId: state.sessionId,
    sentenceIndex,
    wordIndex
  };
  chrome.runtime.sendMessage(msg).catch(() => {});
  if (state.sourceTabId != null) {
    chrome.tabs.sendMessage(state.sourceTabId, msg).catch(() => {});
  }
}

async function resolveLanguageAndSpeed(text, overrideLangMode) {
  const settings = await loadSettings();
  const mode = overrideLangMode || settings.languageMode || 'auto';
  const detected = mode === 'auto' ? detectLanguage(text, 'fr').lang : mode;
  const speed = detected === 'en' ? settings.speedEn : settings.speedFr;
  return { settings, mode, lang: detected, speed };
}

async function startReading({ text, startIndex = 0, sourceTabId = null, sourceType = 'web', overrideLang = null }) {
  if (sentencePauseTimer) {
    clearTimeout(sentencePauseTimer);
    sentencePauseTimer = null;
  }

  const sentences = splitIntoSentences(text);
  if (!sentences.length) {
    return { ok: false, error: 'EMPTY_TEXT' };
  }

  const { settings, mode, lang, speed } = await resolveLanguageAndSpeed(text, overrideLang);

  sessionCounter++;
  state.sessionId = sessionCounter;
  state.status = 'loading';
  state.sentences = sentences;
  state.currentSentenceIndex = Math.max(0, Math.min(startIndex, sentences.length - 1));
  state.currentWordIndex = -1;
  state.detectedLang = lang;
  state.languageMode = mode;
  state.speed = speed;
  state.sourceTabId = sourceTabId;
  state.sourceType = sourceType;
  state.notice = null;

  broadcastState(true);
  await playCurrentSentence(settings);
  return { ok: true, state: getPublicState() };
}

async function playCurrentSentence(existingSettings = null) {
  if (sentencePauseTimer) {
    clearTimeout(sentencePauseTimer);
    sentencePauseTimer = null;
  }
  const settings = existingSettings || (await loadSettings());
  const sentence = state.sentences[state.currentSentenceIndex];
  if (!sentence) {
    await stopReading();
    return;
  }

  const nextSentence = state.sentences[state.currentSentenceIndex + 1] || null;
  state.status = 'loading';
  state.currentWordIndex = -1;
  broadcastState(false);

  await sendToOffscreen({
    type: 'OFFSCREEN_PLAY_SENTENCE',
    sessionId: state.sessionId,
    sentence,
    nextSentence,
    lang: state.detectedLang,
    speed: state.speed,
    settings
  });
}

async function pauseReading() {
  if (state.status !== 'playing' && state.status !== 'loading') return;
  if (sentencePauseTimer) {
    clearTimeout(sentencePauseTimer);
    sentencePauseTimer = null;
  }
  state.status = 'paused';
  await sendToOffscreen({ type: 'OFFSCREEN_PAUSE' }).catch(() => {});
  broadcastState(false);
}

async function resumeReading() {
  if (state.status !== 'paused') return;
  state.status = 'playing';
  await sendToOffscreen({ type: 'OFFSCREEN_RESUME' }).catch(() => {});
  broadcastState(false);
}

async function stopReading() {
  if (sentencePauseTimer) {
    clearTimeout(sentencePauseTimer);
    sentencePauseTimer = null;
  }
  sessionCounter++;
  state.sessionId = sessionCounter;
  state.status = 'idle';
  state.currentWordIndex = -1;
  state.notice = null;
  await sendToOffscreen({ type: 'OFFSCREEN_STOP' }).catch(() => {});
  broadcastState(false);
}

async function jumpSentence(deltaOrIndex, isAbsolute = false) {
  if (!state.sentences.length) return;
  const target = isAbsolute
    ? deltaOrIndex
    : state.currentSentenceIndex + deltaOrIndex;
  const clamped = Math.max(0, Math.min(target, state.sentences.length - 1));
  state.currentSentenceIndex = clamped;
  await playCurrentSentence();
}

async function updateSpeed(newSpeed) {
  const clamped = Math.max(0.6, Math.min(1.8, Math.round(Number(newSpeed) * 20) / 20));
  state.speed = clamped;

  // Persist separately per language! (French vs ESL English speed memory)
  const patch = state.detectedLang === 'en' ? { speedEn: clamped } : { speedFr: clamped };
  await saveSettings(patch);

  if (state.status === 'playing' || state.status === 'paused') {
    await sendToOffscreen({ type: 'OFFSCREEN_SET_SPEED', speed: clamped }).catch(() => {});
  }
  broadcastState(false);
}

async function broadcastSettings(settings) {
  const tabs = await chrome.tabs.query({});
  for (const tab of tabs) {
    if (tab.id != null) {
      chrome.tabs.sendMessage(tab.id, { type: 'LISEUR_SETTINGS_SYNC', settings }).catch(() => {});
    }
  }
}

async function updateLanguageMode(newMode) {
  const settings = await saveSettings({ languageMode: newMode });
  state.languageMode = newMode;
  broadcastSettings(settings).catch(() => {});

  if (state.sentences.length > 0 && (state.status === 'playing' || state.status === 'paused' || state.status === 'loading')) {
    const fullText = state.sentences.map((s) => s.text).join(' ');
    const nextLang = newMode === 'auto' ? detectLanguage(fullText, 'fr').lang : newMode;
    const changed = nextLang !== state.detectedLang;
    state.detectedLang = nextLang;
    state.speed = nextLang === 'en' ? settings.speedEn : settings.speedFr;
    broadcastState(false);
    if (changed) {
      await playCurrentSentence(settings);
    }
  } else {
    state.detectedLang = newMode === 'en' ? 'en' : 'fr';
    state.speed = state.detectedLang === 'en' ? settings.speedEn : settings.speedFr;
    broadcastState(false);
  }
}

// --- Context Menus ---
function setupContextMenus() {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: 'liseur-read-selection',
      title: 'Lire avec Fluovox',
      contexts: ['selection']
    });
    chrome.contextMenus.create({
      id: 'liseur-open-pdf',
      title: 'Ouvrir ce PDF dans Fluovox',
      contexts: ['page', 'link']
    });
  });
}

async function reinjectOpenTabs() {
  if (!chrome.scripting?.executeScript) return;
  try {
    const tabs = await chrome.tabs.query({ url: ['http://*/*', 'https://*/*'] });
    for (const tab of tabs) {
      if (tab.id == null) continue;
      chrome.scripting.executeScript({
        target: { tabId: tab.id },
        files: ['content/gdocs-bridge.js', 'content/floating-bar.js', 'content/writing-assist.js']
      }).catch(() => {});
    }
  } catch {
    // ignore restricted tabs
  }
}

chrome.runtime.onInstalled.addListener(() => {
  setupContextMenus();
  reinjectOpenTabs();
});
chrome.runtime.onStartup.addListener(setupContextMenus);

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (info.menuItemId === 'liseur-read-selection' && info.selectionText) {
    const isPdf = Boolean(tab?.url && /\.pdf(\?|#|$)/i.test(tab.url));
    await startReading({
      text: info.selectionText,
      sourceTabId: tab?.id ?? null,
      sourceType: isPdf ? 'pdf' : 'web'
    });
    // On Chrome's native PDF viewer (no content script allowed), open the Side Panel automatically
    // so the student sees live word-by-word karaoke highlighting and speed controls!
    if (isPdf && tab?.windowId != null && chrome.sidePanel?.open) {
      chrome.sidePanel.open({ windowId: tab.windowId }).catch(() => {});
    }
  } else if (info.menuItemId === 'liseur-open-pdf') {
    const targetUrl = info.linkUrl || info.pageUrl || tab?.url || '';
    const readerUrl = chrome.runtime.getURL(
      `reader/reader.html${targetUrl ? `?url=${encodeURIComponent(targetUrl)}` : ''}`
    );
    chrome.tabs.create({ url: readerUrl });
  }
});

// --- Keyboard Shortcuts ---
chrome.commands.onCommand.addListener(async (command) => {
  if (command === 'read-selection') {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab?.id != null) {
      chrome.tabs.sendMessage(tab.id, { type: 'LISEUR_TRIGGER_READ_SELECTION' }).catch(() => {});
    }
  } else if (command === 'toggle-pause') {
    if (state.status === 'playing') await pauseReading();
    else if (state.status === 'paused') await resumeReading();
  } else if (command === 'stop-reading') {
    await stopReading();
  }
});

// --- Central Message Router ---
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  // Ignore messages addressed exclusively to offscreen
  if (msg?.target === 'offscreen') return false;

  // Messages FROM offscreen audio player
  if (msg?.target === 'background') {
    (async () => {
      if (msg.sessionId !== undefined && msg.sessionId !== state.sessionId) return;

      switch (msg.type) {
        case 'OFFSCREEN_SENTENCE_LOADING':
          state.status = 'loading';
          broadcastState(false);
          break;

        case 'OFFSCREEN_SENTENCE_PLAYING': {
          const settings = await loadSettings();
          state.status = 'playing';
          state.engineUsed = msg.engineUsed || state.engineUsed;
          state.voiceName = msg.voiceName || '';
          state.notice = msg.noticeKey ? t(msg.noticeKey, settings.uiLanguage) : null;
          broadcastState(false);
          break;
        }

        case 'OFFSCREEN_WORD_TICK':
          state.currentWordIndex = msg.wordIndex;
          broadcastWordTick(msg.sentenceIndex, msg.wordIndex);
          break;

        case 'OFFSCREEN_SENTENCE_ENDED': {
          const settings = await loadSettings();
          if (state.currentSentenceIndex + 1 < state.sentences.length) {
            const cur = state.sentences[state.currentSentenceIndex];
            const nxt = state.sentences[state.currentSentenceIndex + 1];
            const isParagraphBreak = cur && nxt && nxt.paragraphIndex !== cur.paragraphIndex;
            const baseDelay = Math.max(0, Number(settings.sentencePauseMs ?? 220));
            const delay = isParagraphBreak ? baseDelay + 200 : baseDelay;
            sentencePauseTimer = setTimeout(async () => {
              if (state.status !== 'playing') return;
              state.currentSentenceIndex++;
              await playCurrentSentence();
            }, delay);
          } else {
            state.status = 'idle';
            state.currentWordIndex = -1;
            broadcastState(false);
          }
          break;
        }

        case 'OFFSCREEN_DOWNLOAD_PROGRESS': {
          const pct = msg.percent != null ? ` (${msg.percent}%)` : '';
          chrome.runtime.sendMessage({
            type: 'LISEUR_LOCAL_PROGRESS',
            voiceId: msg.voiceId,
            percent: msg.percent,
            loaded: msg.loaded,
            total: msg.total
          }).catch(() => {});
          if (state.status === 'loading') {
            state.notice = `Téléchargement de la voix IA locale${pct} — une seule fois, ensuite 100 % hors-ligne!`;
            broadcastState(false);
          }
          break;
        }

        case 'OFFSCREEN_ERROR':
          state.status = 'idle';
          state.currentWordIndex = -1;
          state.notice = msg.error || 'Erreur de lecture';
          broadcastState(false);
          break;
      }
    })();
    return false;
  }

  // Messages FROM content scripts, side panel, reader, popup, or options
  (async () => {
    try {
      switch (msg?.type) {
        case 'LISEUR_GET_STATE': {
          const settings = await loadSettings();
          if (state.status === 'idle') {
            state.languageMode = settings.languageMode || 'auto';
            state.speed = state.detectedLang === 'en' ? settings.speedEn : settings.speedFr;
          }
          sendResponse({ ok: true, state: getPublicState(), settings });
          break;
        }

        case 'LISEUR_READ_TEXT': {
          const res = await startReading({
            text: msg.text,
            startIndex: msg.startIndex || 0,
            sourceTabId: sender?.tab?.id ?? msg.sourceTabId ?? null,
            sourceType: msg.sourceType || 'web',
            overrideLang: msg.overrideLang || null
          });
          sendResponse(res);
          break;
        }

        case 'LISEUR_PAUSE':
          await pauseReading();
          sendResponse({ ok: true });
          break;

        case 'LISEUR_RESUME':
          await resumeReading();
          sendResponse({ ok: true });
          break;

        case 'LISEUR_STOP':
          await stopReading();
          sendResponse({ ok: true });
          break;

        case 'LISEUR_PREV_SENTENCE':
          await jumpSentence(-1, false);
          sendResponse({ ok: true });
          break;

        case 'LISEUR_NEXT_SENTENCE':
          await jumpSentence(1, false);
          sendResponse({ ok: true });
          break;

        case 'LISEUR_JUMP_SENTENCE':
          await jumpSentence(msg.index, true);
          sendResponse({ ok: true });
          break;

        case 'LISEUR_SET_SPEED':
          await updateSpeed(msg.speed);
          sendResponse({ ok: true, speed: state.speed });
          break;

        case 'LISEUR_SET_LANG_MODE':
          await updateLanguageMode(msg.mode);
          sendResponse({ ok: true, state: getPublicState() });
          break;

        case 'LISEUR_OPEN_READER': {
          const params = new URLSearchParams();
          if (msg.libId) params.set('libId', msg.libId);
          if (msg.url) params.set('url', msg.url);
          if (msg.title) params.set('title', msg.title);
          if (msg.text) {
            await chrome.storage.session.set({ liseurReaderText: msg.text });
            params.set('from', 'selection');
          }
          const qs = params.toString();
          const readerUrl = chrome.runtime.getURL(`reader/reader.html${qs ? `?${qs}` : ''}`);
          const createOpts = { url: readerUrl };
          if (typeof msg.openerIndex === 'number' && Number.isFinite(msg.openerIndex)) {
            createOpts.index = msg.openerIndex + 1;
          }
          chrome.tabs.create(createOpts);
          sendResponse({ ok: true });
          break;
        }

        case 'LISEUR_OPEN_SIDEPANEL': {
          const winId = msg.windowId ?? sender?.tab?.windowId;
          if (winId != null && chrome.sidePanel?.open) {
            await chrome.sidePanel.open({ windowId: winId });
          }
          sendResponse({ ok: true });
          break;
        }

        case 'LISEUR_OPEN_OPTIONS':
          chrome.runtime.openOptionsPage();
          sendResponse({ ok: true });
          break;

        case 'LISEUR_PREDICT_WORD': {
          const settings = await loadSettings();
          if (settings._managed?.forceDisableWritingAssist) {
            sendResponse({ ok: true, lang: 'fr', predictions: [], disabledByPolicy: true });
            break;
          }
          await sharedPredictor.ensureLoaded();
          let lang = msg.lang;
          if (!lang || lang === 'auto') {
            const contextText = (msg.context || msg.query || '').trim();
            lang = contextText.length >= 6 ? detectLanguage(contextText, 'fr').lang : 'fr';
          }
          const predictions = sharedPredictor.predict(msg.query, lang, msg.limit || 6);
          sendResponse({ ok: true, lang, predictions });
          break;
        }

        case 'LISEUR_SPEAK_WORD': {
          const settings = await loadSettings();
          const lang = msg.lang === 'en' ? 'en' : 'fr';
          const speed = lang === 'en' ? settings.speedEn : settings.speedFr;
          const res = await sendToOffscreen({
            type: 'OFFSCREEN_SPEAK_WORD',
            word: msg.word,
            lang,
            speed,
            settings
          });
          sendResponse(res);
          break;
        }

        case 'LISEUR_TEST_VOICE': {
          const settings = msg.settings || (await loadSettings());
          const res = await sendToOffscreen({
            type: 'OFFSCREEN_TEST_VOICE',
            lang: msg.lang || 'fr',
            speed: msg.speed ?? (msg.lang === 'en' ? settings.speedEn : settings.speedFr),
            settings,
            sampleText: msg.sampleText
          });
          sendResponse(res);
          break;
        }

        case 'LISEUR_LOCAL_STATUS': {
          const res = await sendToOffscreen({ type: 'OFFSCREEN_LOCAL_STATUS' });
          sendResponse(res);
          break;
        }

        case 'LISEUR_CLEAR_LOCAL': {
          const res = await sendToOffscreen({ type: 'OFFSCREEN_CLEAR_LOCAL' });
          sendResponse(res);
          break;
        }

        case 'LISEUR_SET_BAR_MINIMIZED': {
          const settings = await saveSettings({ barMinimized: Boolean(msg.minimized) });
          const tabs = await chrome.tabs.query({});
          for (const tab of tabs) {
            if (tab.id != null) {
              chrome.tabs.sendMessage(tab.id, { type: 'LISEUR_SETTINGS_SYNC', settings }).catch(() => {});
            }
          }
          sendResponse({ ok: true, settings });
          break;
        }

        case 'LISEUR_SET_WRITING_ASSIST': {
          const settings = await saveSettings({ enableWritingAssist: Boolean(msg.enabled) });
          const tabs = await chrome.tabs.query({});
          for (const tab of tabs) {
            if (tab.id != null) {
              chrome.tabs.sendMessage(tab.id, { type: 'LISEUR_SETTINGS_SYNC', settings }).catch(() => {});
            }
          }
          sendResponse({ ok: true, settings });
          break;
        }

        case 'LISEUR_SETTINGS_UPDATED': {
          const settings = await loadSettings();
          if (state.status === 'idle') {
            state.languageMode = settings.languageMode;
            state.speed = state.detectedLang === 'en' ? settings.speedEn : settings.speedFr;
          }
          // Notify all open tabs so floating bar visibility/UI language updates immediately
          const tabs = await chrome.tabs.query({});
          for (const tab of tabs) {
            if (tab.id != null) {
              chrome.tabs.sendMessage(tab.id, { type: 'LISEUR_SETTINGS_SYNC', settings }).catch(() => {});
            }
          }
          sendResponse({ ok: true });
          break;
        }

        default:
          sendResponse({ ok: false, error: 'UNKNOWN_MESSAGE' });
      }
    } catch (err) {
      sendResponse({ ok: false, error: err?.message || String(err) });
    }
  })();

  return true; // keep channel open for async sendResponse
});
