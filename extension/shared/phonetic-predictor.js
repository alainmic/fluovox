/**
 * Fluovox — Offline Bilingual Phonetic Word Predictor (Lexibar-inspired)
 *
 * Maps phonetic spellings in French (e.g. "farmasi" -> "pharmacie", "wazo" -> "oiseau",
 * "bato" -> "bateau", "kestion" -> "question", "boku" -> "beaucoup") and English ESL
 * (e.g. "bikoz" -> "because", "frend" -> "friend", "nolij" -> "knowledge") to ranked
 * school-dictionary candidates in <5ms, 100% offline.
 */

import { getWordCue } from './homophones.js';

function stripAccents(str) {
  return String(str || '')
    .toLowerCase()
    .replace(/’/g, "'")
    .replace(/œ/g, 'oe')
    .replace(/æ/g, 'ae')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

/**
 * French phonetic key encoder tailored to Quebec/French dysorthography patterns.
 * Collapses homophonic letter groups so phonetic spellings match true French orthography.
 */
export function frenchPhoneticKey(raw) {
  let s = stripAccents(raw).replace(/[^a-z]/g, '');
  if (!s) return '';

  // Silent 'h' (preserve 'ch', 'ph', 'sh')
  s = s.replace(/ph/g, 'f');
  s = s.replace(/ch/g, '1'); // placeholder for /ʃ/
  s = s.replace(/sh/g, '1');
  s = s.replace(/h/g, '');
  s = s.replace(/1/g, 'sh');

  // Nasal vowels & diphthongs
  s = s.replace(/eaux?/g, 'o');
  s = s.replace(/aux?/g, 'o');
  s = s.replace(/oie?s?$/g, 'wa');
  s = s.replace(/oi|oy|oa/g, 'wa');
  s = s.replace(/ou/g, 'u');
  s = s.replace(/oeu|eu/g, 'e');
  s = s.replace(/ain|ein|aim|eim/g, 'in');
  s = s.replace(/in(?=[bcdfghjklmnpqrstvwxz]|$)|im(?=[bp])/g, 'in');
  s = s.replace(/un(?=[bcdfghjklmnpqrstvwxz]|$)/g, 'in');
  s = s.replace(/an(?=[bcdfghjklmnpqrstvwxz]|$)|am(?=[bp])|en(?=[bcdfghjklmnpqrstvwxz]|$)|em(?=[bp])/g, 'an');
  s = s.replace(/on(?=[bcdfghjklmnpqrstvwxz]|$)|om(?=[bp])/g, 'on');
  s = s.replace(/ai|ei|ay|ey|ez$|et$/g, 'e');
  // Final "-er" sounds like /e/ on 5+ letter words ("parler", "cahier"), NOT monosyllables ("ver", "mer", "fer")
  if (s.length >= 5) {
    s = s.replace(/er$/, 'e');
  }

  // Consonants with French sound equivalences
  s = s.replace(/tion/g, 'sion');
  s = s.replace(/qu|ck|q/g, 'k');
  s = s.replace(/gu(?=[eiy])/g, 'g');
  s = s.replace(/c(?=[eiy])/g, 's');
  s = s.replace(/c/g, 'k');
  s = s.replace(/g(?=[eiy])/g, 'j');
  s = s.replace(/gn/g, 'ni');
  s = s.replace(/ill/g, 'y');
  s = s.replace(/y/g, 'i');
  s = s.replace(/x/g, 'ks');
  // Intervocalic single 's' sounds like 'z' (e.g. "oiseau" <-> "oizo" / "wazo")
  s = s.replace(/([aeiou])s([aeiou])/g, '$1z$2');
  // Normalize 'ss' -> 's' and collapse double letters
  s = s.replace(/(.)\1+/g, '$1');

  // Drop common silent French word endings (keep short words intact)
  if (s.length > 3) {
    s = s.replace(/[stdpxe]+$/g, '');
  }
  // Treat trailing 's' / 'z' / 't' / 'e' flexibly on 3-letter words too (e.g. "ver" / "vers" / "vert" / "verre")
  if (s.length >= 3) {
    s = s.replace(/e$/g, '');
  }

  return s || stripAccents(raw).replace(/[^a-z]/g, '');
}

/**
 * English phonetic key encoder tuned for French speakers writing ESL English
 * (e.g., "bikoz" -> "because", "frend" -> "friend", "woter" -> "water", "nolij" -> "knowledge").
 */
export function englishPhoneticKey(raw) {
  let s = stripAccents(raw).replace(/[^a-z]/g, '');
  if (!s) return '';

  // Silent starting digraphs
  s = s.replace(/^kn/, 'n');
  s = s.replace(/^wr/, 'r');
  s = s.replace(/^ps/, 's');
  s = s.replace(/^wh/, 'w');

  // Common English spelling -> sound clusters
  s = s.replace(/ough/g, 'o');
  s = s.replace(/augh/g, 'o');
  s = s.replace(/igh/g, 'i');
  s = s.replace(/dge|ge$/g, 'j');
  s = s.replace(/ph/g, 'f');
  s = s.replace(/tion|sion/g, 'shn');
  s = s.replace(/tch/g, 'ch');
  s = s.replace(/sch/g, 'sk');
  s = s.replace(/qu/g, 'kw');
  s = s.replace(/ck|q/g, 'k');
  s = s.replace(/c(?=[eiy])/g, 's');
  s = s.replace(/c/g, 'k');
  s = s.replace(/g(?=[eiy])/g, 'j');
  s = s.replace(/x/g, 'ks');
  s = s.replace(/gh/g, '');
  s = s.replace(/y/g, 'i');

  // English vowel simplifications for ESL phonetic spellings
  s = s.replace(/eire?$|ere$|air$|eyre$/g, 'er');
  s = s.replace(/eau|ew|oo|ou/g, 'u');
  s = s.replace(/ee|ea|ie|ei/g, 'i');
  s = s.replace(/au|aw|ow|oa/g, 'o');
  s = s.replace(/ai|ay/g, 'a');
  // Unstressed vowel tolerance: i/e/a/u reductions
  s = s.replace(/z/g, 's');

  // Collapse repeated letters
  s = s.replace(/(.)\1+/g, '$1');

  // Drop silent trailing 'e' on words > 3 chars
  if (s.length > 3) {
    s = s.replace(/e$/, '');
  }

  return s || stripAccents(raw).replace(/[^a-z]/g, '');
}

export function phoneticKey(word, lang = 'fr') {
  return lang === 'en' ? englishPhoneticKey(word) : frenchPhoneticKey(word);
}

/**
 * Fast bounded Damerau-Levenshtein distance (returns maxDist+1 early if exceeded).
 */
function boundedEditDistance(a, b, maxDist = 2) {
  const la = a.length;
  const lb = b.length;
  if (Math.abs(la - lb) > maxDist) return maxDist + 1;
  if (a === b) return 0;

  let prev2 = new Array(lb + 1);
  let prev = new Array(lb + 1);
  let curr = new Array(lb + 1);

  for (let j = 0; j <= lb; j++) prev[j] = j;

  for (let i = 1; i <= la; i++) {
    curr[0] = i;
    let rowMin = curr[0];
    for (let j = 1; j <= lb; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let val = Math.min(
        prev[j] + 1,
        curr[j - 1] + 1,
        prev[j - 1] + cost
      );
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        val = Math.min(val, prev2[j - 2] + 1);
      }
      curr[j] = val;
      if (val < rowMin) rowMin = val;
    }
    if (rowMin > maxDist) return maxDist + 1;
    [prev2, prev, curr] = [prev, curr, prev2];
  }
  return prev[lb];
}

