/**
 * Keyword-based understanding used in demo mode (no OPENAI_API_KEY) and as a
 * safety net when the AI call fails. Covers English, romanised Hindi/Tamil/Telugu
 * ("Hinglish", "Tanglish") and native-script words for the major languages.
 */

export const CATEGORIES = [
  'garbage',
  'overflowing_bin',
  'blocked_drain',
  'sewage',
  'stagnant_water',
  'dumping',
  'dirty_toilet',
  'dead_animal',
  'other',
] as const;
export type Category = (typeof CATEGORIES)[number];

const CAT_WORDS: Record<Exclude<Category, 'other'>, string[]> = {
  overflowing_bin: ['bin', 'dustbin', 'overflow', 'kudedan', 'kooda daan', 'thotti', 'தொட்டி', 'कूड़ेदान', 'डस्टबिन', 'డబ్బా', 'ಡಬ್ಬ', 'ডাস্টবিন', 'കുപ്പത്തൊട്ടി'],
  blocked_drain: ['drain', 'nali', 'naali', 'gutter', 'kalvai', 'vadikal', 'canal', 'नाली', 'गटर', 'வடிகால்', 'கால்வாய்', 'சாக்கடை', 'కాలువ', 'ಚರಂಡಿ', 'নর্দমা', 'ഓട', 'ગટર', 'ਨਾਲੀ'],
  sewage: ['sewage', 'sewer', 'manhole', 'kazhivuneer', 'सीवर', 'मैनहोल', 'கழிவுநீர்', 'మురుగు', 'ಒಳಚರಂಡಿ', 'পয়ঃ', 'മലിനജലം'],
  stagnant_water: ['stagnant', 'standing water', 'water logging', 'waterlogging', 'mosquito', 'paani jama', 'thanni', 'தேங்கிய', 'தண்ணீர்', 'जमा पानी', 'पानी भरा', 'मच्छर', 'నిలిచిన నీరు', 'ನಿಂತ ನೀರು', 'জমা জল', 'വെള്ളക്കെട്ട്'],
  dumping: ['dump', 'dumped', 'debris', 'construction waste', 'fenk', 'phenk', 'कचरा फेंक', 'मलबा', 'கொட்டு', 'పారవేయ', 'ಸುರಿ'],
  dirty_toilet: ['toilet', 'urinal', 'latrine', 'shauchalay', 'शौचालय', 'கழிப்பறை', 'మరుగుదొడ్డి', 'ಶೌಚಾಲಯ', 'শৌচাগার', 'ശൗചാലയം'],
  dead_animal: ['dead dog', 'dead cat', 'dead animal', 'carcass', 'mara hua', 'मरा', 'இறந்த', 'చనిపోయిన', 'ಸತ್ತ', 'মরা'],
  garbage: ['garbage', 'trash', 'waste', 'litter', 'rubbish', 'plastic', 'kachra', 'kachara', 'kooda', 'kuda', 'gandagi', 'kuppai', 'chetta', 'kasa', 'कचरा', 'कूड़ा', 'गंदगी', 'குப்பை', 'చెత్త', 'ಕಸ', 'আবর্জনা', 'ময়লা', 'മാലിന്യം', 'കുപ്പ', 'કચરો', 'ਕੂੜਾ', 'ଅଳିଆ', 'کوڑا', 'کچرا', 'कचरो', 'फोहोर'],
};

export function detectCategory(text: string): Category | null {
  const t = text.toLowerCase();
  // order matters: more specific categories first, plain garbage last
  for (const cat of ['overflowing_bin', 'blocked_drain', 'sewage', 'stagnant_water', 'dumping', 'dirty_toilet', 'dead_animal', 'garbage'] as const) {
    if (CAT_WORDS[cat].some((w) => t.includes(w.toLowerCase()))) return cat;
  }
  return null;
}

