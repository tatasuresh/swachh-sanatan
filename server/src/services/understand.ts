import { chatJson } from './openai.js';
import { config } from '../config.js';
import { LANGUAGES, langByCode } from '../languages.js';
import * as h from './heuristics.js';

export const INTENTS = [
  'describe', // gives / adds details of the problem
  'confirm', // yes / that's right / submit it
  'deny', // no / that's wrong (without a correction)
  'correct', // no + gives corrected information
  'here', // the problem is at my current location
  'landmark', // names a place / landmark / street
  'use_enhanced',
  'keep_original',
  'edit_description', // dictates a new / changed description
  'retake_photo',
  'status_query', // asks about an existing complaint
  'repeat', // asks the assistant to repeat
  'cancel',
  'unclear', // could not understand / noise
  'off_topic',
] as const;
export type Intent = (typeof INTENTS)[number];

export type Understanding = {
  language: string;
  intent: Intent;
  is_cleanliness_issue: boolean;
  category: string | null;
  summary: string | null;
  summary_en: string | null;
  landmark: string | null;
  missing: 'what' | 'where' | 'none';
  followup: string | null;
  followup_en: string | null;
  edited_description: string | null;
  edited_description_en: string | null;
  tracking_id: string | null;
};

export type UnderstandInput = {
  step: string;
  text: string;
  language: string; // current conversation language
  languageLocked: boolean; // citizen picked it manually
  sttLanguage?: string | null;
  summarySoFar?: string | null;
  categorySoFar?: string | null;
  history: { role: 'user' | 'assistant'; content: string }[];
};

const STEP_HINT: Record<string, string> = {
  describe: 'The assistant asked the citizen to describe the cleanliness problem.',
  confirm_issue: 'The assistant read back a summary of the problem and asked "Is that correct?". Expect confirm, deny, or correct (with new details).',
  location: 'The assistant asked whether the problem is at the citizen\'s current location or somewhere else. Expect "here"/confirm, or a landmark/street name (intent "landmark", fill landmark).',
  photo: 'The assistant asked for a photo. Speech here is usually a question or "retake".',
  enhance:
    'The assistant offered to add details seen in the photo. "yes/add/include" = use_enhanced, "no/keep mine/original" = keep_original, a dictated new wording = edit_description, "take another photo" = retake_photo.',
  review: 'The assistant read the full complaint and asked "Shall I submit it?". yes = confirm, no = deny, a change = edit_description.',
};

const schema = {
  type: 'object',
  additionalProperties: false,
  required: ['language', 'intent', 'is_cleanliness_issue', 'category', 'summary', 'summary_en', 'landmark', 'missing', 'followup', 'followup_en', 'edited_description', 'edited_description_en', 'tracking_id'],
  properties: {
    language: { type: 'string', enum: LANGUAGES.map((l) => l.code), description: 'The citizen\'s language. For code-mixed speech (Tanglish, Hinglish) pick the Indian language, not English.' },
    intent: { type: 'string', enum: [...INTENTS] },
    is_cleanliness_issue: { type: 'boolean' },
    category: { type: ['string', 'null'], enum: [...h.CATEGORIES, null] },
    summary: {
      type: ['string', 'null'],
      description:
        'For describe/correct: ONE short sentence in the citizen language restating the whole problem so far (what, where, how long) merging earlier details with the new ones. Only facts the citizen said. Null otherwise.',
    },
    summary_en: { type: ['string', 'null'] },
    landmark: { type: ['string', 'null'], description: 'Place/landmark/street the citizen named, as a searchable name (romanised if possible, include city if said).' },
    missing: { type: 'string', enum: ['what', 'where', 'none'], description: 'For describe/correct: "what" if the kind of problem is unclear, "where" if no place at all was mentioned, else "none".' },
    followup: { type: ['string', 'null'], description: 'If something important is unclear or uncertain (e.g. a place name you may have misheard), ONE short question in the citizen language. Else null.' },
    followup_en: { type: ['string', 'null'] },
    edited_description: { type: ['string', 'null'], description: 'For edit_description: the full new description in the citizen language, applying the change they asked for.' },
    edited_description_en: { type: ['string', 'null'] },
    tracking_id: { type: ['string', 'null'], description: 'Complaint number like SS1001 if mentioned.' },
  },
};

