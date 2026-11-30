import { useCallback, useEffect, useState } from 'react';
import { api, fmtTime } from '../lib/api';
import { HotspotMap } from '../components/MapView';
import { CATS, LANG_NAMES, Pill, Toast, useTeams } from './shared';

type Hotspot = {
  key: number;
  lat: number;
  lng: number;
  n: number;
  level: 'Critical' | 'High' | 'Watch';
  name: string;
  categories: string[];
  languages: string[];
  oldestHours: number;
  items: { tracking_id: string; created_at: string; language: string; status: string; team: string | null; text: string }[];
};

export function HotspotsPage() {
  const [days, setDays] = useState(30);
  const [cat, setCat] = useState('');
  const [spots, setSpots] = useState<Hotspot[]>([]);
  const [sel, setSel] = useState<number | null>(null);
  const [summary, setSummary] = useState<string>('');
  const [team, setTeam] = useState('');
  const [toast, setToast] = useState<string | null>(null);
  const { teams, reload: reloadTeams } = useTeams();

  const load = useCallback(() => {
    api<{ hotspots: Hotspot[] }>(`/admin/hotspots?days=${days}${cat ? `&category=${cat}` : ''}`).then((r) => {
      setSpots(r.hotspots);
      setSel((s) => (s && r.hotspots.some((h) => h.key === s) ? s : r.hotspots[0]?.key ?? null));
    });
  }, [days, cat]);
  useEffect(() => {
    load();
  }, [load]);
  const s = spots.find((h) => h.key === sel) ?? null;

  useEffect(() => {
    setSummary('');
    if (!s) return;
    api<{ summary: string }>('/admin/hotspots/summary', { body: { trackingIds: s.items.map((i) => i.tracking_id) } })
      .then((r) => setSummary(r.summary))
      .catch(() => setSummary(''));
  }, [s?.key, s?.n]); // eslint-disable-line react-hooks/exhaustive-deps

  const dispatch = async () => {
    if (!s || !team) return;
    await api('/admin/hotspots/dispatch', { body: { trackingIds: s.items.map((i) => i.tracking_id), teamId: Number(team) } });
    setToast(`Dispatched ${teams.find((t) => t.id === Number(team))?.name} to ${s.name} (${s.n} complaints)`);
    load();
    reloadTeams();
  };
  const merge = async () => {
    if (!s) return;
    const r = await api<{ workOrder: string }>('/admin/hotspots/merge', { body: { trackingIds: s.items.map((i) => i.tracking_id) } });
    setToast(`Merged ${s.n} reports into work order ${r.workOrder}`);
  };

  return (
    <>
      <div className="admin-head">
        <div>
          <span className="muted small">Open complaints within 150 m are grouped into one hotspot</span>
          <h1>Unclean hotspots</h1>
        </div>
        <div className="filters">
          <div className="seg" style={{ width: 240 }}>
            {[
              [1, 'Today'],
              [7, '7 days'],
              [30, '30 days'],
            ].map(([d, l]) => (
              <button key={d} className={days === d ? 'on' : ''} onClick={() => setDays(d as number)}>
                {l}
              </button>
            ))}
          </div>
          <select value={cat} onChange={(e) => setCat(e.target.value)} aria-label="Issue type">
            <option value="">All issues</option>
            {Object.entries(CATS).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </div>
      </div>
      <div className="grid-2">
        <section className="panel" style={{ padding: 8 }}>
          <HotspotMap spots={spots} selected={sel} onSelect={setSel} height={560} />
          <div className="row small muted" style={{ padding: '4px 8px' }}>
            <span>● Critical · 10+</span>
            <span>● High · 5–9</span>
            <span>● Watch · under 5</span>
            <span>{spots.length} hotspots</span>
          </div>
        </section>
        {s ? (
          <section className="panel">
            <span className={`pill ${s.level === 'Critical' ? 'st-prog' : s.level === 'High' ? 'st-asg' : 'st-sub'}`} style={{ alignSelf: 'flex-start' }}>
              {s.level} hotspot
            </span>
            <h2>{s.name}</h2>
            <div className="tiles" style={{ gridTemplateColumns: 'repeat(3, 1fr)', gap: 8 }}>
              <div className="tile" style={{ padding: 10 }}>
                <div>
                  <b>{s.n}</b>
                  <span className="muted tiny">Complaints</span>
                </div>
              </div>
              <div className="tile" style={{ padding: 10 }}>
                <div>
                  <b>{s.categories.length}</b>
                  <span className="muted tiny">Issue types</span>
                </div>
              </div>
              <div className="tile" style={{ padding: 10 }}>
                <div>
                  <b>{s.oldestHours >= 24 ? `${Math.round(s.oldestHours / 24)} d` : `${s.oldestHours} h`}</b>
                  <span className="muted tiny">Oldest open</span>
                </div>
              </div>
            </div>
            <span className="kicker">AI summary of all reports</span>
            <div className="quote">{summary || 'Summarising…'}</div>
            <span className="kicker">Reported in</span>
            <span className="small">{s.languages.map((l) => LANG_NAMES[l] ?? l).join(', ')}</span>
            <span className="kicker">Linked complaints</span>
            <ul className="log">
              {s.items.slice(0, 12).map((i) => (
                <li key={i.tracking_id}>
                  <span>
                    <b>{i.tracking_id}</b> <span className="muted small">{i.text.slice(0, 70)}</span>
                  </span>
                  <span className="row" style={{ flexWrap: 'nowrap' }}>
                    <span className="muted tiny" style={{ whiteSpace: 'nowrap' }}>
                      {fmtTime(i.created_at)}
                    </span>
                    <Pill status={i.status} />
                  </span>
                </li>
              ))}
            </ul>
            <span className="kicker">Dispatch crew to hotspot</span>
            <div className="row">
              <select className="input" style={{ flex: 1 }} value={team} onChange={(e) => setTeam(e.target.value)} aria-label="Team">
                <option value="">Choose a team…</option>
                {teams.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name} · {t.state} · {t.open} open
                  </option>
                ))}
              </select>
              <button className="btn primary" disabled={!team} onClick={dispatch}>
                Dispatch
              </button>
            </div>
            <button className="btn outline" disabled={s.n < 2} onClick={merge}>
              Merge into one work order
            </button>
          </section>
        ) : (
          <section className="panel muted">No open hotspots in this period.</section>
        )}
      </div>
      <Toast text={toast} onDone={() => setToast(null)} />
    </>
  );
}
