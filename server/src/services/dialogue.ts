import { q } from '../db.js';
import { config } from '../config.js';
import { say, catLabel, type Key } from '../i18n/index.js';
import { understand, type Intent, type Understanding } from './understand.js';
import { reverseGeocode, searchPlace } from './geocode.js';
import { analysePhoto, type VisionResult } from './vision.js';
import { askAboutComplaints, addEvent, nextTrackingId, SLA_HOURS } from './complaints.js';
import { langByCode } from '../languages.js';

export type Step = 'describe' | 'confirm_issue' | 'location' | 'photo' | 'enhance' | 'review' | 'submitted';

export type DraftState = {
  step: Step;
  language: string;
  languageLocked: boolean;
  languagesHeard: string[];
  transcript: string[];
  category: string | null;
  summary: string | null;
  summaryEn: string | null;
  landmark: string | null;
  gps: { lat: number; lng: number } | null;
  location: { lat: number; lng: number; address: string; source: 'gps' | 'landmark' | 'pin'; confirmed: boolean } | null;
  hasPhoto: boolean;
  vision: VisionResult | null;
  visionStatus: 'none' | 'ok' | 'off' | 'failed';
  enhanced: string | null;
  enhancedEn: string | null;
  choice: 'enhanced' | 'original' | 'edited' | null;
  approved: string | null;
  approvedEn: string | null;
  awaitingEdit: boolean;
  lastReply: { text: string; en: string } | null;
  sttProvider: string;
  trackingId: string | null;
};

const freshState = (language: string, locked: boolean): DraftState => ({
  step: 'describe',
  language,
  languageLocked: locked,
  languagesHeard: [],
  transcript: [],
  category: null,
  summary: null,
  summaryEn: null,
  landmark: null,
  gps: null,
  location: null,
  hasPhoto: false,
  vision: null,
  visionStatus: 'none',
  enhanced: null,
  enhancedEn: null,
  choice: null,
  approved: null,
  approvedEn: null,
  awaitingEdit: false,
  lastReply: null,
  sttProvider: '',
  trackingId: null,
});

export type TurnInput = {
  draftId?: string | null;
  deviceId: string;
  text?: string | null;
  action?: 'start' | 'yes' | 'no' | 'here' | 'gps' | 'pin' | 'use_enhanced' | 'keep_original' | 'submit' | 'retake' | 'edit' | 'repeat' | null;
  payload?: { lat?: number; lng?: number; text?: string } | null;
  language?: string | null; // selected UI language
  languageLocked?: boolean;
  sttLanguage?: string | null;
  provider?: string | null;
};

export type TurnResult = {
  draftId: string;
  state: DraftState;
  reply: { text: string; en: string } | null;
  expect: 'speech' | 'location' | 'photo' | 'choice' | 'confirm' | 'done';
  engine: 'ai' | 'keywords' | 'none';
  statusAnswer?: { trackingId: string } | null;
};

async function load(id: string, deviceId: string): Promise<DraftState | null> {
  const r = await q('SELECT state FROM drafts WHERE id=$1 AND device_id=$2', [id, deviceId]);
  return r.rows[0]?.state ?? null;
}

async function save(id: string | null, deviceId: string, state: DraftState): Promise<string> {
  if (id) {
    await q('UPDATE drafts SET state=$1, updated_at=now() WHERE id=$2 AND device_id=$3', [state, id, deviceId]);
    return id;
  }
  const r = await q<{ id: string }>('INSERT INTO drafts(device_id, state) VALUES ($1,$2) RETURNING id', [deviceId, state]);
  return r.rows[0].id;
}

async function logTurn(draftId: string, role: 'user' | 'assistant', text: string, textEn: string | null, language: string, provider: string | null, step: string) {
  await q('INSERT INTO conversation_turns(draft_id, role, text, text_en, language, provider, step) VALUES ($1,$2,$3,$4,$5,$6,$7)', [
    draftId,
    role,
    text,
    textEn,
    language,
    provider,
    step,
  ]).catch(() => {});
}

async function history(draftId: string) {
  const r = await q('SELECT role, text FROM conversation_turns WHERE draft_id=$1 ORDER BY id DESC LIMIT 8', [draftId]);
  return r.rows.reverse().map((x) => ({ role: x.role as 'user' | 'assistant', content: x.text as string }));
}

