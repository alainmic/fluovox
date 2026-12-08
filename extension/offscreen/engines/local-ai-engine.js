/**
 * In-Browser Local AI TTS Engine (Piper VITS ONNX + eSpeak-NG WASM)
 *
 * Runs 100% locally inside Chrome with ZERO external server, ZERO Python, and
 * ZERO extra installs — works identically on Mac, Windows, GoogleBook, and Chromebook.
 *
 * Voice models (~18-60 MB) download once from Hugging Face into Chrome's permanent
 * Cache Storage and run completely offline thereafter.
 */

import { LOCAL_AI_VOICES } from '../../shared/config.js';
import { createPiperPhonemize } from '../../vendor/piper/piper-phonemize.js';

const HF_BASE = 'https://huggingface.co/diffusionstudio/piper-voices/resolve/main';
const CACHE_NAME = 'liseur-piper-models-v1';

const ALL_VOICES = [...LOCAL_AI_VOICES.fr, ...LOCAL_AI_VOICES.en];
const VOICE_PATH_MAP = Object.fromEntries(ALL_VOICES.map((v) => [v.id, v.path]));

// Cache active ONNX InferenceSessions in memory by voiceId
const activeSessions = new Map(); // voiceId -> Promise<{ session, config }>

function getVendorUrl(relPath) {
  if (typeof chrome !== 'undefined' && chrome.runtime?.getURL) {
    return chrome.runtime.getURL(`vendor/piper/${relPath}`);
  }
  return new URL(`../../vendor/piper/${relPath}`, import.meta.url).href;
}

function pcmFloatToWavBlob(samples, sampleRate) {
  const numSamples = samples.length;
  const buffer = new ArrayBuffer(44 + numSamples * 2);
  const view = new DataView(buffer);

  const writeStr = (offset, str) => {
    for (let i = 0; i < str.length; i++) view.setUint8(offset + i, str.charCodeAt(i));
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + numSamples * 2, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, 1, true); // Mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true); // Byte rate
  view.setUint16(32, 2, true); // Block align
  view.setUint16(34, 16, true); // 16-bit
  writeStr(36, 'data');
  view.setUint32(40, numSamples * 2, true);

  let offset = 44;
  for (let i = 0; i < numSamples; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    offset += 2;
  }

  return new Blob([buffer], { type: 'audio/wav' });
}

async function fetchAndCacheBinary(url, onProgress) {
  const cache = await caches.open(CACHE_NAME);
  const cached = await cache.match(url);
  if (cached) {
    return await cached.arrayBuffer();
  }

  const resp = await fetch(url);
  if (!resp.ok) {
    throw new Error(`Téléchargement modèle échoué (HTTP ${resp.status})`);
  }

  const total = Number(resp.headers.get('content-length') || 0);
  if (!resp.body || !onProgress) {
    const buf = await resp.arrayBuffer();
    await cache.put(url, new Response(buf.slice(0), { headers: { 'Content-Type': 'application/octet-stream' } }));
    return buf;
  }

  const reader = resp.body.getReader();
  const chunks = [];
  let loaded = 0;
  let lastReport = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    loaded += value.byteLength;
    const now = performance.now();
    if (now - lastReport > 120 || (total && loaded >= total)) {
      lastReport = now;
      const percent = total > 0 ? Math.min(100, Math.round((loaded / total) * 100)) : null;
      onProgress({ loaded, total, percent });
    }
  }

  const combined = new Uint8Array(loaded);
  let pos = 0;
  for (const chunk of chunks) {
    combined.set(chunk, pos);
    pos += chunk.byteLength;
  }

  await cache.put(url, new Response(combined.buffer.slice(0), { headers: { 'Content-Type': 'application/octet-stream' } }));
  return combined.buffer;
}

async function ensureVoiceSession(voiceId, onProgress) {
  const modelRelPath = VOICE_PATH_MAP[voiceId];
  if (!modelRelPath) {
    throw new Error(`Voix IA locale inconnue : ${voiceId}`);
  }

  if (activeSessions.has(voiceId)) {
    return await activeSessions.get(voiceId);
  }

  const loadPromise = (async () => {
    const ort = window.ort;
    if (!ort) {
      throw new Error('ONNX Runtime Web non chargé dans offscreen.html');
    }

    // Single-threaded WASM SIMD works on all devices without SharedArrayBuffer / COOP headers
    ort.env.wasm.numThreads = 1;
    ort.env.wasm.simd = true;
    ort.env.wasm.wasmPaths = getVendorUrl('');

    const configUrl = `${HF_BASE}/${modelRelPath}.json`;
    const modelUrl = `${HF_BASE}/${modelRelPath}`;

    const configBuf = await fetchAndCacheBinary(configUrl, null);
    const config = JSON.parse(new TextDecoder('utf-8').decode(configBuf));

    const modelBuf = await fetchAndCacheBinary(modelUrl, (prog) => {
      onProgress?.({ voiceId, ...prog });
    });

    const session = await ort.InferenceSession.create(modelBuf, {
      executionProviders: ['wasm']
    });

    return { session, config };
  })();

  activeSessions.set(voiceId, loadPromise);
  try {
    return await loadPromise;
  } catch (err) {
    activeSessions.delete(voiceId);
    throw err;
  }
}

