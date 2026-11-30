import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, fmtTime, type Complaint } from '../lib/api';
import { CATS, ComplaintPanel, LANG_NAMES, MatchBadge, Pill } from './shared';

type Stats = { byStatus: Record<string, number>; byCategory: { category: string; n: number }[]; byLanguage: { language: string; n: number }[]; review: number; overdue: number; today: number; confirmed_clean: number; disputed: number; total: number };

export function Overview() {
  const [stats, setStats] = useState<Stats | null>(null);
  const [rows, setRows] = useState<Complaint[]>([]);
  const [hot, setHot] = useState<{ n: number; level: string }[]>([]);
  const [sel, setSel] = useState<string | null>(null);
  const load = useCallback(() => {
    api<Stats>('/admin/stats').then(setStats);
    api<{ complaints: Complaint[] }>('/admin/complaints').then((r) => {
      setRows(r.complaints.slice(0, 10));
      setSel((s) => s ?? r.complaints[0]?.tracking_id ?? null);
    });
    api<{ hotspots: { n: number; level: string }[] }>('/admin/hotspots?days=30').then((r) => setHot(r.hotspots));
  }, []);
  useEffect(() => {
    load();
  }, [load]);
  const hour = new Date().getHours();
  const max = Math.max(1, ...(stats?.byCategory.map((c) => c.n) ?? [1]));
  const tiles = [
    ['Submitted', 'New', 'st-sub'],
    ['Assigned', 'Assigned', 'st-asg'],
    ['In Progress', 'In progress', 'st-prog'],
    ['Resolved', 'Resolved', 'st-res'],
  ];
  const active = hot.filter((h) => h.n >= 2);
  return (
    <>
      <div className="admin-head">
        <div>
          <span className="muted small">{new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' })}</span>
          <h1>Good {hour < 12 ? 'morning' : hour < 17 ? 'afternoon' : 'evening'}, Ward office</h1>
        </div>
        <a className="btn outline small" href="/api/admin/export.csv">
          Export CSV
        </a>
      </div>
      <div className="tiles">
        {tiles.map(([k, label, cls]) => (
          <div className="tile" key={k}>
            <div className={`tile-ic ${cls}`}>{label[0]}</div>
            <div>
              <b>{stats?.byStatus[k] ?? 0}</b>
              <span className="muted small">{label}</span>
            </div>
          </div>
        ))}
      </div>
      <div className="grid-3">
        <section className="panel">
          <h2>{active.length} active hotspots</h2>
          <span className="muted">
            {active.filter((h) => h.level === 'Critical').length} critical · {stats?.overdue ?? 0} complaints past their target time · {stats?.review ?? 0} need review
          </span>
          <Link className="btn primary small" to="/admin/hotspots" style={{ alignSelf: 'flex-start' }}>
            Open map
          </Link>
          <span className="kicker">Citizen confirmation</span>
          <span className="small">
            {stats?.confirmed_clean ?? 0} confirmed clean · {stats?.disputed ?? 0} said “not clean”
          </span>
          <span className="kicker">Languages reported in</span>
          <span className="small">{stats?.byLanguage.map((l) => `${LANG_NAMES[l.language] ?? l.language} ${l.n}`).join(' · ')}</span>
        </section>
        <section className="panel">
          <h2>By category</h2>
          {stats?.byCategory.map((c) => (
            <div className="bar-row" key={c.category}>
              <span>{CATS[c.category] ?? c.category}</span>
              <div className="bar" style={{ width: `${Math.round((c.n / max) * 100)}%` }} />
              <b>{c.n}</b>
            </div>
          ))}
        </section>
      </div>
      <div className="grid-2">
        <section className="panel">
          <div className="row between">
            <h2>Incoming complaints</h2>
            <span className="muted small">Newest first</span>
          </div>
          <table className="tbl">
            <thead>
              <tr>
                <th>COMPLAINT</th>
                <th>LANGUAGE</th>
                <th>PHOTO CHECK</th>
                <th>STATUS</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.tracking_id} className={r.tracking_id === sel ? 'sel' : ''} onClick={() => setSel(r.tracking_id)}>
                  <td>
                    <span className="t1">{CATS[r.category] ?? r.category}</span>
                    <span className="t2">
                      {r.tracking_id} · {r.address} · {fmtTime(r.created_at)}
                    </span>
                  </td>
                  <td className="small">{r.languages_heard || LANG_NAMES[r.language]}</td>
                  <td>
                    <MatchBadge c={r} />
                  </td>
                  <td>
                    <Pill status={r.status} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <Link to="/admin/complaints">All complaints →</Link>
        </section>
        {sel && <ComplaintPanel trackingId={sel} onChanged={load} />}
      </div>
    </>
  );
}
