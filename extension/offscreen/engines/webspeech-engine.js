/**
 * Zero-Setup Offline Fallback Engine: macOS / Browser Web Speech API
 *
 * On macOS Apple Silicon, automatically prioritizes Apple's high-quality Quebec French
 * voices (Amélie Premium / Enhanced, Nicolas Enhanced, Siri) and crisp English voices
 * (Ava, Samantha, Karen, Daniel) while firing native `onboundary` events for word highlighting.
 */

import { estimateWordTimings } from '../../shared/text-cleaner.js';

const PREFERRED_FR_CA = [
  'amélie (premium)',
  'amelie (premium)',
  'amélie (enhanced)',
  'amelie (enhanced)',
  'amélie',
  'amelie',
  'nicolas (enhanced)',
  'nicolas',
  'chantal',
  'siri'
];

const PREFERRED_EN = [
  'ava (premium)',
  'ava (enhanced)',
  'samantha (enhanced)',
  'samantha',
  'allison',
  'karen',
  'daniel',
  'alex'
];

function waitForVoices(timeoutMs = 1500) {
  return new Promise((resolve) => {
    const existing = window.speechSynthesis.getVoices();
    if (existing && existing.length > 0) {
      resolve(existing);
      return;
    }
    let settled = false;
    const done = () => {
      if (settled) return;
      settled = true;
      resolve(window.speechSynthesis.getVoices() || []);
    };
    window.speechSynthesis.onvoiceschanged = done;
    setTimeout(done, timeoutMs);
  });
}

export async function pickBestSystemVoice(lang = 'fr') {
  const voices = await waitForVoices();
  if (!voices.length) return null;

  const lower = (s) => String(s || '').toLowerCase();

  if (lang === 'fr') {
    const frCaVoices = voices.filter((v) => lower(v.lang).startsWith('fr-ca') || lower(v.lang) === 'fr_ca');
    for (const pref of PREFERRED_FR_CA) {
      const hit = frCaVoices.find((v) => lower(v.name).includes(pref));
      if (hit) return hit;
    }
    if (frCaVoices.length) return frCaVoices[0];

    const anyFr = voices.filter((v) => lower(v.lang).startsWith('fr'));
    for (const pref of PREFERRED_FR_CA) {
      const hit = anyFr.find((v) => lower(v.name).includes(pref));
      if (hit) return hit;
    }
    return anyFr[0] || voices[0];
  }

  // English
  const enVoices = voices.filter((v) => lower(v.lang).startsWith('en'));
  for (const pref of PREFERRED_EN) {
    const hit = enVoices.find((v) => lower(v.name).includes(pref));
    if (hit) return hit;
  }
  const enCa = enVoices.find((v) => lower(v.lang).startsWith('en-ca'));
  return enCa || enVoices[0] || voices[0];
}

/**
 * Play one sentence using Web Speech API with word-boundary callbacks.
 * Returns a controller `{ stop, pause, resume, setSpeed }` and a `finished` Promise.
 */
export function speakWithWebSpeech({ text, words, lang, speed, onWord, onStart }) {
  let cancelled = false;
  let activeUtterance = null;
  let fallbackTimer = null;
  let gotNativeBoundary = false;
  let paused = false;
  let elapsedBeforePauseMs = 0;
  let startWallMs = 0;

  const stopFallbackTimer = () => {
    if (fallbackTimer) {
      clearInterval(fallbackTimer);
      fallbackTimer = null;
    }
  };

  const finished = new Promise(async (resolve, reject) => {
    try {
      window.speechSynthesis.cancel();
      const voice = await pickBestSystemVoice(lang);
      if (cancelled) {
        resolve({ cancelled: true });
        return;
      }

      const utter = new SpeechSynthesisUtterance(text);
      activeUtterance = utter;
      if (voice) {
        utter.voice = voice;
        utter.lang = voice.lang;
      } else {
        utter.lang = lang === 'fr' ? 'fr-CA' : 'en-CA';
      }
      const rate = Math.max(0.5, Math.min(2.0, Number(speed) || 1.0));
      utter.rate = rate;

      // Estimate natural sentence duration (~155 WPM / ~13.5 chars/sec scaled by rate)
      // Used ONLY if the platform's WebSpeech engine (e.g. Android/GoogleBook/Linux)
      // does not emit native `onboundary` events.
      const estDurationMs = Math.max(
        400,
        ((Math.max(1, text.length) / 13.5) * 1000) / rate
      );
      const fallbackTimings = estimateWordTimings(text, words || [], estDurationMs);
      let lastFallbackWord = -1;

      const startFallbackTicker = () => {
        if (!fallbackTimings.length || gotNativeBoundary) return;
        stopFallbackTimer();
        startWallMs = performance.now();
        fallbackTimer = setInterval(() => {
          if (cancelled || paused || gotNativeBoundary) return;
          const nowMs = elapsedBeforePauseMs + (performance.now() - startWallMs);
          // Give native `onboundary` a 160ms head start on first word before taking over
          if (lastFallbackWord === -1 && nowMs < 160) {
            onWord?.(0);
            lastFallbackWord = 0;
            return;
          }
          let activeWord = 0;
          for (let i = 0; i < fallbackTimings.length; i++) {
            if (nowMs >= fallbackTimings[i].startMs) {
              activeWord = fallbackTimings[i].wordIndex;
            } else {
              break;
            }
          }
          if (activeWord !== lastFallbackWord) {
            lastFallbackWord = activeWord;
            onWord?.(activeWord);
          }
        }, 30);
      };

      utter.onstart = () => {
        if (cancelled) return;
        onStart?.({ voiceName: voice?.name || utter.lang });
        startFallbackTicker();
      };

      utter.onboundary = (event) => {
        if (cancelled) return;
        if (event.name === 'word' || event.name === undefined) {
          gotNativeBoundary = true;
          stopFallbackTimer();
          const charIdx = event.charIndex;
          const idx = words.findIndex((w) => charIdx >= w.start && charIdx < w.end);
          if (idx !== -1) {
            onWord?.(idx);
          } else {
            const nearest = words.findIndex((w) => w.start >= charIdx);
            if (nearest !== -1) onWord?.(nearest);
          }
        }
      };

      utter.onend = () => {
        stopFallbackTimer();
        resolve({ cancelled });
      };

      utter.onerror = (event) => {
        stopFallbackTimer();
        if (cancelled || event.error === 'canceled' || event.error === 'interrupted') {
          resolve({ cancelled: true });
        } else {
          reject(new Error(`WebSpeech error: ${event.error}`));
        }
      };

      window.speechSynthesis.speak(utter);
    } catch (err) {
      stopFallbackTimer();
      reject(err);
    }
  });

  return {
    finished,
    pause() {
      if (!paused) {
        paused = true;
        elapsedBeforePauseMs += Math.max(0, performance.now() - startWallMs);
      }
      try {
        window.speechSynthesis.pause();
      } catch {
        // ignore
      }
    },
    resume() {
      if (paused) {
        paused = false;
        startWallMs = performance.now();
      }
      try {
        window.speechSynthesis.resume();
      } catch {
        // ignore
      }
    },
    stop() {
      cancelled = true;
      activeUtterance = null;
      stopFallbackTimer();
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore
      }
    }
  };
}
