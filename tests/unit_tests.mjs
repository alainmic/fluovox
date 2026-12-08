/**
 * Fluovox — Automated Unit Tests (run with `node tests/unit_tests.mjs`)
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  cleanTextForSpeech,
  splitIntoSentences,
  tokenizeWords,
  mapWordBoundariesToTokens,
  estimateWordTimings
} from '../extension/shared/text-cleaner.js';
import { detectLanguage } from '../extension/shared/lang-detect.js';
import { speedToSsmlRate, buildAzureSsml } from '../extension/offscreen/engines/azure-engine.js';
import { AZURE_VOICES, DEFAULT_SETTINGS, applyManagedPolicy } from '../extension/shared/config.js';
import { PhoneticPredictor } from '../extension/shared/phonetic-predictor.js';

let passed = 0;
function test(name, fn) {
  fn();
  passed++;
  console.log(`  ✓ ${name}`);
}

console.log('Running Fluovox unit tests...\n');

test('cleanTextForSpeech joins PDF hyphenated line wraps', () => {
  const raw = 'La com-\npréhension de lec-\nture est importante.';
  assert.equal(cleanTextForSpeech(raw), 'La compréhension de lecture est importante.');
});

test('cleanTextForSpeech preserves paragraph breaks while joining soft line wraps', () => {
  const raw = 'Première ligne\ndu paragraphe un.\n\nDeuxième\nparagraphe.';
  assert.equal(cleanTextForSpeech(raw), 'Première ligne du paragraphe un.\n\nDeuxième paragraphe.');
});

test('splitIntoSentences separates a heading without a period from the following paragraph', () => {
  const raw = "Les baleines du Saint-Laurent\nAujourd'hui en classe de sciences, nous explorons le fleuve.";
  const sents = splitIntoSentences(raw);
  assert.equal(sents.length, 2);
  assert.equal(sents[0].text, 'Les baleines du Saint-Laurent');
  assert.equal(sents[1].text, "Aujourd'hui en classe de sciences, nous explorons le fleuve.");
});

test('splitIntoSentences keeps wrapped prose lines before proper nouns joined', () => {
  const raw = "Aujourd'hui en classe de sciences, nous explorons le fleuve\nSaint-Laurent et les baleines.";
  const sents = splitIntoSentences(raw);
  assert.equal(sents.length, 1);
  assert.equal(sents[0].text, "Aujourd'hui en classe de sciences, nous explorons le fleuve Saint-Laurent et les baleines.");
});

test('splitIntoSentences respects French/English abbreviations and decimals', () => {
  const text = 'M. Tremblay habite au 3.14 boul. Saint-Laurent. Il enseigne le français! Est-ce clair?';
  const sents = splitIntoSentences(text);
  assert.equal(sents.length, 3);
  assert.equal(sents[0].text, 'M. Tremblay habite au 3.14 boul. Saint-Laurent.');
  assert.equal(sents[1].text, 'Il enseigne le français!');
  assert.equal(sents[2].text, 'Est-ce clair?');
});

test('tokenizeWords preserves French contractions and hyphens', () => {
  const tokens = tokenizeWords("Aujourd'hui, l'école peut-être fermée!");
  assert.deepEqual(
    tokens.map((w) => w.text),
    ["Aujourd'hui", "l'école", 'peut-être', 'fermée']
  );
});

test('mapWordBoundariesToTokens handles split contractions without drifting', () => {
  const words = tokenizeWords("L'école est très belle.");
  // Simulate Azure emitting "L'" and "école" as separate boundary events
  const raw = [
    { text: "L'", audioOffsetMs: 50, durationMs: 80 },
    { text: 'école', audioOffsetMs: 130, durationMs: 220 },
    { text: 'est', audioOffsetMs: 360, durationMs: 110 },
    { text: 'très', audioOffsetMs: 480, durationMs: 160 },
    { text: 'belle', audioOffsetMs: 650, durationMs: 240 }
  ];
  const mapped = mapWordBoundariesToTokens(words, raw);
  assert.equal(mapped[0].wordIndex, 0);
  assert.equal(mapped[1].wordIndex, 0);
  assert.equal(mapped[2].wordIndex, 1);
  assert.equal(mapped[3].wordIndex, 2);
  assert.equal(mapped[4].wordIndex, 3);
});

test('estimateWordTimings produces monotonic timings summing to duration', () => {
  const sent = 'Bonjour, comment vas-tu aujourd’hui?';
  const words = tokenizeWords(sent);
  const timings = estimateWordTimings(sent, words, 2000);
  assert.equal(timings.length, words.length);
  const last = timings[timings.length - 1];
  assert.ok(Math.abs(last.startMs + last.durationMs - 2000) < 0.01);
});

test('detectLanguage identifies Quebec French vs English accurately', () => {
  assert.equal(detectLanguage("Bonjour! Aujourd'hui, nous lisons une histoire en classe.").lang, 'fr');
  assert.equal(detectLanguage("The students are reading an interesting story about science.").lang, 'en');
  assert.equal(detectLanguage("I don't think we should skip this chapter.").lang, 'en');
  assert.equal(detectLanguage("C'est vraiment plus facile quand la voix est claire.").lang, 'fr');
});

test('Azure SSML escapes XML and formats speed rate cleanly', () => {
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
  assert.ok(ssml.includes('rate="-10%"'));
  assert.ok(ssml.includes('1 &lt; 2 &amp; &quot;Bonjour&quot;'));
});

test('Default config uses Azure fr-CA Quebec voice and slower ESL English default', () => {
  assert.equal(DEFAULT_SETTINGS.engine, 'azure');
  assert.equal(DEFAULT_SETTINGS.azureVoiceFr, 'fr-CA-SylvieNeural');
  assert.equal(DEFAULT_SETTINGS.speedFr, 1.0);
  assert.equal(DEFAULT_SETTINGS.speedEn, 0.85);
  assert.ok(AZURE_VOICES.fr.some((v) => v.id === 'fr-CA-SylvieNeural' && v.locale === 'fr-CA'));
});

const lexiconRaw = JSON.parse(
  fs.readFileSync(new URL('../extension/shared/lexicon.json', import.meta.url), 'utf8')
);
const predictor = new PhoneticPredictor();
await predictor.ensureLoaded(async () => lexiconRaw);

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

test('French homophone prediction surfaces visual clues for ver/verre/vert/vers', () => {
  const res = predictor.predict('ver', 'fr', 6);
  const words = res.map((r) => r.word);
  for (const h of ['ver', 'verre', 'vert', 'vers']) {
    assert.ok(words.includes(h), `Expected "${h}" in homophone list: ${words.join(', ')}`);
  }
  const verre = res.find((r) => r.word === 'verre');
  assert.ok(verre.icon && verre.clue, 'Expected visual icon and clue on "verre"');
});

test('English ESL phonetic predictor resolves tricky spellings and their/there/they\'re homophones', () => {
  const cases = [
    ['bikoz', 'because'],
    ['frend', 'friend'],
    ['woter', 'water'],
    ['nolij', 'knowledge'],
    ['byutiful', 'beautiful'],
    ['tomoro', 'tomorrow']
  ];
  for (const [typed, expected] of cases) {
    const res = predictor.predict(typed, 'en', 5);
    assert.equal(res[0]?.word, expected, `Expected "${typed}" -> "${expected}", got "${res[0]?.word}"`);
  }
  const homophones = predictor.predict('their', 'en', 6).map((r) => r.word);
  assert.ok(homophones.includes('their') && homophones.includes('there') && homophones.includes("they're"),
    `Expected their/there/they're together, got: ${homophones.join(', ')}`);
});

test('applyManagedPolicy enforces school Azure key lock and offline exam mode', () => {
  const classroom = applyManagedPolicy(DEFAULT_SETTINGS, {
    azureKey: 'SCHOOL_KEY',
    azureRegion: 'canadacentral',
    lockAzureConfig: true
  });
  assert.equal(classroom.azureKey, 'SCHOOL_KEY');
  assert.equal(classroom._managed.lockAzureConfig, true);

  const exam = applyManagedPolicy(DEFAULT_SETTINGS, {
    engine: 'local',
    allowedEngines: ['local', 'webspeech'],
    lockEngine: true,
    forceDisableWritingAssist: true
  });
  assert.equal(exam.engine, 'local');
  assert.equal(exam.enableWritingAssist, false);
  assert.equal(exam._managed.forceDisableWritingAssist, true);
});

console.log(`\nAll ${passed} unit tests passed!`);
