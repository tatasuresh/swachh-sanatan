import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api, deviceId, fmtTime, type Complaint, type ComplaintEvent, type Reply } from '../lib/api';
import { useApp, useVoice } from '../lib/app';
import { Bubble, Icon, LangPill, StatusPill, TopBar } from '../components/ui';
import { VoiceDock } from '../components/VoiceDock';
import { PinMap } from '../components/MapView';

/** Conversational tracking: "What happened to my complaint?" answered by voice. */
function useAsk(trackingId: string | null, onChange: () => void) {
  const app = useApp();
  const voice = useVoice();
  const [qa, setQa] = useState<{ q: string; a: Reply } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const ask = useCallback(
    async (text: string) => {
      setBusy(true);
      setError(null);
      try {
        const r = await api<{ reply: Reply; action: string }>('/complaints/ask', { body: { deviceId: deviceId(), text, language: app.lang.code, trackingId } });
        setQa({ q: text, a: r.reply });
        setBusy(false);
        onChange();
        await voice.say(r.reply.text);
      } catch {
        setBusy(false);
        setError('offline');
      }
    },
    [app.lang.code, trackingId, onChange, voice],
  );

  const talk = async () => {
    const r = await voice.listen([]);
    if (r?.text) await ask(r.text);
  };
  return { voice, qa, busy, error, ask, talk };
}

export function MyComplaints() {
  const { t, en, subtitles } = useApp();
  const [list, setList] = useState<Complaint[] | null>(null);
  const load = useCallback(() => {
    api<{ complaints: Complaint[] }>(`/complaints?device=${deviceId()}`)
      .then((r) => setList(r.complaints))
      .catch(() => setList((l) => l ?? []));
  }, []);
  useEffect(() => {
    load();
  }, [load]);
  const a = useAsk(null, load);

  const feedback = async (c: Complaint, satisfied: boolean) => {
    await api(`/complaints/${c.tracking_id}/feedback`, { body: { deviceId: deviceId(), satisfied } });
    load();
    a.voice.say(t(satisfied ? 'a.thanksYes' : 'a.thanksNo'));
  };

  return (
    <div className="screen flow">
      <TopBar title={t('myComplaints')} right={<LangPill />} />
      <main className="flow-main">
        {subtitles && <p className="sub">{en('myComplaints')}</p>}
        {a.qa && (
          <>
            <Bubble m={{ role: 'user', text: a.qa.q }} />
            <Bubble m={{ role: 'assistant', text: a.qa.a.text, en: a.qa.a.en }} onReplay={() => a.voice.say(a.qa!.a.text)} />
          </>
        )}
        {list === null && <p className="muted center">…</p>}
        {list?.length === 0 && <p className="empty">{t('noComplaints')}</p>}
        {list?.map((c) => (
          <div key={c.tracking_id} className="card complaint-card">
            <Link to={`/complaints/${c.tracking_id}`} className="complaint-link">
              <div className="row between">
                <span className="cid">{c.tracking_id}</span>
                <StatusPill status={c.status} />
              </div>
              <strong className="ctitle">{c.approved_description}</strong>
              <span className="muted small">
                {t(`cat.${c.category}`)} · {fmtTime(c.created_at)}
              </span>
              {subtitles && c.approved_description_en && c.approved_description_en !== c.approved_description && <span className="sub">{c.approved_description_en}</span>}
            </Link>
            {c.status === 'Resolved' && c.citizen_satisfied === null && (
              <div className="clean-ask">
                <span>{t('wasCleaned')}</span>
                <div className="row">
                  <button className="btn primary small" onClick={() => feedback(c, true)}>
                    {t('cleanedYes')}
                  </button>
                  <button className="btn outline small" onClick={() => feedback(c, false)}>
                    {t('cleanedNo')}
                  </button>
                </div>
              </div>
            )}
            {c.citizen_satisfied === true && <span className="note good">{Icon.check(14)} {t('youConfirmed')}</span>}
            {c.citizen_satisfied === false && <span className="note warn">{t('youDisputed')}</span>}
          </div>
        ))}
        <Link to="/report?new=1&listen=1" className="btn outline wide">
          {Icon.mic(18)} {t('newReport')}
        </Link>
      </main>
      <VoiceDock
        state={a.voice.state}
        busy={a.busy}
        level={a.voice.level}
        interim={a.voice.interim}
        hint={t('orSay')}
        hintEn={en('orSay')}
        onMic={a.talk}
        onStop={a.voice.cancel}
        onType={a.ask}
        error={a.error ?? a.voice.error}
      />
    </div>
  );
}

const STEPS = ['Submitted', 'Assigned', 'In Progress', 'Resolved'] as const;

