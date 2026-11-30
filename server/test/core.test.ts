import { describe, expect, it } from 'vitest';
import { cluster, haversine, level } from '../src/services/hotspots.js';
import { detectCategory, extractTrackingId, guessLanguage, isNo, isStatusQuery, isYes } from '../src/services/heuristics.js';
import { heuristicUnderstand } from '../src/services/understand.js';
import { LANGUAGES, capability } from '../src/languages.js';
import { fill } from '../src/i18n/index.js';
import { en } from '../src/i18n/en.js';
import { hi } from '../src/i18n/hi.js';
import { ta } from '../src/i18n/ta.js';
import { te } from '../src/i18n/te.js';

describe('hotspot clustering', () => {
  it('groups complaints within 150 m and separates distant ones', () => {
    const pts = [
      { id: 1, tracking_id: 'SS1', lat: 13.0869, lng: 80.2101 },
      { id: 2, tracking_id: 'SS2', lat: 13.0875, lng: 80.2105 }, // ~80 m away
      { id: 3, tracking_id: 'SS3', lat: 13.0881, lng: 80.2109 }, // chained
      { id: 4, tracking_id: 'SS4', lat: 13.0951, lng: 80.2301 }, // far
    ];
    const g = cluster(pts);
    expect(g).toHaveLength(2);
    expect(g[0].n).toBe(3);
    expect(haversine(pts[0], pts[1])).toBeLessThan(150);
  });
  it('levels hotspots by report count', () => {
    expect(level(12)).toBe('Critical');
    expect(level(6)).toBe('High');
    expect(level(2)).toBe('Watch');
  });
});

describe('keyword understanding (demo mode)', () => {
  it('detects categories across languages and code-mixing', () => {
    expect(detectCategory('Anna Nagar bus stop pakkathula romba garbage irukku')).toBe('garbage');
    expect(detectCategory('मार्केट के पास नाली बंद है')).toBe('blocked_drain');
    expect(detectCategory('dustbin overflow ho raha hai')).toBe('overflowing_bin');
    expect(detectCategory('வீட்டு முன்னால் தண்ணீர் தேங்கி நிக்குது')).toBe('stagnant_water');
    expect(detectCategory('hello there')).toBeNull();
  });
  it('understands yes / no / status in several languages', () => {
    for (const y of ['yes', 'aama sari', 'हाँ', 'ஆமா', 'అవును']) expect(isYes(y)).toBe(true);
    for (const n of ['no', 'nahi', 'இல்லை', 'లేదు']) expect(isNo(n)).toBe(true);
    expect(isStatusQuery('What happened to my complaint?')).toBe(true);
    expect(isStatusQuery('என் புகார் என்ன ஆச்சு?')).toBe(true);
    expect(extractTrackingId('status of ss 1001 please')).toBe('SS1001');
  });
  it('guesses the language from script and romanised words', () => {
    expect(guessLanguage('குப்பை இருக்கு')).toBe('ta');
    expect(guessLanguage('कचरा पड़ा है')).toBe('hi');
    expect(guessLanguage('Bus stop pakkathula kuppai irukku')).toBe('ta');
    expect(guessLanguage('Garbage near the school')).toBe('en');
  });
  it('keeps the conversation language for short English replies', () => {
    const u = heuristicUnderstand({ step: 'confirm_issue', text: 'ok', language: 'ta', languageLocked: false, history: [] });
    expect(u.intent).toBe('confirm');
    expect(u.language).toBe('ta');
  });
  it('treats a spoken landmark as a location in the location step', () => {
    const u = heuristicUnderstand({ step: 'location', text: 'near Tower Park gate', language: 'en', languageLocked: false, history: [] });
    expect(u.intent).toBe('landmark');
    expect(u.landmark).toBe('near Tower Park gate');
  });
});

describe('languages and translations', () => {
  it('covers all 22 scheduled languages plus English', () => {
    expect(LANGUAGES).toHaveLength(23);
    expect(new Set(LANGUAGES.map((l) => l.code)).size).toBe(23);
  });
  it('explains limitations for languages without an ISO 639-1 code', () => {
    const santali = LANGUAGES.find((l) => l.code === 'sat')!;
    expect(capability(santali, { wispr: true, openai: true }).notes.length).toBeGreaterThan(0);
  });
  it('hand-written bundles keep every placeholder', () => {
    for (const b of [hi, ta, te]) {
      for (const [k, v] of Object.entries(b)) {
        const want = (en as Record<string, string>)[k].match(/\{\w+\}/g) ?? [];
        for (const p of want) expect(v, `${k} ${p}`).toContain(p);
      }
    }
  });
  it('fills placeholders', () => {
    expect(fill(en['a.submitted'], { id: 'SS1001' })).toBe('Your complaint has been registered. Your complaint number is SS1001.');
  });
});
