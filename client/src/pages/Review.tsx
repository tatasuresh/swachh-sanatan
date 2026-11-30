import { Link } from 'react-router-dom';
import { useReport } from '../lib/report';
import { useApp } from '../lib/app';
import { Bubble, Icon, Progress, TopBar } from '../components/ui';
import { ReportDock } from './Report';

/** Screen 4: review, read aloud, submit only after an explicit yes */
export default function Review() {
  const r = useReport();
  const { t, en, subtitles } = useApp();
  const d = r.draft;
  const last = [...r.messages].reverse().find((m) => m.role === 'assistant');
  if (!d) return <div className="screen flow" />;

  if (d.step === 'submitted' && d.trackingId) {
    return (
      <div className="screen flow">
        <TopBar title={t('submittedTitle')} />
        <main className="flow-main done">
          <div className="done-badge">{Icon.check(40)}</div>
          <h2>{t('submittedTitle')}</h2>
          <span className="muted">{t('yourNumber')}</span>
          <div className="tracking-id">{d.trackingId}</div>
          {last && <Bubble m={last} onReplay={() => r.replay(last)} />}
          <Link className="btn primary wide" to={`/complaints/${d.trackingId}`}>
            {t('track')}
          </Link>
          <button className="btn outline wide" onClick={r.restart}>
            {t('newReport')}
          </button>
          <span className="muted small center">{t('orSay')}</span>
          <Link to="/" className="btn ghost small">
            {t('home')}
          </Link>
        </main>
      </div>
    );
  }

  return (
    <div className="screen flow">
      <TopBar title={t('review')} back="/report/photo" />
      <Progress n={4} />
      <main className="flow-main">
        <div className="card review-card">
          {r.photoPreview && <img className="review-photo" src={r.photoPreview} alt="Photo of the problem" />}
          <div className="review-body">
            <span className="kicker">{t('category')}</span>
            <strong>{t(`cat.${d.category || 'other'}`)}</strong>
            <span className="kicker">{t('location')}</span>
            <span>
              {Icon.pin(14)} {d.location?.address}
            </span>
            <span className="muted tiny">
              {d.location?.source === 'gps' ? 'GPS' : d.location?.source === 'pin' ? 'Map pin' : 'Landmark'} · {d.location?.lat.toFixed(5)}, {d.location?.lng.toFixed(5)}
            </span>
          </div>
        </div>
        <div className="card">
          <span className="kicker">{t('description')}</span>
          <p className="desc">{d.approved ?? d.summary}</p>
          {subtitles && (d.approvedEn || d.summaryEn) && <p className="sub">{d.approvedEn ?? d.summaryEn}</p>}
          {d.vision && d.vision.visible_issues.length > 0 && (
            <>
              <span className="kicker">{t('findings')}</span>
              <ul className="findings">
                {d.vision.visible_issues.map((x, i) => (
                  <li key={i}>{x}</li>
                ))}
              </ul>
            </>
          )}
        </div>
        {last && <Bubble m={last} onReplay={() => r.replay(last)} />}
        <div className="quick">
          <button className="btn primary big" onClick={() => r.action('submit')} disabled={r.busy}>
            {t('submit')}
          </button>
          <button className="btn outline" onClick={() => r.action('no')} disabled={r.busy}>
            {t('no')}
          </button>
        </div>
      </main>
      <ReportDock hintKey="a.yesNo" />
    </div>
  );
}