const expectFor = (s: DraftState): TurnResult['expect'] =>
  s.step === 'location' ? 'location' : s.step === 'photo' ? 'photo' : s.step === 'enhance' ? 'choice' : s.step === 'review' || s.step === 'confirm_issue' ? 'confirm' : s.step === 'submitted' ? 'done' : 'speech';

const join = (...parts: ({ text: string; en: string } | null)[]) => {
  const p = parts.filter(Boolean) as { text: string; en: string }[];
  return { text: p.map((x) => x.text).join(' '), en: p.map((x) => x.en).join(' ') };
};

/** Ensure a sentence ends with punctuation before another sentence is appended. */
export const sentence = (x?: string | null) => {
  const v = (x ?? '').trim();
  return !v || /[.!?।॥。？!]$/.test(v) ? v : `${v}.`;
};

async function readyMessage(s: DraftState) {
  const cat = await catLabel(s.language, s.category || 'other');
  return say(
    s.language,
    'a.ready',
    { category: cat.text, description: sentence(s.approved ?? s.summary ?? ''), address: s.location?.address ?? '' },
    { category: cat.en, description: sentence(s.approved === s.summary ? s.summaryEn ?? s.approved ?? '' : s.approvedEn ?? s.approved ?? ''), address: s.location?.address ?? '' },
  );
}

const ACTION_INTENT: Record<string, Intent> = {
  yes: 'confirm',
  no: 'deny',
  here: 'here',
  use_enhanced: 'use_enhanced',
  keep_original: 'keep_original',
  submit: 'confirm',
  retake: 'retake_photo',
  edit: 'edit_description',
  repeat: 'repeat',
};

