import { Router } from 'express';
import { z } from 'zod';
import { q } from '../db.js';
import { config, features } from '../config.js';
import { LANGUAGES, capability, langByCode } from '../languages.js';
import { getBundle } from '../i18n/index.js';
import { speechToText } from '../services/stt.js';
import { speech } from '../services/openai.js';
import { handleTurn, handlePhoto, draftPhoto } from '../services/dialogue.js';
import { askAboutComplaints, deviceComplaints, getComplaint, getEvents, recordFeedback } from '../services/complaints.js';
import { wrap, HttpError, isAdmin, rateLimit, deviceOk, str } from './util.js';

export const publicRouter = Router();
const aiLimit = rateLimit(40);

publicRouter.get('/health', wrap(async (_req, res) => {
  let db = false;
  try {
    await q('SELECT 1');
    db = true;
  } catch {}
  res.json({ ok: true, db, features: features() });
}));

publicRouter.get('/config', (_req, res) => {
  const f = features();
  res.json({
    features: f,
    providers: {
      stt: f.wispr ? 'Wispr Flow' : f.openai ? 'OpenAI (Wispr key not set)' : 'Browser (demo mode)',
      ai: f.openai ? `OpenAI ${config.openaiModel}` : 'Keyword matching (demo mode)',
      vision: f.openai ? `OpenAI ${config.openaiVisionModel}` : 'Not available (key not set)',
      tts: f.openai ? `OpenAI ${config.openaiTtsModel}` : 'Browser voices',
    },
    languages: LANGUAGES.map((l) => ({ ...l, capability: capability(l, f) })),
  });
});

publicRouter.get('/i18n/:lang', wrap(async (req, res) => {
  const lang = langByCode(String(req.params.lang)).code;
  const { bundle, source } = await getBundle(lang);
  res.set('Cache-Control', 'public, max-age=300').json({ lang, source, bundle });
}));

const transcribeBody = z.object({
  audio: z.string().min(100).max(20_000_000),
  language: z.string().max(8).nullish(),
  context: z.array(z.object({ role: z.enum(['user', 'assistant']), content: z.string().max(2000) })).max(10).optional(),
});

publicRouter.post('/voice/transcribe', aiLimit, wrap(async (req, res) => {
  const body = transcribeBody.parse(req.body);
  try {
    const r = await speechToText({ wavBase64: body.audio, language: body.language || null, conversation: body.context });
    res.json(r);
  } catch (e) {
    const err = e as Error & { code?: string };
    if (err.code === 'STT_UNAVAILABLE') throw new HttpError(503, err.message, 'STT_UNAVAILABLE');
    throw e;
  }
}));

publicRouter.post('/voice/speak', aiLimit, wrap(async (req, res) => {
  const text = str(req.body?.text, 1500);
  if (!text) throw new HttpError(400, 'text required');
  if (!config.openaiKey) throw new HttpError(503, 'Voice output key not set; using browser voice', 'TTS_UNAVAILABLE');
  const audio = await speech(text, langByCode(str(req.body?.language, 8)).name);
  res.set('Content-Type', 'audio/mpeg').set('Cache-Control', 'no-store').send(audio);
}));

const turnBody = z.object({
  draftId: z.string().uuid().nullish(),
  deviceId: z.string().refine(deviceOk, 'bad device id'),
  text: z.string().max(4000).nullish(),
  action: z.enum(['start', 'yes', 'no', 'here', 'gps', 'pin', 'use_enhanced', 'keep_original', 'submit', 'retake', 'edit', 'repeat']).nullish(),
  payload: z.object({ lat: z.number().min(-90).max(90).optional(), lng: z.number().min(-180).max(180).optional(), text: z.string().max(4000).optional() }).nullish(),
  language: z.string().max(8).nullish(),
  languageLocked: z.boolean().optional(),
  sttLanguage: z.string().max(12).nullish(),
  provider: z.string().max(60).nullish(),
});

