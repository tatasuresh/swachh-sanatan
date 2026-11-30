import { q, pool } from '../db.js';
import { say, statusLabel, catLabel } from '../i18n/index.js';
import { chatJson } from './openai.js';
import { config } from '../config.js';
import * as h from './heuristics.js';
import { langByCode } from '../languages.js';

export const STATUSES = ['Submitted', 'Assigned', 'In Progress', 'Resolved'] as const;
export type Status = (typeof STATUSES)[number];

/** Target hours to resolve, per category (pilot assumption). */
export const SLA_HOURS: Record<string, number> = {
  garbage: 24,
  overflowing_bin: 12,
  blocked_drain: 48,
  sewage: 24,
  stagnant_water: 48,
  dumping: 72,
  dirty_toilet: 24,
  dead_animal: 12,
  other: 72,
};

export const LIST_COLUMNS = `c.id, c.tracking_id, c.device_id, c.language, c.languages_heard, c.category, c.original_transcript,
  c.ai_enhanced_description, c.ai_enhanced_description_en, c.approved_description, c.approved_description_en, c.description_choice,
  (c.photo IS NOT NULL) AS has_photo, c.vision_findings, c.photo_match, c.lat, c.lng, c.address, c.landmark, c.location_source,
  c.status, c.team_id, t.name AS team_name, c.work_order, c.sla_due_at, c.resolved_at, c.citizen_satisfied, c.citizen_feedback,
  c.needs_review, c.stt_provider, c.is_sample, c.created_at, c.updated_at`;

export async function addEvent(complaintId: number, kind: string, text: string, actor = 'system') {
  await q('INSERT INTO complaint_events(complaint_id, kind, text, actor) VALUES ($1,$2,$3,$4)', [complaintId, kind, text, actor]);
}

export async function nextTrackingId(): Promise<string> {
  for (;;) {
    const r = await q<{ n: string }>(`SELECT nextval('complaint_seq')::text AS n`);
    const id = `SS${r.rows[0].n}`;
    const exists = await q('SELECT 1 FROM complaints WHERE tracking_id=$1', [id]);
    if (!exists.rowCount) return id;
  }
}

export async function getComplaint(trackingId: string) {
  const r = await q(`SELECT ${LIST_COLUMNS} FROM complaints c LEFT JOIN teams t ON t.id=c.team_id WHERE c.tracking_id=$1`, [trackingId.toUpperCase()]);
  return r.rows[0] ?? null;
}

export async function getEvents(complaintId: number) {
  return (await q('SELECT kind, text, actor, created_at FROM complaint_events WHERE complaint_id=$1 ORDER BY created_at ASC, id ASC', [complaintId])).rows;
}

export async function deviceComplaints(deviceId: string) {
  return (
    await q(`SELECT ${LIST_COLUMNS} FROM complaints c LEFT JOIN teams t ON t.id=c.team_id WHERE c.device_id=$1 ORDER BY c.created_at DESC`, [deviceId])
  ).rows;
}

export async function setStatus(trackingId: string, status: Status, actor: string, teamId?: number | null) {
  const c = await getComplaint(trackingId);
  if (!c) throw new Error('Complaint not found');
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    let team = c.team_name as string | null;
    if (teamId !== undefined && teamId !== c.team_id) {
      const t = teamId ? (await client.query('SELECT name FROM teams WHERE id=$1', [teamId])).rows[0] : null;
      team = t?.name ?? null;
      await client.query('UPDATE complaints SET team_id=$1, updated_at=now() WHERE id=$2', [teamId, c.id]);
      await client.query('INSERT INTO complaint_events(complaint_id,kind,text,actor) VALUES ($1,$2,$3,$4)', [
        c.id,
        'assign',
        team ? `Assigned to ${team}` : 'Team unassigned',
        actor,
      ]);
      if (team && status === 'Submitted') status = 'Assigned';
    }
    if (status !== c.status) {
      await client.query(
        `UPDATE complaints SET status=$1, updated_at=now(),
           resolved_at = CASE WHEN $1='Resolved' THEN now() ELSE NULL END,
           citizen_satisfied = CASE WHEN $1='Resolved' THEN NULL ELSE citizen_satisfied END
         WHERE id=$2`,
        [status, c.id],
      );
      const text =
        status === 'Resolved'
          ? 'Marked resolved, waiting for the citizen to confirm'
          : status === 'In Progress'
            ? `${team ?? 'Team'} started work`
            : status === 'Assigned'
              ? `Status set to Assigned${team ? ` (${team})` : ''}`
              : 'Status reset to Submitted';
      await client.query('INSERT INTO complaint_events(complaint_id,kind,text,actor) VALUES ($1,$2,$3,$4)', [c.id, 'status', text, actor]);
      await client.query('INSERT INTO complaint_events(complaint_id,kind,text,actor) VALUES ($1,$2,$3,$4)', [
        c.id,
        'notify',
        `Citizen notified in ${langByCode(c.language).name} (simulated SMS)`,
        'system',
      ]);
    }
    await client.query('COMMIT');
  } catch (e) {
    await client.query('ROLLBACK');
    throw e;
  } finally {
    client.release();
  }
  return getComplaint(trackingId);
}