function matchCasing(template, word) {
  if (!template || !word) return word;
  if (template.length > 1 && template === template.toUpperCase() && /[A-ZÀ-Ö]/.test(template)) {
    return word.toUpperCase();
  }
  if (template[0] === template[0].toUpperCase() && template[0] !== template[0].toLowerCase()) {
    return word[0].toUpperCase() + word.slice(1);
  }
  return word;
}

/**
 * In-memory phonetic prediction index for both French and English.
 */
export class PhoneticPredictor {
  constructor() {
    this.indexes = { fr: null, en: null };
    this.readyPromise = null;
  }

  buildIndexFromLists({ fr = [], en = [] }) {
    this.indexes.fr = this._compileLanguage(fr, 'fr');
    this.indexes.en = this._compileLanguage(en, 'en');
  }

  _compileLanguage(wordList, lang) {
    const entries = [];
    const byPhonetic = new Map();
    const byPrefix2 = new Map();
    const seen = new Set();

    for (let rank = 0; rank < wordList.length; rank++) {
      const word = wordList[rank];
      if (!word || seen.has(word)) continue;
      seen.add(word);

      const norm = stripAccents(word);
      const pKey = phoneticKey(word, lang);
      const entry = { word, norm, pKey, rank };
      entries.push(entry);

      if (pKey) {
        let bucket = byPhonetic.get(pKey);
        if (!bucket) {
          bucket = [];
          byPhonetic.set(pKey, bucket);
        }
        bucket.push(entry);
      }

      if (norm.length >= 2) {
        const p2 = norm.slice(0, 2);
        let pBucket = byPrefix2.get(p2);
        if (!pBucket) {
          pBucket = [];
          byPrefix2.set(p2, pBucket);
        }
        pBucket.push(entry);
      }
    }

    return { entries, byPhonetic, byPrefix2, total: entries.length };
  }

