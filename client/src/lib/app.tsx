import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { api, type AppConfig, type Lang } from './api';
import { startRecording, type RecorderHandle } from './audio';
import { browserRecognitionAvailable, browserRecognize, transcribeOnServer, speak, stopSpeaking } from './speech';

type Bundle = Record<string, string>;

type AppCtx = {
  config: AppConfig | null;
  lang: Lang;
  locked: boolean; // citizen picked the language manually
  setLanguage: (code: string, locked: boolean) => void;
  followLanguage: (code: string) => void; // auto-detected language from the conversation
  t: (key: string, vars?: Record<string, string | number>) => string;
  en: (key: string, vars?: Record<string, string | number>) => string;
  subtitles: boolean;
  setSubtitles: (v: boolean) => void;
  langOf: (code: string) => Lang;
  demo: boolean;
};

const FALLBACK_LANG: Lang = { code: 'en', name: 'English', native: 'English', iso1: 'en', bcp47: 'en-IN', tts: 'good', capability: { stt: '', tts: '', notes: [] } };
const Ctx = createContext<AppCtx>(null as unknown as AppCtx);
export const useApp = () => useContext(Ctx);

const fill = (s: string, vars?: Record<string, string | number>) => (vars ? s.replace(/\{(\w+)\}/g, (_, k) => String(vars[k] ?? '')) : s);

async function loadBundle(code: string): Promise<Bundle> {
  const cached = localStorage.getItem(`ss_i18n_${code}`);
  const fresh = api<{ bundle: Bundle; source: string }>(`/i18n/${code}`)
    .then((r) => {
      if (r.source !== 'fallback-en' || code === 'en') localStorage.setItem(`ss_i18n_${code}`, JSON.stringify(r.bundle));
      return r.bundle;
    })
    .catch(() => (cached ? JSON.parse(cached) : {}));
  return cached ? JSON.parse(cached) : fresh;
}

export function AppProvider({ children }: { children: ReactNode }) {
  const [config, setConfig] = useState<AppConfig | null>(null);
  const [code, setCode] = useState(() => localStorage.getItem('ss_lang') || 'en');
  const [locked, setLocked] = useState(() => localStorage.getItem('ss_lang_locked') === 'true');
  const [bundle, setBundle] = useState<Bundle>({});
  const [enBundle, setEnBundle] = useState<Bundle>({});
  const [subtitles, setSubs] = useState(() => localStorage.getItem('ss_subs') !== 'false');

  useEffect(() => {
    api<AppConfig>('/config').then(setConfig).catch(() => setConfig(null));
    loadBundle('en').then(setEnBundle);
  }, []);
  useEffect(() => {
    let alive = true;
    loadBundle(code).then((b) => alive && setBundle(b));
    return () => {
      alive = false;
    };
  }, [code]);

  const langOf = useCallback((c: string) => config?.languages.find((l) => l.code === c) ?? FALLBACK_LANG, [config]);
  const lang = langOf(code);

  useEffect(() => {
    document.documentElement.lang = lang.bcp47;
    document.documentElement.dir = lang.rtl ? 'rtl' : 'ltr';
  }, [lang]);

  const value = useMemo<AppCtx>(
    () => ({
      config,
      lang,
      locked,
      setLanguage: (c, lock) => {
        setCode(c);
        setLocked(lock);
        localStorage.setItem('ss_lang', c);
        localStorage.setItem('ss_lang_locked', String(lock));
      },
      followLanguage: (c) => {
        if (!locked && c && c !== code) {
          setCode(c);
          localStorage.setItem('ss_lang', c);
        }
      },
      t: (k, vars) => fill(bundle[k] ?? enBundle[k] ?? '', vars),
      en: (k, vars) => fill(enBundle[k] ?? '', vars),
      subtitles: subtitles && code !== 'en',
      setSubtitles: (v) => {
        setSubs(v);
        localStorage.setItem('ss_subs', String(v));
      },
      langOf,
      demo: !!config && !config.features.openai,
    }),
    [config, lang, locked, bundle, enBundle, subtitles, code, langOf],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export type VoiceState = 'idle' | 'listening' | 'transcribing' | 'speaking';

/**
 * One hook for "listen to the citizen": server STT (Wispr Flow → OpenAI) when a key is set,
 * otherwise the browser's speech recognition in a clearly labelled demo mode.
 */
export function useVoice() {
  const { config, lang, locked } = useApp();
  const [state, setState] = useState<VoiceState>('idle');
  const [interim, setInterim] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [provider, setProvider] = useState<string>('');
  const rec = useRef<RecorderHandle | null>(null);
  const browserStop = useRef<(() => void) | null>(null);
  const [level, setLevel] = useState(0);

  useEffect(() => {
    if (state !== 'listening') return;
    const id = window.setInterval(() => setLevel(rec.current?.level() ?? (Math.random() * 0.5 + 0.2)), 90);
    return () => window.clearInterval(id);
  }, [state]);

  const serverStt = !!config && (config.features.wispr || config.features.openai);
  const browserStt = browserRecognitionAvailable();
  const canListen = serverStt || browserStt;

  const listen = useCallback(
    (context: { role: 'user' | 'assistant'; content: string }[] = []) =>
      new Promise<{ text: string; language: string | null; provider: string } | null>(async (resolve) => {
        setError(null);
        setInterim('');
        stopSpeaking();
        if (serverStt) {
          try {
            setState('listening');
            rec.current = await startRecording({
              onDone: async (r) => {
                rec.current = null;
                if (!r) {
                  setState('idle');
                  return resolve(null);
                }
                setState('transcribing');
                try {
                  const out = await transcribeOnServer(r.wavBase64, locked ? lang.code : null, context);
                  setProvider(out.provider);
                  setState('idle');
                  resolve(out);
                } catch (e) {
                  setError((e as Error).message === 'network' ? 'offline' : 'stt');
                  setState('idle');
                  resolve(null);
                }
              },
              onError: () => {
                setError('stt');
                setState('idle');
                resolve(null);
              },
            });
          } catch {
            setError('mic');
            setState('idle');
            resolve(null);
          }
          return;
        }
        if (browserStt) {
          setState('listening');
          setProvider('Browser speech recognition (demo mode)');
          const r = browserRecognize(lang.bcp47, setInterim);
          browserStop.current = r.stop;
          try {
            const text = await r.promise;
            setState('idle');
            resolve(text ? { text, language: null, provider: 'Browser (demo mode)' } : null);
          } catch (e) {
            setError((e as Error).message === 'not-allowed' ? 'mic' : 'stt');
            setState('idle');
            resolve(null);
          }
          return;
        }
        setError('nostt');
        resolve(null);
      }),
    [serverStt, browserStt, lang, locked],
  );

  const stop = useCallback(() => {
    rec.current?.stop();
    browserStop.current?.();
  }, []);
  const cancel = useCallback(() => {
    rec.current?.cancel();
    rec.current = null;
    browserStop.current?.();
    stopSpeaking();
    setState('idle');
  }, []);

  const say = useCallback(async (text: string, code?: string, langOf?: (c: string) => { code: string; bcp47: string }) => {
    setState('speaking');
    const l = code && langOf ? langOf(code) : lang;
    await speak(text, l);
    setState((s) => (s === 'speaking' ? 'idle' : s));
  }, [lang]);

  useEffect(() => () => cancel(), [cancel]);

  return { state, interim, error, provider, level, listen, stop, cancel, say, canListen, serverStt };
}
