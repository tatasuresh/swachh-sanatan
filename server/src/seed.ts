import { q } from './db.js';
import { config } from './config.js';
import { SLA_HOURS } from './services/complaints.js';

/** Pilot seed: field teams and clearly-flagged sample complaints around Anna Nagar, Chennai. */
const TEAMS = [
  { name: 'Sanitation Crew A', zone: 'Ward 98 North', size: 6, state: 'On a job', lead: 'R. Murugan', where: 'At Anna Nagar Bus Stop', cats: ['garbage', 'dumping', 'dead_animal'] },
  { name: 'Sanitation Crew B', zone: 'Ward 98 South', size: 5, state: 'En route', lead: 'S. Lakshmi', where: 'Heading to Railway underpass', cats: ['garbage', 'dumping', 'dirty_toilet'] },
  { name: 'Drainage Team', zone: 'All wards', size: 4, state: 'Available', lead: 'K. Senthil', where: 'At ward depot', cats: ['blocked_drain', 'sewage', 'stagnant_water'] },
  { name: 'Bin Collection Truck 2', zone: 'Market area', size: 3, state: 'Off shift', lead: 'P. Ravi', where: 'Parked at ward depot', cats: ['overflowing_bin'] },
];

type S = {
  id: string;
  cat: string;
  lat: number;
  lng: number;
  addr: string;
  lang: string;
  heard: string;
  status: string;
  team?: string;
  hoursAgo: number;
  match?: string;
  transcript: string;
  approved: string;
  approvedEn: string;
  satisfied?: boolean | null;
};

const ANNA = { lat: 13.0869, lng: 80.2101 };
const MARKET = { lat: 13.0851, lng: 80.2172 };
const SHANTI = { lat: 13.0838, lng: 80.2049 };
const RAIL = { lat: 13.0912, lng: 80.2125 };
const FIFTH = { lat: 13.0815, lng: 80.2148 };
const PARK = { lat: 13.0886, lng: 80.2168 };
const jitter = (p: { lat: number; lng: number }, i: number) => ({ lat: p.lat + ((i * 37) % 9 - 4) * 0.00011, lng: p.lng + ((i * 53) % 9 - 4) * 0.00011 });

