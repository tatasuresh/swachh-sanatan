import { useCallback, useEffect, useState } from 'react';
import { api, fmtTime, type Complaint, type ComplaintEvent } from '../lib/api';

export const CATS: Record<string, string> = {
  garbage: 'Garbage accumulation',
  overflowing_bin: 'Overflowing bin',
  blocked_drain: 'Blocked drain',
  sewage: 'Sewage leak',
  stagnant_water: 'Stagnant water',
  dumping: 'Waste dumping',
  dirty_toilet: 'Unclean public toilet',
  dead_animal: 'Dead animal',
  other: 'Other',
};

export const LANG_NAMES: Record<string, string> = {
  en: 'English', hi: 'Hindi', ta: 'Tamil', te: 'Telugu', bn: 'Bengali', mr: 'Marathi', kn: 'Kannada', ml: 'Malayalam', gu: 'Gujarati', pa: 'Punjabi', or: 'Odia', ur: 'Urdu', as: 'Assamese', ne: 'Nepali', sa: 'Sanskrit', sd: 'Sindhi', ks: 'Kashmiri', kok: 'Konkani', mai: 'Maithili', doi: 'Dogri', brx: 'Bodo', mni: 'Manipuri', sat: 'Santali',
};

export type Team = { id: number; name: string; zone: string; size: number; state: string; lead_name: string; location_note: string; open: number; closedToday: number; jobs: any[] };

export function Pill({ status }: { status: string }) {
  const cls = { Submitted: 'st-sub', Assigned: 'st-asg', 'In Progress': 'st-prog', Resolved: 'st-res' }[status] ?? 'st-sub';
  return <span className={`pill ${cls}`}>{status === 'Submitted' ? 'New' : status}</span>;
}

export function MatchBadge({ c }: { c: Pick<Complaint, 'photo_match' | 'needs_review' | 'citizen_satisfied'> }) {
  if (c.citizen_satisfied === false) return <span className="match-warn">Citizen: not clean</span>;
  if (c.photo_match === 'match') return <span className="match-ok">Matches</span>;
  if (c.photo_match === 'not_checked') return <span className="muted small">Not checked</span>;
  return <span className="match-warn">Needs review</span>;
}

export function sla(c: Complaint) {
  if (c.status === 'Resolved') return { text: 'Done', late: false };
  if (!c.sla_due_at) return { text: '—', late: false };
  const h = Math.round((new Date(c.sla_due_at).getTime() - Date.now()) / 3600_000);
  if (h >= 0) return { text: h >= 24 ? `${Math.round(h / 24)} d left` : `${h} h left`, late: false };
  return { text: -h >= 24 ? `Overdue ${Math.round(-h / 24)} d` : `Overdue ${-h} h`, late: true };
}

export function useTeams() {
  const [teams, setTeams] = useState<Team[]>([]);
  const load = useCallback(() => api<{ teams: Team[] }>('/admin/teams').then((r) => setTeams(r.teams)), []);
  useEffect(() => {
    load();
  }, [load]);
  return { teams, reload: load };
}

export function Toast({ text, onDone }: { text: string | null; onDone: () => void }) {
  useEffect(() => {
    if (!text) return;
    const id = setTimeout(onDone, 3200);
    return () => clearTimeout(id);
  }, [text, onDone]);
  return text ? <div className="toast" role="status">{text}</div> : null;
}

