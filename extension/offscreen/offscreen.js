/**
 * Fluovox — Offscreen Audio & TTS Coordinator
 *
 * Runs inside an MV3 offscreen document so audio playback, Azure Speech SDK WebSockets,
 * Local AI fetches, and macOS Web Speech synthesis work seamlessly regardless of page CSP.
 */

import { estimateWordTimings } from '../shared/text-cleaner.js';
import { synthesizeAzure } from './engines/azure-engine.js';
import {
  synthesizeLocalAI,
  getCachedLocalVoices,
  clearCachedLocalVoices
} from './engines/local-ai-engine.js';
import { speakWithWebSpeech } from './engines/webspeech-engine.js';

const MAX_CACHE_ENTRIES = 40;
const audioCache = new Map(); // cacheKey -> Promise<{ objectUrl, wordTimings, exactTimings, engineUsed, voice, synthesizedSpeed }>

let activeSessionId = 0;
let audioEl = null;
let previewAudioEl = null;
let webSpeechCtrl = null;
let wordTimerId = null;
let pauseTimeoutId = null;
let currentPlayMeta = null; // { sessionId, sentenceIndex, synthesizedSpeed, wordTimings, words, text }
let isPaused = false;

function buildCacheKey(engine, lang, speed, text, settings) {
  const voice = engine === 'azure'
    ? (lang === 'fr' ? settings.azureVoiceFr : settings.azureVoiceEn)
    : engine === 'local'
      ? `piper:${lang === 'fr' ? settings.localVoiceFr : settings.localVoiceEn}`
      : 'webspeech';
  const roundedSpeed = Number(speed).toFixed(2);
  return `${engine}|${lang}|${voice}|${roundedSpeed}|${text}`;
}

function evictCacheIfNeeded() {
  while (audioCache.size > MAX_CACHE_ENTRIES) {
    const oldestKey = audioCache.keys().next().value;
    const entryPromise = audioCache.get(oldestKey);
    audioCache.delete(oldestKey);
    entryPromise?.then((item) => {
      if (item?.objectUrl) URL.revokeObjectURL(item.objectUrl);
    }).catch(() => {});
  }
}

function stopCurrentAudio({ keepSession = false } = {}) {
  if (!keepSession) {
    activeSessionId++;
  }
  isPaused = false;
  if (pauseTimeoutId) {
    clearTimeout(pauseTimeoutId);
    pauseTimeoutId = null;
  }
  if (wordTimerId) {
    clearInterval(wordTimerId);
    wordTimerId = null;
  }
  if (audioEl) {
    try {
      audioEl.pause();
      audioEl.onended = null;
      audioEl.onerror = null;
      audioEl.src = '';
    } catch {
      // ignore
    }
    audioEl = null;
  }
  if (webSpeechCtrl) {
    try {
      webSpeechCtrl.stop();
    } catch {
      // ignore
    }
    webSpeechCtrl = null;
  }
  currentPlayMeta = null;
}

function notifyBackground(message) {
  chrome.runtime.sendMessage({ target: 'background', ...message }).catch(() => {});
}

async function synthesizeWithSelectedEngine({ sentence, lang, speed, settings }) {
  const requestedEngine = settings.engine || 'azure';
  const text = sentence.text;
  const words = sentence.words || [];

  // If Azure is selected but no key is configured yet, transparently fall back to macOS WebSpeech
  if (requestedEngine === 'azure' && !(settings.azureKey || '').trim()) {
    return {
      useWebSpeech: true,
      noticeKey: 'fallbackNotice',
      engineUsed: 'webspeech'
    };
  }

  if (requestedEngine === 'webspeech') {
    return {
      useWebSpeech: true,
      noticeKey: null,
      engineUsed: 'webspeech'
    };
  }

  const cacheKey = buildCacheKey(requestedEngine, lang, speed, text, settings);
  if (audioCache.has(cacheKey)) {
    // Move to most-recent position in LRU Map
    const cached = audioCache.get(cacheKey);
    audioCache.delete(cacheKey);
    audioCache.set(cacheKey, cached);
    return await cached;
  }

  const promise = (async () => {
    let result;
    if (requestedEngine === 'azure') {
      result = await synthesizeAzure({ text, words, lang, speed, settings });
    } else if (requestedEngine === 'local') {
      result = await synthesizeLocalAI({
        text,
        lang,
        speed,
        settings,
        onProgress: (prog) => {
          notifyBackground({
            type: 'OFFSCREEN_DOWNLOAD_PROGRESS',
            sessionId: activeSessionId,
            ...prog
          });
        }
      });
    } else {
      throw new Error(`Unknown engine: ${requestedEngine}`);
    }
    const objectUrl = URL.createObjectURL(result.audioBlob);
    return {
      objectUrl,
      wordTimings: result.wordTimings,
      exactTimings: result.exactTimings,
      engineUsed: result.engineUsed,
      voice: result.voice,
      synthesizedSpeed: result.synthesizedSpeed
    };
  })();

  audioCache.set(cacheKey, promise);
  evictCacheIfNeeded();

  try {
    return await promise;
  } catch (err) {
    // Remove failed synthesis from cache so retries work
    audioCache.delete(cacheKey);
    if (settings.fallbackToWebSpeech !== false) {
      console.warn(`[Fluovox] ${requestedEngine} failed, falling back to WebSpeech:`, err);
      return {
        useWebSpeech: true,
        noticeKey: requestedEngine === 'local' ? 'localErrorNotice' : 'azureErrorNotice',
        errorDetail: err?.message || String(err),
        engineUsed: 'webspeech'
      };
    }
    throw err;
  }
}

