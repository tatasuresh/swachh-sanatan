# Swachh Sanatan · Speak up to clean up

A voice-first Progressive Web App that lets any citizen in India report a cleanliness problem (garbage, overflowing bins, blocked drains, sewage, stagnant water, dumping) **just by speaking, in their own language**, with a mandatory photo that AI checks against what they said. Citizens get a tracking number and can later ask, by voice, “What happened to my complaint?”. A municipal console lets the ward office review, assign and resolve complaints.

## Run it (one command)

```bash
docker compose up --build
```

Open **http://localhost:3000**. No `.env` file and no API keys are needed: the app starts in a clearly labelled **demo mode**.

* Citizen app: `http://localhost:3000`
* Municipal console: `http://localhost:3000/admin` (demo password `admin123`; set `ADMIN_PASSWORD` for anything real)

To switch on live speech and AI, copy `.env.example` to `.env`, add `WISPR_API_KEY` and/or `OPENAI_API_KEY`, and run the command again.

## What works end to end

| Step | What happens |
| --- | --- |
| 1 · Welcome | Big “Report an issue” mic, language selector (22 scheduled languages + English, or auto-detect), “My complaints”. Greeting in the citizen’s language with optional English subtitles. |
| 2 · Understand | Citizen speaks, e.g. *“Anna Nagar bus stop pakkathula romba garbage irukku. Three days ah clean pannala.”* Speech goes to **Wispr Flow**; the AI identifies the problem, detects the language (Tanglish → Tamil) and reads back a one-line summary: *“Is that correct?”*. Corrections by voice are merged without losing earlier details; one short follow-up question at a time. |
| 3 · Location | GPS with permission, shown on a map. “It’s here”, a spoken landmark (geocoded with OpenStreetMap), or drag the pin. |
| 4 · Photo (mandatory) | Camera or gallery. AI vision lists what is visible, flags blurry or irrelevant photos and asks for a retake. |
| 5 · Validate & enhance | Voice and photo are compared. Extra visible details are **offered, never applied**: *“I can see garbage spilling onto the footpath. Shall I include this?”* → **Use enhanced** / **Keep my original** (by voice or tap), or dictate a new wording. Mismatches are explained and the citizen decides. |
| 6 · Review & submit | Category, approved description, location, photo and findings are read aloud. Registered only after an explicit “yes”. Tracking ID (e.g. **SS1001**) is spoken. |
| 7 · Track | “What’s the status of my complaint?” → *“Complaint SS1001 is assigned to Sanitation Crew A and is in progress.”* Timeline Submitted → Assigned → In Progress → Resolved. After resolution the app asks whether it was really cleaned; “no” is recorded and flagged for review. |
| Console | Overview, hotspot map (complaints within 150 m clustered, AI summary, dispatch a crew, merge into one work order), complaints table (filters, SLA time left, original / AI-enhanced / citizen-approved text, photo check, activity log, assign, status changes, CSV export), field teams (workload, drag-and-drop job board). Government integration is **simulated and labelled as such**. |

Everything is persisted in Postgres: original transcripts, every conversation turn with the speech provider used, AI-enhanced and citizen-approved descriptions, photos, GPS coordinates, timestamps, tracking IDs, status history and citizen feedback.

## Real-world handling

* **Noise / nothing heard** – voice activity detection stops after silence; if nothing useful was heard the assistant asks to repeat just that part, keeping all earlier information.
* **Code-mixing and dialects** – the AI is instructed to treat Tanglish/Hinglish as the Indian language and to interpret transcription errors charitably; uncertain place names trigger a single confirmation question.
* **Interruptions / corrections** – “No, it’s near the temple gate” updates the summary instead of starting over.
* **Unclear photo / mismatch** – retake requested or the difference explained; the citizen’s words are never overwritten.
* **Network or API failure** – drafts live on the server and the browser remembers the draft ID, so the report resumes after a reload; a **Try again** button replays the failed step. If Wispr Flow fails, transcription falls back to OpenAI; if voice output fails, the browser’s own voice is used; replies are always shown as text.
* **Unsupported languages** – Konkani, Maithili, Dogri, Bodo, Manipuri and Santali have no ISO 639-1 code, so speech is auto-detected instead of forced, and voice output may sound approximate. The language picker says so.

## Architecture

```
client/  React + Vite PWA (installable, offline shell, Leaflet/OSM maps)
   mic → 16 kHz mono PCM16 WAV (in browser) ─┐
server/  Node + Express + TypeScript          │
   /api/voice/transcribe  Wispr Flow REST ────┘  → fallback OpenAI gpt-4o-transcribe
   /api/conversation/turn step machine + OpenAI structured output (intent, summary, follow-up)
   /api/conversation/photo OpenAI vision: quality, findings, match, suggested enhancement
   /api/voice/speak       OpenAI gpt-4o-mini-tts → fallback browser speechSynthesis
   /api/complaints/*      tracking + conversational status + feedback
   /api/admin/*           console (signed cookie), hotspots (150 m clustering), teams, CSV
Postgres  complaints, complaint_events, conversation_turns, drafts, teams, translations
```

All API keys stay on the server. UI text is hand-written for English, Hindi, Tamil and Telugu; other languages are translated once by the AI and cached in Postgres (English is used if no key is set).

### Services it depends on, and what happens if they fail or get expensive

| Service | Used for | If unavailable |
| --- | --- | --- |
| Wispr Flow API | Primary speech-to-text | OpenAI transcription, then browser speech recognition (demo mode), then typing |
| OpenAI (gpt-5.4-mini by default) | Understanding, vision, translation, summaries | Keyword understanding in 10+ languages, photo stored without analysis, clearly labelled |
| OpenAI TTS | Spoken replies | Browser voices; text always shown |
| OpenStreetMap (tiles + Nominatim) | Maps, landmark search | GPS coordinates and map pin still work |

Models are configurable through environment variables (`OPENAI_MODEL`, `OPENAI_VISION_MODEL`, `OPENAI_STT_MODEL`, `OPENAI_TTS_MODEL`) so a cheaper model can be swapped in.

## Development

```bash
npm install
docker run -d -p 5433:5432 -e POSTGRES_USER=swachh -e POSTGRES_PASSWORD=swachh -e POSTGRES_DB=swachh postgres:16-alpine
DATABASE_URL=postgres://swachh:swachh@localhost:5433/swachh PORT=3001 npm run dev:server
npm run dev:client      # http://localhost:5173 (proxies /api to :3001)
npm test                # server + client unit tests
```

## Deploy on Railway

1. Create a project from this GitHub repo (Railway builds the `Dockerfile`; `railway.json` sets the health check).
2. Add a **PostgreSQL** service and set the app variable `DATABASE_URL=${{Postgres.DATABASE_URL}}`.
3. Set `WISPR_API_KEY`, `OPENAI_API_KEY`, `ADMIN_PASSWORD` and `SESSION_SECRET` on the app service.
4. Generate a public domain. Migrations and the pilot seed run automatically on start.

## Honest limits of this prototype

* Municipal integration, SMS notifications and crew messaging are simulated and labelled in the UI.
* Sample complaints seeded for the console are flagged `is_sample` and shown as “sample”.
* Wispr Flow does not publish its Indian-language list; accuracy per language should be validated in the pilot.
* Citizens are identified by an anonymous device ID, not by login.
