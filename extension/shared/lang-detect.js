/**
 * Fast, offline French vs. English language detector tuned for school texts
 * (Quebec French + English as a Second Language).
 */

const FRENCH_STRONG_WORDS = new Set([
  'le', 'la', 'les', 'un', 'une', 'des', 'du', 'de', 'au', 'aux',
  'et', 'ou', 'où', 'mais', 'donc', 'car', 'ni', 'que', 'qui', 'quoi', 'dont',
  'je', 'tu', 'il', 'elle', 'on', 'nous', 'vous', 'ils', 'elles',
  'ce', 'cet', 'cette', 'ces', 'mon', 'ma', 'mes', 'ton', 'ta', 'tes',
  'son', 'sa', 'ses', 'notre', 'votre', 'leur', 'leurs',
  'est', 'sont', 'était', 'étaient', 'être', 'avoir', 'suis', 'sommes', 'êtes',
  'dans', 'avec', 'pour', 'par', 'sur', 'sous', 'sans', 'chez', 'vers', 'entre',
  'pas', 'ne', 'plus', 'très', 'bien', 'tout', 'tous', 'toute', 'toutes',
  'aussi', 'comme', 'quand', 'alors', 'ainsi', 'après', 'avant', 'pendant',
  'fait', 'faire', 'peut', 'peuvent', 'doit', 'doivent', 'très', 'même', 'ici',
  'bonjour', 'merci', 'oui', 'non', 'parce', 'puis', 'depuis', 'encore', 'toujours',
  'école', 'élève', 'élèves', 'texte', 'phrase', 'question', 'réponse', 'histoire'
]);

const ENGLISH_STRONG_WORDS = new Set([
  'the', 'and', 'is', 'are', 'was', 'were', 'be', 'been', 'being',
  'have', 'has', 'had', 'do', 'does', 'did', 'will', 'would', 'shall', 'should',
  'can', 'could', 'may', 'might', 'must',
  'this', 'that', 'these', 'those', 'there', 'their', 'they', 'them',
  'with', 'from', 'into', 'about', 'through', 'during', 'before', 'after',
  'above', 'below', 'between', 'under', 'over', 'again', 'further', 'then',
  'once', 'here', 'when', 'where', 'why', 'how', 'all', 'any', 'both', 'each',
  'few', 'more', 'most', 'other', 'some', 'such', 'only', 'own', 'same', 'than',
  'too', 'very', 'just', 'because', 'while', 'which', 'what', 'who', 'whom',
  'your', 'you', 'our', 'his', 'her', 'its', 'my', 'she', 'he', 'we', 'it',
  'not', 'but', 'for', 'of', 'to', 'in', 'on', 'at', 'by', 'as', 'if', 'or',
  'hello', 'please', 'thank', 'yes', 'no', 'school', 'student', 'read', 'write',
  'story', 'question', 'answer', 'because', 'people', 'world', 'time', 'first'
]);

const FRENCH_ACCENT_REGEX = /[àâäæçéèêëîïôœùûüÿÀÂÄÆÇÉÈÊËÎÏÔŒÙÛÜŸ«»]/g;
const FRENCH_CONTRACTIONS_REGEX = /\b(?:l|d|j|m|t|s|n|c|qu)['’][a-zà-öø-ÿ]/gi;
const ENGLISH_CONTRACTIONS_REGEX = /\b(?:don't|doesn't|didn't|won't|wouldn't|can't|couldn't|shouldn't|isn't|aren't|wasn't|weren't|i'm|you're|we're|they're|it's|that's|i've|you've|we've|i'll|you'll|he's|she's)\b/gi;
const ENGLISH_TH_REGEX = /\bth[aeiou]/gi;

/**
 * Detect whether a passage is primarily French ('fr') or English ('en').
 * Returns `{ lang: 'fr' | 'en', confidence: number, frScore: number, enScore: number }`.
 */
export function detectLanguage(text, defaultLang = 'fr') {
  if (!text || typeof text !== 'string' || !text.trim()) {
    return { lang: defaultLang, confidence: 0, frScore: 0, enScore: 0 };
  }

  let frScore = 0;
  let enScore = 0;

  // 1. Diacritics & guillemets are a very strong French indicator
  const accents = text.match(FRENCH_ACCENT_REGEX);
  if (accents) {
    frScore += accents.length * 2.5;
  }

  // 2. Language-specific contractions
  const frContractions = text.match(FRENCH_CONTRACTIONS_REGEX);
  if (frContractions) {
    frScore += frContractions.length * 2.5;
  }
  const enContractions = text.match(ENGLISH_CONTRACTIONS_REGEX);
  if (enContractions) {
    enScore += enContractions.length * 3.0;
  }

  // 3. English "th-" words (rare in French except "thé", "thème", "théâtre")
  const thMatches = text.match(ENGLISH_TH_REGEX);
  if (thMatches) {
    enScore += thMatches.length * 0.7;
  }

  // 4. Tokenized stopword scoring
  const words = text
    .toLowerCase()
    .replace(/['’]/g, ' ')
    .match(/[a-zà-öø-ÿ]+/g) || [];

  for (const w of words) {
    if (FRENCH_STRONG_WORDS.has(w)) frScore += 1.6;
    if (ENGLISH_STRONG_WORDS.has(w)) enScore += 1.6;
    // Common French endings
    if (w.length >= 5 && /(?:ment|eux|euse|tion|aient|ions|eau|eaux)$/.test(w)) {
      if (!w.endsWith('tion')) frScore += 0.5;
    }
    // Common English endings
    if (w.length >= 4 && /(?:ing|ed|igh|ould|ght|ness)$/.test(w)) {
      enScore += 0.8;
    }
  }

  const total = frScore + enScore;
  if (total === 0) {
    return { lang: defaultLang, confidence: 0, frScore, enScore };
  }

  const lang = frScore >= enScore ? 'fr' : 'en';
  const confidence = Math.abs(frScore - enScore) / total;
  return { lang, confidence, frScore, enScore };
}