function prefetchSentence({ sentence, lang, speed, settings }) {
  if (!sentence?.text) return;
  const requestedEngine = settings.engine || 'azure';
  if (requestedEngine === 'webspeech') return;
  if (requestedEngine === 'azure' && !(settings.azureKey || '').trim()) return;

  const cacheKey = buildCacheKey(requestedEngine, lang, speed, sentence.text, settings);
  if (audioCache.has(cacheKey)) return;

  synthesizeWithSelectedEngine({ sentence, lang, speed, settings }).catch(() => {
    // Prefetch errors are silent; main playback will handle gracefully if needed
  });
}

async function playSentenceCommand({ sessionId, sentence, nextSentence, lang, speed, settings }) {
  stopCurrentAudio({ keepSession: true });
  activeSessionId = sessionId;

  notifyBackground({
    type: 'OFFSCREEN_SENTENCE_LOADING',
    sessionId,
    sentenceIndex: sentence.index
  });

  let synth;
  try {
    synth = await synthesizeWithSelectedEngine({ sentence, lang, speed, settings });
  } catch (err) {
    if (activeSessionId !== sessionId) return;
    notifyBackground({
      type: 'OFFSCREEN_ERROR',
      sessionId,
      error: err?.message || String(err)
    });
    return;
  }

  if (activeSessionId !== sessionId) return;

  // Kick off background prefetch of next sentence for zero-gap transitions!
  if (nextSentence && !synth.useWebSpeech) {
    prefetchSentence({ sentence: nextSentence, lang, speed, settings });
  }

  if (synth.useWebSpeech) {
    playViaWebSpeech({ sessionId, sentence, lang, speed, noticeKey: synth.noticeKey, errorDetail: synth.errorDetail });
    return;
  }

  playViaAudioElement({
    sessionId,
    sentence,
    synth,
    requestedSpeed: speed,
    highlightOffsetMs: Number(settings.highlightOffsetMs ?? 60)
  });
}

function playViaWebSpeech({ sessionId, sentence, lang, speed, noticeKey, errorDetail }) {
  let lastWordIdx = -1;
  webSpeechCtrl = speakWithWebSpeech({
    text: sentence.text,
    words: sentence.words || [],
    lang,
    speed,
    onStart: ({ voiceName }) => {
      if (activeSessionId !== sessionId) return;
      notifyBackground({
        type: 'OFFSCREEN_SENTENCE_PLAYING',
        sessionId,
        sentenceIndex: sentence.index,
        engineUsed: 'webspeech',
        voiceName,
        noticeKey,
        errorDetail
      });
    },
    onWord: (wordIdx) => {
      if (activeSessionId !== sessionId || wordIdx === lastWordIdx) return;
      lastWordIdx = wordIdx;
      notifyBackground({
        type: 'OFFSCREEN_WORD_TICK',
        sessionId,
        sentenceIndex: sentence.index,
        wordIndex: wordIdx
      });
    }
  });

  webSpeechCtrl.finished.then((res) => {
    if (activeSessionId !== sessionId || res?.cancelled) return;
    notifyBackground({
      type: 'OFFSCREEN_SENTENCE_ENDED',
      sessionId,
      sentenceIndex: sentence.index
    });
  }).catch((err) => {
    if (activeSessionId !== sessionId) return;
    notifyBackground({
      type: 'OFFSCREEN_ERROR',
      sessionId,
      error: err?.message || String(err)
    });
  });
}