export async function handleTurn(input: TurnInput): Promise<TurnResult> {
  const lang0 = langByCode(input.language || 'en').code;
  let state = input.draftId ? await load(input.draftId, input.deviceId) : null;
  let draftId = state ? input.draftId! : null;
  if (!state || input.action === 'start') {
    state = freshState(lang0, !!input.languageLocked);
    draftId = null;
  }
  if (input.languageLocked && input.language) {
    state.language = lang0;
    state.languageLocked = true;
  } else if (input.languageLocked === false) {
    state.languageLocked = false;
  }

  let reply: { text: string; en: string } | null = null;
  let engine: TurnResult['engine'] = 'none';
  let statusAnswer: TurnResult['statusAnswer'] = null;
  const s = state;
  const id = (draftId = await save(draftId, input.deviceId, s));

  const respond = async () => {
    if (reply) {
      s.lastReply = reply;
      await logTurn(id, 'assistant', reply.text, reply.en, s.language, engine, s.step);
    }
    await save(id, input.deviceId, s);
    return { draftId: id, state: s, reply, expect: expectFor(s), engine, statusAnswer } as TurnResult;
  };
  const t = async (key: Key, vars: Record<string, string> = {}, varsEn = vars) => say(s.language, key, vars, varsEn);

  if (input.action === 'start') {
    reply = await t('a.greet');
    return respond();
  }

  // --- Location events from the map / GPS (no speech) ---
  if ((input.action === 'gps' || input.action === 'pin') && typeof input.payload?.lat === 'number' && typeof input.payload?.lng === 'number') {
    const { lat, lng } = input.payload as { lat: number; lng: number };
    const address = await reverseGeocode(lat, lng, s.language);
    if (input.action === 'gps') {
      s.gps = { lat, lng };
      if (!s.location || s.location.source === 'gps') s.location = { lat, lng, address, source: 'gps', confirmed: false };
      return respond(); // silent update; the map shows the point
    }
    s.location = { lat, lng, address, source: 'pin', confirmed: true };
    if (s.step === 'location' || s.step === 'confirm_issue' || s.step === 'describe') {
      s.step = 'photo';
      reply = await t('a.askPhoto');
    }
    return respond();
  }

  // --- Understand speech / typed text, or map a button tap to an intent ---
  const text = (input.text ?? input.payload?.text ?? '').trim();
  let u: Understanding | null = null;
  let intent: Intent;
  if (input.action && ACTION_INTENT[input.action]) {
    intent = ACTION_INTENT[input.action];
    if (input.action === 'edit' && text) {
      u = { ...(await understand({ step: 'review', text, language: s.language, languageLocked: s.languageLocked, history: [] })) };
      if (!u.edited_description) u.edited_description = text;
      intent = 'edit_description';
      engine = (u as any).engine;
    }
  } else {
    if (!text) {
      reply = await t('a.repeat');
      return respond();
    }
    await logTurn(id, 'user', text, null, s.language, input.provider ?? null, s.step);
    if (input.provider) s.sttProvider = input.provider;
    const res = await understand({
      step: s.awaitingEdit ? 'review' : s.step,
      text,
      language: s.language,
      languageLocked: s.languageLocked,
      sttLanguage: input.sttLanguage,
      summarySoFar: s.summary,
      categorySoFar: s.category,
      history: await history(id),
    });
    engine = res.engine;
    u = res;
    intent = res.intent;
    if (!s.languageLocked && res.language) s.language = langByCode(res.language).code;
    for (const l of [input.sttLanguage, res.language]) {
      const code = l ? langByCode(l).code : null;
      if (code && !s.languagesHeard.includes(code)) s.languagesHeard.push(code);
    }
    if (s.awaitingEdit && s.step === 'review' && intent !== 'confirm' && intent !== 'deny' && intent !== 'status_query') {
      intent = 'edit_description';
      if (!u.edited_description) u.edited_description = text;
    }
  }

  // --- Global intents ---
  if (intent === 'status_query') {
    const a = await askAboutComplaints({ deviceId: input.deviceId, text, language: s.language, trackingId: u?.tracking_id });
    reply = a.reply;
    statusAnswer = a.complaint ? { trackingId: a.complaint.tracking_id } : null;
    if (s.lastReply && s.step !== 'describe' && s.step !== 'submitted') reply = join(reply, s.lastReply);
    return respond();
  }
  if (intent === 'repeat') {
    reply = s.lastReply ?? (await t('a.greet'));
    return respond();
  }
  if (intent === 'cancel') {
    Object.assign(s, freshState(s.language, s.languageLocked));
    reply = join(await t('a.cancelled'), await t('a.greet'));
    return respond();
  }

  switch (s.step) {
    case 'describe': {
      if (u && (intent === 'describe' || intent === 'correct' || intent === 'landmark' || u.is_cleanliness_issue)) {
        s.transcript.push(text);
        s.summary = u.summary || s.summary || text;
        s.summaryEn = u.summary_en || s.summaryEn;
        s.category = u.category || s.category;
        s.landmark = u.landmark || s.landmark;
        if (u.missing === 'what' && !s.category) {
          reply = u.followup ? { text: u.followup, en: u.followup_en ?? '' } : await t('a.askWhat');
        } else if (u.followup) {
          reply = { text: u.followup, en: u.followup_en ?? '' };
        } else {
          s.step = 'confirm_issue';
          reply = await t('a.confirm', { summary: sentence(s.summary) }, { summary: sentence(s.summaryEn ?? s.summary) });
        }
      } else if (intent === 'off_topic') {
        reply = await t('a.notIssue');
      } else {
        reply = await t('a.repeat');
      }
      break;
    }
    case 'confirm_issue': {
      if (intent === 'confirm' || intent === 'here') {
        s.step = 'location';
        reply = await t('a.askLocation');
        if (s.landmark && !s.location?.confirmed) {
          const found = await searchPlace(s.landmark, s.gps, s.language);
          if (found) s.location = { ...found, source: 'landmark', confirmed: false };
        }
      } else if ((intent === 'correct' || intent === 'describe') && u) {
        if (text) s.transcript.push(text);
        s.summary = u.summary || s.summary;
        s.summaryEn = u.summary_en || s.summaryEn;
        s.category = u.category || s.category;
        s.landmark = u.landmark || s.landmark;
        reply = u.followup ? { text: u.followup, en: u.followup_en ?? '' } : await t('a.confirm', { summary: sentence(s.summary) }, { summary: sentence(s.summaryEn ?? s.summary) });
      } else if (intent === 'deny') {
        reply = await t('a.askCorrection');
      } else {
        reply = await t('a.yesNo');
      }
      break;
    }
    case 'location': {
      if (intent === 'here' || intent === 'confirm') {
        const loc = s.location ?? (s.gps ? { ...s.gps, address: await reverseGeocode(s.gps.lat, s.gps.lng, s.language), source: 'gps' as const, confirmed: false } : null);
        if (loc) {
          s.location = { ...loc, confirmed: true };
          s.step = 'photo';
          reply = await t('a.askPhoto');
        } else {
          reply = await t('a.askWhere');
        }
      } else if ((intent === 'landmark' || intent === 'correct' || intent === 'describe') && (u?.landmark || text)) {
        const query = u?.landmark || text;
        s.landmark = query;
        const found = await searchPlace(query, s.gps, s.language);
        if (found) {
          s.location = { ...found, source: 'landmark', confirmed: false };
          reply = await t('a.locFound', { address: found.address });
        } else {
          reply = await t('a.locNotFound');
        }
      } else if (intent === 'deny') {
        reply = await t('a.askWhere');
      } else {
        reply = await t('a.askLocation');
      }
      break;
    }
    case 'photo': {
      reply = await t('a.askPhoto');
      break;
    }
    case 'enhance': {
      const hasEnh = !!s.enhanced;
      if ((intent === 'use_enhanced' || (intent === 'confirm' && hasEnh)) && hasEnh) {
        s.choice = 'enhanced';
        s.approved = s.enhanced;
        s.approvedEn = s.enhancedEn;
        s.step = 'review';
        reply = await readyMessage(s);
      } else if (intent === 'keep_original' || intent === 'deny' || (intent === 'confirm' && !hasEnh) || (intent === 'use_enhanced' && !hasEnh)) {
        s.choice = 'original';
        s.approved = s.summary;
        s.approvedEn = s.summaryEn;
        s.step = 'review';
        reply = await readyMessage(s);
      } else if (intent === 'edit_description' && u?.edited_description) {
        s.choice = 'edited';
        s.approved = u.edited_description;
        s.approvedEn = u.edited_description_en ?? (s.language === 'en' ? s.approved : null);
        s.step = 'review';
        reply = join(await t('a.edited', { text: s.approved }), await readyMessage(s));
      } else if (intent === 'retake_photo') {
        s.step = 'photo';
        reply = await t('a.askPhoto');
      } else {
        reply = await t('a.chooseDesc');
      }
      break;
    }
    case 'review': {
      if (intent === 'confirm') {
        reply = await submit(id, input.deviceId, s);
      } else if (intent === 'edit_description' && u?.edited_description) {
        s.choice = 'edited';
        s.approved = u.edited_description;
        s.approvedEn = u.edited_description_en ?? (s.language === 'en' ? s.approved : null);
        s.awaitingEdit = false;
        reply = join(await t('a.edited', { text: s.approved }), await readyMessage(s));
      } else if (intent === 'retake_photo') {
        s.step = 'photo';
        reply = await t('a.askPhoto');
      } else if (intent === 'deny') {
        s.awaitingEdit = true;
        reply = await t('a.whatChange');
      } else {
        reply = await t('a.yesNo');
      }
      break;
    }
    case 'submitted': {
      const a = await askAboutComplaints({ deviceId: input.deviceId, text, language: s.language, trackingId: s.trackingId });
      reply = a.reply;
      break;
    }
  }
  return respond();
}

