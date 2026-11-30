/** The 22 languages of the Eighth Schedule of the Constitution of India, plus English. */
export type Lang = {
  code: string;
  name: string;
  native: string;
  iso1: string | null; // ISO 639-1 code accepted by Wispr Flow / OpenAI, if one exists
  bcp47: string; // for browser speech APIs
  rtl?: boolean;
  tts: 'good' | 'fair' | 'limited';
};

export const LANGUAGES: Lang[] = [
  { code: 'en', name: 'English', native: 'English', iso1: 'en', bcp47: 'en-IN', tts: 'good' },
  { code: 'hi', name: 'Hindi', native: 'हिन्दी', iso1: 'hi', bcp47: 'hi-IN', tts: 'good' },
  { code: 'ta', name: 'Tamil', native: 'தமிழ்', iso1: 'ta', bcp47: 'ta-IN', tts: 'good' },
  { code: 'te', name: 'Telugu', native: 'తెలుగు', iso1: 'te', bcp47: 'te-IN', tts: 'fair' },
  { code: 'bn', name: 'Bengali', native: 'বাংলা', iso1: 'bn', bcp47: 'bn-IN', tts: 'fair' },
  { code: 'mr', name: 'Marathi', native: 'मराठी', iso1: 'mr', bcp47: 'mr-IN', tts: 'good' },
  { code: 'kn', name: 'Kannada', native: 'ಕನ್ನಡ', iso1: 'kn', bcp47: 'kn-IN', tts: 'good' },
  { code: 'ml', name: 'Malayalam', native: 'മലയാളം', iso1: 'ml', bcp47: 'ml-IN', tts: 'fair' },
  { code: 'gu', name: 'Gujarati', native: 'ગુજરાતી', iso1: 'gu', bcp47: 'gu-IN', tts: 'fair' },
  { code: 'pa', name: 'Punjabi', native: 'ਪੰਜਾਬੀ', iso1: 'pa', bcp47: 'pa-IN', tts: 'fair' },
  { code: 'or', name: 'Odia', native: 'ଓଡ଼ିଆ', iso1: 'or', bcp47: 'or-IN', tts: 'fair' },
  { code: 'ur', name: 'Urdu', native: 'اردو', iso1: 'ur', bcp47: 'ur-IN', rtl: true, tts: 'good' },
  { code: 'as', name: 'Assamese', native: 'অসমীয়া', iso1: 'as', bcp47: 'as-IN', tts: 'fair' },
  { code: 'ne', name: 'Nepali', native: 'नेपाली', iso1: 'ne', bcp47: 'ne-NP', tts: 'good' },
  { code: 'sa', name: 'Sanskrit', native: 'संस्कृतम्', iso1: 'sa', bcp47: 'sa-IN', tts: 'fair' },
  { code: 'sd', name: 'Sindhi', native: 'سنڌي', iso1: 'sd', bcp47: 'sd-IN', rtl: true, tts: 'fair' },
  { code: 'ks', name: 'Kashmiri', native: 'کٲشُر', iso1: 'ks', bcp47: 'ks-IN', rtl: true, tts: 'limited' },
  { code: 'kok', name: 'Konkani', native: 'कोंकणी', iso1: null, bcp47: 'kok-IN', tts: 'limited' },
  { code: 'mai', name: 'Maithili', native: 'मैथिली', iso1: null, bcp47: 'mai-IN', tts: 'limited' },
  { code: 'doi', name: 'Dogri', native: 'डोगरी', iso1: null, bcp47: 'doi-IN', tts: 'limited' },
  { code: 'brx', name: 'Bodo', native: 'बड़ो', iso1: null, bcp47: 'brx-IN', tts: 'limited' },
  { code: 'mni', name: 'Manipuri', native: 'মৈতৈলোন্', iso1: null, bcp47: 'mni-IN', tts: 'limited' },
  { code: 'sat', name: 'Santali', native: 'ᱥᱟᱱᱛᱟᱲᱤ', iso1: null, bcp47: 'sat-IN', tts: 'limited' },
];

export const langByCode = (code?: string | null): Lang =>
  LANGUAGES.find((l) => l.code === code) ?? LANGUAGES.find((l) => l.iso1 === code) ?? LANGUAGES[0];

export const isKnownLang = (code?: string | null) => !!code && LANGUAGES.some((l) => l.code === code || l.iso1 === code);

export function capability(l: Lang, f: { wispr: boolean; openai: boolean }) {
  const stt = f.wispr
    ? l.iso1
      ? 'Wispr Flow'
      : f.openai
        ? 'Wispr Flow (auto-detect) with OpenAI fallback'
        : 'Wispr Flow (auto-detect)'
    : f.openai
      ? 'OpenAI transcription (Wispr key not set)'
      : 'Browser speech recognition (demo mode)';
  const tts = f.openai
    ? l.tts === 'limited'
      ? 'OpenAI voice (approximate pronunciation, text always shown)'
      : 'OpenAI voice'
    : 'Browser voice, if the device has one for this language';
  const notes: string[] = [];
  if (!l.iso1) notes.push(`${l.name} has no ISO 639-1 code, so speech is auto-detected rather than forced.`);
  if (l.tts === 'limited') notes.push(`Spoken replies in ${l.name} may sound approximate; replies are always shown as text.`);
  return { stt, tts, notes };
}
