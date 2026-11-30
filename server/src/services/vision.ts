import { chatJson } from './openai.js';
import { CATEGORIES } from './heuristics.js';
import { config } from '../config.js';
import { langByCode } from '../languages.js';

export type VisionResult = {
  photo_quality: 'ok' | 'unclear' | 'not_relevant';
  visible_issues: string[];
  category: string;
  matches_description: 'match' | 'partial' | 'mismatch';
  discrepancy: string | null;
  discrepancy_en: string | null;
  additions: string | null;
  additions_en: string | null;
  enhanced_description: string | null;
  enhanced_description_en: string | null;
  regions: { label: string; x: number; y: number; w: number; h: number }[];
};

const schema = {
  type: 'object',
  additionalProperties: false,
  required: ['photo_quality', 'visible_issues', 'category', 'matches_description', 'discrepancy', 'discrepancy_en', 'additions', 'additions_en', 'enhanced_description', 'enhanced_description_en', 'regions'],
  properties: {
    photo_quality: { type: 'string', enum: ['ok', 'unclear', 'not_relevant'] },
    visible_issues: { type: 'array', items: { type: 'string' }, description: 'Short English phrases for each visible cleanliness issue.' },
    category: { type: 'string', enum: [...CATEGORIES] },
    matches_description: { type: 'string', enum: ['match', 'partial', 'mismatch'] },
    discrepancy: { type: ['string', 'null'], description: 'If partial/mismatch: one or two short sentences in the citizen language explaining the difference politely. Else null.' },
    discrepancy_en: { type: ['string', 'null'] },
    additions: {
      type: ['string', 'null'],
      description: 'In the citizen language, starting like "I can see ...": visible details that would help the sanitation team and are NOT already in the description. Null if nothing useful to add.',
    },
    additions_en: { type: ['string', 'null'] },
    enhanced_description: {
      type: ['string', 'null'],
      description: 'In the citizen language: ONE complaint description for the municipality, written in the third person (never "I can see"), merging the citizen description with the visible additions into 1-2 natural sentences. Keep every fact the citizen said. Add only what is clearly visible. Null if additions is null.',
    },
    enhanced_description_en: { type: ['string', 'null'] },
    regions: {
      type: 'array',
      description: 'Up to 3 approximate boxes around the main issues, coordinates as fractions 0-1 of image width/height.',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['label', 'x', 'y', 'w', 'h'],
        properties: { label: { type: 'string', description: '2-4 words in the citizen language' }, x: { type: 'number' }, y: { type: 'number' }, w: { type: 'number' }, h: { type: 'number' } },
      },
    },
  },
};

export async function analysePhoto(opts: { imageDataUrl: string; description: string; category: string | null; language: string }): Promise<VisionResult> {
  const l = langByCode(opts.language);
  const r = await chatJson<VisionResult>({
    model: config.openaiVisionModel,
    schemaName: 'photo_check',
    schema,
    maxTokens: 1500,
    system:
      'You check citizen photos of cleanliness problems (garbage, overflowing bins, blocked drains, sewage, stagnant water, dumping, dirty public toilets, dead animals) for an Indian municipal complaint app. ' +
      'Describe only what is clearly visible. Never guess at causes, people, or anything not in the image. Never contradict the citizen without explaining why. ' +
      'Mark photo_quality "unclear" if blurry, dark or too far to see the problem; "not_relevant" if no cleanliness problem is visible at all. ' +
      `Write citizen-facing fields in ${l.name} (${l.native} script); *_en fields in English. Keep sentences short and simple for a spoken reply.`,
    user: [
      {
        type: 'text',
        text: `Citizen's description (${l.name}): "${opts.description}"\nCategory the citizen implied: ${opts.category ?? 'unknown'}\nCompare the photo with this description.`,
      },
      { type: 'image_url', image_url: { url: opts.imageDataUrl, detail: 'low' } },
    ],
  });
  r.regions = (r.regions || []).slice(0, 3).map((g) => ({
    label: g.label,
    x: clamp(g.x),
    y: clamp(g.y),
    w: clamp(g.w),
    h: clamp(g.h),
  }));
  return r;
}

const clamp = (n: number) => Math.min(1, Math.max(0, Number(n) || 0));
