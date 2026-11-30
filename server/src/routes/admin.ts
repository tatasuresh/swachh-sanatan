import { Router } from 'express';
import crypto from 'node:crypto';
import { z } from 'zod';
import { q } from '../db.js';
import { config } from '../config.js';
import { LIST_COLUMNS, getComplaint, getEvents, setStatus, addEvent, STATUSES } from '../services/complaints.js';
import { cluster } from '../services/hotspots.js';
import { chatJson } from '../services/openai.js';
import { wrap, HttpError, adminToken, isAdmin, requireAdmin, rateLimit, str } from './util.js';

export const adminRouter = Router();

adminRouter.post('/login', rateLimit(10), wrap(async (req, res) => {
  const pw = str(req.body?.password, 200);
  const a = crypto.createHash('sha256').update(pw).digest();
  const b = crypto.createHash('sha256').update(config.adminPassword).digest();
  if (!crypto.timingSafeEqual(a, b)) throw new HttpError(401, 'Wrong password', 'AUTH');
  const secure = req.secure || req.headers['x-forwarded-proto'] === 'https';
  res.cookie('ss_admin', adminToken(), { httpOnly: true, sameSite: 'lax', secure, maxAge: 12 * 3600_000, path: '/' });
  res.json({ ok: true });
}));

adminRouter.post('/logout', (_req, res) => {
  res.clearCookie('ss_admin', { path: '/' });
  res.json({ ok: true });
});

adminRouter.get('/me', (req, res) => res.json({ admin: isAdmin(req), demoPassword: config.adminPassword === 'admin123' }));

adminRouter.use(requireAdmin);

const row = (c: any) => ({ ...c, device_id: undefined });

adminRouter.get('/complaints', wrap(async (req, res) => {
  const where: string[] = [];
  const params: unknown[] = [];
  const add = (sql: string, v: unknown) => {
    params.push(v);
    where.push(sql.replace('$?', `$${params.length}`));
  };
  if (req.query.status && req.query.status !== 'All') add('c.status = $?', String(req.query.status));
  if (req.query.category) add('c.category = $?', String(req.query.category));
  if (req.query.language) add('c.language = $?', String(req.query.language));
  if (req.query.match) add('c.photo_match = $?', String(req.query.match));
  if (req.query.review === 'true') where.push('c.needs_review = true');
  if (req.query.q) add(`(c.tracking_id ILIKE $? OR c.address ILIKE $? OR c.approved_description ILIKE $? OR coalesce(c.approved_description_en,'') ILIKE $?)`, `%${String(req.query.q)}%`);
  const sql = `SELECT ${LIST_COLUMNS} FROM complaints c LEFT JOIN teams t ON t.id=c.team_id ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
    ORDER BY ${req.query.sort === 'sla' ? "CASE WHEN c.status='Resolved' THEN 1 ELSE 0 END, c.sla_due_at ASC" : 'c.created_at DESC'} LIMIT 500`;
  const list = (await q(sql, params)).rows.map(row);
  const counts = (await q(`SELECT status, count(*)::int AS n FROM complaints GROUP BY status`)).rows;
  res.json({ complaints: list, counts: Object.fromEntries(counts.map((r) => [r.status, r.n])) });
}));

adminRouter.get('/complaints/:tid', wrap(async (req, res) => {
  const c = await getComplaint(String(req.params.tid));
  if (!c) throw new HttpError(404, 'Not found');
  const turns = c.draft_id ? (await q('SELECT role, text, text_en, language, provider, step, created_at FROM conversation_turns WHERE draft_id=$1 ORDER BY id', [c.draft_id])).rows : [];
  res.json({ complaint: row(c), events: (await getEvents(c.id)).reverse(), conversation: turns });
}));

const patchBody = z.object({ status: z.enum(STATUSES).optional(), teamId: z.number().int().nullable().optional(), note: z.string().max(1000).optional() });

adminRouter.patch('/complaints/:tid', wrap(async (req, res) => {
  const b = patchBody.parse(req.body);
  const tid = String(req.params.tid);
  const c = await getComplaint(tid);
  if (!c) throw new HttpError(404, 'Not found');
  const updated = await setStatus(tid, b.status ?? c.status, 'ward office', b.teamId);
  if (b.note) await addEvent(c.id, 'note', b.note, 'ward office');
  if (b.status && b.status !== 'Resolved' && c.needs_review && c.citizen_satisfied === false) {
    await q('UPDATE complaints SET needs_review=false WHERE id=$1', [c.id]);
    await addEvent(c.id, 'reopen', 'Reopened after citizen said it was not clean', 'ward office');
  }
  res.json({ complaint: row(updated) });
}));

