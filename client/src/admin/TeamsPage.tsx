import { useState } from 'react';
import { api, fmtTime } from '../lib/api';
import { CATS, Toast, useTeams } from './shared';

const STATES: Record<string, string> = { 'On a job': 'st-prog', Available: 'st-res', 'En route': 'st-asg', 'Off shift': 'st-sub' };
const COLS = [
  ['Assigned', 'Assigned'],
  ['In Progress', 'In progress'],
  ['Resolved', 'Closed (7 days)'],
] as const;

export function TeamsPage() {
  const { teams, reload } = useTeams();
  const [selId, setSelId] = useState<number | null>(null);
  const [drag, setDrag] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState({ name: '', zone: '', size: 4, lead_name: '' });
  const [msg, setMsg] = useState('');
  const [toast, setToast] = useState<string | null>(null);
  const sel = teams.find((t) => t.id === selId) ?? teams[0];
  const maxJobs = Math.max(6, ...teams.map((t) => t.open));

  const move = async (trackingId: string, status: string) => {
    await api(`/admin/complaints/${trackingId}`, { method: 'PATCH', body: { status } });
    setToast(`${trackingId} moved to ${status}. Citizen notified.`);
    reload();
  };

  const tag = (j: any) => {
    if (j.status === 'Resolved') return ['Done', 'st-res'];
    if (j.sla_due_at && new Date(j.sla_due_at).getTime() < Date.now()) return ['Overdue', 'sla-late'];
    if (j.work_order) return ['Work order', 'st-prog'];
    return ['Routine', 'st-sub'];
  };

  return (
    <>
      <div className="admin-head">
        <div>
          <span className="muted small">Today’s shift · who is where, and how loaded</span>
          <h1>Field teams</h1>
        </div>
        <button className="btn primary small" onClick={() => setAdding((v) => !v)}>
          Add team
        </button>
      </div>
      {adding && (
        <form
          className="panel"
          onSubmit={async (e) => {
            e.preventDefault();
            await api('/admin/teams', { body: form });
            setAdding(false);
            setForm({ name: '', zone: '', size: 4, lead_name: '' });
            reload();
          }}
        >
          <div className="filters">
            <input required placeholder="Team name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} aria-label="Team name" />
            <input placeholder="Zone / ward" value={form.zone} onChange={(e) => setForm({ ...form, zone: e.target.value })} aria-label="Zone" />
            <input placeholder="Team lead" value={form.lead_name} onChange={(e) => setForm({ ...form, lead_name: e.target.value })} aria-label="Team lead" />
            <input type="number" min={1} max={50} value={form.size} onChange={(e) => setForm({ ...form, size: Number(e.target.value) })} aria-label="Crew size" style={{ width: 80 }} />
            <button className="btn primary small" type="submit">
              Save
            </button>
          </div>
        </form>
      )}
      <div className="teams">
        {teams.map((t) => (
          <button key={t.id} className={`team ${sel?.id === t.id ? 'on' : ''}`} onClick={() => setSelId(t.id)} aria-pressed={sel?.id === t.id}>
            <span className={`pill ${STATES[t.state] ?? 'st-sub'}`} style={{ alignSelf: 'flex-start' }}>
              {t.state}
            </span>
            <b>{t.name}</b>
            <span className="muted small">
              {t.zone} · {t.size} people
            </span>
            <span className="small">Workload · {t.open} open jobs</span>
            <div className="load">
              <div style={{ width: `${Math.round((t.open / maxJobs) * 100)}%`, background: t.open >= 5 ? '#C2410C' : '#FB923C' }} />
            </div>
            <span className="muted tiny">{t.closedToday} closed today</span>
          </button>
        ))}
      </div>
      {sel && (
        <div className="grid-2">
          <section className="panel">
            <div className="row between">
              <h2>Job board · {sel.name}</h2>
              <span className="muted small">Drag a job to change its stage</span>
            </div>
            <div className="kanban">
              {COLS.map(([status, title]) => {
                const jobs = sel.jobs.filter((j) => j.status === status || (status === 'Assigned' && j.status === 'Submitted'));
                return (
                  <div
                    key={status}
                    className={`col ${over === status ? 'drop' : ''}`}
                    onDragOver={(e) => {
                      e.preventDefault();
                      setOver(status);
                    }}
                    onDragLeave={() => setOver(null)}
                    onDrop={(e) => {
                      e.preventDefault();
                      setOver(null);
                      if (drag) move(drag, status);
                      setDrag(null);
                    }}
                  >
                    <h3>
                      {title} <span>{jobs.length}</span>
                    </h3>
                    {jobs.map((j) => {
                      const [tg, cls] = tag(j);
                      return (
                        <div key={j.tracking_id} className="job" draggable onDragStart={() => setDrag(j.tracking_id)}>
                          <div className="row between">
                            <b>{j.tracking_id}</b>
                            <span className={`tag ${cls}`}>{tg}</span>
                          </div>
                          <span>{CATS[j.category] ?? j.category}</span>
                          <span className="muted tiny">
                            {j.address} · {fmtTime(j.created_at)}
                          </span>
                          <select
                            className="tiny"
                            value={j.status}
                            aria-label={`Stage for ${j.tracking_id}`}
                            onChange={(e) => move(j.tracking_id, e.target.value)}
                            style={{ height: 30, borderRadius: 8, border: '1px solid #E7D9CC' }}
                          >
                            <option value="Assigned">Assigned</option>
                            <option value="In Progress">In progress</option>
                            <option value="Resolved">Resolved</option>
                          </select>
                        </div>
                      );
                    })}
                  </div>
                );
              })}
            </div>
          </section>
          <section className="panel">
            <span className={`pill ${STATES[sel.state] ?? 'st-sub'}`} style={{ alignSelf: 'flex-start' }}>
              {sel.state}
            </span>
            <h2>{sel.name}</h2>
            <span className="muted">
              {sel.zone} · {sel.location_note}
            </span>
            <span className="kicker">Crew</span>
            <span>
              {sel.lead_name || '[Team lead]'} · team lead · {sel.size} in crew
            </span>
            <div className="tiles" style={{ gridTemplateColumns: '1fr 1fr' }}>
              <div className="tile">
                <div>
                  <b>{sel.open}</b>
                  <span className="muted tiny">Open jobs</span>
                </div>
              </div>
              <div className="tile">
                <div>
                  <b>{sel.closedToday}</b>
                  <span className="muted tiny">Closed today</span>
                </div>
              </div>
            </div>
            <span className="kicker">Shift status</span>
            <select
              className="input"
              value={sel.state}
              onChange={async (e) => {
                await api(`/admin/teams/${sel.id}`, { method: 'PATCH', body: { state: e.target.value } });
                reload();
              }}
              aria-label="Shift status"
            >
              {Object.keys(STATES).map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
            <span className="kicker">Message crew</span>
            <div className="row">
              <input className="input" style={{ flex: 1 }} value={msg} onChange={(e) => setMsg(e.target.value)} placeholder="e.g. Please prioritise the bus stop pile" aria-label="Message" />
              <button
                className="btn outline small"
                disabled={!msg}
                onClick={async () => {
                  const r = await api<{ note: string }>(`/admin/teams/${sel.id}/message`, { body: { text: msg } });
                  setMsg('');
                  setToast(r.note);
                }}
              >
                Send
              </button>
            </div>
            <span className="muted tiny">Assign a hotspot from the Hotspot map: pick it and choose this team.</span>
          </section>
        </div>
      )}
      <Toast text={toast} onDone={() => setToast(null)} />
    </>
  );
}