export async function recordFeedback(trackingId: string, deviceId: string, satisfied: boolean, comment?: string | null) {
  const c = await getComplaint(trackingId);
  if (!c || c.device_id !== deviceId) throw new Error('Complaint not found');
  await q('UPDATE complaints SET citizen_satisfied=$1, citizen_feedback=$2, needs_review=$3, updated_at=now() WHERE id=$4', [
    satisfied,
    comment ?? null,
    !satisfied,
    c.id,
  ]);
  await addEvent(
    c.id,
    'feedback',
    satisfied ? 'Citizen confirmed the area is clean' : `Citizen says it is NOT clean${comment ? `: “${comment}”` : ''}. Flagged for review`,
    'citizen',
  );
  return getComplaint(trackingId);
}

/** Spoken status line for one complaint, in the citizen's language. */
export async function statusSentence(lang: string, c: any) {
  const st = await statusLabel(lang, c.status);
  if (c.team_name && c.status !== 'Submitted') {
    return say(lang, 'a.statusAssigned', { id: c.tracking_id, team: c.team_name, status: st.text }, { id: c.tracking_id, team: c.team_name, status: st.en });
  }
  return say(lang, 'a.status', { id: c.tracking_id, status: st.text }, { id: c.tracking_id, status: st.en });
}

/**
 * Conversational tracking: "What happened to my complaint?", "Is the bus stop one done?",
 * "Yes, it's clean now". Picks the complaint, answers, and records feedback when asked.
 */
export async function askAboutComplaints(opts: { deviceId: string; text: string; language: string; trackingId?: string | null }) {
  const list = await deviceComplaints(opts.deviceId);
  const lang = opts.language;
  if (!list.length) return { reply: await say(lang, 'a.none'), complaint: null, action: 'none' as const };

  let target = (opts.trackingId && list.find((c) => c.tracking_id === opts.trackingId)) || null;
  let intent: 'status' | 'clean_yes' | 'clean_no' | 'eta' | 'other' = 'status';
  let answer: { text: string; en: string } | null = null;

  if (config.openaiKey) {
    try {
      const l = langByCode(lang);
      const r = await chatJson<{ tracking_id: string | null; intent: typeof intent; answer: string; answer_en: string }>({
        schemaName: 'track',
        maxTokens: 500,
        schema: {
          type: 'object',
          additionalProperties: false,
          required: ['tracking_id', 'intent', 'answer', 'answer_en'],
          properties: {
            tracking_id: { type: ['string', 'null'] },
            intent: { type: 'string', enum: ['status', 'clean_yes', 'clean_no', 'eta', 'other'] },
            answer: { type: 'string', description: `Short spoken answer in ${l.name}, native script. Use only the data given.` },
            answer_en: { type: 'string' },
          },
        },
        system:
          'You answer citizens about their cleanliness complaints in Swachh Sanatan. Pick the complaint they mean (by number, place or problem; default the most recent open one). ' +
          'clean_yes/clean_no = they are confirming whether a RESOLVED complaint area was actually cleaned. eta = they ask when it will be done. ' +
          'For a status question say the complaint number, its current status and which team has it (if any). Mention the target time from sla_due_at ONLY if they ask when, and call it a target, never a promise. ' +
          'Use status_in_citizen_language for the status word. Answer in one or two short, grammatical sentences, warm and plain, as a native speaker would say it.',
        user: JSON.stringify({
          focused_complaint: opts.trackingId ?? null,
          now: new Date().toISOString(),
          complaints: (await Promise.all(list.slice(0, 10).map(async (c) => ({ c, label: (await statusLabel(lang, c.status)).text })))).map(({ c, label }) => ({
            id: c.tracking_id,
            problem: c.approved_description_en || c.approved_description,
            category: c.category,
            place: c.address,
            status: c.status,
            status_in_citizen_language: label,
            team: c.team_name,
            sla_due_at: c.sla_due_at,
            reported: c.created_at,
            citizen_confirmed_clean: c.citizen_satisfied,
          })),
          citizen_said: opts.text,
        }),
      });
      target = list.find((c) => c.tracking_id === r.tracking_id) ?? target ?? list[0];
      intent = r.intent;
      answer = { text: r.answer, en: r.answer_en };
    } catch (e) {
      console.warn('[track] AI failed', (e as Error).message);
    }
  }

  if (!answer) {
    const id = h.extractTrackingId(opts.text);
    target = (id && list.find((c) => c.tracking_id === id)) || target || list.find((c) => c.status !== 'Resolved') || list[0];
    if (target.status === 'Resolved' && target.citizen_satisfied === null) {
      if (h.isYes(opts.text)) intent = 'clean_yes';
      else if (h.isNo(opts.text)) intent = 'clean_no';
    }
  }

  if (target.status === 'Resolved' && (intent === 'clean_yes' || intent === 'clean_no')) {
    const updated = await recordFeedback(target.tracking_id, opts.deviceId, intent === 'clean_yes', intent === 'clean_no' ? opts.text : null);
    return { reply: await say(lang, intent === 'clean_yes' ? 'a.thanksYes' : 'a.thanksNo'), complaint: updated, action: 'feedback' as const };
  }

  if (!answer) {
    answer = await statusSentence(lang, target);
    if (target.status === 'Resolved' && target.citizen_satisfied === null) {
      const ask = await say(lang, 'a.askCleaned');
      answer = { text: `${answer.text} ${ask.text}`, en: `${answer.en} ${ask.en}` };
    }
  }
  return { reply: answer, complaint: target, action: 'status' as const };
}

export async function categoryText(lang: string, cat: string | null) {
  return catLabel(lang, cat || 'other');
}
