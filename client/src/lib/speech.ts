import { api } from './api';

let current: HTMLAudioElement | null = null;
let serverTtsOff = false;

export function stopSpeaking() {
  current?.pause();
  current = null;
  window.speechSynthesis?.cancel();
}

/** Speak a reply: OpenAI voice via the server, falling back to the browser's own voices. Resolves when done. */
export async function speak(text: string, lang: { code: string; bcp47: string }): Promise<'server' | 'browser' | 'none'> {
  stopSpeaking();
  if (!text) return 'none';
  if (!serverTtsOff) {
    try {
      const res = await fetch('/api/voice/speak', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text, language: lang.code }) });
      if (res.status === 503) serverTtsOff = true;
      else if (res.ok) {
        const url = URL.createObjectURL(await res.blob());
        const audio = new Audio(url);
        current = audio;
        await new Promise<void>((resolve) => {
          audio.onended = audio.onerror = () => resolve();
          audio.play().catch(() => resolve());
        });
        URL.revokeObjectURL(url);
        return 'server';
      }
    } catch {
      /* fall through to browser voice */
    }
  }
  return browserSpeak(text, lang.bcp47);
}

function browserSpeak(text: string, bcp47: string): Promise<'browser' | 'none'> {
  const synth = window.speechSynthesis;
  if (!synth) return Promise.resolve('none');
  const voices = synth.getVoices();
  const base = bcp47.split('-')[0];
  const voice = voices.find((v) => v.lang === bcp47) || voices.find((v) => v.lang.startsWith(base));
  if (!voice && base !== 'en') return Promise.resolve('none'); // no voice for this language on this device: text only
  return new Promise((resolve) => {
    const u = new SpeechSynthesisUtterance(text);
    u.lang = voice?.lang || bcp47;
    if (voice) u.voice = voice;
    u.rate = 0.95;
    u.onend = u.onerror = () => resolve('browser');
    synth.speak(u);
    setTimeout(() => resolve('browser'), Math.min(30000, 1500 + text.length * 90));
  });
}

// --- Browser speech recognition (demo mode fallback when no server STT key is set) ---
type SR = { lang: string; interimResults: boolean; continuous: boolean; start(): void; stop(): void; abort(): void; onresult: any; onerror: any; onend: any };
export const browserRecognitionAvailable = () => !!((window as any).SpeechRecognition || (window as any).webkitSpeechRecognition);

export function browserRecognize(bcp47: string, onInterim: (t: string) => void): { promise: Promise<string>; stop: () => void } {
  const Ctor = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
  const rec: SR = new Ctor();
  rec.lang = bcp47;
  rec.interimResults = true;
  rec.continuous = false;
  let finalText = '';
  const promise = new Promise<string>((resolve, reject) => {
    rec.onresult = (e: any) => {
      let interim = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i];
        if (r.isFinal) finalText += r[0].transcript;
        else interim += r[0].transcript;
      }
      onInterim(finalText + interim);
    };
    rec.onerror = (e: any) => (e.error === 'no-speech' || e.error === 'aborted' ? resolve(finalText) : reject(new Error(e.error)));
    rec.onend = () => resolve(finalText.trim());
  });
  rec.start();
  return { promise, stop: () => rec.stop() };
}

export async function transcribeOnServer(wavBase64: string, language: string | null, context: { role: 'user' | 'assistant'; content: string }[]) {
  return api<{ text: string; language: string | null; provider: string; fallbackReason?: string }>('/voice/transcribe', {
    body: { audio: wavBase64, language, context },
  });
}
