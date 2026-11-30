import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { api, ApiError, deviceId, type DraftState, type TurnResult } from './api';
import { useApp, useVoice } from './app';
import { compressImage } from './audio';

export type Msg = { role: 'user' | 'assistant'; text: string; en?: string | null; provider?: string | null };

type ReportCtx = {
  draftId: string | null;
  draft: DraftState | null;
  messages: Msg[];
  busy: boolean;
  error: string | null;
  photoPreview: string | null;
  handsFree: boolean;
  voice: ReturnType<typeof useVoice>;
  sendText: (text: string, provider?: string | null, sttLanguage?: string | null) => Promise<void>;
  action: (a: string, payload?: Record<string, unknown>) => Promise<void>;
  uploadPhoto: (file: File) => Promise<void>;
  talk: () => Promise<void>;
  stopTalking: () => void;
  retry: () => void;
  restart: () => void;
  replay: (m: Msg) => void;
};

const Ctx = createContext<ReportCtx>(null as unknown as ReportCtx);
export const useReport = () => useContext(Ctx);

const LISTEN_AFTER: TurnResult['expect'][] = ['speech', 'confirm', 'choice', 'location'];

export function ReportProvider({ children }: { children: ReactNode }) {
  const app = useApp();
  const voice = useVoice();
  const nav = useNavigate();
  const loc = useLocation();
  const [draftId, setDraftId] = useState<string | null>(null);
  const [draft, setDraft] = useState<DraftState | null>(null);
  const [messages, setMessages] = useState<Msg[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const [handsFree, setHandsFree] = useState(true);
  const handsFreeRef = useRef(true);
  const failed = useRef<null | (() => void)>(null);
  const alive = useRef(true);
  const draftRef = useRef<string | null>(null);
  const msgsRef = useRef<Msg[]>([]);
  msgsRef.current = messages;

  useEffect(() => {
    alive.current = true;
    return () => void (alive.current = false);
  }, []);
  const booted = useRef(false);

  const setHF = (v: boolean) => {
    handsFreeRef.current = v;
    setHandsFree(v);
  };

  const context = () => msgsRef.current.slice(-6).map((m) => ({ role: m.role, content: m.text }));

  const listenAndSend = async (): Promise<void> => {
    const r = await voice.listen(context());
    if (!alive.current) return;
    if (!r || !r.text.trim()) return; // nothing heard: wait for the citizen to tap the mic
    await sendText(r.text, r.provider, r.language);
  };

  const handle = async (res: TurnResult, opts: { speak?: boolean } = {}) => {
    setDraftId(res.draftId);
    draftRef.current = res.draftId;
    localStorage.setItem('ss_draft', res.draftId);
    setDraft(res.state);
    app.followLanguage(res.state.language);
    if (res.reply) setMessages((m) => [...m, { role: 'assistant', text: res.reply!.text, en: res.reply!.en }]);
    if (res.state.step === 'submitted') localStorage.removeItem('ss_draft');
    if (res.reply && opts.speak !== false) await voice.say(res.reply.text, res.state.language, app.langOf);
    if (alive.current && handsFreeRef.current && LISTEN_AFTER.includes(res.expect) && res.reply) await listenAndSend();
  };

  const run = async (fn: () => Promise<TurnResult>, retryable: () => void) => {
    setBusy(true);
    setError(null);
    try {
      const res = await fn();
      failed.current = null;
      setBusy(false);
      await handle(res);
    } catch (e) {
      setBusy(false);
      const err = e as ApiError;
      setError(err.code === 'NETWORK' || err.status >= 500 || err.status === 0 ? 'offline' : err.message);
      failed.current = retryable;
    }
  };

  const common = () => ({ deviceId: deviceId(), draftId: draftRef.current, language: app.lang.code, languageLocked: app.locked });

  const sendText = useCallback(async (text: string, provider?: string | null, sttLanguage?: string | null) => {
    setMessages((m) => [...m, { role: 'user', text, provider }]);
    const go = () => run(() => api<TurnResult>('/conversation/turn', { body: { ...common(), text, provider: provider ?? 'typed', sttLanguage } }), go);
    await go();
  }, [app.lang.code, app.locked]); // eslint-disable-line react-hooks/exhaustive-deps

  const action = useCallback(async (a: string, payload?: Record<string, unknown>) => {
    if (a === 'gps') {
      // silent location update for the map
      try {
        const res = await api<TurnResult>('/conversation/turn', { body: { ...common(), action: a, payload } });
        setDraft(res.state);
      } catch {}
      return;
    }
    const go = () => run(() => api<TurnResult>('/conversation/turn', { body: { ...common(), action: a, payload } }), go);
    await go();
  }, [app.lang.code, app.locked]); // eslint-disable-line react-hooks/exhaustive-deps

  const uploadPhoto = useCallback(async (file: File) => {
    voice.cancel();
    const img = await compressImage(file);
    setPhotoPreview(img.dataUrl);
    const go = () => run(() => api<TurnResult>('/conversation/photo', { body: { deviceId: deviceId(), draftId: draftRef.current, image: img.base64, mime: 'image/jpeg' } }), go);
    await go();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const start = async (listenFirst: boolean) => {
    setMessages([]);
    setDraft(null);
    setPhotoPreview(null);
    draftRef.current = null;
    setBusy(true);
    try {
      const res = await api<TurnResult>('/conversation/turn', { body: { ...common(), draftId: null, action: 'start' } });
      setBusy(false);
      // The greeting was already shown on the home screen; when the citizen tapped the big mic, listen straight away.
      await handle(res, { speak: !listenFirst });
    } catch (e) {
      setBusy(false);
      setError('offline');
      failed.current = () => start(listenFirst);
    }
  };

  // Start or resume a report when the flow opens
  useEffect(() => {
    if (booted.current) return;
    booted.current = true;
    const params = new URLSearchParams(loc.search);
    const fresh = params.get('new') === '1';
    const saved = localStorage.getItem('ss_draft');
    if (!fresh && saved) {
      api<{ draftId: string; state: DraftState; messages: Msg[] }>(`/conversation/${saved}?device=${deviceId()}`)
        .then((r) => {
          if (r.state.step === 'submitted') return start(false);
          draftRef.current = r.draftId;
          setDraftId(r.draftId);
          setDraft(r.state);
          setMessages(r.messages);
          if (r.state.hasPhoto) setPhotoPreview(`/api/drafts/${r.draftId}/photo?device=${deviceId()}`);
        })
        .catch(() => start(false));
    } else {
      start(params.get('listen') === '1');
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Each step lives on its own screen
  useEffect(() => {
    if (!draft) return;
    const want = ['photo', 'enhance'].includes(draft.step) ? '/report/photo' : ['review', 'submitted'].includes(draft.step) ? '/report/review' : '/report';
    if (loc.pathname !== want) nav(want, { replace: true });
  }, [draft?.step]); // eslint-disable-line react-hooks/exhaustive-deps

  const value: ReportCtx = {
    draftId,
    draft,
    messages,
    busy,
    error,
    photoPreview,
    handsFree,
    voice,
    sendText,
    action,
    uploadPhoto,
    talk: async () => {
      setHF(true);
      await listenAndSend();
    },
    stopTalking: () => {
      setHF(false);
      voice.cancel();
    },
    retry: () => failed.current?.(),
    restart: () => {
      localStorage.removeItem('ss_draft');
      start(false);
    },
    replay: (m) => voice.say(m.text, draft?.language, app.langOf),
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
