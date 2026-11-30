import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useApp } from '../lib/app';
import type { Msg } from '../lib/report';

const stroke = { fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };

export const Icon = {
  mic: (s = 24) => (
    <svg width={s} height={s} viewBox="0 0 24 24" {...stroke} aria-hidden="true">
      <rect x="9" y="2" width="6" height="12" rx="3" />
      <path d="M5 11a7 7 0 0 0 14 0" />
      <line x1="12" y1="18" x2="12" y2="22" />
    </svg>
  ),
  stop: (s = 24) => (
    <svg width={s} height={s} viewBox="0 0 24 24" aria-hidden="true">
      <rect x="6" y="6" width="12" height="12" rx="2" fill="currentColor" />
    </svg>
  ),
  speaker: (s = 18) => (
    <svg width={s} height={s} viewBox="0 0 24 24" {...stroke} aria-hidden="true">
      <path d="M11 5L6 9H2v6h4l5 4V5z" />
      <path d="M15.5 8.5a5 5 0 0 1 0 7" />
    </svg>
  ),
  globe: (s = 18) => (
    <svg width={s} height={s} viewBox="0 0 24 24" {...stroke} aria-hidden="true">
      <circle cx="12" cy="12" r="10" />
      <path d="M2 12h20" />
      <path d="M12 2a15 15 0 0 1 0 20a15 15 0 0 1 0-20" />
    </svg>
  ),
  back: (s = 22) => (
    <svg width={s} height={s} viewBox="0 0 24 24" {...stroke} aria-hidden="true">
      <path d="M15 18l-6-6 6-6" />
    </svg>
  ),
  keyboard: (s = 20) => (
    <svg width={s} height={s} viewBox="0 0 24 24" {...stroke} aria-hidden="true">
      <rect x="2" y="6" width="20" height="12" rx="2" />
      <path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M7 14h10" />
    </svg>
  ),
  camera: (s = 20) => (
    <svg width={s} height={s} viewBox="0 0 24 24" {...stroke} aria-hidden="true">
      <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" />
      <circle cx="12" cy="13" r="4" />
    </svg>
  ),
  image: (s = 20) => (
    <svg width={s} height={s} viewBox="0 0 24 24" {...stroke} aria-hidden="true">
      <rect x="3" y="3" width="18" height="18" rx="2" />
      <circle cx="8.5" cy="8.5" r="1.5" />
      <path d="M21 15l-5-5L5 21" />
    </svg>
  ),
  check: (s = 16) => (
    <svg width={s} height={s} viewBox="0 0 24 24" {...stroke} strokeWidth={2.6} aria-hidden="true">
      <path d="M20 6L9 17l-5-5" />
    </svg>
  ),
  list: (s = 20) => (
    <svg width={s} height={s} viewBox="0 0 24 24" {...stroke} aria-hidden="true">
      <path d="M9 11l3 3L22 4" />
      <path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" />
    </svg>
  ),
  pin: (s = 20) => (
    <svg width={s} height={s} viewBox="0 0 24 24" {...stroke} aria-hidden="true">
      <path d="M12 2a7 7 0 0 0-7 7c0 5 7 13 7 13s7-8 7-13a7 7 0 0 0-7-7z" />
      <circle cx="12" cy="9" r="2.5" />
    </svg>
  ),
  send: (s = 20) => (
    <svg width={s} height={s} viewBox="0 0 24 24" {...stroke} aria-hidden="true">
      <path d="M22 2L11 13" />
      <path d="M22 2l-7 20-4-9-9-4 20-7z" />
    </svg>
  ),
  alert: (s = 18) => (
    <svg width={s} height={s} viewBox="0 0 24 24" {...stroke} aria-hidden="true">
      <circle cx="12" cy="12" r="10" />
      <path d="M12 8v4M12 16h.01" />
    </svg>
  ),
};

export function LogoMark({ size = 36, radius = 10 }: { size?: number; radius?: number }) {
  return (
    <span className="logo-mark" style={{ width: size, height: size, borderRadius: radius }}>
      <svg width={size * 0.82} height={size * 0.82} viewBox="0 0 100 100" aria-hidden="true">
        <g transform="translate(2 -4)">
          <line x1="74" y1="14" x2="44" y2="52" stroke="#FFFFFF" strokeWidth="7" strokeLinecap="round" />
          <path d="M35 49.4 L49 60.6 L37.6 92.4 Q18 88 6.4 67.6 Z" fill="#FFFFFF" />
          <path d="M38 56 L20 80 M42 59 L31 86 M34 53 L14 72" stroke="#C2410C" strokeWidth="2.5" strokeLinecap="round" fill="none" />
          <line x1="34.3" y1="48.8" x2="49.7" y2="61.2" stroke="#7C2D12" strokeWidth="7" strokeLinecap="round" />
        </g>
        <path d="M68 58 H84 A10 10 0 0 1 94 68 V76 A10 10 0 0 1 84 86 H71 L60 95 L62.5 84.6 A10 10 0 0 1 58 76 V68 A10 10 0 0 1 68 58 Z" fill="#FFFFFF" stroke="#C2410C" strokeWidth="4" strokeLinejoin="round" />
        <rect x="65.5" y="68" width="4" height="8" rx="2" fill="#C2410C" />
        <rect x="71.5" y="64" width="4" height="16" rx="2" fill="#C2410C" />
        <rect x="77.5" y="66" width="4" height="12" rx="2" fill="#C2410C" />
        <rect x="83.5" y="69" width="4" height="6" rx="2" fill="#C2410C" />
      </svg>
    </span>
  );
}