function playViaAudioElement({ sessionId, sentence, synth, requestedSpeed, highlightOffsetMs = 60 }) {
  const audio = new Audio(synth.objectUrl);
  audioEl = audio;

  const baseSpeed = synth.synthesizedSpeed || 1.0;
  audio.playbackRate = Math.max(0.5, Math.min(2.0, requestedSpeed / baseSpeed));
  audio.preservesPitch = true;

  let timings = Array.isArray(synth.wordTimings) && synth.wordTimings.length > 0
    ? synth.wordTimings
    : null;

  currentPlayMeta = {
    sessionId,
    sentenceIndex: sentence.index,
    synthesizedSpeed: baseSpeed,
    words: sentence.words || [],
    text: sentence.text
  };

  let lastEmittedWord = -1;

  const tickWord = () => {
    if (!audioEl || activeSessionId !== sessionId || isPaused) return;
    if (!timings && Number.isFinite(audio.duration) && audio.duration > 0) {
      timings = estimateWordTimings(sentence.text, sentence.words || [], audio.duration * 1000);
    }
    if (!timings || !timings.length) return;

    // Lead-time compensation cancels MP3 priming, audio buffer & extension IPC latency
    const leadMs = highlightOffsetMs * (audio.playbackRate || 1);
    const effectiveMs = audio.currentTime * 1000 + leadMs;
    let activeWord = -1;
    for (let i = 0; i < timings.length; i++) {
      if (effectiveMs >= timings[i].startMs) {
        activeWord = timings[i].wordIndex;
      } else {
        break;
      }
    }

    if (activeWord !== -1 && activeWord !== lastEmittedWord) {
      lastEmittedWord = activeWord;
      notifyBackground({
        type: 'OFFSCREEN_WORD_TICK',
        sessionId,
        sentenceIndex: sentence.index,
        wordIndex: activeWord
      });
    }
  };

  const startTicker = () => {
    if (wordTimerId) clearInterval(wordTimerId);
    tickWord();
    wordTimerId = setInterval(tickWord, 15);
  };

  audio.onloadedmetadata = () => {
    if (!timings && Number.isFinite(audio.duration) && audio.duration > 0) {
      timings = estimateWordTimings(sentence.text, sentence.words || [], audio.duration * 1000);
    }
  };

  audio.onended = () => {
    if (wordTimerId) {
      clearInterval(wordTimerId);
      wordTimerId = null;
    }
    if (activeSessionId !== sessionId) return;
    notifyBackground({
      type: 'OFFSCREEN_SENTENCE_ENDED',
      sessionId,
      sentenceIndex: sentence.index
    });
  };

  audio.onerror = () => {
    if (wordTimerId) {
      clearInterval(wordTimerId);
      wordTimerId = null;
    }
    if (activeSessionId !== sessionId) return;
    notifyBackground({
      type: 'OFFSCREEN_ERROR',
      sessionId,
      error: 'Erreur de lecture audio'
    });
  };

  audio.play().then(() => {
    if (activeSessionId !== sessionId) return;
    notifyBackground({
      type: 'OFFSCREEN_SENTENCE_PLAYING',
      sessionId,
      sentenceIndex: sentence.index,
      engineUsed: synth.engineUsed,
      voiceName: synth.voice,
      noticeKey: null
    });
    startTicker();
  }).catch((err) => {
    if (activeSessionId !== sessionId) return;
    notifyBackground({
      type: 'OFFSCREEN_ERROR',
      sessionId,
      error: `Lecture audio bloquée : ${err?.message || err}`
    });
  });
}

