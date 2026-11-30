import { Link, useNavigate } from 'react-router-dom';
import { useApp, useVoice } from '../lib/app';
import { DemoBanner, Icon, LangPill, LogoMark } from '../components/ui';

export default function Home() {
  const { t, en, subtitles, config, lang } = useApp();
  const voice = useVoice();
  const nav = useNavigate();

  return (
    <div className="screen home">
      <header className="home-head">
        <div className="brand">
          <LogoMark />
          <span className="brand-name">Swachh Sanatan</span>
        </div>
        <LangPill />
      </header>
      <DemoBanner />

      <section className="greet">
        <button className="speaking-chip" onClick={() => voice.say(t('a.greet'))} aria-label={t('replay')}>
          <span className="dot">{Icon.speaker(13)}</span>
          {voice.state === 'speaking' ? t('speaking') : t('replay')}
        </button>
        <h1 lang={lang.bcp47}>{t('a.greet')}</h1>
        {subtitles && <p className="sub">{en('a.greet')}</p>}
      </section>

      <section className="mic-hero">
        <div className="ring1">
          <div className="ring2">
            <button className="hero-mic" onClick={() => nav('/report?new=1&listen=1')} aria-label={t('reportIssue')}>
              {Icon.mic(60)}
            </button>
          </div>
        </div>
        <div className="hero-label">
          <span className="big">{t('reportIssue')}</span>
          <span className="muted">{t('reportHint')}</span>
          {subtitles && <span className="sub">{en('reportIssue')}: {en('reportHint').toLowerCase()}</span>}
        </div>
        <div className="example">{t('example')}</div>
      </section>

      <section className="home-foot">
        <Link to="/complaints" className="btn outline wide">
          {Icon.list()} {t('myComplaints')}
        </Link>
        <span className="muted center small">{t('orSay')}</span>
        <span className="muted center tiny">
          {config ? t('sttBy', { provider: config.providers.stt }) : ''} · <Link to="/admin">{t('admin') || 'Municipal console'}</Link>
        </span>
      </section>
    </div>
  );
}