function samples(): S[] {
  const out: S[] = [];
  const annaTexts = [
    ['Bus stop pakkathula kuppai romba irukku, clean pannala.', 'பஸ் ஸ்டாப் அருகே குப்பை குவிந்துள்ளது.', 'Garbage piled next to the Anna Nagar bus stop.'],
    ['There is garbage all over the footpath near the bus stop.', 'There is garbage all over the footpath near the bus stop.', 'There is garbage all over the footpath near the bus stop.'],
    ['குப்பை மூன்று நாளா எடுக்கல, நாற்றம் அடிக்குது.', 'குப்பை மூன்று நாட்களாக அகற்றப்படவில்லை, துர்நாற்றம் வீசுகிறது.', 'Garbage not cleared for three days, it smells.'],
  ];
  for (let i = 0; i < 12; i++) {
    const [tr, ap, en] = annaTexts[i % 3];
    out.push({
      id: `SS${String(960 + i).padStart(4, '0')}`,
      cat: 'garbage',
      ...jitter(ANNA, i),
      addr: 'Anna Nagar Bus Stop, 2nd Avenue, Chennai',
      lang: i % 3 === 1 ? 'en' : 'ta',
      heard: i % 3 === 0 ? 'Tamil + English' : i % 3 === 1 ? 'English' : 'Tamil',
      status: i < 3 ? 'Assigned' : 'Submitted',
      team: i < 3 ? 'Sanitation Crew A' : undefined,
      hoursAgo: 2 + i * 6,
      transcript: tr,
      approved: ap,
      approvedEn: en,
    });
  }
  const more: S[] = [
    { id: 'SS0998', cat: 'overflowing_bin', ...MARKET, addr: 'Market Road, near vegetable market', lang: 'hi', heard: 'Hindi', status: 'Submitted', hoursAgo: 5, match: 'mismatch', transcript: 'मार्केट रोड पर कूड़ेदान भर गया है, कचरा बाहर गिर रहा है।', approved: 'मार्केट रोड पर कूड़ेदान भरा हुआ है और कचरा बाहर गिर रहा है।', approvedEn: 'The bin on Market Road is overflowing and waste is falling out.' },
    { id: 'SS0994', cat: 'overflowing_bin', ...jitter(MARKET, 2), addr: 'Market Road, near vegetable market', lang: 'te', heard: 'Telugu', status: 'Assigned', team: 'Bin Collection Truck 2', hoursAgo: 20, transcript: 'మార్కెట్ దగ్గర చెత్త డబ్బా నిండిపోయింది.', approved: 'మార్కెట్ దగ్గర చెత్త డబ్బా నిండిపోయింది.', approvedEn: 'The bin near the market is full.' },
    { id: 'SS0942', cat: 'overflowing_bin', ...jitter(MARKET, 5), addr: 'Market Road', lang: 'te', heard: 'Telugu', status: 'Resolved', team: 'Bin Collection Truck 2', hoursAgo: 70, transcript: 'మార్కెట్ రోడ్‌లో చెత్త డబ్బా నిండి పొర్లుతోంది.', approved: 'మార్కెట్ రోడ్‌లో చెత్త డబ్బా నిండి పొర్లుతోంది.', approvedEn: 'Overflowing bin at Market Road.', satisfied: null },
    { id: 'SS0993', cat: 'overflowing_bin', ...jitter(MARKET, 7), addr: 'Market Road', lang: 'hi', heard: 'Hindi + English', status: 'Submitted', hoursAgo: 30, transcript: 'Market ke paas dustbin overflow ho raha hai.', approved: 'Market ke paas dustbin overflow ho raha hai.', approvedEn: 'Dustbin overflowing near the market.' },
    { id: 'SS0992', cat: 'overflowing_bin', ...jitter(MARKET, 8), addr: 'Market Road', lang: 'ta', heard: 'Tamil', status: 'In Progress', team: 'Bin Collection Truck 2', hoursAgo: 26, transcript: 'மார்க்கெட் ரோடு குப்பைத் தொட்டி நிரம்பி வழிகிறது.', approved: 'மார்க்கெட் ரோடு குப்பைத் தொட்டி நிரம்பி வழிகிறது.', approvedEn: 'The Market Road bin is overflowing.' },
    { id: 'SS0990', cat: 'overflowing_bin', ...jitter(MARKET, 1), addr: 'Market Road', lang: 'en', heard: 'English', status: 'Submitted', hoursAgo: 40, transcript: 'Bins overflowing again after the market closed.', approved: 'Bins overflowing again after the market closed.', approvedEn: 'Bins overflowing again after the market closed.' },
    { id: 'SS1000', cat: 'stagnant_water', ...SHANTI, addr: 'Shanti Colony, 4th Cross', lang: 'ta', heard: 'Tamil', status: 'Submitted', hoursAgo: 3, transcript: 'நாலாவது கிராஸ்ல தண்ணி தேங்கி நிக்குது, கொசு அதிகம்.', approved: 'நான்காவது கிராஸில் தண்ணீர் தேங்கி நிற்கிறது, கொசு அதிகமாக உள்ளது.', approvedEn: 'Water is stagnant on 4th Cross, lots of mosquitoes.' },
    { id: 'SS0989', cat: 'stagnant_water', ...jitter(SHANTI, 3), addr: 'Shanti Colony, 4th Cross', lang: 'ta', heard: 'Tamil', status: 'Submitted', hoursAgo: 50, transcript: 'மழை தண்ணி இன்னும் வடியல.', approved: 'மழைநீர் இன்னும் வடியவில்லை.', approvedEn: 'Rain water has still not drained.' },
    { id: 'SS0979', cat: 'dumping', ...RAIL, addr: 'Railway underpass entrance', lang: 'en', heard: 'English', status: 'In Progress', team: 'Sanitation Crew B', hoursAgo: 110, transcript: 'Someone dumped construction debris at the underpass entrance.', approved: 'Construction debris and household waste dumped at the underpass entrance.', approvedEn: 'Construction debris and household waste dumped at the underpass entrance.' },
    { id: 'SS0983', cat: 'dumping', ...jitter(RAIL, 4), addr: 'Near bus depot', lang: 'ta', heard: 'Tanglish', status: 'Assigned', team: 'Sanitation Crew B', hoursAgo: 48, transcript: 'Depot pakkathula yaaro kuppai kottitu poyirukaanga.', approved: 'டிப்போ அருகே யாரோ குப்பை கொட்டியுள்ளனர்.', approvedEn: 'Someone has dumped waste near the depot.' },
    { id: 'SS0987', cat: 'blocked_drain', ...FIFTH, addr: '5th Street drain outlet', lang: 'en', heard: 'English', status: 'Assigned', team: 'Drainage Team', hoursAgo: 52, transcript: 'The drain on 5th Street is blocked and water is coming onto the road.', approved: 'Blocked drain on 5th Street, water backing up onto the road.', approvedEn: 'Blocked drain on 5th Street, water backing up onto the road.' },
    { id: 'SS0921', cat: 'sewage', ...PARK, addr: 'Tower Park gate', lang: 'ta', heard: 'Tamil', status: 'Resolved', team: 'Drainage Team', hoursAgo: 96, transcript: 'பார்க் கேட் பக்கத்துல சாக்கடை தண்ணி கசியுது.', approved: 'பூங்கா வாசல் அருகே கழிவுநீர் கசிகிறது.', approvedEn: 'Sewage leaking near the park gate.', satisfied: true },
  ];
  return [...out, ...more];
}

