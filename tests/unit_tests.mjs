/**
 * Fluovox — Production Unit Test Suite
 *
 * Run with:
 *   node --test tests/unit_tests.mjs
 *   node --test --experimental-test-coverage tests/unit_tests.mjs
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

import {
  cleanTextForSpeech,
  splitIntoSentences,
  tokenizeWords,
  mapWordBoundariesToTokens,
  estimateWordTimings
} from '../extension/shared/text-cleaner.js';
import {
  extractSpatialBlocks,
  mapSentencesToWordBoxes,
  findBlockAtPoint,
  orderTextContentSpatially,
  extractMarginPageNumber,
  parsePrintedToc,
  computePrintedPageOffset
} from '../extension/shared/pdf-layout.js';
import {
  extractGoogleDriveFileId,
  inferPdfTitle,
  isPdfTab,
  resolvePdfOpenTarget,
  unwrapChromeNativePdfUrl
} from '../extension/shared/pdf-url.js';
import { buildLibraryId, formatBytes } from '../extension/shared/pdf-library.js';
import {
  normalizeAnnotation,
  getAnnotatedPageNumbers,
  countAnnotations,
  saveWorkbookAnnotations,
  loadWorkbookAnnotations,
  deleteWorkbookAnnotations
} from '../extension/shared/pdf-annotations.js';
import {
  hexToRgbComponents,
  sanitizeForWinAnsi,
  viewportPointToPdf,
  parsePageRangeInput,
  exportAnnotatedPdfBytes
} from '../extension/shared/pdf-export.js';
import { PDFDocument, degrees } from '../extension/vendor/pdf-lib/pdf-lib.esm.min.js';
import { detectLanguage } from '../extension/shared/lang-detect.js';
import {
  AZURE_VOICES,
  DEFAULT_SETTINGS,
  applyManagedPolicy,
  getPlatformShortcuts,
  isMacPlatform,
  resolveIsDarkMode,
  applyDocumentTheme,
  clampCollapsedOpacity,
  loadSettings,
  saveSettings,
  t
} from '../extension/shared/config.js';
import { getWordCue } from '../extension/shared/homophones.js';
import { PhoneticPredictor } from '../extension/shared/phonetic-predictor.js';
import {
  speedToSsmlRate,
  buildAzureSsml,
  synthesizeAzure
} from '../extension/offscreen/engines/azure-engine.js';
import {
  pickBestSystemVoice,
  speakWithWebSpeech
} from '../extension/offscreen/engines/webspeech-engine.js';
import {
  readRequiredEnv,
  exchangeRefreshToken,
  uploadPackage,
  waitForUploadCompletion,
  publishItem,
  fetchItemStatus
} from '../scripts/cws-publish.mjs';

const lexiconRaw = JSON.parse(
  fs.readFileSync(new URL('../extension/shared/lexicon.json', import.meta.url), 'utf8')
);
const predictor = new PhoneticPredictor();
await predictor.ensureLoaded(async () => lexiconRaw);

// =========================================================================
// 1. TEXT CLEANER, HEADING DETECTION & SENTENCE SPLITTER
// =========================================================================

test('cleanTextForSpeech handles empty, null, zero-width, soft-hyphens, and URLs', () => {
  assert.equal(cleanTextForSpeech(''), '');
  assert.equal(cleanTextForSpeech(null), '');
  assert.equal(cleanTextForSpeech('Bon\u200Bjour\u00AD\u00A0tout\r\nle monde!'), 'Bonjour tout le monde!');
  assert.equal(
    cleanTextForSpeech('Voir https://www.quebec.ca/education/aide?tab=1 pour info.'),
    'Voir quebec.ca pour info.'
  );
});

test('cleanTextForSpeech joins PDF hyphenated line wraps and preserves paragraph breaks', () => {
  assert.equal(
    cleanTextForSpeech('La com-\npréhension de lec-\nture est importante.'),
    'La compréhension de lecture est importante.'
  );
  assert.equal(
    cleanTextForSpeech('Première ligne\ndu paragraphe un.\n\nDeuxième\nparagraphe.'),
    'Première ligne du paragraphe un.\n\nDeuxième paragraphe.'
  );
});

test('splitIntoSentences separates headings without periods, bullets, and complete lines', () => {
  const heading = splitIntoSentences("Les baleines du Saint-Laurent\nAujourd'hui en classe de sciences, nous explorons le fleuve.");
  assert.equal(heading.length, 2);
  assert.equal(heading[0].text, 'Les baleines du Saint-Laurent');
  assert.equal(heading[0].paragraphIndex, 0);
  assert.equal(heading[1].paragraphIndex, 1);

  const bullets = splitIntoSentences("Points importants\n• Lire lentement\n• Écouter la voix\n1. Relire sa phrase");
  assert.equal(bullets.length, 4);

  const completedLines = splitIntoSentences("Première phrase complète.\nDeuxième phrase sur nouvelle ligne.");
  assert.equal(completedLines.length, 2);
});

test('splitIntoSentences keeps wrapped prose lines before proper nouns joined', () => {
  const raw = "Aujourd'hui en classe de sciences, nous explorons le fleuve\nSaint-Laurent et les baleines.";
  const sents = splitIntoSentences(raw);
  assert.equal(sents.length, 1);
  assert.equal(sents[0].text, "Aujourd'hui en classe de sciences, nous explorons le fleuve Saint-Laurent et les baleines.");
});

test('splitIntoSentences respects abbreviations, initials, decimals, ellipses, and quotes', () => {
  const text = 'M. Tremblay et J. K. Rowling habitent au 3.14 boul. Saint-Laurent. Attends... « Oui! » dit-il?';
  const sents = splitIntoSentences(text);
  assert.equal(sents.length, 3);
  assert.equal(sents[0].text, 'M. Tremblay et J. K. Rowling habitent au 3.14 boul. Saint-Laurent.');
  assert.equal(sents[1].text, 'Attends...');
  assert.equal(sents[2].text, '« Oui! » dit-il?');
  assert.deepEqual(splitIntoSentences('   '), []);
});

test('splitIntoSentences splits overlong unpunctuated sentences gracefully', () => {
  const longClause = Array.from({ length: 40 }, (_, i) => `mot${i}`).join(' ') + '; ' +
    Array.from({ length: 40 }, (_, i) => `suite${i}`).join(' ');
  const sents = splitIntoSentences(longClause);
  assert.ok(sents.length >= 2, `Expected long sentence split into >=2 chunks, got ${sents.length}`);
  for (const s of sents) {
    assert.ok(s.text.length <= 330, `Chunk too long: ${s.text.length}`);
  }
});

test('tokenizeWords, mapWordBoundariesToTokens, and estimateWordTimings handle contractions & edge cases', () => {
  const tokens = tokenizeWords("Aujourd'hui, l'école peut-être fermée!");
  assert.deepEqual(tokens.map((w) => w.text), ["Aujourd'hui", "l'école", 'peut-être', 'fermée']);

  const words = tokenizeWords("L'école est très belle.");
  const mapped = mapWordBoundariesToTokens(words, [
    { text: "L'", audioOffsetMs: 50, durationMs: 80 },
    { text: 'école', audioOffsetMs: 130, durationMs: 220 },
    { text: ',', audioOffsetMs: 350, durationMs: 10 },
    { text: 'est', audioOffsetMs: 360, durationMs: 110 },
    { text: 'très', audioOffsetMs: 480, durationMs: 160 },
    { text: 'belle', audioOffsetMs: 650, durationMs: 240 }
  ]);
  assert.deepEqual(mapped.map((m) => m.wordIndex), [0, 0, 1, 2, 3]);
  assert.deepEqual(mapWordBoundariesToTokens([], []), []);

  const sent = 'Bonjour, comment vas-tu aujourd’hui?';
  const w2 = tokenizeWords(sent);
  const timings = estimateWordTimings(sent, w2, 2000);
  assert.equal(timings.length, w2.length);
  const last = timings[timings.length - 1];
  assert.ok(Math.abs(last.startMs + last.durationMs - 2000) < 0.01);
  assert.deepEqual(estimateWordTimings(sent, w2, 0), []);
});

// =========================================================================
// 2. LANGUAGE DETECTION
// =========================================================================

test('detectLanguage identifies French, English, contractions, and empty/neutral fallbacks', () => {
  assert.equal(detectLanguage("Bonjour! Aujourd'hui, nous lisons une histoire en classe.").lang, 'fr');
  assert.equal(detectLanguage("Je suis dans la maison avec mon ami pour faire mes devoirs.").lang, 'fr');
  assert.equal(detectLanguage("C'est vraiment plus facile quand la voix est claire.").lang, 'fr');
  assert.equal(detectLanguage("The students are reading an interesting story about science.").lang, 'en');
  assert.equal(detectLanguage("I don't think we should skip this chapter.").lang, 'en');
  assert.equal(detectLanguage("They're walking through the forest quickly.").lang, 'en');

  const empty = detectLanguage('', 'en');
  assert.equal(empty.lang, 'en');
  assert.equal(empty.confidence, 0);

  const digits = detectLanguage('12345 67890', 'fr');
  assert.equal(digits.lang, 'fr');
  assert.equal(digits.confidence, 0);
});

// =========================================================================
// 3. PHONETIC PREDICTOR & HOMOPHONE VISUAL CUES
// =========================================================================

test('French phonetic predictor resolves classic dysorthography spellings at #1', () => {
  const cases = [
    ['farmasi', 'pharmacie'],
    ['wazo', 'oiseau'],
    ['oizo', 'oiseau'],
    ['bato', 'bateau'],
    ['kestion', 'question'],
    ['boku', 'beaucoup'],
    ['elefan', 'éléphant'],
    ['ojordui', "aujourd'hui"]
  ];
  for (const [typed, expected] of cases) {
    const res = predictor.predict(typed, 'fr', 5);
    assert.equal(res[0]?.word, expected, `Expected "${typed}" -> "${expected}", got "${res[0]?.word}"`);
  }
});

test('Phonetic predictor preserves casing, handles prefixes, single chars, and gibberish safely', () => {
  assert.equal(predictor.predict('Bato', 'fr', 3)[0]?.displayWord, 'Bateau');
  assert.equal(predictor.predict('BATO', 'fr', 3)[0]?.displayWord, 'BATEAU');
  assert.ok(predictor.predict('farm', 'fr', 5).some((r) => r.word === 'pharmacie'));
  assert.ok(predictor.predict('e', 'fr', 5).length > 0);
  assert.deepEqual(predictor.predict('', 'fr', 5), []);
  assert.deepEqual(predictor.predict('!!!', 'fr', 5), []);
  assert.deepEqual(predictor.predict('zxqwkjhg', 'fr', 5), []);
});

test('Homophone visual cues work for FR ver/verre/vert/vers, EN their/there/they\'re, and curly quotes', () => {
  const frRes = predictor.predict('ver', 'fr', 6);
  const frWords = frRes.map((r) => r.word);
  for (const h of ['ver', 'verre', 'vert', 'vers']) {
    assert.ok(frWords.includes(h), `Missing "${h}" in ${frWords.join(', ')}`);
  }
  assert.ok(getWordCue('c’est', 'fr')?.icon);
  assert.ok(getWordCue('they’re', 'en')?.clue);
  assert.equal(getWordCue('', 'fr'), null);

  const enCases = [
    ['bikoz', 'because'],
    ['frend', 'friend'],
    ['woter', 'water'],
    ['nolij', 'knowledge'],
    ['byutiful', 'beautiful'],
    ['tomoro', 'tomorrow']
  ];
  for (const [typed, expected] of enCases) {
    assert.equal(predictor.predict(typed, 'en', 5)[0]?.word, expected);
  }
  const homophones = predictor.predict('their', 'en', 6).map((r) => r.word);
  assert.ok(homophones.includes('their') && homophones.includes('there') && homophones.includes("they're"));
});

test('Lexicon safety check: school wordlists exclude profanity', () => {
  const frSet = new Set(lexiconRaw.fr.split(' '));
  const enSet = new Set(lexiconRaw.en.split(' '));
  for (const bad of ['putain', 'merde', 'tabarnak', 'connard']) {
    assert.equal(frSet.has(bad), false, `Profanity found in FR lexicon: ${bad}`);
  }
  for (const bad of ['fuck', 'shit', 'bitch', 'asshole']) {
    assert.equal(enSet.has(bad), false, `Profanity found in EN lexicon: ${bad}`);
  }
});

// =========================================================================
// 4. CONFIG, ENTERPRISE MANAGED POLICIES & STORAGE MIGRATION
// =========================================================================

test('Config defaults, i18n copy shortcut substitution, and managed policy enforcement', async () => {
  assert.equal(DEFAULT_SETTINGS.engine, 'azure');
  assert.equal(DEFAULT_SETTINGS.azureVoiceFr, 'fr-CA-SylvieNeural');
  assert.equal(DEFAULT_SETTINGS.speedFr, 1.0);
  assert.equal(DEFAULT_SETTINGS.speedEn, 0.85);
  assert.equal(DEFAULT_SETTINGS.uiTheme, 'auto');
  assert.equal(DEFAULT_SETTINGS.collapsedBarOpacity, 0.55);
  assert.equal(clampCollapsedOpacity(0.55), 0.55);
  assert.equal(clampCollapsedOpacity(0.05), 0.2);
  assert.equal(clampCollapsedOpacity(1.5), 1);
  assert.equal(clampCollapsedOpacity('invalid'), 0.55);
  assert.equal(resolveIsDarkMode('dark'), true);
  assert.equal(resolveIsDarkMode('light'), false);
  const fakeRoot = { attrs: {}, setAttribute(k, v) { this.attrs[k] = v; }, removeAttribute(k) { delete this.attrs[k]; } };
  applyDocumentTheme('dark', fakeRoot);
  assert.equal(fakeRoot.attrs['data-theme'], 'dark');
  applyDocumentTheme('auto', fakeRoot);
  assert.equal(fakeRoot.attrs['data-theme'], undefined);
  applyDocumentTheme('auto', fakeRoot, true);
  assert.equal(fakeRoot.attrs['data-theme'], 'dark');
  applyDocumentTheme('light', fakeRoot, true);
  assert.equal(fakeRoot.attrs['data-theme'], 'light');
  assert.ok(AZURE_VOICES.fr.some((v) => v.id === 'fr-CA-SylvieNeural' && v.locale === 'fr-CA'));

  const keys = getPlatformShortcuts();
  assert.equal(typeof isMacPlatform(), 'boolean');
  assert.ok(t('gdocsHint', 'fr').includes(keys.copy));
  assert.ok(t('gdocsHint', 'en').includes(keys.copy));

  const classroom = applyManagedPolicy(DEFAULT_SETTINGS, {
    azureKey: 'SCHOOL_KEY',
    azureKeyBackup: 'SCHOOL_BACKUP',
    azureRegion: 'canadacentral',
    lockAzureConfig: true,
    defaultUiLanguage: 'en',
    defaultSpeedFr: 0.95,
    defaultSpeedEn: 0.8,
    defaultAzureVoiceFr: 'fr-CA-ThierryNeural',
    defaultAzureVoiceEn: 'en-US-JennyNeural'
  });
  assert.equal(classroom.azureKey, 'SCHOOL_KEY');
  assert.equal(classroom.uiLanguage, 'en');
  assert.equal(classroom.speedFr, 0.95);
  assert.equal(classroom._managed.lockAzureConfig, true);

  const exam = applyManagedPolicy(DEFAULT_SETTINGS, {
    engine: 'azure',
    allowedEngines: ['local', 'webspeech'],
    lockEngine: true,
    forceDisableWritingAssist: true
  });
  assert.equal(exam.engine, 'local'); // clamped to allowed offline engine!
  assert.equal(exam.enableWritingAssist, false);
  assert.equal(exam._managed.forceDisableWritingAssist, true);

  // Test loadSettings & saveSettings with mocked chrome.storage (including legacy migration & locked-key protection)
  let localStore = { liseurSettings: { localVoiceFr: 'quebec', localVoiceEn: 'af_heart', speedFr: 1.1 } };
  const managedStore = { azureKey: 'LOCKED_SCHOOL_KEY', azureRegion: 'canadacentral', lockAzureConfig: true };
  globalThis.chrome = {
    storage: {
      local: {
        get: async () => localStore,
        set: async (obj) => { localStore = obj; }
      },
      managed: {
        get: async () => managedStore
      }
    }
  };

  try {
    const loaded = await loadSettings();
    assert.equal(loaded.localVoiceFr, 'fr_FR-siwis-medium'); // migrated from legacy 'quebec'
    assert.equal(loaded.localVoiceEn, 'en_US-lessac-medium'); // migrated from legacy 'af_heart'
    assert.equal(loaded.azureKey, 'LOCKED_SCHOOL_KEY');

    // Attempt to overwrite locked school key -> must be blocked!
    const saved = await saveSettings({ azureKey: 'STUDENT_OVERRIDE', speedFr: 1.25 });
    assert.equal(saved.azureKey, 'LOCKED_SCHOOL_KEY');
    assert.equal(saved.speedFr, 1.25);
  } finally {
    delete globalThis.chrome;
  }
});

// =========================================================================
// 5. AZURE NEURAL TTS ENGINE (SDK WORDBOUNDARY, KEY FAILOVER & REST FALLBACK)
// =========================================================================

test('Azure SSML escapes XML and formats speed rates cleanly', () => {
  assert.equal(speedToSsmlRate(1.0), '0%');
  assert.equal(speedToSsmlRate(0.85), '-15%');
  assert.equal(speedToSsmlRate(1.2), '+20%');

  const ssml = buildAzureSsml({
    text: '1 < 2 & "Bonjour"',
    voice: 'fr-CA-SylvieNeural',
    locale: 'fr-CA',
    speed: 0.9
  });
  assert.ok(ssml.includes('fr-CA-SylvieNeural'));
  assert.ok(ssml.includes('<lang xml:lang="fr-CA">'));
  assert.ok(ssml.includes('rate="-10%"'));
  assert.ok(ssml.includes('1 &lt; 2 &amp; &quot;Bonjour&quot;'));
});

test('synthesizeAzure captures SDK WordBoundary timestamps, fails over Key 1 -> Key 2, and falls back to REST', async () => {
  await assert.rejects(
    () => synthesizeAzure({ text: 'Test', words: [], lang: 'fr', speed: 1, settings: { azureKey: '' } }),
    /AZURE_KEY_MISSING/
  );

  // Mock SpeechSDK v1.42 where Key 1 fails 401 and Key 2 succeeds with "WordBoundary" events
  const triedKeys = [];
  globalThis.window = {
    SpeechSDK: {
      ResultReason: { SynthesizingAudioCompleted: 10 },
      PropertyId: { SpeechServiceResponse_RequestWordBoundary: 99 },
      SpeechSynthesisOutputFormat: { Audio24Khz96KBitRateMonoMp3: 1 },
      SpeechSynthesisBoundaryType: { Word: 'WordBoundary', Punctuation: 'PunctuationBoundary' },
      SpeechConfig: {
        fromSubscription: (key) => {
          triedKeys.push(key);
          return { key, setProperty() {} };
        }
      },
      SpeechSynthesizer: class {
        constructor(cfg) { this.cfg = cfg; }
        speakSsmlAsync(_ssml, onResult, onError) {
          if (this.cfg.key === 'BAD_KEY_1') {
            onError('401 Unauthorized');
            return;
          }
          this.wordBoundary?.(this, { boundaryType: 'WordBoundary', text: 'Bonjour', audioOffset: 1000000, duration: 3000000 });
          this.wordBoundary?.(this, { boundaryType: 'PunctuationBoundary', text: '!', audioOffset: 4000000, duration: 500000 });
          this.wordBoundary?.(this, { boundaryType: 'WordBoundary', text: 'Québec', audioOffset: 5000000, duration: 3500000 });
          onResult({ reason: 10, audioData: new Uint8Array([1, 2, 3, 4]).buffer });
        }
        close() {}
      }
    }
  };

  try {
    const words = tokenizeWords('Bonjour Québec!');
    const res = await synthesizeAzure({
      text: 'Bonjour Québec!',
      words,
      lang: 'fr',
      speed: 1.0,
      settings: { azureKey: 'BAD_KEY_1', azureKeyBackup: 'GOOD_KEY_2', azureRegion: 'canadacentral' }
    });
    assert.deepEqual(triedKeys, ['BAD_KEY_1', 'GOOD_KEY_2']);
    assert.equal(res.exactTimings, true);
    assert.equal(res.wordTimings.length, 2);
    assert.equal(res.wordTimings[0].startMs, 100);
    assert.equal(res.wordTimings[1].wordIndex, 1);

    // Test WebSocket transient failure -> REST fallback
    globalThis.window.SpeechSDK.SpeechSynthesizer = class {
      speakSsmlAsync(_s, _ok, err) { err('WebSocket timeout'); }
      close() {}
    };
    const origFetch = globalThis.fetch;
    globalThis.fetch = async () => ({
      ok: true,
      status: 200,
      arrayBuffer: async () => new Uint8Array([9, 8, 7]).buffer
    });
    try {
      const restRes = await synthesizeAzure({
        text: 'Bonjour',
        words: tokenizeWords('Bonjour'),
        lang: 'fr',
        speed: 0.9,
        settings: { azureKey: 'GOOD_KEY', azureRegion: 'canadacentral' }
      });
      assert.equal(restRes.exactTimings, false);
      assert.equal(restRes.engineUsed, 'azure');
      assert.equal(restRes.audioBlob.size, 3);
    } finally {
      globalThis.fetch = origFetch;
    }
  } finally {
    delete globalThis.window;
  }
});

// =========================================================================
// 6. WEBSPEECH ENGINE (QUEBEC VOICE PRIORITY + FALLBACK WORD TRACKER)
// =========================================================================

test('pickBestSystemVoice prioritizes fr-CA Amélie Premium and en-CA/Enhanced voices', async () => {
  const mockVoices = [
    { name: 'Thomas', lang: 'fr-FR' },
    { name: 'Amélie', lang: 'fr-CA' },
    { name: 'Amélie (Premium)', lang: 'fr-CA' },
    { name: 'Samantha', lang: 'en-US' },
    { name: 'Ava (Enhanced)', lang: 'en-US' }
  ];

  globalThis.window = {
    speechSynthesis: {
      getVoices: () => mockVoices,
      cancel() {},
      pause() {},
      resume() {},
      speak(utter) {
        setTimeout(() => {
          utter.onstart?.();
          setTimeout(() => utter.onend?.(), 90);
        }, 5);
      }
    }
  };
  globalThis.SpeechSynthesisUtterance = class {
    constructor(text) { this.text = text; }
  };

  try {
    const bestFr = await pickBestSystemVoice('fr');
    assert.equal(bestFr.name, 'Amélie (Premium)');
    const bestEn = await pickBestSystemVoice('en');
    assert.equal(bestEn.name, 'Ava (Enhanced)');

    // Verify fallback word tracker fires even when browser emits zero native `onboundary` events!
    const words = tokenizeWords('Bonjour les amis');
    const seenWords = [];
    const ctrl = speakWithWebSpeech({
      text: 'Bonjour les amis',
      words,
      lang: 'fr',
      speed: 1.0,
      onWord: (idx) => seenWords.push(idx)
    });
    await ctrl.finished;
    assert.ok(seenWords.includes(0), `Expected fallback word tracker to emit word 0, saw: ${seenWords}`);
  } finally {
    delete globalThis.window;
    delete globalThis.SpeechSynthesisUtterance;
  }
});

// =========================================================================
// 7. CHROME WEB STORE PUBLISH API V2 CLIENT
// =========================================================================

test('CWS API v2 client exchanges OAuth token, uploads, polls async status, and publishes', async () => {
  assert.throws(() => readRequiredEnv({}), /Missing required environment variable/);

  const calls = [];
  let statusPolls = 0;
  const mockFetch = async (url, init) => {
    calls.push({ url, method: init.method, headers: init.headers, body: init.body });
    if (url === 'https://oauth2.googleapis.com/token') {
      return { ok: true, status: 200, json: async () => ({ access_token: 'mock-access-token' }) };
    }
    if (url.endsWith(':upload')) {
      return { ok: true, status: 200, json: async () => ({ uploadState: 'IN_PROGRESS', crxVersion: '1.0.2' }) };
    }
    if (url.endsWith(':fetchStatus')) {
      statusPolls += 1;
      return {
        ok: true,
        status: 200,
        json: async () => ({
          lastAsyncUploadState: statusPolls >= 2 ? 'SUCCEEDED' : 'IN_PROGRESS',
          publishedItemRevisionStatus: { state: 'PUBLISHED' }
        })
      };
    }
    if (url.endsWith(':publish')) {
      return { ok: true, status: 200, json: async () => ({ state: 'PENDING_REVIEW' }) };
    }
    throw new Error(`Unexpected URL: ${url}`);
  };

  const token = await exchangeRefreshToken(
    { clientId: 'cid', clientSecret: 'csec', refreshToken: 'rtok' },
    mockFetch
  );
  assert.equal(token, 'mock-access-token');

  const up = await uploadPackage(
    { publisherId: 'pub-123', itemId: 'item-abc', accessToken: token, zipBuffer: Buffer.from('PK\x03\x04') },
    mockFetch
  );
  assert.equal(up.uploadState, 'IN_PROGRESS');

  const done = await waitForUploadCompletion(
    { publisherId: 'pub-123', itemId: 'item-abc', accessToken: token, initialUploadState: up.uploadState, intervalMs: 1 },
    mockFetch,
    async () => {}
  );
  assert.equal(done.uploadState, 'SUCCEEDED');
  assert.equal(statusPolls, 2);

  const pub = await publishItem(
    { publisherId: 'pub-123', itemId: 'item-abc', accessToken: token, publishType: 'STAGED_PUBLISH' },
    mockFetch
  );
  assert.equal(pub.state, 'PENDING_REVIEW');
  assert.ok(calls.some((c) => c.url.includes('/v2/publishers/pub-123/items/item-abc:publish') && c.body.includes('STAGED_PUBLISH')));

  const st = await fetchItemStatus({ publisherId: 'pub-123', itemId: 'item-abc', accessToken: token }, mockFetch);
  assert.equal(st.publishedItemRevisionStatus.state, 'PUBLISHED');
});

// =========================================================================
// 8. SPATIAL PDF LAYOUT GROUPING & HIGHLIGHT BOUNDING-BOX MAPPING
// =========================================================================

test('extractSpatialBlocks keeps multi-column callout boxes separate and maps word highlight boxes', () => {
  // Simulate a 648x783 textbook page with a left glossary sidebar AND a right main paragraph
  // at identical Y coordinates (like Quebec school workbooks)
  const pageW = 648;
  const pageH = 783;
  const tc = {
    items: [
      // Left sidebar (x=40..170)
      { str: 'Hominidés', transform: [12, 0, 0, 12, 40, 680], width: 70, height: 12 },
      { str: 'Famille de primates.', transform: [12, 0, 0, 12, 40, 662], width: 120, height: 12 },
      // Right main column (x=230..560) at same Y!
      { str: "L'être humain fait partie", transform: [12, 0, 0, 12, 230, 680], width: 180, height: 12 },
      { str: 'de la grande famille.', transform: [12, 0, 0, 12, 230, 662], width: 150, height: 12 }
    ]
  };

  const blocks = extractSpatialBlocks(tc, pageW, pageH);
  assert.equal(blocks.length, 2, `Expected 2 separate spatial blocks, got ${blocks.length}`);
  assert.equal(blocks[0].text, 'Hominidés Famille de primates.');
  assert.equal(blocks[1].text, "L'être humain fait partie de la grande famille.");

  // Click hit-testing inside the right main column hits block 1, not the sidebar
  const hit = findBlockAtPoint(blocks, 260, pageH - 680);
  assert.equal(hit?.id, blocks[1].id);

  // Sentence-to-word-box mapping aligns every word to an exact bounding rect
  const sents = splitIntoSentences(blocks[1].text);
  const mapped = mapSentencesToWordBoxes(sents, blocks[1].wordBoxes);
  assert.equal(mapped.length, 1);
  assert.ok(mapped[0].sentenceRects.length >= 2, 'Two-line sentence should yield 2 merged line rects');
  assert.ok(mapped[0].wordRects.get(0)?.length >= 1, 'First word should have a bounding box');
  assert.ok(mapped[0].wordRects.get(2)?.[0].x >= 230, 'Mapped word box should stay in right column');
});

test('orderTextContentSpatially fixes out-of-order PDF stream (footers/columns) and sets clean hasEOL', () => {
  const pageW = 648;
  const pageH = 783;
  // Raw PDF stream puts bottom copyright footer FIRST, then right column, then left column
  const rawTc = {
    items: [
      { str: 'Reproduction interdite', transform: [8, 0, 0, 8, 80, 30], width: 120, height: 8, hasEOL: false },
      { str: 'Deuxième colonne ligne 2', transform: [12, 0, 0, 12, 340, 640], width: 150, height: 12, hasEOL: false },
      { str: 'Deuxième colonne ligne 1', transform: [12, 0, 0, 12, 340, 660], width: 150, height: 12, hasEOL: false },
      { str: 'Première colonne ligne 1', transform: [12, 0, 0, 12, 60, 660], width: 150, height: 12, hasEOL: false },
      { str: 'Première colonne ligne 2', transform: [12, 0, 0, 12, 60, 640], width: 150, height: 12, hasEOL: false }
    ]
  };

  const ordered = orderTextContentSpatially(rawTc, pageW, pageH);
  const strings = ordered.items.map((i) => i.str);
  assert.deepEqual(strings, [
    'Première colonne ligne 1',
    'Première colonne ligne 2',
    'Deuxième colonne ligne 1',
    'Deuxième colonne ligne 2',
    'Reproduction interdite'
  ]);
  // Every visual line end must carry hasEOL=true so multi-line selection never glues words across lines
  assert.equal(ordered.items[0].hasEOL, true);
  assert.equal(ordered.items[1].hasEOL, true);
});

test('extractSpatialBlocks & orderTextContentSpatially never bridge 24pt sidebar gutters or interleave sideboxes with body paragraphs', () => {
  const W = 648;
  const H = 783;
  const mk = (str, x, topY, h = 12, w = null) => ({
    str,
    transform: [h, 0, 0, h, x, H - topY - h * 0.88],
    width: w ?? Math.max(8, str.length * h * 0.45),
    height: h
  });

  // Reproduce tight 24pt gutter between left glossary sidebox (x=42..162) and right main column (x=186..551)
  // plus a full-width top banner and a spanning section below (like Quebec history workbooks)
  const tc = {
    items: [
      mk('Les faits', 186, 71, 44, 140),
      mk('1. L’Église dans l’Occident médiéval', 186, 140, 18, 300),
      // Left glossary sidebox (x=42..162)
      mk('Souverain', 42, 149, 11, 45),
      mk('En Occident, roi ou empereur.', 42, 162, 11, 113),
      mk('Francs', 42, 180, 11, 29),
      mk('Peuple germanique qui, à la fin', 42, 193.5, 11, 117),
      mk('de l’Empire romain, s’établit sur', 42, 205.5, 11, 120),
      mk('une partie du territoire de la', 42, 217.5, 11, 108),
      mk('France actuelle.', 42, 229.5, 11, 60),
      // Right main column (x=186..551) — only 24pt to the right of sidebox!
      mk('Après la chute de l’Empire romain, l’Église renforce son pouvoir.', 186, 182.2, 12, 365),
      mk('Elle réussit à convaincre les souverains chrétiens.', 186, 196.2, 12, 340),
      mk('Elle met aussi en place une hiérarchie solide.', 186, 210.2, 12, 345),
      mk('l’ensemble de la société médiévale.', 186, 224.2, 12, 172),
      mk('La collaboration entre les souverains', 186, 244.3, 17, 328),
      mk('Au début du Moyen Âge, la christianisation se poursuit.', 186, 267.2, 12, 275),
      // Wide divider section below both columns
      mk('3 Le couronnement de Charlemagne', 41, 508, 13, 175)
    ]
  };

  const blocks = extractSpatialBlocks(tc, W, H);
  // No block may bridge across the 24pt gutter (x=162..186)
  for (const b of blocks) {
    assert.ok(
      !(b.bbox.x < 100 && b.bbox.x + b.bbox.w > 220),
      `Block bridged across 24pt sidebar gutter: "${b.text}"`
    );
  }

  // Ordered TextLayer items must keep all right-column paragraphs strictly contiguous (zero sidebox items in between!)
  const ordered = orderTextContentSpatially(tc, W, H).items.map((i) => i.str);
  const idxP1Start = ordered.findIndex((s) => s.includes('Après la chute'));
  const idxP2End = ordered.findIndex((s) => s.includes('Au début du Moyen Âge'));
  assert.ok(idxP1Start >= 0 && idxP2End > idxP1Start);
  const rightSlice = ordered.slice(idxP1Start, idxP2End + 1).join(' ');
  assert.ok(!/Peuple germanique|Francs|France actuelle/.test(rightSlice), `Sidebox leaked into right column: ${rightSlice}`);
});

test('parsePrintedToc handles single-column FR chapters, 2-column TOCs, and EN Unit badges with exact page offsets', () => {
  const W = 648;
  const H = 783;
  const mkItem = (str, x, topY, h = 12, w = null) => ({
    str,
    transform: [h, 0, 0, h, x, H - topY - h * 0.88],
    width: w ?? Math.max(8, str.length * h * 0.45),
    height: h
  });

  // 1) Two-column French TOC page (like Quebec science workbooks)
  const twoColToc = {
    pageNum: 3,
    width: W,
    height: H,
    textContent: {
      items: [
        mkItem('Table des matières', 84, 40, 32, 260),
        // Left column (x=84..330)
        mkItem('Chapitre 1', 84, 150, 13, 60),
        mkItem('La diversité de la vie', 150, 150, 11, 105),
        mkItem('..........', 258, 152, 9.5, 55),
        mkItem('2', 322, 152, 9.5, 8),
        mkItem('1.1 L’espèce ..............................', 84, 170, 9.5, 225),
        mkItem('4', 322, 170, 9.5, 8),
        mkItem('Chapitre 2', 84, 200, 13, 60),
        mkItem('L’écologie .......................', 150, 200, 11, 160),
        mkItem('39', 320, 202, 9.5, 12),
        mkItem('2.1 La population .........................', 84, 220, 9.5, 225),
        mkItem('41', 320, 220, 9.5, 12),
        // Right column (x=360..605) at identical Y!
        mkItem('Chapitre 8', 360, 150, 13, 60),
        mkItem('Les caractéristiques de la Terre', 425, 150, 11, 135),
        mkItem('....', 562, 152, 9.5, 24),
        mkItem('210', 592, 152, 9.5, 16),
        mkItem('8.1 La structure interne ............', 360, 170, 9.5, 225),
        mkItem('212', 592, 170, 9.5, 16),
        mkItem('Chapitre 9', 360, 200, 13, 60),
        mkItem('Les volcans ......................', 425, 200, 11, 160),
        mkItem('245', 592, 202, 9.5, 16),
        mkItem('9.1 Les plaques .......................', 360, 220, 9.5, 225),
        mkItem('247', 592, 220, 9.5, 16)
      ]
    }
  };
  const parsedFr = parsePrintedToc([twoColToc], 388);
  assert.deepEqual(parsedFr.tocPages, [3]);
  assert.equal(parsedFr.entries.length, 8);
  assert.equal(parsedFr.entries[0].title, 'Chapitre 1 — La diversité de la vie');
  assert.equal(parsedFr.entries[0].printedPage, 2);
  assert.equal(parsedFr.entries[0].level, 0);
  assert.equal(parsedFr.entries[1].level, 1);
  assert.equal(parsedFr.entries[4].title, 'Chapitre 8 — Les caractéristiques de la Terre');
  assert.equal(parsedFr.entries[4].printedPage, 210);

  // 2) English Unit badge TOC with out-of-order stream (Unit 1, Unit 3, Unit 2)
  const enToc = {
    pageNum: 4,
    width: 603,
    height: H,
    textContent: {
      items: [
        mkItem('Table of Contents', 94, 49, 29, 220),
        mkItem('UNIT', 215, 160, 11, 26),
        mkItem('1', 217, 138, 34, 18),
        mkItem("IT'S MY LIFE", 248, 146, 24, 110),
        mkItem('....................................', 360, 160, 8, 190),
        mkItem('1', 556, 158, 10, 6),
        mkItem('UNIT', 215, 464, 11, 26),
        mkItem('3', 217, 442, 34, 18),
        mkItem('FEAR FACTOR', 248, 450, 24, 120),
        mkItem('....................................', 372, 464, 8, 178),
        mkItem('31', 551, 462, 10, 11),
        mkItem('UNIT', 215, 306, 11, 26),
        mkItem('2', 217, 284, 34, 18),
        mkItem('SPORTS ZONE', 248, 292, 24, 120),
        mkItem('....................................', 372, 306, 8, 178),
        mkItem('17', 551, 304, 10, 11)
      ]
    }
  };
  const parsedEn = parsePrintedToc([enToc], 226);
  assert.deepEqual(
    parsedEn.entries.map((e) => [e.title, e.printedPage]),
    [
      ["Unit 1 — IT'S MY LIFE", 1],
      ['Unit 2 — SPORTS ZONE', 17],
      ['Unit 3 — FEAR FACTOR', 31]
    ]
  );

  // 3) Margin page extraction + consensus offset computation
  const pageWithBottomNum = {
    items: [
      mkItem('Body paragraph text', 84, 300, 12, 180),
      mkItem('36', 580, 742, 12, 16)
    ]
  };
  assert.equal(extractMarginPageNumber(pageWithBottomNum, W, H, 282), 36);
  assert.equal(
    computePrintedPageOffset([
      { pdfPage: 12, printedPage: 1 },
      { pdfPage: 13, printedPage: 2 },
      { pdfPage: 14, printedPage: null },
      { pdfPage: 15, printedPage: 4 }
    ]),
    11
  );

  // 4) Dot-free tab-aligned TOC (like Quebec Ministry of Education PFEQ PDFs)
  const tabToc = {
    pageNum: 2,
    width: 612,
    height: 792,
    textContent: {
      items: [
        mkItem('Table des matières', 231, 29, 13.5, 125),
        mkItem('Présentation', 52, 83, 11, 64),
        mkItem('4', 530, 86, 9, 5),
        mkItem('PREMIÈRE PARTIE : LES MODES DE DISCOURS', 52, 109, 11, 254),
        mkItem('5', 530, 112, 9, 5),
        mkItem('1. La description dans les textes', 82, 149, 10.5, 220),
        mkItem('6', 530, 151, 9, 5),
        mkItem('2. L’explication dans les textes', 82, 169, 10.5, 215),
        mkItem('12', 525, 171, 9, 10),
        mkItem('DEUXIÈME PARTIE : LES RESSOURCES', 52, 200, 11, 240),
        mkItem('43', 525, 202, 9, 10)
      ]
    }
  };
  const parsedTab = parsePrintedToc([tabToc], 89);
  assert.deepEqual(parsedTab.tocPages, [2]);
  assert.equal(parsedTab.entries.length, 5);
  assert.equal(parsedTab.entries[1].title, 'PREMIÈRE PARTIE : LES MODES DE DISCOURS');
  assert.equal(parsedTab.entries[1].level, 0);
  assert.equal(parsedTab.entries[2].level, 1);
  assert.equal(parsedTab.entries[4].printedPage, 43);
});

test('extractSpatialBlocks keeps 2-column articles with center-gutter line numbers & 90-deg rotated watermarks isolated', () => {
  const W = 612;
  const H = 792;
  const mk = (str, x, topY, h = 11, w = null) => ({
    str,
    transform: [h, 0, 0, h, x, H - topY - h * 0.88],
    width: w ?? Math.max(8, str.length * h * 0.45),
    height: h
  });

  // Two-column reading passage with tiny 6pt line number "25" sitting in the center gutter
  // PLUS a 90-degree rotated arXiv-style left-margin watermark
  const tc = {
    items: [
      // Left column (x=104..321)
      mk('Reina Iizuka is a philosophy student.', 104, 380, 11, 215),
      mk('university team, the Bisons. Red-shirted', 104, 396, 11, 217),
      mk('players practise with the squad.', 104, 412, 11, 200),
      // Tiny 6pt center-gutter line number "25" (x=330..338)
      mk('25', 330, 399, 6, 8),
      // Right column (x=342..560)
      mk('she never had an issue being accepted', 342, 380, 11, 215),
      mk('by her male counterparts on the field.', 342, 396, 11, 215),
      mk('She faces a huge uphill battle daily.', 342, 412, 11, 210),
      // 90-degree rotated vertical watermark on far left margin (x=32)
      {
        str: 'arXiv:1706.03762v7 [cs.CL] 2 Aug 2023',
        transform: [0, 20, -20, 0, 32, 220],
        width: 340,
        height: 20
      }
    ]
  };

  const blocks = extractSpatialBlocks(tc, W, H);
  // Watermark must have thin vertical bbox (w < 30), NOT a 340pt horizontal box cutting across columns!
  const wm = blocks.find((b) => b.text.includes('arXiv:'));
  assert.ok(wm && wm.bbox.w < 30, `Rotated watermark should stay thin vertically, got w=${wm?.bbox.w}`);

  // Left and right columns must stay completely separate blocks
  const leftBlk = blocks.find((b) => b.text.includes('Reina Iizuka'));
  const rightBlk = blocks.find((b) => b.text.includes('counterparts'));
  assert.ok(leftBlk && rightBlk && leftBlk.id !== rightBlk.id);
  assert.ok(!leftBlk.text.includes('counterparts'), 'Left column must not merge with right column');
  assert.equal(leftBlk.text.includes('players practise'), true);
});

test('extractSpatialBlocks & orderTextContentSpatially handle 90-deg rotated pages, nested callouts inside concave blocks, wide table titles, and stacked duplicate layers', () => {
  // 1) 90-degree rotated landscape page (like Satellite Aide-mémoire Outils pages 48-55)
  const vpW = 783;
  const vpH = 648;
  const vpTransform90 = [0, 1, 1, 0, 0, 0];
  // In raw PDF space on a rotate=90 page, horizontal text has transform [0, h, -h, 0, vpY, vpX]
  const tcRot90 = {
    items: [
      { str: 'La lentille de l’', transform: [0, 5.4, -5.4, 0, 376.8, 440.8], width: 34.8, height: 5.4 },
      { str: 'oculaire', transform: [0, 5.4, -5.4, 0, 376.8, 475.6], width: 20.6, height: 5.4 },
      { str: '(où tu places ton œil) permet un premier grossissement.', transform: [0, 5.4, -5.4, 0, 376.8, 497.3], width: 135.6, height: 5.4 },
      { str: 'Ce grossissement est habituellement de 10×.', transform: [0, 5.4, -5.4, 0, 384.1, 440.8], width: 112.0, height: 5.4 }
    ]
  };
  const rotBlocks = extractSpatialBlocks(tcRot90, vpW, vpH, vpTransform90);
  assert.equal(rotBlocks.length, 1, `Rotated 90deg paragraph should form 1 clean block, got ${rotBlocks.length}`);
  assert.ok(rotBlocks[0].text.includes('La lentille de l’oculaire') && rotBlocks[0].text.includes('habituellement de 10×'));
  assert.ok(rotBlocks[0].bbox.x >= 435 && rotBlocks[0].bbox.y >= 365 && rotBlocks[0].bbox.w > 150);
  const rotHit = findBlockAtPoint(rotBlocks, 480, 376);
  assert.equal(rotHit?.id, rotBlocks[0].id);
  const rotOrdered = orderTextContentSpatially(tcRot90, vpW, vpH, vpTransform90).items.map((i) => i.str);
  assert.deepEqual(rotOrdered, [
    'La lentille de l’',
    'oculaire',
    '(où tu places ton œil) permet un premier grossissement.',
    'Ce grossissement est habituellement de 10×.'
  ]);

  // 2) Nested tilted photo caption tucked inside a concave bullet list's outer bounding box
  const W = 648;
  const H = 783;
  const mk = (str, x, topY, h = 10, w = null) => ({
    str,
    transform: [h, 0, 0, h, x, H - topY - h * 0.88],
    width: w ?? Math.max(8, str.length * h * 0.45),
    height: h
  });
  const tcConcave = {
    items: [
      mk('Chez les animaux, elles permettent :', 84, 240, 10, 175),
      mk('• de se nourrir ;', 84, 255, 10, 80),
      mk('• de se déplacer ;', 84, 270, 10, 85),
      mk('• de se défendre ;', 84, 285, 10, 88),
      mk('• d’effrayer les prédateurs.', 84, 300, 10, 120),
      // Wide line below the concave cutout extends the bullet block's outer bbox right over x=350!
      mk('Le mimétisme et le camouflage sont des exemples d’adaptations physiques qui', 84, 315, 10, 372),
      // Tilted caption sitting INSIDE x=84..456, y=240..326 concave cutout!
      { str: 'Un cactus et ses épines', transform: [8.9, 1.4, -1.4, 8.9, 350.1, H - 285 - 8.9 * 0.88], width: 96.5, height: 8.9 }
    ]
  };
  const concaveBlocks = extractSpatialBlocks(tcConcave, W, H);
  assert.equal(concaveBlocks.length, 2, 'Tilted caption inside concave cutout must stay a separate block');
  const cactusHit = findBlockAtPoint(concaveBlocks, 390, 285);
  assert.ok(cactusHit?.text.includes('cactus'), 'findBlockAtPoint must hit nested caption instead of surrounding concave block');
  const concaveOrdered = orderTextContentSpatially(tcConcave, W, H).items.map((i) => i.str);
  const idxBulletsStart = concaveOrdered.findIndex((s) => s.includes('Chez les animaux'));
  const idxBulletsEnd = concaveOrdered.findIndex((s) => s.includes('mimétisme'));
  const bulletSlice = concaveOrdered.slice(idxBulletsStart, idxBulletsEnd + 1).join(' ');
  assert.ok(!/cactus/i.test(bulletSlice), `Nested cactus caption leaked into bullet list: ${bulletSlice}`);

  // 3) Wide table title above 2-column table must NOT merge into Column 1 cells
  const tcTable = {
    items: [
      mk('Les constituants cellulaires et leurs principales fonctions', 84, 326, 9.5, 246.5),
      mk('Constituant cellulaire*', 93.7, 346, 9.5, 99.6),
      mk('Membrane cellulaire', 90.3, 365, 9.5, 89.1),
      mk('Description et principales fonctions', 328.1, 346, 9.5, 158.3),
      mk('• Enveloppe qui délimite la cellule.', 209, 365, 9.5, 190)
    ]
  };
  const tblOrdered = orderTextContentSpatially(tcTable, W, H).items.map((i) => i.str);
  assert.equal(tblOrdered[0], 'Les constituants cellulaires et leurs principales fonctions');
  assert.ok(tblOrdered.indexOf('Membrane cellulaire') < tblOrdered.indexOf('Description et principales fonctions'));

  // 4) Stacked duplicate PDF layers (split bold runs sitting directly on top of a full run at same y)
  const tcDup = {
    items: [
      mk('Le premier mot', 214.9, 502.3, 9.5, 67.5),
      mk(', qui prend une', 282.4, 502.3, 9.5, 63.7),
      mk('l’espèce. Le second mot commence', 399.8, 526.3, 9.5, 151.1),
      // Duplicate stacked runs at exact same coordinates
      mk('Le', 215.1, 502.3, 9.5, 9.9),
      mk('premier mot', 227.2, 502.3, 9.5, 55.0),
      mk('l’', 398.9, 526.3, 9.5, 5.1),
      mk('espèce', 403.9, 526.3, 9.5, 31.4),
      mk('. Le second mot commence', 435.4, 526.3, 9.5, 116.3)
    ]
  };
  const dupOrdered = orderTextContentSpatially(tcDup, W, H).items.map((i) => i.str).join('');
  assert.ok(!dupOrdered.includes('l’l’espèce'), `Duplicate stacked text layer leaked: ${dupOrdered}`);
  assert.equal((dupOrdered.match(/premier mot/g) || []).length, 1);

  // 5) Standalone circled/boxed question & section badges ("1", "A") must stay excluded from paragraph/heading text
  const tcNumbered = {
    items: [
      mk('1', 42.8, 106.1, 15, 4.8),
      mk('Montre que tu as bien compris la dynamique de l’enjeu en analysant l’exemple', 60.0, 109.5, 11, 388.8),
      mk('de la métropole du Caire. Pour ce faire, prends connaissance des documents,', 60.0, 123.0, 11, 386.1),
      mk('puis réalise l’activité.', 60.0, 136.5, 11, 104.2),
      mk('A', 40.5, 166.1, 12, 6.0),
      mk('La gestion informelle des déchets', 55.2, 166.7, 12, 177.7),
      mk('au Caire (Égypte)', 55.2, 180.2, 12, 91.3)
    ]
  };
  const numBlocks = extractSpatialBlocks(tcNumbered, W, H);
  const paraBlk = numBlocks.find((b) => b.text.includes('Montre que tu as bien compris'));
  const docABlk = numBlocks.find((b) => b.text.includes('La gestion informelle'));
  assert.ok(paraBlk, 'Expected unified 3-line instruction block');
  assert.ok(paraBlk.text.startsWith('Montre que tu as bien compris'), `Badge "1" should be excluded, got: ${paraBlk.text}`);
  assert.ok(paraBlk.text.endsWith('puis réalise l’activité.'), `All 3 lines should stay unified, got: ${paraBlk.text}`);
  assert.ok(docABlk, 'Expected unified 2-line document heading block');
  assert.equal(docABlk.text, 'La gestion informelle des déchets au Caire (Égypte)');

  // 6) Right-aligned multi-line caption must keep its short last line attached
  const tcRightAligned = {
    items: [
      mk('Certaines pierres et certains métaux sont très', 365.1, 509.3, 10.5, 186.9),
      mk('cas de l’obsidienne, une roche qui est aussi', 372.7, 521.8, 10.5, 179.3),
      mk('coupante que le verre.', 460.2, 534.3, 10.5, 91.8)
    ]
  };
  const raBlocks = extractSpatialBlocks(tcRightAligned, W, H);
  assert.equal(raBlocks.length, 1, `Right-aligned caption should stay 1 block, got ${raBlocks.length}`);
  assert.ok(raBlocks[0].text.includes('coupante que le verre.'));

  // 7) Fill-in-the-blank sentences stay intact across the blank line without merging aligned 2-column prose
  const tcBlanks = {
    items: [
      mk('a)', 60.0, 146.7, 10, 9.1),
      mk('La ville de Montréal est située au', 75.0, 146.7, 10, 143.7),
      mk('de la ville de Laval.', 289.8, 146.7, 10, 82.0),
      mk('b)', 60.0, 167.7, 10, 9.3),
      mk('La municipalité de Vaudreuil-Dorion est située à l’', 75.0, 167.7, 10, 217.2),
      mk('de la ville de Montréal.', 360.7, 167.7, 10, 97.9)
    ]
  };
  const blankOrdered = orderTextContentSpatially(tcBlanks, W, H).items.map((i) => i.str).join(' ');
  assert.ok(/Montréal est située au\s+de la ville de Laval\./.test(blankOrdered), `Fill-in-blank a) split: ${blankOrdered}`);
  assert.ok(/Vaudreuil-Dorion est située à l’\s+de la ville de Montréal\./.test(blankOrdered), `Fill-in-blank b) split: ${blankOrdered}`);

  // 8) Paragraph breaks (instruction -> Document A heading, question a) -> choices -> question b)) stay separate
  //    AND fill-in-the-blank merger must NEVER bridge a left column into a right-aligned photo caption
  const tcP31 = {
    items: [
      mk('Montre que tu as bien compris la dynamique de l’enjeu.', 108, 109.4, 11, 350),
      mk('documents, puis réalise l’activité.', 108, 122.9, 11, 165),
      // 11.5pt gap -> separate Document A heading
      mk('Londres (Royaume-Uni) impose une taxe', 103.2, 147.0, 12, 215),
      // Separate question + checkbox choices (10.5pt gaps)
      mk('a) Quels sont les objectifs visés ?', 108, 482.1, 10, 220),
      mk('Réduire la circulation automobile.', 142.3, 504.1, 10, 210),
      mk('b) Quel document présente une solution ?', 108, 526.1, 10, 240),
      // Left column next to right-aligned multi-line photo caption (must NOT bridge!)
      mk('L’édifice Grand Tronc', 374.7, 657.1, 9.5, 86.2),
      mk('abrite les bureaux', 387.3, 669.1, 9.5, 73.6),
      mk('du ministère de', 396.8, 681.1, 9.5, 64.1),
      mk('des banques, des agences immobilières et des', 93.6, 691.3, 10.5, 220),
      mk('l’Immigration du', 378.0, 693.1, 9.5, 82.9),
      mk('compagnies d’assurance.', 93.6, 704.3, 10.5, 110),
      mk('Québec depuis 1988.', 376.4, 705.1, 9.5, 84.5)
    ]
  };
  const p31Blocks = extractSpatialBlocks(tcP31, W, H);
  const instrBlk = p31Blocks.find((b) => b.text.includes('Montre que tu as bien compris'));
  assert.ok(instrBlk && !instrBlk.text.includes('Londres'), `Instruction merged with Doc A heading: ${instrBlk?.text}`);
  const qaBlk = p31Blocks.find((b) => b.text.startsWith('a) Quels sont'));
  assert.ok(qaBlk && !qaBlk.text.includes('Réduire') && !qaBlk.text.includes('b)'), `Question a) merged with choices: ${qaBlk?.text}`);
  const leftFinBlk = p31Blocks.find((b) => b.text.includes('agences immobilières'));
  const rightCapBlk = p31Blocks.find((b) => b.text.includes('Grand Tronc'));
  assert.ok(leftFinBlk && !leftFinBlk.text.includes('Immigration'), `Left column bridged into right caption: ${leftFinBlk?.text}`);
  assert.ok(rightCapBlk && rightCapBlk.text.includes('Québec depuis 1988.'), `Right caption split: ${rightCapBlk?.text}`);
});

// =========================================================================
// 9. ACTIVE CHROME PDF TAB DETECTION & DIRECT URL RESOLVER
// =========================================================================

test('isPdfTab & resolvePdfOpenTarget detect web, file://, and Google Drive PDFs cleanly', () => {
  const extId = 'abcdef1234567890';

  // Web PDF
  assert.equal(isPdfTab({ url: 'https://school.qc.ca/docs/Histoire%20Chap1.pdf', title: '' }, extId), true);
  assert.equal(isPdfTab({ url: 'https://portal.edu/download?id=9&format=pdf', title: 'Devoir' }, extId), true);
  assert.equal(isPdfTab({ url: 'https://en.wikipedia.org/wiki/Quebec', title: 'Quebec' }, extId), false);
  // Already open inside Fluovox reader must NOT be treated as an external Chrome PDF tab
  assert.equal(
    isPdfTab({ url: `chrome-extension://${extId}/reader/reader.html?url=https://a.com/x.pdf`, title: 'Fluovox' }, extId),
    false
  );

  // Local file:// PDF
  assert.equal(isPdfTab({ url: 'file:///Users/student/Downloads/Completement%20Chrono.pdf', title: '' }, extId), true);
  const fileTarget = resolvePdfOpenTarget('file:///Users/student/Downloads/Completement%20Chrono.pdf');
  assert.equal(fileTarget.kind, 'file');
  assert.equal(fileTarget.title, 'Completement Chrono.pdf');
  assert.deepEqual(fileTarget.requiredOrigins, ['file:///*']);

  // Google Drive PDF viewer (both with and without ".pdf" in display title!)
  const driveUrl = 'https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQrStUv/view?usp=sharing';
  assert.equal(extractGoogleDriveFileId(driveUrl), '1AbCdEfGhIjKlMnOpQrStUv');
  assert.equal(isPdfTab({ url: driveUrl, title: 'Completement Chronos - Google Drive' }, extId), true);
  assert.equal(isPdfTab({ url: 'https://drive.google.com/drive/my-drive', title: 'My Drive - Google Drive' }, extId), false);

  // Android / GoogleBook Chrome native PDF viewer (`chrome-native://pdf/link?url=...`)
  const nativeWeb = 'chrome-native://pdf/link?url=' + encodeURIComponent('https://cdn-contenu.quebec.ca/edu/Guide%202026.pdf');
  assert.equal(isPdfTab({ url: nativeWeb, title: 'Guide 2026.pdf' }, extId), true);
  assert.equal(unwrapChromeNativePdfUrl(nativeWeb), 'https://cdn-contenu.quebec.ca/edu/Guide%202026.pdf');
  const nativeWebTarget = resolvePdfOpenTarget(nativeWeb, 'Guide 2026.pdf');
  assert.equal(nativeWebTarget.kind, 'web');
  assert.equal(nativeWebTarget.fetchUrl, 'https://cdn-contenu.quebec.ca/edu/Guide%202026.pdf');
  assert.equal(nativeWebTarget.title, 'Guide 2026.pdf');

  const nativeFile = 'chrome-native://pdf/link?url=' + encodeURIComponent('file:///storage/emulated/10/Download/Chrono.pdf');
  assert.equal(isPdfTab({ url: nativeFile, title: 'Chrono.pdf' }, extId), true);
  const nativeFileTarget = resolvePdfOpenTarget(nativeFile);
  assert.equal(nativeFileTarget.kind, 'file');
  assert.equal(nativeFileTarget.fetchUrl, 'file:///storage/emulated/10/Download/Chrono.pdf');
  assert.equal(nativeFileTarget.title, 'Chrono.pdf');

  const nativeContent = 'chrome-native://pdf/link?url=' + encodeURIComponent('content://media/external/downloads/42');
  assert.equal(isPdfTab({ url: nativeContent, title: 'Devoir.pdf' }, extId), true);
  const nativeContentTarget = resolvePdfOpenTarget(nativeContent, 'Devoir.pdf');
  assert.equal(nativeContentTarget.kind, 'content');
  assert.equal(nativeContentTarget.title, 'Devoir.pdf');
  const driveTarget = resolvePdfOpenTarget(driveUrl, 'Completement Chronos.pdf - Google Drive');
  assert.equal(driveTarget.kind, 'gdrive');
  assert.equal(driveTarget.title, 'Completement Chronos.pdf');
  assert.ok(driveTarget.fetchUrl.includes('drive.usercontent.google.com/download?id=1AbCdEfGhIjKlMnOpQrStUv'));
  assert.deepEqual(driveTarget.requiredOrigins, [
    'https://drive.google.com/*',
    'https://drive.usercontent.google.com/*'
  ]);

  // Web target resolution + origin extraction
  const webTarget = resolvePdfOpenTarget('https://cdn-contenu.quebec.ca/edu/Guide%202026.pdf?v=2');
  assert.equal(webTarget.kind, 'web');
  assert.equal(webTarget.title, 'Guide 2026.pdf');
  assert.deepEqual(webTarget.requiredOrigins, ['https://cdn-contenu.quebec.ca/*']);
  assert.equal(inferPdfTitle('https://example.org/file/99', 'Cahier.pdf - Google Chrome'), 'Cahier.pdf');

  // Offline PDF library helpers
  assert.equal(buildLibraryId('  Completement   Chrono.PDF ', 145123456), 'completement chrono.pdf::145123456');
  assert.equal(formatBytes(138 * 1024 * 1024, 'fr'), '138 Mo');
  assert.equal(formatBytes(138 * 1024 * 1024, 'en'), '138 MB');
  assert.equal(formatBytes(2500 * 1024, 'fr'), '2.4 Mo');
  assert.equal(formatBytes(42 * 1024, 'fr'), '42 Ko');
});

// =========================================================================
// 10. DIGITAL WORKBOOK ANNOTATIONS & LOCAL OFFLINE PDF EXPORT (PHASE 2)
// =========================================================================

test('pdf-annotations normalizes, counts, and persists workbook annotations cleanly', async () => {
  const key = 'UnitTestWorkbook.pdf::12';
  const pages = {
    2: [
      normalizeAnnotation({ kind: 'text', x: 100, y: 200, w: 220, text: 'Le Paléolithique', fontSize: 13, color: '#1d4ed8' }),
      normalizeAnnotation({ kind: 'text', x: 50, y: 50, w: 120, text: '   ', fontSize: 13, color: '#1d4ed8' }), // empty -> pruned
      normalizeAnnotation({ kind: 'stamp', symbol: 'check', x: 80, y: 140, size: 16, color: '#15803d' })
    ],
    5: [
      normalizeAnnotation({ kind: 'highlight', x: 120, y: 300, w: 180, h: 18, color: '#fde047' })
    ]
  };

  assert.deepEqual(getAnnotatedPageNumbers(pages), [2, 5]);
  assert.equal(countAnnotations(pages), 3);

  await saveWorkbookAnnotations(key, pages);
  const loaded = await loadWorkbookAnnotations(key);
  assert.deepEqual(getAnnotatedPageNumbers(loaded), [2, 5]);
  assert.equal(loaded[2].length, 2);
  assert.equal(loaded[2][0].text, 'Le Paléolithique');

  await deleteWorkbookAnnotations(key);
  const afterDel = await loadWorkbookAnnotations(key);
  assert.deepEqual(getAnnotatedPageNumbers(afterDel), []);
});

test('pdf-export maps all 4 rotations accurately, sanitizes French WinAnsi, and exports both full & annotated-only PDFs', async () => {
  // Color & French WinAnsi preservation
  const [r, g, b] = hexToRgbComponents('#1d4ed8');
  assert.ok(r > 0.1 && r < 0.12 && b > 0.84);
  const safe = sanitizeForWinAnsi('L’œuf à Québec : « très bien » — 100% 🚀');
  assert.ok(safe.includes("L'œuf à Québec : « très bien » - 100%"));
  assert.ok(!safe.includes('🚀'));

  // Viewport -> PDF coordinate transform across all 4 rotations
  const box = { x: 0, y: 0, width: 600, height: 800 };
  assert.deepEqual(viewportPointToPdf(100, 150, box, 0), { x: 100, y: 650 });
  assert.deepEqual(viewportPointToPdf(100, 150, box, 90), { x: 150, y: 100 });
  assert.deepEqual(viewportPointToPdf(100, 150, box, 180), { x: 500, y: 150 });
  assert.deepEqual(viewportPointToPdf(100, 150, box, 270), { x: 450, y: 700 });

  // Build a real 3-page test PDF (page 2 rotated 90 degrees like Satellite Outils pages)
  const src = await PDFDocument.create();
  src.addPage([600, 800]);
  const p2 = src.addPage([600, 800]);
  p2.setRotation(degrees(90));
  src.addPage([600, 800]);
  const srcBytes = await src.save();

  const annotations = {
    1: [
      { id: 't1', kind: 'text', x: 90, y: 120, w: 220, text: 'Réponse : Les premières civilisations à Québec.', fontSize: 13, color: '#1d4ed8' },
      { id: 's1', kind: 'stamp', symbol: 'check', x: 70, y: 200, size: 16, color: '#15803d' },
      { id: 's2', kind: 'stamp', symbol: 'cross', x: 110, y: 200, size: 16, color: '#dc2626' },
      { id: 's3', kind: 'stamp', symbol: 'circle', x: 150, y: 200, size: 16, color: '#1d4ed8' },
      { id: 'h1', kind: 'highlight', x: 90, y: 90, w: 200, h: 18, color: '#fde047' }
    ],
    2: [
      { id: 't2', kind: 'text', x: 140, y: 180, w: 200, text: 'Note sur page pivotée 90° !', fontSize: 12, color: '#0f172a' }
    ]
  };

  // 1) Full workbook export preserves all 3 pages
  const full = await exportAnnotatedPdfBytes(srcBytes, annotations, { onlyAnnotatedPages: false });
  assert.equal(full.exportedPages, 3);
  const fullDoc = await PDFDocument.load(full.bytes);
  assert.equal(fullDoc.getPageCount(), 3);

  // 2) Annotated-pages-only export extracts only the 2 answered pages
  const subset = await exportAnnotatedPdfBytes(srcBytes, annotations, { onlyAnnotatedPages: true });
  assert.equal(subset.exportedPages, 2);
  const subsetDoc = await PDFDocument.load(subset.bytes);
  assert.equal(subsetDoc.getPageCount(), 2);

  // 3) Explicit custom weekly page subset & printed-page range parser
  const rangePdf = parsePageRangeInput('44-47, 52', 282, 11, true);
  assert.deepEqual(rangePdf, { pages: [55, 56, 57, 58, 63], invalidTokens: [] });
  const rangeRaw = parsePageRangeInput('3, 1-2', 5, 11, false);
  assert.deepEqual(rangeRaw, { pages: [1, 2, 3], invalidTokens: [] });
  const rangeBad = parsePageRangeInput('2, abc, 999', 10, 0, false);
  assert.deepEqual(rangeBad, { pages: [2], invalidTokens: ['abc', '999'] });

  const singlePage = await exportAnnotatedPdfBytes(srcBytes, annotations, { pageNumbers: [2] });
  assert.equal(singlePage.exportedPages, 1);
  const singleDoc = await PDFDocument.load(singlePage.bytes);
  assert.equal(singleDoc.getPageCount(), 1);
});
