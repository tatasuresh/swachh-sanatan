import { useEffect, useRef, useState } from 'react';
import { Outlet } from 'react-router-dom';
import { ReportProvider, useReport } from '../lib/report';
import { useApp } from '../lib/app';
import { STEPS_PROGRESS } from '../lib/api';
import { Bubble, Icon, LangPill, Progress, TopBar } from '../components/ui';
import { VoiceDock } from '../components/VoiceDock';
import { PinMap } from '../components/MapView';

export function ReportLayout() {
  return (
    <ReportProvider>
      <Outlet />
    </ReportProvider>
  );
}

/** Shared footer for all report screens. */
export function ReportDock({ hintKey, extra }: { hintKey: string; extra?: React.ReactNode }) {
  const r = useReport();
  const { t, en } = useApp();
  return (
    <VoiceDock
      state={r.voice.state}
      busy={r.busy}
      level={r.voice.level}
      interim={r.voice.interim}
      hint={t(hintKey)}
      hintEn={en(hintKey)}
      onMic={r.talk}
      onStop={r.stopTalking}
      onType={(text) => r.sendText(text, 'typed')}
      error={r.error ?? r.voice.error}
      extra={
        <>
          {extra}
          {r.error && (
            <button className="btn small" onClick={r.retry}>
              {t('retry')}
            </button>
          )}
        </>
      }
    />
  );
}

export function Chat({ limit }: { limit?: number }) {
  const r = useReport();
  const end = useRef<HTMLDivElement>(null);
  const msgs = limit ? r.messages.slice(-limit) : r.messages;
  useEffect(() => {
    end.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [r.messages.length, r.busy]);
  return (
    <div className="chat">
      {msgs.map((m, i) => (
        <Bubble key={i} m={m} onReplay={m.role === 'assistant' ? () => r.replay(m) : undefined} />
      ))}
      {r.busy && (
        <div className="bubble-row bot">
          <div className="bubble bot typing">
            <span />
            <span />
            <span />
          </div>
        </div>
      )}
      <div ref={end} />
    </div>
  );
}

function HeardChip() {
  const { draft } = useReport();
  const { langOf, t } = useApp();
  if (!draft?.languagesHeard.length) return <LangPill />;
  return <span className="chip">{t('heard', { lang: draft.languagesHeard.map((c) => langOf(c).name).join(' + ') })}</span>;
}

/** Screen 2: conversation + location */
export default function Conversation() {
  const r = useReport();
  const { t, en, subtitles } = useApp();
  const d = r.draft;
  const [geoError, setGeoError] = useState(false);
  const [moving, setMoving] = useState(false);
  const asked = useRef(false);

  // Ask for GPS once the location step starts (or earlier, as soon as the issue is confirmed)
  useEffect(() => {
    if (!d || asked.current) return;
    if (d.step === 'location' || d.step === 'confirm_issue') {
      asked.current = true;
      if (!navigator.geolocation) return setGeoError(true);
      navigator.geolocation.getCurrentPosition(
        (p) => r.action('gps', { lat: p.coords.latitude, lng: p.coords.longitude }),
        () => setGeoError(true),
        { enableHighAccuracy: true, timeout: 12000, maximumAge: 60000 },
      );
    }
  }, [d?.step]); // eslint-disable-line react-hooks/exhaustive-deps

  const showMap = d && (d.step === 'location' || (d.step === 'confirm_issue' && d.location));
  const point = d?.location ?? (d?.gps ? { ...d.gps, address: '', source: 'gps' as const, confirmed: false } : null);

  return (
    <div className="screen flow">
      <TopBar title={t('complaint')} right={<HeardChip />} />
      <Progress n={d ? STEPS_PROGRESS[d.step] : 1} />
      <main className="flow-main">
        <Chat />
        {showMap && (
          <div className="card map-card">
            {point ? (
              <div className="map-wrap">
                <PinMap
                  lat={point.lat}
                  lng={point.lng}
                  draggable={moving}
                  onMove={(lat, lng) => {
                    setMoving(false);
                    r.action('pin', { lat, lng });
                  }}
                />
                <button className={`btn small map-btn ${moving ? 'primary' : ''}`} onClick={() => setMoving((v) => !v)}>
                  {Icon.pin(16)} {moving ? t('dragPin') : t('movePin')}
                </button>
              </div>
            ) : (
              <div className="map-empty">{geoError ? t('locationDenied') : t('locating')}</div>
            )}
            <div className="map-info">
              {point?.address && (
                <span className="addr">
                  {Icon.pin(14)} {point.address}
                </span>
              )}
              {d?.step === 'location' && point && (
                <button className="btn primary small" onClick={() => r.action('here')} disabled={r.busy}>
                  {Icon.check()} {t('useThisLocation')}
                </button>
              )}
              {subtitles && d?.step === 'location' && <span className="sub">{en('a.askLocation')}</span>}
            </div>
          </div>
        )}
        {d?.step === 'confirm_issue' && (
          <div className="quick">
            <button className="btn primary" onClick={() => r.action('yes')} disabled={r.busy}>
              {t('yes')}
            </button>
            <button className="btn outline" onClick={() => r.action('no')} disabled={r.busy}>
              {t('no')}
            </button>
          </div>
        )}
      </main>
      <ReportDock hintKey={d?.step === 'location' ? 'a.askWhere' : 'tapToSpeak'} />
    </div>
  );
}