export async function seed() {
  const has = await q('SELECT count(*)::int AS n FROM teams');
  if (has.rows[0].n > 0) return;
  const teamIds: Record<string, number> = {};
  for (const t of TEAMS) {
    const r = await q<{ id: number }>('INSERT INTO teams(name, zone, size, state, lead_name, location_note, categories) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id', [
      t.name,
      t.zone,
      t.size,
      t.state,
      t.lead,
      t.where,
      t.cats,
    ]);
    teamIds[t.name] = r.rows[0].id;
  }
  console.log('[seed] teams created');
  if (!config.seedSample) return;
  for (const s of samples()) {
    const created = new Date(Date.now() - s.hoursAgo * 3600_000);
    const sla = new Date(created.getTime() + (SLA_HOURS[s.cat] ?? 72) * 3600_000);
    const resolved = s.status === 'Resolved' ? new Date(created.getTime() + 20 * 3600_000) : null;
    const r = await q<{ id: number }>(
      `INSERT INTO complaints (tracking_id, device_id, language, languages_heard, category, original_transcript, approved_description,
        approved_description_en, description_choice, photo_match, lat, lng, address, location_source, status, team_id, sla_due_at, resolved_at,
        citizen_satisfied, needs_review, stt_provider, is_sample, created_at, updated_at)
       VALUES ($1,'sample-device',$2,$3,$4,$5,$6,$7,'original',$8,$9,$10,$11,'gps',$12,$13,$14,$15,$16,$17,'Wispr Flow',true,$18,$18) RETURNING id`,
      [
        s.id,
        s.lang,
        s.heard,
        s.cat,
        s.transcript,
        s.approved,
        s.approvedEn,
        s.match ?? 'match',
        s.lat,
        s.lng,
        s.addr,
        s.status,
        s.team ? teamIds[s.team] : null,
        sla,
        resolved,
        s.satisfied ?? null,
        s.match === 'mismatch',
        created,
      ],
    );
    const cid = r.rows[0].id;
    const ev = async (kind: string, text: string, hoursAfter: number, actor = 'system') =>
      q('INSERT INTO complaint_events(complaint_id, kind, text, actor, created_at) VALUES ($1,$2,$3,$4,$5)', [cid, kind, text, actor, new Date(created.getTime() + hoursAfter * 3600_000)]);
    await ev('submitted', 'Submitted by voice with photo and GPS (sample data)', 0, 'citizen');
    await ev('integration', 'Forwarded to ward sanitation office (simulated government integration)', 0.01);
    if (s.team) await ev('assign', `Assigned to ${s.team}`, 1, 'ward office');
    if (s.status === 'In Progress' || s.status === 'Resolved') await ev('status', `${s.team} started work`, 3, 'ward office');
    if (s.status === 'Resolved') await ev('status', 'Marked resolved, waiting for the citizen to confirm', 20, 'ward office');
    if (s.satisfied === true) await ev('feedback', 'Citizen confirmed the area is clean', 22, 'citizen');
    if (s.match === 'mismatch') await ev('ai', 'AI photo check: photo shows a clean bin, flagged for review', 0.02);
  }
  console.log('[seed] sample complaints created');
}