adminRouter.get('/stats', wrap(async (_req, res) => {
  const byStatus = (await q('SELECT status, count(*)::int n FROM complaints GROUP BY status')).rows;
  const byCat = (await q('SELECT category, count(*)::int n FROM complaints GROUP BY category ORDER BY n DESC')).rows;
  const byLang = (await q('SELECT language, count(*)::int n FROM complaints GROUP BY language ORDER BY n DESC')).rows;
  const extra = (
    await q(`SELECT
      count(*) FILTER (WHERE needs_review)::int AS review,
      count(*) FILTER (WHERE status <> 'Resolved' AND sla_due_at < now())::int AS overdue,
      count(*) FILTER (WHERE created_at > now() - interval '24 hours')::int AS today,
      count(*) FILTER (WHERE citizen_satisfied IS TRUE)::int AS confirmed_clean,
      count(*) FILTER (WHERE citizen_satisfied IS FALSE)::int AS disputed,
      count(*) FILTER (WHERE is_sample)::int AS samples,
      count(*)::int AS total
    FROM complaints`)
  ).rows[0];
  res.json({ byStatus: Object.fromEntries(byStatus.map((r) => [r.status, r.n])), byCategory: byCat, byLanguage: byLang, ...extra });
}));

async function openPoints(days: number, category?: string) {
  const params: unknown[] = [days];
  let extra = '';
  if (category) {
    params.push(category);
    extra = 'AND c.category = $2';
  }
  return (
    await q(
      `SELECT c.id, c.tracking_id, c.lat, c.lng, c.category, c.language, c.languages_heard, c.address, c.status, c.created_at,
              coalesce(c.approved_description_en, c.approved_description) AS text, t.name AS team_name
       FROM complaints c LEFT JOIN teams t ON t.id=c.team_id
       WHERE c.lat IS NOT NULL AND c.status <> 'Resolved' AND c.created_at > now() - ($1::int * interval '1 day') ${extra}`,
      params,
    )
  ).rows;
}

adminRouter.get('/hotspots', wrap(async (req, res) => {
  const days = Math.min(365, Math.max(1, Number(req.query.days) || 30));
  const pts = await openPoints(days, req.query.category ? String(req.query.category) : undefined);
  const groups = cluster(pts).map((g) => {
    const oldest = Math.min(...g.items.map((i) => new Date(i.created_at).getTime()));
    const cats = [...new Set(g.items.map((i) => i.category))];
    return {
      key: g.key,
      lat: g.lat,
      lng: g.lng,
      n: g.n,
      level: g.level,
      name: g.items[0].address,
      categories: cats,
      languages: [...new Set(g.items.flatMap((i) => String(i.languages_heard || i.language).split(' + ')))],
      oldestHours: Math.round((Date.now() - oldest) / 3600_000),
      items: g.items
        .sort((a, b) => +new Date(b.created_at) - +new Date(a.created_at))
        .map((i) => ({ tracking_id: i.tracking_id, created_at: i.created_at, language: i.language, status: i.status, team: i.team_name, text: i.text })),
    };
  });
  res.json({ hotspots: groups });
}));

const summaryCache = new Map<string, string>();
adminRouter.post('/hotspots/summary', rateLimit(20), wrap(async (req, res) => {
  const ids: string[] = Array.isArray(req.body?.trackingIds) ? req.body.trackingIds.slice(0, 40).map(String) : [];
  if (!ids.length) throw new HttpError(400, 'trackingIds required');
  const key = ids.slice().sort().join(',');
  if (summaryCache.has(key)) return void res.json({ summary: summaryCache.get(key), source: 'ai' });
  const rows = (await q(`SELECT coalesce(approved_description_en, approved_description) AS t, category, created_at FROM complaints WHERE tracking_id = ANY($1)`, [ids])).rows;
  if (!config.openaiKey) {
    const cats = [...new Set(rows.map((r) => r.category.replace('_', ' ')))].join(', ');
    return void res.json({ summary: `${rows.length} open reports (${cats}). AI summary needs OPENAI_API_KEY; showing the latest report: “${rows[0]?.t ?? ''}”`, source: 'keywords' });
  }
  const r = await chatJson<{ summary: string }>({
    schemaName: 'hotspot',
    schema: { type: 'object', additionalProperties: false, required: ['summary'], properties: { summary: { type: 'string' } } },
    system: 'Summarise citizen cleanliness reports from one location for a municipal ward officer in 2 short sentences of plain English: what the problem is, how long it has been reported, any pattern. Only use the reports given.',
    user: JSON.stringify(rows),
    maxTokens: 200,
  });
  summaryCache.set(key, r.summary);
  res.json({ summary: r.summary, source: 'ai' });
}));

