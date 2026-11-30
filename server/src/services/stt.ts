import { config } from '../config.js';
import { wisprTranscribe } from './wispr.js';
import { transcribe as openaiTranscribe } from './openai.js';
import { langByCode } from '../languages.js';

export type SttResult = { text: string; language: string | null; provider: string; fallbackReason?: string };

const DICTIONARY = ['Swachh Sanatan', 'garbage', 'dustbin', 'drain', 'sewage', 'bus stop', 'kuppai', 'kachra', 'nali', 'SS1001'];

/**
 * Speech-to-text chain: Wispr Flow (primary) → OpenAI transcription (fallback / unsupported languages).
 * Returns provider so the UI can always say which engine heard the citizen.
 */
export async function speechToText(opts: {
  wavBase64: string;
  language?: string | null; // selected language code, or null for auto
  conversation?: { role: 'user' | 'assistant'; content: string }[];
}): Promise<SttResult> {
  const lang = opts.language ? langByCode(opts.language) : null;
  const reasons: string[] = [];

  if (config.wisprKey) {
    try {
      // Code-mixing is common (Tanglish, Hinglish), so allow English alongside the chosen language.
      const languages = lang?.iso1 ? Array.from(new Set([lang.iso1, 'en'])) : [];
      const r = await wisprTranscribe({ wavBase64: opts.wavBase64, languages, conversation: opts.conversation, dictionary: DICTIONARY });
      if (r.text) return { text: r.text, language: r.language, provider: 'Wispr Flow' };
      reasons.push('Wispr Flow returned no text');
    } catch (e) {
      reasons.push(`Wispr Flow unavailable (${(e as Error).message.slice(0, 120)})`);
      console.warn('[stt] wispr failed:', (e as Error).message);
    }
  } else {
    reasons.push('WISPR_API_KEY not set');
  }

  if (config.openaiKey) {
    try {
      const prompt = lang ? `The speaker is reporting a cleanliness problem in ${lang.name}, possibly mixed with English.` : 'A citizen in India reporting a cleanliness problem, possibly mixing an Indian language with English.';
      const r = await openaiTranscribe(Buffer.from(opts.wavBase64, 'base64'), lang?.iso1 ?? null, prompt);
      return { text: r.text, language: r.language, provider: 'OpenAI (fallback)', fallbackReason: reasons.join('; ') };
    } catch (e) {
      reasons.push(`OpenAI transcription failed (${(e as Error).message.slice(0, 120)})`);
    }
  }
  const err = new Error(reasons.join('; ')) as Error & { code?: string };
  err.code = 'STT_UNAVAILABLE';
  throw err;
}