publicRouter.post('/conversation/turn', aiLimit, wrap(async (req, res) => {
  const body = turnBody.parse(req.body);
  res.json(await handleTurn(body));
}));

const photoBody = z.object({
  draftId: z.string().uuid(),
  deviceId: z.string().refine(deviceOk),
  image: z.string().min(100).max(12_000_000),
  mime: z.enum(['image/jpeg', 'image/png', 'image/webp']),
});

publicRouter.post('/conversation/photo', aiLimit, wrap(async (req, res) => {
  const b = photoBody.parse(req.body);
  res.json(await handlePhoto({ draftId: b.draftId, deviceId: b.deviceId, imageBase64: b.image.replace(/^data:[^,]+,/, ''), mime: b.mime }));
}));

publicRouter.get('/conversation/:id', wrap(async (req, res) => {
  const id = String(req.params.id);
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw new HttpError(400, 'bad id');
  const d = await q('SELECT state FROM drafts WHERE id=$1 AND device_id=$2', [id, String(req.query.device || '')]);
  if (!d.rows[0]) throw new HttpError(404, 'Draft not found');
  const turns = await q('SELECT role, text, text_en, provider FROM conversation_turns WHERE draft_id=$1 ORDER BY id', [id]);
  res.json({ draftId: id, state: d.rows[0].state, messages: turns.rows.map((t) => ({ role: t.role, text: t.text, en: t.text_en, provider: t.provider })) });
}));

publicRouter.get('/drafts/:id/photo', wrap(async (req, res) => {
  const p = await draftPhoto(String(req.params.id), String(req.query.device || ''));
  if (!p) throw new HttpError(404, 'No photo');
  res.set('Content-Type', p.photo_mime).set('Cache-Control', 'no-store').send(p.photo);
}));

const publicView = (c: any) => {
  const { device_id, ...rest } = c;
  return rest;
};

publicRouter.get('/complaints', wrap(async (req, res) => {
  const device = String(req.query.device || '');
  if (!deviceOk(device)) throw new HttpError(400, 'device required');
  res.json({ complaints: (await deviceComplaints(device)).map(publicView) });
}));

publicRouter.get('/complaints/:tid', wrap(async (req, res) => {
  const c = await getComplaint(String(req.params.tid));
  if (!c || (c.device_id !== req.query.device && !isAdmin(req))) throw new HttpError(404, 'Complaint not found');
  res.json({ complaint: publicView(c), events: await getEvents(c.id) });
}));

publicRouter.get('/complaints/:tid/photo', wrap(async (req, res) => {
  const r = await q('SELECT device_id, photo, photo_mime FROM complaints WHERE tracking_id=$1', [String(req.params.tid).toUpperCase()]);
  const row = r.rows[0];
  if (!row?.photo || (row.device_id !== req.query.device && !isAdmin(req))) throw new HttpError(404, 'No photo');
  res.set('Content-Type', row.photo_mime).set('Cache-Control', 'private, max-age=3600').send(row.photo);
}));

publicRouter.post('/complaints/:tid/feedback', wrap(async (req, res) => {
  const deviceId = str(req.body?.deviceId, 64);
  const c = await recordFeedback(String(req.params.tid), deviceId, !!req.body?.satisfied, str(req.body?.comment, 1000) || null);
  res.json({ complaint: publicView(c) });
}));

publicRouter.post('/complaints/ask', aiLimit, wrap(async (req, res) => {
  const deviceId = str(req.body?.deviceId, 64);
  if (!deviceOk(deviceId)) throw new HttpError(400, 'device required');
  const r = await askAboutComplaints({
    deviceId,
    text: str(req.body?.text, 2000),
    language: langByCode(str(req.body?.language, 8) || 'en').code,
    trackingId: str(req.body?.trackingId, 12) || null,
  });
  res.json({ reply: r.reply, action: r.action, complaint: r.complaint ? publicView(r.complaint) : null });
}));