export function ComplaintDetails() {
  const { id = '' } = useParams();
  const { t, en, subtitles } = useApp();
  const [data, setData] = useState<{ complaint: Complaint; events: ComplaintEvent[] } | null>(null);
  const [missing, setMissing] = useState(false);
  const load = useCallback(() => {
    api<{ complaint: Complaint; events: ComplaintEvent[] }>(`/complaints/${id}?device=${deviceId()}`)
      .then(setData)
      .catch(() => setMissing(true));
  }, [id]);
  useEffect(() => {
    load();
  }, [load]);
  const a = useAsk(id, load);

  if (missing) return <div className="screen flow"><TopBar title={id} back="/complaints" /><p className="empty">Not found</p></div>;
  if (!data) return <div className="screen flow"><TopBar title={id} back="/complaints" /></div>;
  const c = data.complaint;
  const idx = STEPS.indexOf(c.status);
  const when = (kind: string, match?: RegExp) => data.events.find((e) => e.kind === kind && (!match || match.test(e.text)))?.created_at;
  const stepMeta = [
    fmtTime(c.created_at),
    when('assign') ? `${fmtTime(when('assign'))}${c.team_name ? ` · ${c.team_name}` : ''}` : '',
    when('status', /started work/) ? fmtTime(when('status', /started work/)) : '',
    c.resolved_at ? fmtTime(c.resolved_at) : '',
  ];

  const feedback = async (satisfied: boolean) => {
    await api(`/complaints/${c.tracking_id}/feedback`, { body: { deviceId: deviceId(), satisfied } });
    load();
    a.voice.say(t(satisfied ? 'a.thanksYes' : 'a.thanksNo'));
  };

  return (
    <div className="screen flow">
      <TopBar title={c.tracking_id} back="/complaints" right={<StatusPill status={c.status} />} />
      <main className="flow-main">
        <h2 className="detail-title">{c.approved_description}</h2>
        {subtitles && c.approved_description_en && <p className="sub">{c.approved_description_en}</p>}
        {a.qa ? (
          <>
            <Bubble m={{ role: 'user', text: a.qa.q }} />
            <Bubble m={{ role: 'assistant', text: a.qa.a.text, en: a.qa.a.en }} onReplay={() => a.voice.say(a.qa!.a.text)} />
          </>
        ) : (
          <button className="btn outline" onClick={() => a.ask(t('askStatus'))}>
            {Icon.speaker()} {t('askStatus')}
          </button>
        )}
        <ol className="timeline">
          {STEPS.map((s, i) => (
            <li key={s} className={i < idx ? 'done' : i === idx ? (s === 'Resolved' ? 'done' : 'now') : 'todo'}>
              <span className="dot" />
              <div>
                <strong>{t(`status.${s}`)}</strong>
                <span className="muted small">
                  {en(`status.${s}`)}
                  {stepMeta[i] && i <= idx ? ` · ${stepMeta[i]}` : ''}
                </span>
              </div>
            </li>
          ))}
        </ol>
        {c.status === 'Resolved' && c.citizen_satisfied === null && (
          <div className="card clean-ask">
            <strong>{t('wasCleaned')}</strong>
            <div className="row">
              <button className="btn primary" onClick={() => feedback(true)}>
                {t('cleanedYes')}
              </button>
              <button className="btn outline" onClick={() => feedback(false)}>
                {t('cleanedNo')}
              </button>
            </div>
          </div>
        )}
        {c.citizen_satisfied === true && <span className="note good">{Icon.check(14)} {t('youConfirmed')}</span>}
        {c.citizen_satisfied === false && <span className="note warn">{t('youDisputed')}</span>}
        <div className="card">
          {c.has_photo && <img className="detail-photo" src={`/api/complaints/${c.tracking_id}/photo?device=${deviceId()}`} alt="Photo of the problem" />}
          <span className="kicker">{t('location')}</span>
          <span>{c.address}</span>
          {c.lat && <div className="mini-map"><PinMap lat={c.lat} lng={c.lng} height={130} /></div>}
          <span className="kicker">{t('category')}</span>
          <span>{t(`cat.${c.category}`)}</span>
        </div>
        <details className="card">
          <summary>Activity</summary>
          <ul className="events">
            {data.events.map((e, i) => (
              <li key={i}>
                <span>{e.text}</span>
                <span className="muted tiny">{fmtTime(e.created_at)}</span>
              </li>
            ))}
          </ul>
        </details>
      </main>
      <VoiceDock
        state={a.voice.state}
        busy={a.busy}
        level={a.voice.level}
        interim={a.voice.interim}
        hint={t('askStatus')}
        hintEn={en('askStatus')}
        onMic={a.talk}
        onStop={a.voice.cancel}
        onType={a.ask}
        error={a.error ?? a.voice.error}
      />
    </div>
  );
}