adminRouter.post('/hotspots/dispatch', wrap(async (req, res) => {
  const ids: string[] = (req.body?.trackingIds ?? []).map(String);
  const teamId = Number(req.body?.teamId);
  if (!ids.length || !teamId) throw new HttpError(400, 'trackingIds and teamId required');
  for (const id of ids) {
    const c = await getComplaint(id);
    if (c && c.status !== 'Resolved') await setStatus(id, c.status === 'Submitted' ? 'Assigned' : c.status, 'ward office', teamId);
  }
  await q(`UPDATE teams SET state='En route' WHERE id=$1 AND state IN ('Available')`, [teamId]);
  res.json({ ok: true, count: ids.length });
}));

adminRouter.post('/hotspots/merge', wrap(async (req, res) => {
  const ids: string[] = (req.body?.trackingIds ?? []).map(String);
  if (ids.length < 2) throw new HttpError(400, 'Need at least two complaints');
  const wo = `WO-${ids.slice().sort()[0]}`;
  const r = await q('UPDATE complaints SET work_order=$1, updated_at=now() WHERE tracking_id = ANY($2) RETURNING id', [wo, ids]);
  for (const x of r.rows) await addEvent(x.id, 'merge', `Merged into work order ${wo} with ${ids.length - 1} other report(s)`, 'ward office');
  res.json({ ok: true, workOrder: wo });
}));

adminRouter.get('/teams', wrap(async (_req, res) => {
  const teams = (await q('SELECT * FROM teams ORDER BY id')).rows;
  const jobs = (
    await q(`SELECT c.tracking_id, c.team_id, c.status, c.category, c.address, c.sla_due_at, c.resolved_at, c.citizen_satisfied, c.created_at,
                    coalesce(c.approved_description_en, c.approved_description) AS text, c.work_order
             FROM complaints c WHERE c.team_id IS NOT NULL
               AND (c.status <> 'Resolved' OR c.resolved_at > now() - interval '7 days')
             ORDER BY c.sla_due_at ASC`)
  ).rows;
  const startOfDay = new Date();
  startOfDay.setHours(0, 0, 0, 0);
  res.json({
    teams: teams.map((t) => {
      const mine = jobs.filter((j) => j.team_id === t.id);
      return {
        ...t,
        jobs: mine,
        open: mine.filter((j) => j.status !== 'Resolved').length,
        closedToday: mine.filter((j) => j.status === 'Resolved' && j.resolved_at && new Date(j.resolved_at) >= startOfDay).length,
      };
    }),
  });
}));

const teamBody = z.object({ name: z.string().min(2).max(80), zone: z.string().max(80).default(''), size: z.number().int().min(1).max(50).default(4), lead_name: z.string().max(80).default('') });

adminRouter.post('/teams', wrap(async (req, res) => {
  const b = teamBody.parse(req.body);
  const r = await q('INSERT INTO teams(name, zone, size, lead_name) VALUES ($1,$2,$3,$4) RETURNING *', [b.name, b.zone, b.size, b.lead_name]);
  res.json({ team: r.rows[0] });
}));

adminRouter.patch('/teams/:id', wrap(async (req, res) => {
  const state = str(req.body?.state, 30);
  if (!['On a job', 'Available', 'En route', 'Off shift'].includes(state)) throw new HttpError(400, 'bad state');
  const r = await q('UPDATE teams SET state=$1 WHERE id=$2 RETURNING *', [state, Number(req.params.id)]);
  res.json({ team: r.rows[0] });
}));

adminRouter.post('/teams/:id/message', wrap(async (req, res) => {
  const text = str(req.body?.text, 500);
  if (!text) throw new HttpError(400, 'text required');
  res.json({ ok: true, simulated: true, note: 'Simulated: in a live pilot this goes to the crew lead by SMS/WhatsApp.' });
}));

adminRouter.get('/export.csv', wrap(async (_req, res) => {
  const rows = (await q(`SELECT ${LIST_COLUMNS} FROM complaints c LEFT JOIN teams t ON t.id=c.team_id ORDER BY c.created_at DESC`)).rows;
  const cols = ['tracking_id', 'created_at', 'status', 'category', 'language', 'languages_heard', 'address', 'lat', 'lng', 'team_name', 'photo_match', 'original_transcript', 'ai_enhanced_description', 'approved_description', 'approved_description_en', 'description_choice', 'sla_due_at', 'resolved_at', 'citizen_satisfied', 'needs_review', 'is_sample'];
  const esc = (v: unknown) => {
    const s = v instanceof Date ? v.toISOString() : v == null ? '' : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const csv = [cols.join(','), ...rows.map((r) => cols.map((c) => esc(r[c])).join(','))].join('\n');
  res.set('Content-Type', 'text/csv; charset=utf-8').set('Content-Disposition', 'attachment; filename="swachh-sanatan-complaints.csv"').send('﻿' + csv);
}));
