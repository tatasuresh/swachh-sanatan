CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE SEQUENCE IF NOT EXISTS complaint_seq START 1001;

CREATE TABLE IF NOT EXISTS teams (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  zone TEXT NOT NULL DEFAULT '',
  size INT NOT NULL DEFAULT 4,
  state TEXT NOT NULL DEFAULT 'Available',
  lead_name TEXT NOT NULL DEFAULT '',
  location_note TEXT NOT NULL DEFAULT 'At ward depot',
  categories TEXT[] NOT NULL DEFAULT '{}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS drafts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  device_id TEXT NOT NULL,
  state JSONB NOT NULL DEFAULT '{}'::jsonb,
  photo BYTEA,
  photo_mime TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS complaints (
  id SERIAL PRIMARY KEY,
  tracking_id TEXT NOT NULL UNIQUE,
  device_id TEXT NOT NULL,
  draft_id UUID,
  language TEXT NOT NULL DEFAULT 'en',
  languages_heard TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL DEFAULT 'other',
  original_transcript TEXT NOT NULL DEFAULT '',
  ai_enhanced_description TEXT,
  ai_enhanced_description_en TEXT,
  approved_description TEXT NOT NULL DEFAULT '',
  approved_description_en TEXT,
  description_choice TEXT NOT NULL DEFAULT 'original',
  photo BYTEA,
  photo_mime TEXT,
  vision_findings JSONB,
  photo_match TEXT NOT NULL DEFAULT 'not_checked',
  lat DOUBLE PRECISION,
  lng DOUBLE PRECISION,
  address TEXT NOT NULL DEFAULT '',
  landmark TEXT NOT NULL DEFAULT '',
  location_source TEXT NOT NULL DEFAULT 'gps',
  status TEXT NOT NULL DEFAULT 'Submitted',
  team_id INT REFERENCES teams(id) ON DELETE SET NULL,
  work_order TEXT,
  sla_due_at TIMESTAMPTZ,
  resolved_at TIMESTAMPTZ,
  citizen_satisfied BOOLEAN,
  citizen_feedback TEXT,
  needs_review BOOLEAN NOT NULL DEFAULT false,
  stt_provider TEXT NOT NULL DEFAULT '',
  is_sample BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS complaints_device_idx ON complaints(device_id);
CREATE INDEX IF NOT EXISTS complaints_status_idx ON complaints(status);

CREATE TABLE IF NOT EXISTS complaint_events (
  id SERIAL PRIMARY KEY,
  complaint_id INT NOT NULL REFERENCES complaints(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  text TEXT NOT NULL,
  actor TEXT NOT NULL DEFAULT 'system',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS events_complaint_idx ON complaint_events(complaint_id);

CREATE TABLE IF NOT EXISTS conversation_turns (
  id SERIAL PRIMARY KEY,
  draft_id UUID NOT NULL,
  role TEXT NOT NULL,
  text TEXT NOT NULL,
  text_en TEXT,
  language TEXT,
  provider TEXT,
  step TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS turns_draft_idx ON conversation_turns(draft_id);

CREATE TABLE IF NOT EXISTS translations (
  lang TEXT PRIMARY KEY,
  bundle JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
