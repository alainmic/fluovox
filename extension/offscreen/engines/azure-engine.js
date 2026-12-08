/**
 * Azure Neural TTS Engine (Default)
 *
 * Uses the vendored official Microsoft Cognitive Services Speech SDK over WebSocket
 * with `audioConfig = null` so audio is returned as an in-memory MP3 Blob alongside
 * exact millisecond `wordBoundary` timestamps for drift-free karaoke highlighting.
 *
 * Includes a REST API fallback in case WebSocket connections are restricted on a network.
 */

import { mapWordBoundariesToTokens } from '../../shared/text-cleaner.js';

function escapeXml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function speedToSsmlRate(speed) {
  const clamped = Math.max(0.5, Math.min(2.0, Number(speed) || 1.0));
  const pct = Math.round((clamped - 1.0) * 100);
  if (pct === 0) return '0%';
  return pct > 0 ? `+${pct}%` : `${pct}%`;
}

export function buildAzureSsml({ text, voice, locale, speed }) {
  const rate = speedToSsmlRate(speed);
  const xmlLang = locale || (voice?.startsWith('fr-') ? 'fr-CA' : 'en-CA');
  return [
    `<speak version="1.0" xmlns="http://www.w3.org/2001/10/synthesis" xml:lang="${xmlLang}">`,
    `  <voice name="${escapeXml(voice)}">`,
    `    <lang xml:lang="${xmlLang}">`,
    `      <prosody rate="${rate}">${escapeXml(text)}</prosody>`,
    `    </lang>`,
    `  </voice>`,
    `</speak>`
  ].join('\n');
}

/**
 * Synthesize one sentence via Azure Speech SDK (WebSocket -> Audio Blob + Word Boundaries).
 * Returns `{ audioBlob, wordTimings, engineUsed: 'azure', voice, synthesizedSpeed }`.
 */
export async function synthesizeAzure({ text, words, lang, speed, settings }) {
  const primaryKey = (settings.azureKey || '').trim();
  const backupKey = (settings.azureKeyBackup || '').trim();
  const region = (settings.azureRegion || 'canadacentral').trim();
  if (!primaryKey && !backupKey) {
    throw new Error('AZURE_KEY_MISSING');
  }

  const voice = lang === 'fr'
    ? (settings.azureVoiceFr || 'fr-CA-SylvieNeural')
    : (settings.azureVoiceEn || 'en-CA-ClaraNeural');
  const locale = voice.split('-').slice(0, 2).join('-') || (lang === 'fr' ? 'fr-CA' : 'en-CA');
  const ssml = buildAzureSsml({ text, voice, locale, speed });

  const keysToTry = [primaryKey, backupKey].filter((k, i, arr) => k && arr.indexOf(k) === i);
  let lastErr = null;

  for (const key of keysToTry) {
    // Try official Speech SDK (gives exact millisecond word boundaries!)
    if (typeof window !== 'undefined' && window.SpeechSDK) {
      try {
        return await synthesizeViaSdk({ ssml, words, key, region, voice, speed });
      } catch (sdkErr) {
        console.warn('[Fluovox] Azure SDK WebSocket failed:', sdkErr);
        const msg = String(sdkErr?.message || sdkErr || '');
        if (/401|403|Authentication|Unauthorized|Invalid/i.test(msg)) {
          lastErr = sdkErr;
          continue; // Try backup key if available
        }
      }
    }

    // Fallback to Azure TTS REST endpoint (audio only; word timings estimated from duration)
    try {
      return await synthesizeViaRest({ ssml, key, region, voice, speed });
    } catch (restErr) {
      lastErr = restErr;
      const msg = String(restErr?.message || restErr || '');
      if (!/401|403/.test(msg)) {
        throw restErr;
      }
    }
  }

  throw lastErr || new Error('Azure synthesis failed');
}

function synthesizeViaSdk({ ssml, words, key, region, voice, speed }) {
  return new Promise((resolve, reject) => {
    const SpeechSDK = window.SpeechSDK;
    let synthesizer;
    try {
      const speechConfig = SpeechSDK.SpeechConfig.fromSubscription(key, region);
      speechConfig.speechSynthesisVoiceName = voice;
      speechConfig.speechSynthesisOutputFormat =
        SpeechSDK.SpeechSynthesisOutputFormat.Audio24Khz96KBitRateMonoMp3;
      if (SpeechSDK.PropertyId?.SpeechServiceResponse_RequestWordBoundary !== undefined) {
        speechConfig.setProperty(SpeechSDK.PropertyId.SpeechServiceResponse_RequestWordBoundary, 'true');
      }

      // null audioConfig -> synthesize to memory (result.audioData) without auto-playing
      synthesizer = new SpeechSDK.SpeechSynthesizer(speechConfig, null);
    } catch (err) {
      reject(err);
      return;
    }

    const rawBoundaries = [];
    synthesizer.wordBoundary = (_sender, event) => {
      // In SpeechSDK v1.42+, SpeechSynthesisBoundaryType.Word === "WordBoundary"
      const bt = event.boundaryType;
      const isWord =
        bt === undefined ||
        bt === 0 ||
        bt === 'Word' ||
        bt === 'WordBoundary' ||
        (SpeechSDK.SpeechSynthesisBoundaryType && bt === SpeechSDK.SpeechSynthesisBoundaryType.Word);
      if (isWord) {
        rawBoundaries.push({
          text: event.text,
          audioOffsetMs: (event.audioOffset || 0) / 10000,
          durationMs: (event.duration || 0) / 10000
        });
      }
    };

    const cleanup = () => {
      try {
        synthesizer.close();
      } catch {
        // ignore
      }
    };

    synthesizer.speakSsmlAsync(
      ssml,
      (result) => {
        if (result.reason === SpeechSDK.ResultReason.SynthesizingAudioCompleted && result.audioData) {
          const audioBlob = new Blob([result.audioData], { type: 'audio/mpeg' });
          const wordTimings = mapWordBoundariesToTokens(words || [], rawBoundaries);
          cleanup();
          resolve({
            audioBlob,
            wordTimings,
            exactTimings: wordTimings.length > 0,
            engineUsed: 'azure',
            voice,
            synthesizedSpeed: speed
          });
        } else {
          const details = result.errorDetails || `Azure synthesis canceled (reason ${result.reason})`;
          cleanup();
          reject(new Error(details));
        }
      },
      (error) => {
        cleanup();
        reject(new Error(String(error || 'Azure synthesis error')));
      }
    );
  });
}

async function synthesizeViaRest({ ssml, key, region, voice, speed }) {
  const endpoint = `https://${region}.tts.speech.microsoft.com/cognitiveservices/v1`;
  const resp = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Ocp-Apim-Subscription-Key': key,
      'Content-Type': 'application/ssml+xml',
      'X-Microsoft-OutputFormat': 'audio-24khz-96kbitrate-mono-mp3',
      'User-Agent': 'Fluovox/1.0'
    },
    body: ssml
  });

  if (!resp.ok) {
    const errText = await resp.text().catch(() => '');
    throw new Error(`Azure HTTP ${resp.status}: ${errText || resp.statusText}`);
  }

  const audioBuffer = await resp.arrayBuffer();
  const audioBlob = new Blob([audioBuffer], { type: 'audio/mpeg' });
  return {
    audioBlob,
    wordTimings: null, // Caller estimates from audio.duration
    exactTimings: false,
    engineUsed: 'azure',
    voice,
    synthesizedSpeed: speed
  };
}
