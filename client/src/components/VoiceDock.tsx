import { useState, type ReactNode } from 'react';
import { useApp, type VoiceState } from '../lib/app';
import { Icon, Waveform } from './ui';

/** The footer every voice screen shares: big mic, live waveform, hint, and a type-instead fallback. */
export function VoiceDock(props: {
  state: VoiceState;
  busy?: boolean;
  level: number;
  interim?: string;
  hint: string;
  hintEn?: string;
  onMic: () => void;
  onStop: () => void;
  onType: (text: string) => void;
  error?: string | null;
  extra?: ReactNode;
  disabled?: boolean;
}) {
  const { t, subtitles, config } = useApp();
  const [typing, setTyping] = useState(false);
  const [text, setText] = useState('');
  const active = props.state === 'listening';
  const label =
    props.state === 'listening' ? t('listening') : props.state === 'transcribing' || props.busy ? t('thinking') : props.state === 'speaking' ? t('speaking') : props.hint;
  const errText =
    props.error === 'mic' ? t('micBlocked') : props.error === 'offline' ? t('offline') : props.error === 'nostt' ? t('demoStt') : props.error === 'stt' ? t('a.repeat') : props.error;

  const submit = () => {
    const v = text.trim();
    if (!v) return;
    props.onType(v);
    setText('');
  };

  return (
    <footer className="dock">
      {errText && (
        <div className="dock-error" role="alert">
          {Icon.alert(16)} {errText}
        </div>
      )}
      {typing ? (
        <form
          className="type-row"
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          <input className="input" autoFocus value={text} onChange={(e) => setText(e.target.value)} placeholder={t('typeHere')} aria-label={t('typeHere')} />
          <button className="icon-btn primary" type="submit" aria-label={t('send')} disabled={props.busy}>
            {Icon.send()}
          </button>
          <button className="icon-btn" type="button" onClick={() => setTyping(false)} aria-label={t('tapToSpeak')}>
            {Icon.mic(20)}
          </button>
        </form>
      ) : (
        <div className="dock-row">
          <button
            className={`mic-btn ${active ? 'live' : ''} ${props.busy || props.state === 'transcribing' ? 'busy' : ''}`}
            onClick={active || props.state === 'speaking' ? props.onStop : props.onMic}
            aria-label={active ? t('tapToStop') : t('tapToSpeak')}
            disabled={props.disabled || props.busy || props.state === 'transcribing'}
          >
            {active ? Icon.stop(26) : Icon.mic(28)}
          </button>
          <div className="dock-text">
            <Waveform level={props.level} active={active} />
            <span className="dock-hint">{props.interim && active ? `“${props.interim}”` : label}</span>
            {subtitles && props.hintEn && !active && <span className="sub">{props.hintEn}</span>}
          </div>
          {props.extra}
          <button className="icon-btn outline" onClick={() => setTyping(true)} aria-label={t('typeInstead')}>
            {Icon.keyboard()}
          </button>
        </div>
      )}
      {config && <span className="provider-note">{t('sttBy', { provider: config.providers.stt })}</span>}
    </footer>
  );
}