async function handleTestVoice({ lang, speed, settings, sampleText }) {
  stopCurrentAudio();
  const testText = sampleText || (
    lang === 'fr'
      ? "Bonjour! Je suis la voix québécoise de Fluovox. Bonne lecture et bon succès à l'école!"
      : "Hello! I am the English voice for Fluovox. You can adjust my reading speed anytime."
  );

  const sentence = { index: 0, text: testText, words: [] };
  // For an explicit test in Settings, do NOT silently fallback so the user sees real Azure/Local errors
  const testSettings = { ...settings, fallbackToWebSpeech: false };
  const engine = testSettings.engine || 'azure';

  if (engine === 'webspeech') {
    const ctrl = speakWithWebSpeech({ text: testText, words: [], lang, speed });
    webSpeechCtrl = ctrl;
    return { ok: true, engineUsed: 'webspeech' };
  }

  let result;
  if (engine === 'azure') {
    result = await synthesizeAzure({ text: testText, words: [], lang, speed, settings: testSettings });
  } else if (engine === 'local') {
    result = await synthesizeLocalAI({
      text: testText,
      lang,
      speed,
      settings: testSettings,
      onProgress: (prog) => {
        notifyBackground({
          type: 'OFFSCREEN_DOWNLOAD_PROGRESS',
          ...prog
        });
      }
    });
  } else {
    throw new Error(`Moteur inconnu: ${engine}`);
  }

  const url = URL.createObjectURL(result.audioBlob);
  const audio = new Audio(url);
  audioEl = audio;
  audio.onended = () => URL.revokeObjectURL(url);
  await audio.play();

  return {
    ok: true,
    engineUsed: result.engineUsed,
    voice: result.voice,
    exactTimings: result.exactTimings
  };
}

async function handleSpeakWord({ word, lang, speed, settings }) {
  const cleanWord = String(word || '').trim();
  if (!cleanWord) return { ok: false };

  if (previewAudioEl) {
    try {
      previewAudioEl.pause();
      previewAudioEl.src = '';
    } catch {
      // ignore
    }
    previewAudioEl = null;
  }

  const sentence = { index: 0, text: cleanWord, words: [] };
  const synth = await synthesizeWithSelectedEngine({ sentence, lang, speed, settings });

  if (synth.useWebSpeech) {
    speakWithWebSpeech({ text: cleanWord, words: [], lang, speed });
    return { ok: true, engineUsed: 'webspeech' };
  }

  const audio = new Audio(synth.objectUrl);
  previewAudioEl = audio;
  const baseSpeed = synth.synthesizedSpeed || 1.0;
  audio.playbackRate = Math.max(0.5, Math.min(2.0, speed / baseSpeed));
  audio.preservesPitch = true;
  await audio.play();
  return { ok: true, engineUsed: synth.engineUsed };
}

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg?.target !== 'offscreen') return false;

  switch (msg.type) {
    case 'OFFSCREEN_PLAY_SENTENCE': {
      playSentenceCommand(msg);
      sendResponse({ ok: true });
      return false;
    }

    case 'OFFSCREEN_PAUSE': {
      isPaused = true;
      if (audioEl) audioEl.pause();
      if (webSpeechCtrl) webSpeechCtrl.pause();
      sendResponse({ ok: true });
      return false;
    }

    case 'OFFSCREEN_RESUME': {
      isPaused = false;
      if (audioEl) audioEl.play().catch(() => {});
      if (webSpeechCtrl) webSpeechCtrl.resume();
      sendResponse({ ok: true });
      return false;
    }

    case 'OFFSCREEN_STOP': {
      stopCurrentAudio();
      sendResponse({ ok: true });
      return false;
    }

    case 'OFFSCREEN_SET_SPEED': {
      const newSpeed = Number(msg.speed) || 1.0;
      if (audioEl && currentPlayMeta) {
        const ratio = newSpeed / (currentPlayMeta.synthesizedSpeed || 1.0);
        audioEl.playbackRate = Math.max(0.5, Math.min(2.0, ratio));
      }
      sendResponse({ ok: true });
      return false;
    }

    case 'OFFSCREEN_SPEAK_WORD': {
      handleSpeakWord(msg)
        .then((res) => sendResponse(res))
        .catch((err) => sendResponse({ ok: false, error: err?.message || String(err) }));
      return true;
    }

    case 'OFFSCREEN_TEST_VOICE': {
      handleTestVoice(msg)
        .then((res) => sendResponse(res))
        .catch((err) => sendResponse({ ok: false, error: err?.message || String(err) }));
      return true; // async response
    }

    case 'OFFSCREEN_LOCAL_STATUS': {
      getCachedLocalVoices()
        .then((res) => sendResponse(res))
        .catch((err) => sendResponse({ ok: false, cachedVoices: [], error: err?.message || String(err) }));
      return true;
    }

    case 'OFFSCREEN_CLEAR_LOCAL': {
      clearCachedLocalVoices()
        .then((res) => sendResponse(res))
        .catch((err) => sendResponse({ ok: false, error: err?.message || String(err) }));
      return true;
    }

    default:
      return false;
  }
});