export async function understand(input: UnderstandInput): Promise<Understanding & { engine: 'ai' | 'keywords' }> {
  if (config.openaiKey) {
    try {
      const lang = langByCode(input.language);
      const r = await chatJson<Understanding>({
        schemaName: 'turn',
        schema,
        maxTokens: 700,
        system:
          'You are the understanding layer of Swachh Sanatan, a voice-first app where Indian citizens report cleanliness problems by speaking any of the 22 scheduled Indian languages or English, often code-mixed (Tanglish, Hinglish, Benglish...). ' +
          'Input is a speech transcript that may contain recognition errors, accents and dialect words; interpret charitably. ' +
          'Never invent details the citizen did not say. Keep summaries short and natural for being read aloud. ' +
          (input.languageLocked
            ? `The citizen chose ${lang.name}; set language to "${lang.code}" and write citizen-facing text in ${lang.name}.`
            : 'Detect the citizen\'s language and write citizen-facing text in that language and its native script.'),
        user: JSON.stringify({
          current_step: input.step,
          step_context: STEP_HINT[input.step] ?? '',
          problem_summary_so_far: input.summarySoFar ?? null,
          category_so_far: input.categorySoFar ?? null,
          speech_engine_language: input.sttLanguage ?? null,
          recent_conversation: input.history.slice(-6),
          citizen_said: input.text,
        }),
      });
      if (input.languageLocked) r.language = langByCode(input.language).code;
      return { ...r, engine: 'ai' };
    } catch (e) {
      console.warn('[understand] AI failed, using keywords:', (e as Error).message);
    }
  }
  return { ...heuristicUnderstand(input), engine: 'keywords' };
}

export function heuristicUnderstand(input: UnderstandInput): Understanding {
  const t = input.text.trim();
  const g = h.guessLanguage(t);
  // short English-looking replies ("ok", "yes") should not switch away from an Indian language
  const language = input.languageLocked || input.step !== 'describe' && !(g && g !== 'en') ? input.language : g && (g !== 'en' || t.split(/\s+/).length >= 4) ? g : input.language;
  const base: Understanding = {
    language,
    intent: 'unclear',
    is_cleanliness_issue: false,
    category: null,
    summary: null,
    summary_en: null,
    landmark: null,
    missing: 'none',
    followup: null,
    followup_en: null,
    edited_description: null,
    edited_description_en: null,
    tracking_id: h.extractTrackingId(t),
  };
  if (!t || t.length < 2) return base;
  if (h.wantsCancel(t)) return { ...base, intent: 'cancel' };
  if (h.isStatusQuery(t) || base.tracking_id) return { ...base, intent: 'status_query' };

  const describe = (prev?: string | null): Understanding => {
    const category = h.detectCategory(t) ?? (input.categorySoFar as string | null) ?? null;
    const summary = prev ? `${prev} ${t}` : t;
    return {
      ...base,
      intent: prev ? 'correct' : 'describe',
      is_cleanliness_issue: !!category,
      category,
      summary,
      summary_en: language === 'en' ? summary : null,
      missing: category ? 'none' : 'what',
    };
  };

  switch (input.step) {
    case 'describe':
      return describe(input.summarySoFar);
    case 'confirm_issue':
      if (h.isYes(t)) return { ...base, intent: 'confirm' };
      if (h.isNo(t) && t.split(/\s+/).length <= 3) return { ...base, intent: 'deny' };
      return describe(input.summarySoFar);
    case 'location':
      if (h.saysHere(t) || h.isYes(t)) return { ...base, intent: 'here' };
      if (h.isNo(t) && t.split(/\s+/).length <= 2) return { ...base, intent: 'deny' };
      return { ...base, intent: 'landmark', landmark: t };
    case 'photo':
      if (h.wantsRetake(t)) return { ...base, intent: 'retake_photo' };
      return { ...base, intent: 'unclear' };
    case 'enhance':
      if (h.wantsRetake(t)) return { ...base, intent: 'retake_photo' };
      if (h.wantsMine(t) || h.isNo(t)) return { ...base, intent: 'keep_original' };
      if (h.wantsAdd(t) || h.isYes(t)) return { ...base, intent: 'use_enhanced' };
      if (t.split(/\s+/).length > 4) return { ...base, intent: 'edit_description', edited_description: t };
      return base;
    case 'review':
      if (h.isYes(t)) return { ...base, intent: 'confirm' };
      if (h.isNo(t) && t.split(/\s+/).length <= 3) return { ...base, intent: 'deny' };
      if (t.split(/\s+/).length > 4) return { ...base, intent: 'edit_description', edited_description: t };
      return base;
    default:
      return base;
  }
}