const YES = ['yes', 'yeah', 'yep', 'ok', 'okay', 'correct', 'right', 'sure', 'confirm', 'submit', 'send', 'haan', 'han', 'haa', 'ha ji', 'ji', 'theek', 'sahi', 'aama', 'aamaa', 'ama', 'amam', 'sari', 'seri', 'avunu', 'sare', 'houdu', 'howdu', 'athe', 'hoy', 'हाँ', 'हां', 'जी', 'सही', 'ठीक', 'भेज', 'ஆமா', 'ஆம்', 'சரி', 'அனுப்பு', 'అవును', 'సరే', 'పంపు', 'ಹೌದು', 'ಸರಿ', 'അതെ', 'ശരി', 'হ্যাঁ', 'হ্যা', 'ঠিক', 'होय', 'હા', 'ਹਾਂ', 'ହଁ', 'ہاں', 'جی'];
const NO = ['no', 'nope', 'not', 'wrong', 'incorrect', 'nahi', 'nahin', 'na', 'galat', 'illa', 'illai', 'ledu', 'kaadu', 'kadu', 'alla', 'nako', 'नहीं', 'नही', 'ग़लत', 'गलत', 'இல்லை', 'இல்ல', 'தவறு', 'కాదు', 'లేదు', 'ಇಲ್ಲ', 'ಅಲ್ಲ', 'ഇല്ല', 'അല്ല', 'না', 'नाही', 'ના', 'ਨਹੀਂ', 'ନା', 'نہیں'];
const STATUS = ['status', 'what happened', 'update', 'my complaint', 'kya hua', 'kya hal', 'enna aachu', 'enna achu', 'em ayindi', 'emaindi', 'ஆச்சு', 'நிலை', 'क्या हुआ', 'स्थिति', 'ఏమైంది', 'ಏನಾಯ್ತು', 'কী হল', 'എന്തായി'];
const ADD = ['add', 'include', 'enhanced', 'jodo', 'jod do', 'sher', 'serthu', 'சேர்', 'जोड़', 'జోడించు', 'ಸೇರಿಸ'];
const MINE = ['mine', 'original', 'my own', 'keep', 'mera', 'apna', 'ennudaiyathe', 'ennoda', 'என்னுடைய', 'என்னோட', 'मेरा', 'अपना', 'నాది', 'ನನ್ನದು'];
const RETAKE = ['retake', 'another photo', 'new photo', 'photo again', 'dobara photo', 'phir se photo', 'மீண்டும் புகைப்படம்', 'फिर से फ़ोटो', 'మళ్ళీ ఫోటో'];
const HERE = ['here', 'right here', 'this place', 'current location', 'yahin', 'yahi', 'idhar', 'inge', 'ingethan', 'ikkada', 'illi', 'यहीं', 'यहाँ', 'இங்கே', 'இங்க', 'ఇక్కడ', 'ಇಲ್ಲೇ', 'ഇവിടെ', 'এখানে'];
const CANCEL = ['cancel', 'stop this', 'start over', 'radd', 'रद्द', 'ரத்து', 'రద్దు'];

const words = (t: string) => ` ${t.toLowerCase().replace(/[.,!?।॥"“”'’]/g, ' ').replace(/\s+/g, ' ')} `;
const has = (t: string, list: string[]) => {
  const w = words(t);
  return list.some((k) => (/^[a-z ]+$/.test(k) ? w.includes(` ${k} `) : w.includes(k.toLowerCase())));
};

export const isYes = (t: string) => has(t, YES) && !has(t, NO);
export const isNo = (t: string) => has(t, NO);
export const isStatusQuery = (t: string) => has(t, STATUS);
export const wantsAdd = (t: string) => has(t, ADD);
export const wantsMine = (t: string) => has(t, MINE);
export const wantsRetake = (t: string) => has(t, RETAKE);
export const saysHere = (t: string) => has(t, HERE);
export const wantsCancel = (t: string) => has(t, CANCEL);

/** Guess the citizen's language from script, then from common romanised words. */
export function guessLanguage(text: string): string | null {
  const ranges: [RegExp, string][] = [
    [/[஀-௿]/, 'ta'],
    [/[ఀ-౿]/, 'te'],
    [/[ಀ-೿]/, 'kn'],
    [/[ഀ-ൿ]/, 'ml'],
    [/[઀-૿]/, 'gu'],
    [/[਀-੿]/, 'pa'],
    [/[଀-୿]/, 'or'],
    [/[᱐-᱿]/, 'sat'],
    [/[ꯀ-꯿]/, 'mni'],
    [/[ঀ-৿]/, 'bn'],
    [/[؀-ۿ]/, 'ur'],
    [/[ऀ-ॿ]/, 'hi'],
  ];
  for (const [re, code] of ranges) if (re.test(text)) return code;
  const w = words(text);
  const roman: [string[], string][] = [
    [['irukku', 'pannala', 'aama', 'sari', 'inge', 'thaan', 'illai', 'romba', 'pakkathula', 'kuppai', 'inge', 'illa', 'enna', 'aachu', 'theru', 'naal'], 'ta'],
    [['undi', 'chetta', 'ledu', 'ikkada', 'ayindi', 'rojulu', 'daggara'], 'te'],
    [['ide', 'kasa', 'illi', 'ilva', 'dina'], 'kn'],
    [['hai', 'nahi', 'haan', 'theek', 'yahin', 'kachra', 'kooda', 'paas', 'din se', 'yahan', 'kya', 'mera', 'bahut'], 'hi'],
    [['ache', 'nei', 'ekhane', 'onek'], 'bn'],
    [['aahe', 'nahi aahe', 'ithe'], 'mr'],
  ];
  for (const [list, code] of roman) if (list.some((k) => w.includes(` ${k} `) || w.includes(` ${k}`))) return code;
  if (/^[\x00-\x7F\s]+$/.test(text)) return 'en';
  return null;
}

export const TRACKING_RE = /\bSS\s?-?\s?(\d{3,6})\b/i;
export function extractTrackingId(text: string) {
  const m = text.match(TRACKING_RE);
  return m ? `SS${m[1]}` : null;
}