/** Photo upload: store it, run AI vision, compare with the spoken description. */
export async function handlePhoto(opts: { draftId: string; deviceId: string; imageBase64: string; mime: string }): Promise<TurnResult> {
  const s = await load(opts.draftId, opts.deviceId);
  if (!s) throw new Error('Draft not found');
  if (!['photo', 'enhance', 'review'].includes(s.step)) {
    const err = new Error('Describe the problem and confirm the location before adding the photo.') as Error & { status?: number };
    err.status = 409;
    throw err;
  }
  const buf = Buffer.from(opts.imageBase64, 'base64');
  await q('UPDATE drafts SET photo=$1, photo_mime=$2 WHERE id=$3', [buf, opts.mime, opts.draftId]);
  s.hasPhoto = true;
  s.vision = null;
  s.enhanced = s.enhancedEn = null;
  let engine: TurnResult['engine'] = 'none';
  const t = (key: Key, vars: Record<string, string> = {}, varsEn = vars) => say(s.language, key, vars, varsEn);
  let reply: { text: string; en: string };

  if (!config.openaiKey) {
    s.visionStatus = 'off';
  } else {
    try {
      s.vision = await analysePhoto({
        imageDataUrl: `data:${opts.mime};base64,${opts.imageBase64}`,
        description: s.summary ?? s.transcript.join(' '),
        category: s.category,
        language: s.language,
      });
      s.visionStatus = 'ok';
      engine = 'ai';
    } catch (e) {
      console.warn('[vision] failed', (e as Error).message);
      s.visionStatus = 'failed';
    }
  }

  const v = s.vision;
  if (!v) {
    s.choice = 'original';
    s.approved = s.summary;
    s.approvedEn = s.summaryEn;
    s.step = 'review';
    reply = join(await t('a.visionOff'), await readyMessage(s));
  } else if (v.photo_quality === 'unclear') {
    s.step = 'photo';
    reply = await t('a.photoUnclear');
  } else if (v.photo_quality === 'not_relevant') {
    s.step = 'photo';
    reply = await t('a.photoIrrelevant');
  } else {
    if (!s.category || s.category === 'other') s.category = v.category;
    s.enhanced = v.enhanced_description;
    s.enhancedEn = v.enhanced_description_en;
    if (v.matches_description === 'mismatch') {
      s.step = 'enhance';
      s.enhanced = null; // never merge contradicting details
      reply = await t('a.mismatch', { discrepancy: v.discrepancy ?? '' }, { discrepancy: v.discrepancy_en ?? '' });
    } else if (v.additions && s.enhanced) {
      s.step = 'enhance';
      const pre = v.matches_description === 'partial' && v.discrepancy ? { text: v.discrepancy, en: v.discrepancy_en ?? '' } : null;
      reply = join(pre, await t('a.visionSuggest', { findings: v.additions }, { findings: v.additions_en ?? '' }));
    } else {
      s.choice = 'original';
      s.approved = s.summary;
      s.approvedEn = s.summaryEn;
      s.step = 'review';
      reply = join(await t('a.visionMatch'), await readyMessage(s));
    }
  }
  s.lastReply = reply;
  await logTurn(opts.draftId, 'assistant', reply.text, reply.en, s.language, engine, s.step);
  await save(opts.draftId, opts.deviceId, s);
  return { draftId: opts.draftId, state: s, reply, expect: expectFor(s), engine };
}