  async ensureLoaded(fetchLexiconFn = null) {
    if (this.indexes.fr && this.indexes.en) return;
    if (this.readyPromise) return await this.readyPromise;

    this.readyPromise = (async () => {
      let data;
      if (fetchLexiconFn) {
        data = await fetchLexiconFn();
      } else {
        const url = typeof chrome !== 'undefined' && chrome.runtime?.getURL
          ? chrome.runtime.getURL('shared/lexicon.json')
          : new URL('./lexicon.json', import.meta.url).href;
        const resp = await fetch(url);
        if (!resp.ok) throw new Error(`Lexicon load failed (${resp.status})`);
        data = await resp.json();
      }
      this.buildIndexFromLists({
        fr: typeof data.fr === 'string' ? data.fr.split(' ') : (data.fr || []),
        en: typeof data.en === 'string' ? data.en.split(' ') : (data.en || [])
      });
    })();

    return await this.readyPromise;
  }

  /**
   * Return top `limit` predictions for a partially or phonetically typed word.
   * Each result: `{ word, displayWord, matchType, icon, clue }`.
   */
  predict(rawQuery, lang = 'fr', limit = 6) {
    const idx = this.indexes[lang === 'en' ? 'en' : 'fr'];
    if (!idx) return [];

    const trimmed = String(rawQuery || '').trim();
    if (!trimmed) return [];

    const normQuery = stripAccents(trimmed);
    const qKey = phoneticKey(trimmed, lang);
    if (!normQuery) return [];

    const scored = new Map(); // word -> { entry, score, matchType }
    const addCandidate = (entry, score, matchType) => {
      const prev = scored.get(entry.word);
      if (!prev || score > prev.score) {
        scored.set(entry.word, { entry, score, matchType });
      }
    };

    const freqBonus = (rank) => Math.max(0, 35 - (rank / idx.total) * 35);

    // 1. Exact phonetic key matches (HUGE win for dysorthography: farmasi -> pharmacie, ver -> verre/vert/ver/vers!)
    if (qKey) {
      const exactPhon = idx.byPhonetic.get(qKey);
      if (exactPhon) {
        for (const entry of exactPhon) {
          const exactSpellingBoost = entry.norm === normQuery ? 25 : 0;
          const cueBoost = getWordCue(entry.word, lang) ? 28 : 0;
          addCandidate(entry, 165 + exactSpellingBoost + cueBoost + freqBonus(entry.rank), 'phonetic');
        }
      }
    }

    // 2. Direct orthographic prefix matches (fast bucket lookup)
    if (normQuery.length >= 2) {
      const pBucket = idx.byPrefix2.get(normQuery.slice(0, 2)) || [];
      for (const entry of pBucket) {
        if (entry.norm.startsWith(normQuery)) {
          const exactBoost = entry.norm === normQuery ? 45 : 0;
          const lengthPenalty = Math.min(20, (entry.norm.length - normQuery.length) * 1.4);
          addCandidate(entry, 145 + exactBoost - lengthPenalty + freqBonus(entry.rank), 'prefix');
        }
      }
    } else if (normQuery.length === 1) {
      // Single-letter quick frequency suggestions
      let found = 0;
      for (const entry of idx.entries) {
        if (entry.norm.startsWith(normQuery)) {
          addCandidate(entry, 100 + freqBonus(entry.rank), 'prefix');
          if (++found >= 24) break;
        }
      }
    }

    // 3. Phonetic prefix & near-phonetic matches (for half-typed phonetic spellings like "farmas" or small typos like "bikoz")
    if (qKey && qKey.length >= 2 && scored.size < limit * 2) {
      const maxDist = qKey.length >= 4 ? 1 : 0;
      const firstChar = qKey[0];

      for (const [pKey, bucket] of idx.byPhonetic.entries()) {
        if (pKey === qKey) continue;

        // Phonetic prefix match (e.g. "farm" matches "farmasi" -> "pharmacie")
        if (qKey.length >= 3 && pKey.startsWith(qKey)) {
          const topEntries = bucket.slice(0, 3);
          for (const entry of topEntries) {
            const lenPen = Math.min(18, (pKey.length - qKey.length) * 2.5);
            addCandidate(entry, 122 - lenPen + freqBonus(entry.rank), 'phonetic-prefix');
          }
          continue;
        }

        // Near-phonetic match (distance <= 1, or <= 2 for longer words when few hits)
        if (maxDist > 0 && Math.abs(pKey.length - qKey.length) <= maxDist) {
          // Fast filter: share first or second char unless very short
          if (pKey[0] !== firstChar && pKey[1] !== firstChar && qKey[1] !== pKey[0]) continue;
          const dist = boundedEditDistance(qKey, pKey, maxDist);
          if (dist <= maxDist) {
            const topEntries = bucket.slice(0, 2);
            for (const entry of topEntries) {
              addCandidate(entry, 112 - dist * 22 + freqBonus(entry.rank), 'phonetic-fuzzy');
            }
          }
        }
      }
    }

    // 4. Fallback orthographic typo tolerance (distance <= 1 for >= 4 chars if still few results)
    if (normQuery.length >= 4 && scored.size < limit) {
      const first = normQuery[0];
      for (const entry of idx.entries) {
        if (entry.norm[0] !== first) continue;
        if (Math.abs(entry.norm.length - normQuery.length) > 1) continue;
        const dist = boundedEditDistance(normQuery, entry.norm, 1);
        if (dist === 1) {
          addCandidate(entry, 95 + freqBonus(entry.rank), 'fuzzy');
        }
      }
    }

    const sorted = [...scored.values()]
      .sort((a, b) => b.score - a.score)
      .slice(0, limit);

    return sorted.map(({ entry, matchType }) => {
      const cue = getWordCue(entry.word, lang);
      return {
        word: entry.word,
        displayWord: matchCasing(trimmed, entry.word),
        matchType,
        icon: cue?.icon || '',
        clue: cue?.clue || ''
      };
    });
  }
}

export const sharedPredictor = new PhoneticPredictor();