export function TopBar({ title, back = '/', right }: { title: ReactNode; back?: string; right?: ReactNode }) {
  const { t } = useApp();
  return (
    <header className="topbar">
      <Link to={back} className="icon-btn" aria-label={t('back') || 'Back'}>
        {Icon.back()}
      </Link>
      <h1 className="topbar-title">{title}</h1>
      {right}
    </header>
  );
}

export function Progress({ n }: { n: number }) {
  return (
    <nav className="progress" aria-label={`Step ${n} of 4`}>
      {[1, 2, 3, 4].map((i) => (
        <div key={i} className={i <= n ? 'on' : ''} />
      ))}
    </nav>
  );
}

export function Bubble({ m, onReplay }: { m: Msg; onReplay?: () => void }) {
  const { subtitles } = useApp();
  if (m.role === 'user')
    return (
      <div className="bubble-row user">
        <div className="bubble user">{m.text}</div>
        {m.provider && <span className="bubble-meta">{m.provider === 'typed' ? '⌨' : m.provider}</span>}
      </div>
    );
  return (
    <div className="bubble-row bot">
      {onReplay && (
        <button className="icon-btn soft" onClick={onReplay} aria-label="Play this reply again">
          {Icon.speaker()}
        </button>
      )}
      <div className="bubble bot">
        <span>{m.text}</span>
        {subtitles && m.en && m.en !== m.text && <span className="sub">{m.en}</span>}
      </div>
    </div>
  );
}

export function StatusPill({ status }: { status: string }) {
  const { t } = useApp();
  const cls = { Submitted: 'st-sub', Assigned: 'st-asg', 'In Progress': 'st-prog', Resolved: 'st-res' }[status] ?? 'st-sub';
  return <span className={`pill ${cls}`}>{t(`status.${status}`) || status}</span>;
}

export function Waveform({ level, active }: { level: number; active: boolean }) {
  const base = [8, 14, 22, 12, 18, 22, 13, 7, 16, 10, 20, 8, 5, 5];
  return (
    <div className="wave" aria-hidden="true">
      {base.map((h, i) => (
        <div key={i} className={i % 3 === 0 ? 'alt' : ''} style={{ height: active ? Math.max(4, Math.min(22, h * (0.35 + level * 1.6))) : 4 }} />
      ))}
    </div>
  );
}

export function DemoBanner() {
  const { config, t, demo } = useApp();
  if (!config) return null;
  const sttDemo = !config.features.wispr && !config.features.openai;
  if (!demo && !sttDemo) return null;
  return (
    <div className="demo-banner" role="note">
      <strong>{t('demoMode') || 'Demo mode'}:</strong> {sttDemo ? t('demoStt') : ''} {demo ? t('demoAi') : ''}
    </div>
  );
}

export function LanguageSheet({ onClose }: { onClose: () => void }) {
  const { config, lang, locked, setLanguage, t, subtitles, setSubtitles } = useApp();
  const [q, setQ] = useState('');
  const list = (config?.languages ?? []).filter((l) => !q || `${l.name} ${l.native}`.toLowerCase().includes(q.toLowerCase()));
  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label={t('chooseLanguage')} onClick={(e) => e.stopPropagation()}>
        <div className="sheet-head">
          <h2>{t('chooseLanguage')}</h2>
          <button className="btn ghost small" onClick={onClose}>✕</button>
        </div>
        <button className={`lang-row ${!locked ? 'on' : ''}`} onClick={() => (setLanguage(lang.code, false), onClose())}>
          <span>{Icon.mic(18)}</span>
          <span className="lang-name">{t('autoDetect')}</span>
        </button>
        <input className="input" placeholder="Search / खोजें / தேடு" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search languages" />
        <div className="lang-grid">
          {list.map((l) => (
            <button key={l.code} className={`lang-row ${locked && l.code === lang.code ? 'on' : ''}`} onClick={() => (setLanguage(l.code, true), onClose())} lang={l.bcp47}>
              <span className="lang-native">{l.native}</span>
              <span className="lang-name">{l.name}</span>
              {l.tts === 'limited' && <span className="lang-note" title={l.capability.notes.join(' ')}>text + approx. voice</span>}
            </button>
          ))}
        </div>
        <label className="toggle-row">
          <input type="checkbox" checked={localStorage.getItem('ss_subs') !== 'false'} onChange={(e) => setSubtitles(e.target.checked)} />
          <span>{t('subtitles') || 'English subtitles'}</span>
          <span className="muted">{subtitles ? '' : ''}</span>
        </label>
        {lang.capability.notes.length > 0 && <p className="muted small">{lang.capability.notes.join(' ')}</p>}
        <p className="muted small">
          {config?.providers && `Speech: ${lang.capability.stt} · Voice: ${lang.capability.tts}`}
        </p>
      </div>
    </div>
  );
}

export function LangPill() {
  const { lang, locked } = useApp();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button className="lang-pill" onClick={() => setOpen(true)} aria-label={`Language: ${lang.name}. Tap to change`}>
        {Icon.globe()}
        <span lang={lang.bcp47}>{lang.native}</span>
        {!locked && <span className="auto-tag">auto</span>}
      </button>
      {open && <LanguageSheet onClose={() => setOpen(false)} />}
    </>
  );
}
