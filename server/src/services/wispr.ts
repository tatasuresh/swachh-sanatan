import { config } from '../config.js';

export type WisprResult = { text: string; language: string | null };

/**
 * Wispr Flow Voice API (REST). Audio must be base64-encoded 16 kHz mono PCM16 WAV.
 * Docs: https://api-docs.wisprflow.ai/
 */
export async function wisprTranscribe(opts: {
  wavBase64: string;
  languages?: string[];
  conversation?: { role: 'user' | 'assistant'; content: string }[];
  dictionary?: string[];
}): Promise<WisprResult> {
  if (!config.wisprKey) throw new Error('WISPR_API_KEY not set');
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 30000);
  const key = config.wisprKey.startsWith('Bearer ') ? config.wisprKey : `Bearer ${config.wisprKey}`;
  try {
    const res = await fetch(config.wisprUrl, {
      method: 'POST',
      signal: ctrl.signal,
      headers: { Authorization: key, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        audio: opts.wavBase64,
        ...(opts.languages?.length ? { language: opts.languages } : {}),
        context: {
          app: { name: 'Swachh Sanatan', type: 'other' },
          dictionary_context: opts.dictionary ?? [],
          ...(opts.conversation?.length
            ? { conversation: { id: 'swachh-sanatan', participants: ['citizen', 'assistant'], messages: opts.conversation.slice(-6) } }
            : {}),
        },
      }),
    });
    if (!res.ok) throw new Error(`Wispr ${res.status}: ${(await res.text()).slice(0, 300)}`);
    const data = (await res.json()) as any;
    return { text: String(data.text ?? '').trim(), language: data.detected_language ?? null };
  } finally {
    clearTimeout(timer);
  }
}
