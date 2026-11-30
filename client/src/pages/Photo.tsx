import { useRef } from 'react';
import { useReport } from '../lib/report';
import { useApp } from '../lib/app';
import { STEPS_PROGRESS } from '../lib/api';
import { Bubble, Icon, Progress, TopBar } from '../components/ui';
import { ReportDock } from './Report';

/** Screen 3: mandatory photo + AI validation and the enhanced/original choice */
export default function Photo() {
  const r = useReport();
  const { t, en, subtitles, config } = useApp();
  const d = r.draft;
  const cam = useRef<HTMLInputElement>(null);
  const gal = useRef<HTMLInputElement>(null);
  const v = d?.vision;
  const last = [...r.messages].reverse().find((m) => m.role === 'assistant');
  const pick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (f) r.uploadPhoto(f);
    e.target.value = '';
  };
  const badge = v ? (v.photo_quality !== 'ok' ? ['bad', t('unclear')] : v.matches_description === 'match' ? ['good', t('matches')] : v.matches_description === 'partial' ? ['warn', t('partial')] : ['bad', t('mismatch')]) : null;

  return (
    <div className="screen flow">
      <TopBar title={t('photo')} back="/report" right={<span className="muted small">{t('photoRequired')}</span>} />
      <Progress n={d ? STEPS_PROGRESS[d.step] : 3} />
      <main className="flow-main">
        <input ref={cam} type="file" accept="image/*" capture="environment" hidden onChange={pick} />
        <input ref={gal} type="file" accept="image/*" hidden onChange={pick} />

        {r.photoPreview ? (
          <div className="photo-frame">
            <img src={r.photoPreview} alt="Your photo of the problem" />
            {v?.regions.map((g, i) => (
              <div key={i} className="region" style={{ left: `${g.x * 100}%`, top: `${g.y * 100}%`, width: `${g.w * 100}%`, height: `${g.h * 100}%` }}>
                <span>{g.label}</span>
              </div>
            ))}
            {r.busy && <div className="photo-busy">{t('analysing')}</div>}
            {badge && !r.busy && (
              <span className={`photo-badge ${badge[0]}`}>
                {badge[0] === 'good' && Icon.check(14)} {badge[1]}
              </span>
            )}
            {d?.visionStatus === 'off' && !r.busy && <span className="photo-badge warn">AI vision: key not set</span>}
          </div>
        ) : (
          <div className="photo-empty">
            <button className="btn primary big" onClick={() => cam.current?.click()}>
              {Icon.camera(22)} {t('takePhoto')}
            </button>
            <button className="btn outline" onClick={() => gal.current?.click()}>
              {Icon.image()} {t('chooseGallery')}
            </button>
          </div>
        )}

        {last && <Bubble m={last} onReplay={() => r.replay(last)} />}

        {d?.step === 'enhance' && (
          <>
            {d.enhanced ? (
              <div role="radiogroup" aria-label="Which description to use" className="choice-grid">
                <button role="radio" aria-checked="true" className="choice" onClick={() => r.action('use_enhanced')} disabled={r.busy}>
                  <strong>{t('useEnhanced')}</strong>
                  <span>{d.enhanced}</span>
                  {subtitles && d.enhancedEn && <span className="sub">{d.enhancedEn}</span>}
                </button>
                <button role="radio" aria-checked="false" className="choice" onClick={() => r.action('keep_original')} disabled={r.busy}>
                  <strong>{t('keepOriginal')}</strong>
                  <span>{d.summary}</span>
                  {subtitles && d.summaryEn && <span className="sub">{d.summaryEn}</span>}
                </button>
              </div>
            ) : (
              <div className="quick">
                <button className="btn outline" onClick={() => cam.current?.click()} disabled={r.busy}>
                  {Icon.camera()} {t('retake')}
                </button>
                <button className="btn primary" onClick={() => r.action('keep_original')} disabled={r.busy}>
                  {t('keepOriginal')}
                </button>
              </div>
            )}
          </>
        )}
        {r.photoPreview && d && (d.step === 'photo' || d.step === 'enhance') && !r.busy && (
          <button className="btn ghost small" onClick={() => cam.current?.click()}>
            {Icon.camera(16)} {t('retake')}
          </button>
        )}
        {config && !config.features.openai && <p className="muted small center">{config.providers.vision}</p>}
      </main>
      <ReportDock
        hintKey={d?.step === 'enhance' ? 'a.chooseDesc' : 'a.askPhoto'}
        extra={
          <button className="icon-btn outline" onClick={() => cam.current?.click()} aria-label={t('takePhoto')}>
            {Icon.camera()}
          </button>
        }
      />
    </div>
  );
}