async function phonemizeText(text, espeakVoice) {
  const input = JSON.stringify([{ text: text.trim() }]);
  const piperWasm = getVendorUrl('piper_phonemize.wasm');
  const piperData = getVendorUrl('piper_phonemize.data');

  return await new Promise(async (resolve, reject) => {
    let resolved = false;
    try {
      const mod = await createPiperPhonemize({
        print: (line) => {
          if (resolved) return;
          try {
            const parsed = JSON.parse(line);
            if (Array.isArray(parsed?.phoneme_ids)) {
              resolved = true;
              resolve(parsed.phoneme_ids);
            }
          } catch {
            // ignore non-JSON stdout lines
          }
        },
        printErr: (msg) => {
          console.warn('[Liseur Piper]', msg);
        },
        locateFile: (file) => {
          if (file.endsWith('.wasm')) return piperWasm;
          if (file.endsWith('.data')) return piperData;
          return file;
        }
      });

      mod.callMain([
        '-l',
        espeakVoice,
        '--input',
        input,
        '--espeak_data',
        '/espeak-ng-data'
      ]);

      if (!resolved) {
        reject(new Error('Phonétisation Piper sans sortie'));
      }
    } catch (err) {
      if (!resolved) reject(err);
    }
  });
}

/**
 * Synthesize one sentence 100% locally inside Chrome via Piper VITS ONNX/WASM.
 */
export async function synthesizeLocalAI({ text, lang, speed, settings, onProgress }) {
  const voiceId = lang === 'fr'
    ? (settings.localVoiceFr || 'fr_FR-siwis-medium')
    : (settings.localVoiceEn || 'en_US-lessac-medium');

  const { session, config } = await ensureVoiceSession(voiceId, onProgress);
  const phonemeIds = await phonemizeText(text, config.espeak?.voice || (lang === 'fr' ? 'fr-fr' : 'en-us'));

  if (!phonemeIds.length) {
    throw new Error('Aucun phonème généré pour cette phrase');
  }

  const ort = window.ort;
  const clampedSpeed = Math.max(0.5, Math.min(2.0, Number(speed) || 1.0));
  const sampleRate = config.audio?.sample_rate || 22050;
  const noiseScale = config.inference?.noise_scale ?? 0.667;
  // Piper VITS length_scale is inverse to speech speed (larger = slower, smaller = faster)
  const baseLengthScale = config.inference?.length_scale ?? 1.0;
  const lengthScale = baseLengthScale / clampedSpeed;
  const noiseW = config.inference?.noise_w ?? 0.8;

  const bigIntIds = BigInt64Array.from(phonemeIds.map((id) => BigInt(id)));
  const feeds = {
    input: new ort.Tensor('int64', bigIntIds, [1, bigIntIds.length]),
    input_lengths: new ort.Tensor('int64', BigInt64Array.from([BigInt(bigIntIds.length)]), [1]),
    scales: new ort.Tensor('float32', Float32Array.from([noiseScale, lengthScale, noiseW]), [3])
  };

  if (config.speaker_id_map && Object.keys(config.speaker_id_map).length > 0) {
    feeds.sid = new ort.Tensor('int64', BigInt64Array.from([0n]), [1]);
  }

  const outputs = await session.run(feeds);
  const pcm = outputs.output?.data;
  if (!pcm || !pcm.length) {
    throw new Error('Audio vide retourné par Piper ONNX');
  }

  const audioBlob = pcmFloatToWavBlob(pcm, sampleRate);
  return {
    audioBlob,
    wordTimings: null, // Synchronized smoothly from exact decoded WAV duration
    exactTimings: false,
    engineUsed: 'local',
    voice: voiceId,
    synthesizedSpeed: clampedSpeed
  };
}

/**
 * Inspect which Piper voice models are already cached offline in Chrome.
 */
export async function getCachedLocalVoices() {
  try {
    const cache = await caches.open(CACHE_NAME);
    const keys = await cache.keys();
    const urls = new Set(keys.map((r) => r.url));
    const cachedIds = [];
    for (const v of ALL_VOICES) {
      if (urls.has(`${HF_BASE}/${v.path}`)) {
        cachedIds.push(v.id);
      }
    }
    return { ok: true, cachedVoices: cachedIds };
  } catch (err) {
    return { ok: false, cachedVoices: [], error: err?.message || String(err) };
  }
}

export async function clearCachedLocalVoices() {
  activeSessions.clear();
  await caches.delete(CACHE_NAME);
  return { ok: true };
}
