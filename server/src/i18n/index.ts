import { en, type Bundle, type Key } from './en.js';
import { hi } from './hi.js';
import { ta } from './ta.js';
import { te } from './te.js';
import { langByCode } from '../languages.js';
import { chatJson } from '../services/openai.js';
import { config } from '../config.js';
import { q } from '../db.js';

const STATIC: Record<string, Partial<Bundle>> = { en, hi, ta, te };
const cache = new Map<string, Bundle>();
const pending = new Map<string, Promise<Bundle>>();

export type BundleSource = 'static' | 'ai' | 'fallback-en';

export function hasStatic(lang: string) {
  return lang in STATIC;
}

/** Bundle for a language: hand-written if we have it, else AI-translated once and cached in Postgres, else English. */
export async function getBundle(lang: string): Promise<{ bundle: Bundle; source: BundleSource }> {
  if (STATIC[lang]) return { bundle: { ...en, ...STATIC[lang] } as Bundle, source: 'static' };
  const hit = cache.get(lang);
  if (hit) return { bundle: hit, source: 'ai' };
  try {
    const row = await q('SELECT bundle FROM translations WHERE lang=$1', [lang]);
    if (row.rows[0]) {
      const b = { ...en, ...row.rows[0].bundle } as Bundle;
      cache.set(lang, b);
      return { bundle: b, source: 'ai' };
    }
  } catch {
    /* db not ready: fall through */
  }
  if (!config.openaiKey) return { bundle: en as Bundle, source: 'fallback-en' };
  if (!pending.has(lang)) {
    pending.set(
      lang,
      translateBundle(lang)
        .then(async (b) => {
          cache.set(lang, b);
          await q('INSERT INTO translations(lang,bundle) VALUES ($1,$2) ON CONFLICT (lang) DO UPDATE SET bundle=$2', [lang, b]).catch(() => {});
          return b;
        })
        .finally(() => pending.delete(lang)),
    );
  }
  try {
    return { bundle: await pending.get(lang)!, source: 'ai' };
  } catch (e) {
    console.warn('[i18n] translation failed', lang, (e as Error).message);
    return { bundle: en as Bundle, source: 'fallback-en' };
  }
}

async function translateBundle(lang: string): Promise<Bundle> {
  const l = langByCode(lang);
  const keys = Object.keys(en) as Key[];
  const schema = {
    type: 'object',
    additionalProperties: false,
    properties: Object.fromEntries(keys.map((k) => [k, { type: 'string' }])),
    required: keys,
  };
  const out = await chatJson<Bundle>({
    system:
      `You translate the user interface and spoken prompts of "Swachh Sanatan", a civic app for reporting cleanliness problems in India, into ${l.name} (${l.native}). ` +
      `Use the native script of ${l.name}. Use simple, warm, everyday words an elderly person would understand, not formal government jargon. ` +
      `Keep {placeholders} exactly as they are. Keep "AI" and the app name in a natural transliteration. Return every key.`,
    user: JSON.stringify(en),
    schemaName: 'bundle',
    schema,
    maxTokens: 8000,
  });
  return { ...en, ...out } as Bundle;
}

export function fill(template: string, vars: Record<string, string | number | undefined | null> = {}) {
  return template.replace(/\{(\w+)\}/g, (_, k) => (vars[k] ?? '').toString()).replace(/\s+/g, ' ').trim();
}

/** Translate a fixed message into the citizen's language, also returning English for subtitles/logs. */
export async function say(lang: string, key: Key, vars: Record<string, string | number | undefined | null> = {}, varsEn = vars) {
  const { bundle } = await getBundle(lang);
  return { text: fill(bundle[key], vars), en: fill(en[key], varsEn) };
}

export const catLabel = async (lang: string, cat: string) => {
  const { bundle } = await getBundle(lang);
  const k = `cat.${cat}` as Key;
  return { text: bundle[k] ?? bundle['cat.other'], en: en[k] ?? en['cat.other'] };
};

export const statusLabel = async (lang: string, status: string) => {
  const { bundle } = await getBundle(lang);
  const k = `status.${status}` as Key;
  return { text: bundle[k] ?? status, en: en[k] ?? status };
};

export { en };
export type { Bundle, Key };
