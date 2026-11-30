export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public code?: string,
  ) {
    super(message);
  }
}

export async function api<T = any>(path: string, opts: { method?: string; body?: unknown; signal?: AbortSignal } = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      method: opts.method || (opts.body ? 'POST' : 'GET'),
      headers: opts.body ? { 'Content-Type': 'application/json' } : undefined,
      body: opts.body ? JSON.stringify(opts.body) : undefined,
      credentials: 'same-origin',
      signal: opts.signal,
    });
  } catch {
    throw new ApiError(0, 'network', 'NETWORK');
  }
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new ApiError(res.status, data.error || res.statusText, data.code);
  }
  const ct = res.headers.get('content-type') || '';
  return (ct.includes('json') ? res.json() : (res as unknown)) as T;
}

export function deviceId(): string {
  let id = localStorage.getItem('ss_device');
  if (!id) {
    id = crypto.randomUUID ? crypto.randomUUID() : `d-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
    localStorage.setItem('ss_device', id);
  }
  return id;
}

export type Lang = {
  code: string;
  name: string;
  native: string;
  iso1: string | null;
  bcp47: string;
  rtl?: boolean;
  tts: 'good' | 'fair' | 'limited';
  capability: { stt: string; tts: string; notes: string[] };
};

export type AppConfig = {
  features: { wispr: boolean; openai: boolean };
  providers: { stt: string; ai: string; vision: string; tts: string };
  languages: Lang[];
};

export type Reply = { text: string; en: string };

export type DraftState = {
  step: 'describe' | 'confirm_issue' | 'location' | 'photo' | 'enhance' | 'review' | 'submitted';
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
  vision: null | {
    photo_quality: string;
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
  visionStatus: 'none' | 'ok' | 'off' | 'failed';
  enhanced: string | null;
  enhancedEn: string | null;
  choice: 'enhanced' | 'original' | 'edited' | null;
  approved: string | null;
  approvedEn: string | null;
  awaitingEdit: boolean;
  lastReply: Reply | null;
  sttProvider: string;
  trackingId: string | null;
};

export type TurnResult = {
  draftId: string;
  state: DraftState;
  reply: Reply | null;
  expect: 'speech' | 'location' | 'photo' | 'choice' | 'confirm' | 'done';
  engine: 'ai' | 'keywords' | 'none';
  statusAnswer?: { trackingId: string } | null;
};

export type Complaint = {
  id: number;
  tracking_id: string;
  language: string;
  languages_heard: string;
  category: string;
  original_transcript: string;
  ai_enhanced_description: string | null;
  ai_enhanced_description_en: string | null;
  approved_description: string;
  approved_description_en: string | null;
  description_choice: string;
  has_photo: boolean;
  vision_findings: DraftState['vision'];
  photo_match: string;
  lat: number;
  lng: number;
  address: string;
  landmark: string;
  location_source: string;
  status: 'Submitted' | 'Assigned' | 'In Progress' | 'Resolved';
  team_id: number | null;
  team_name: string | null;
  work_order: string | null;
  sla_due_at: string | null;
  resolved_at: string | null;
  citizen_satisfied: boolean | null;
  citizen_feedback: string | null;
  needs_review: boolean;
  stt_provider: string;
  is_sample: boolean;
  created_at: string;
  updated_at: string;
};

export type ComplaintEvent = { kind: string; text: string; actor: string; created_at: string };

export const STEPS_PROGRESS: Record<DraftState['step'], number> = {
  describe: 1,
  confirm_issue: 1,
  location: 2,
  photo: 3,
  enhance: 3,
  review: 4,
  submitted: 4,
};

export const fmtTime = (iso: string | null | undefined, locale = 'en-IN') => {
  if (!iso) return '';
  const d = new Date(iso);
  const today = new Date();
  const sameDay = d.toDateString() === today.toDateString();
  const yest = new Date(today.getTime() - 86400000).toDateString() === d.toDateString();
  const time = d.toLocaleTimeString(locale, { hour: 'numeric', minute: '2-digit' });
  if (sameDay) return `Today, ${time}`;
  if (yest) return `Yesterday, ${time}`;
  return `${d.toLocaleDateString(locale, { day: 'numeric', month: 'short' })}, ${time}`;
};
