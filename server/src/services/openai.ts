import { config } from '../config.js';

export class AiUnavailable extends Error {}

async function call(path: string, init: RequestInit, timeoutMs = 45000): Promise<Response> {
  if (!config.openaiKey) throw new AiUnavailable('OPENAI_API_KEY not set');
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(`${config.openaiBase}${path}`, {
      ...init,
      signal: ctrl.signal,
      headers: { Authorization: `Bearer ${config.openaiKey}`, ...(init.headers || {}) },
    });
    if (!res.ok) {
      const body = await res.text();
      throw new Error(`OpenAI ${path} ${res.status}: ${body.slice(0, 300)}`);
    }
    return res;
  } finally {
    clearTimeout(t);
  }
}

type Part = { type: 'text'; text: string } | { type: 'image_url'; image_url: { url: string; detail?: string } };

/** Chat completion constrained to a JSON schema (strict structured output). */
export async function chatJson<T>(opts: {
  system: string;
  user: string | Part[];
  schemaName: string;
  schema: Record<string, unknown>;
  model?: string;
  maxTokens?: number;
}): Promise<T> {
  const model = opts.model || config.openaiModel;
  const body: Record<string, unknown> = {
    model,
    messages: [
      { role: 'system', content: opts.system },
      { role: 'user', content: opts.user },
    ],
    response_format: { type: 'json_schema', json_schema: { name: opts.schemaName, strict: true, schema: opts.schema } },
    max_completion_tokens: opts.maxTokens ?? 1200,
  };
  // Keep replies fast: original gpt-5 / o-series accept "minimal", gpt-5.1 and later accept "none".
  if (/^gpt-5\.\d/.test(model)) body.reasoning_effort = 'none';
  else if (/^(gpt-5|o\d)/.test(model)) body.reasoning_effort = 'minimal';
  const res = await call('/chat/completions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = (await res.json()) as any;
  const text = data.choices?.[0]?.message?.content;
  if (!text) throw new Error('OpenAI returned no content');
  return JSON.parse(text) as T;
}

export async function transcribe(wav: Buffer, iso1?: string | null, prompt?: string) {
  const form = new FormData();
  form.append('file', new Blob([new Uint8Array(wav)], { type: 'audio/wav' }), 'speech.wav');
  form.append('model', config.openaiSttModel);
  if (iso1) form.append('language', iso1);
  if (prompt) form.append('prompt', prompt);
  const res = await call('/audio/transcriptions', { method: 'POST', body: form });
  const data = (await res.json()) as any;
  return { text: String(data.text ?? '').trim(), language: (data.language as string) || iso1 || null };
}

export async function speech(text: string, languageName: string): Promise<Buffer> {
  const res = await call('/audio/speech', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: config.openaiTtsModel,
      voice: config.openaiTtsVoice,
      input: text.slice(0, 1500),
      instructions: `Speak in ${languageName} with natural Indian pronunciation. Warm, calm, clear and a little slow, like a helpful municipal volunteer talking to an elderly citizen.`,
      response_format: 'mp3',
    }),
  });
  return Buffer.from(await res.arrayBuffer());
}