/** Right-hand detail panel: photo, three description versions, AI check, activity and actions. */
export function ComplaintPanel({ trackingId, onChanged }: { trackingId: string; onChanged: () => void }) {
  const [data, setData] = useState<{ complaint: Complaint; events: ComplaintEvent[]; conversation: any[] } | null>(null);
  const [version, setVersion] = useState<'original' | 'enhanced' | 'approved'>('approved');
  const [busy, setBusy] = useState(false);
  const { teams } = useTeams();
  const load = useCallback(() => api(`/admin/complaints/${trackingId}`).then(setData), [trackingId]);
  useEffect(() => {
    setData(null);
    load();
  }, [load]);
  if (!data) return <section className="panel">Loading…</section>;
  const c = data.complaint;
  const patch = async (body: Record<string, unknown>) => {
    setBusy(true);
    try {
      await api(`/admin/complaints/${c.tracking_id}`, { method: 'PATCH', body });
      await load();
      onChanged();
    } finally {
      setBusy(false);
    }
  };
  const text =
    version === 'original'
      ? c.original_transcript
      : version === 'enhanced'
        ? c.ai_enhanced_description
          ? `${c.ai_enhanced_description}${c.ai_enhanced_description_en && c.ai_enhanced_description_en !== c.ai_enhanced_description ? `\n\nEN: ${c.ai_enhanced_description_en}` : ''}`
          : 'No AI enhancement (none suggested, or the citizen kept their own words).'
        : `${c.approved_description}${c.approved_description_en && c.approved_description_en !== c.approved_description ? `\n\nEN: ${c.approved_description_en}` : ''}`;
  const v = c.vision_findings;
  return (
    <section className="panel">
      {c.has_photo ? <img className="admin-photo" src={`/api/complaints/${c.tracking_id}/photo`} alt={`Citizen photo for ${c.tracking_id}`} /> : <div className="photo-ph">{c.is_sample ? 'Sample record · no photo' : 'No photo'}</div>}
      <div className="row between">
        <Pill status={c.status} />
        {c.is_sample && <span className="muted tiny">sample</span>}
      </div>
      <div>
        <b>
          {c.tracking_id} · {CATS[c.category] ?? c.category}
        </b>
        <div className="muted small">
          {c.address} · {fmtTime(c.created_at)}
        </div>
        <div className="muted tiny">
          Heard in {c.languages_heard || LANG_NAMES[c.language]} via {c.stt_provider || 'typed'} · location by {c.location_source}
          {c.work_order ? ` · ${c.work_order}` : ''}
        </div>
      </div>
      <div className="seg" role="tablist" aria-label="Description version">
        {(
          [
            ['original', 'Original voice'],
            ['enhanced', 'AI enhanced'],
            ['approved', 'Citizen approved'],
          ] as const
        ).map(([k, l]) => (
          <button key={k} className={version === k ? 'on' : ''} onClick={() => setVersion(k)} role="tab" aria-selected={version === k}>
            {l}
          </button>
        ))}
      </div>
      <div className="quote" style={{ whiteSpace: 'pre-wrap' }}>{text}</div>
      <div>
        <span className="kicker">AI photo check</span>
        <MatchBadge c={c} />
        {v?.visible_issues?.length ? <div className="small muted">Seen: {v.visible_issues.join(', ')}</div> : null}
        {v?.discrepancy_en && <div className="small">{v.discrepancy_en}</div>}
        {c.citizen_feedback && <div className="small">Citizen said: “{c.citizen_feedback}”</div>}
      </div>
      <div>
        <span className="kicker">Assign to team</span>
        <select className="input" value={c.team_id ?? ''} disabled={busy} onChange={(e) => patch({ teamId: e.target.value ? Number(e.target.value) : null })}>
          <option value="">Not assigned</option>
          {teams.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name} ({t.open} open)
            </option>
          ))}
        </select>
      </div>
      <div className="actions">
        <button className="btn outline" disabled={busy || c.status === 'In Progress'} onClick={() => patch({ status: 'In Progress' })}>
          Mark in progress
        </button>
        <button className="btn primary" disabled={busy || c.status === 'Resolved'} onClick={() => patch({ status: 'Resolved' })}>
          Mark resolved
        </button>
      </div>
      <span className="muted tiny">The citizen is notified in their language on every status change (simulated SMS), and can track it by voice.</span>
      <div>
        <span className="kicker">Activity</span>
        <ul className="log">
          {data.events.map((e, i) => (
            <li key={i}>
              <span>{e.text}</span>
              <span className="muted tiny" style={{ whiteSpace: 'nowrap' }}>
                {fmtTime(e.created_at)}
              </span>
            </li>
          ))}
        </ul>
      </div>
      {data.conversation.length > 0 && (
        <details>
          <summary>Voice conversation ({data.conversation.length} turns)</summary>
          <ul className="log" style={{ marginTop: 8 }}>
            {data.conversation.map((t, i) => (
              <li key={i} style={{ flexDirection: 'column' }}>
                <b className="tiny">{t.role === 'user' ? `Citizen${t.provider ? ` · ${t.provider}` : ''}` : 'Assistant'}</b>
                <span>{t.text}</span>
                {t.text_en && t.text_en !== t.text && <span className="muted tiny">{t.text_en}</span>}
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}
