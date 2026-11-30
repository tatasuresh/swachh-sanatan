import { useCallback, useEffect, useState } from 'react';
import { api, fmtTime, type Complaint } from '../lib/api';
import { CATS, ComplaintPanel, LANG_NAMES, MatchBadge, Pill, sla } from './shared';

const TABS = ['All', 'Submitted', 'Assigned', 'In Progress', 'Resolved'];

export function ComplaintsPage() {
  const [tab, setTab] = useState('All');
  const [q, setQ] = useState('');
  const [cat, setCat] = useState('');
  const [lang, setLang] = useState('');
  const [match, setMatch] = useState('');
  const [review, setReview] = useState(false);
  const [rows, setRows] = useState<Complaint[]>([]);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [sel, setSel] = useState<string | null>(null);

  const load = useCallback(() => {
    const p = new URLSearchParams({ sort: 'sla' });
    if (tab !== 'All') p.set('status', tab);
    if (q) p.set('q', q);
    if (cat) p.set('category', cat);
    if (lang) p.set('language', lang);
    if (match) p.set('match', match);
    if (review) p.set('review', 'true');
    api<{ complaints: Complaint[]; counts: Record<string, number> }>(`/admin/complaints?${p}`).then((r) => {
      setRows(r.complaints);
      setCounts(r.counts);
      setSel((s) => (s && r.complaints.some((c) => c.tracking_id === s) ? s : r.complaints[0]?.tracking_id ?? null));
    });
  }, [tab, q, cat, lang, match, review]);
  useEffect(() => {
    const id = setTimeout(load, q ? 250 : 0);
    return () => clearTimeout(id);
  }, [load, q]);
  const total = Object.values(counts).reduce((a, b) => a + b, 0);

  return (
    <>
      <div className="admin-head">
        <div>
          <span className="muted small">Every report, with its voice transcript, photo and AI check</span>
          <h1>Complaints</h1>
        </div>
        <div className="row">
          <input className="input" style={{ width: 240, height: 42 }} placeholder="Search complaints" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search complaints" />
          <a className="btn outline small" href="/api/admin/export.csv">
            Export CSV
          </a>
        </div>
      </div>
      <div className="tabs" role="tablist">
        {TABS.map((t) => (
          <button key={t} role="tab" aria-selected={tab === t} className={`tab ${tab === t ? 'on' : ''}`} onClick={() => setTab(t)}>
            {t === 'Submitted' ? 'New' : t}
            <span className="n">{t === 'All' ? total : counts[t] ?? 0}</span>
          </button>
        ))}
      </div>
      <div className="filters">
        <select value={cat} onChange={(e) => setCat(e.target.value)} aria-label="Category">
          <option value="">All categories</option>
          {Object.entries(CATS).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
        <select value={lang} onChange={(e) => setLang(e.target.value)} aria-label="Language">
          <option value="">All languages</option>
          {Object.entries(LANG_NAMES).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
        <select value={match} onChange={(e) => setMatch(e.target.value)} aria-label="Photo check">
          <option value="">Any photo check</option>
          <option value="match">Matches</option>
          <option value="partial">Partly matches</option>
          <option value="mismatch">Does not match</option>
          <option value="not_checked">Not checked</option>
        </select>
        <label className="row small">
          <input type="checkbox" checked={review} onChange={(e) => setReview(e.target.checked)} /> Needs review only
        </label>
        <span className="muted small">Sorted by time left</span>
      </div>
      <div className="grid-2">
        <section className="panel">
          <table className="tbl">
            <thead>
              <tr>
                <th>COMPLAINT</th>
                <th>REPORTED</th>
                <th>TEAM</th>
                <th>TIME LEFT</th>
                <th>STATUS</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const s = sla(r);
                return (
                  <tr key={r.tracking_id} className={r.tracking_id === sel ? 'sel' : ''} onClick={() => setSel(r.tracking_id)}>
                    <td>
                      <span className="t1">{CATS[r.category] ?? r.category}</span>
                      <span className="t2">
                        {r.tracking_id} · {r.address}
                      </span>
                      <div>
                        <MatchBadge c={r} />
                      </div>
                    </td>
                    <td className="small">
                      {fmtTime(r.created_at)}
                      <div className="t2">{r.languages_heard || LANG_NAMES[r.language]}</div>
                    </td>
                    <td className="small">{r.team_name ?? <span className="muted">Not assigned</span>}</td>
                    <td>{s.late ? <span className="sla-late">{s.text}</span> : <span className="small">{s.text}</span>}</td>
                    <td>
                      <Pill status={r.status} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {rows.length === 0 && <p className="muted center">No complaints in this view.</p>}
        </section>
        {sel && <ComplaintPanel trackingId={sel} onChanged={load} />}
      </div>
    </>
  );
}