async function submit(draftId: string, deviceId: string, s: DraftState) {
  if (!s.location?.confirmed || !s.hasPhoto) {
    s.step = !s.location?.confirmed ? 'location' : 'photo';
    return say(s.language, !s.location?.confirmed ? 'a.askLocation' : 'a.askPhoto');
  }
  const photo = (await q('SELECT photo, photo_mime FROM drafts WHERE id=$1', [draftId])).rows[0];
  const trackingId = await nextTrackingId();
  const category = s.category || 'other';
  const sla = new Date(Date.now() + (SLA_HOURS[category] ?? 72) * 3600_000);
  const match = s.vision ? s.vision.matches_description : s.visionStatus === 'off' ? 'not_checked' : 'check_failed';
  const ins = await q<{ id: number }>(
    `INSERT INTO complaints (tracking_id, device_id, draft_id, language, languages_heard, category, original_transcript,
      ai_enhanced_description, ai_enhanced_description_en, approved_description, approved_description_en, description_choice,
      photo, photo_mime, vision_findings, photo_match, lat, lng, address, landmark, location_source, sla_due_at, stt_provider, needs_review)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24) RETURNING id`,
    [
      trackingId,
      deviceId,
      draftId,
      s.language,
      s.languagesHeard.map((c) => langByCode(c).name).join(' + ') || langByCode(s.language).name,
      category,
      s.transcript.join(' / '),
      s.vision?.enhanced_description ?? null,
      s.vision?.enhanced_description_en ?? null,
      s.approved ?? s.summary ?? s.transcript.join(' '),
      s.approvedEn ?? s.summaryEn ?? null,
      s.choice ?? 'original',
      photo?.photo ?? null,
      photo?.photo_mime ?? null,
      s.vision ? JSON.stringify(s.vision) : null,
      match,
      s.location.lat,
      s.location.lng,
      s.location.address,
      s.landmark ?? '',
      s.location.source,
      sla,
      s.sttProvider || 'typed',
      match === 'mismatch' || match === 'partial',
    ],
  );
  const cid = ins.rows[0].id;
  await addEvent(cid, 'submitted', `Submitted by voice in ${langByCode(s.language).name} with photo and ${s.location.source === 'gps' ? 'GPS' : s.location.source} location`, 'citizen');
  if (s.vision) await addEvent(cid, 'ai', `AI photo check: ${s.vision.matches_description === 'match' ? 'matches description' : s.vision.matches_description === 'partial' ? 'partly matches, flagged for review' : 'does not match, flagged for review'}`);
  await addEvent(cid, 'integration', 'Forwarded to ward sanitation office (simulated government integration)');
  s.step = 'submitted';
  s.trackingId = trackingId;
  return say(s.language, 'a.submitted', { id: trackingId });
}

export async function draftPhoto(draftId: string, deviceId: string) {
  const r = await q('SELECT photo, photo_mime FROM drafts WHERE id=$1 AND device_id=$2', [draftId, deviceId]);
  return r.rows[0]?.photo ? r.rows[0] : null;
}
