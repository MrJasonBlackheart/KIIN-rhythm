// Trip Hop genre data and rules (from the Trip Hop Drum Spec). Patterns and fills use the spec's role names and
// 16-step arrays; ROLES maps each role onto this app's tracks. Congas share the Low tom track (different steps).
export const ROLES = {
  kick: { voice: 'kick', pitch: 0 }, snare: { voice: 'snare', pitch: 0 }, rim: { voice: 'rim', pitch: 0 }, clap: { voice: 'clap', pitch: 0 },
  hat_c: { voice: 'closed-hat', pitch: 0 }, hat_o: { voice: 'open-hat', pitch: 0 }, shaker: { voice: 'shaker', pitch: 0 },
  conga_lo: { voice: 'low-tom', pitch: 0 }, conga_hi: { voice: 'low-tom', pitch: 7 },
  tom_hi: { voice: 'low-tom', pitch: 7, lane: 'Tom hi' }, tom_mid: { voice: 'low-tom', pitch: 4, lane: 'Tom mid' },
  tom_lo: { voice: 'low-tom', pitch: 0, lane: 'Tom lo' }, tom_floor: { voice: 'low-tom', pitch: -5, lane: 'Tom floor' },
  crash_rev: { voice: 'rev-swell', pitch: 0, lane: 'Reverse swell' },
};
export const FILL_ROLES = Object.keys(ROLES);
export const LAID_BACK_MS = { kick: 0, snare: 12, rim: 10, hat_c: -3, hat_o: -3, shaker: 3, tom_hi: 4, tom_mid: 4, tom_lo: 4, tom_floor: 4, conga_hi: 0, conga_lo: 0 };
export const TEMPO_RANGE = [62, 104], SWING_RANGE = [0.52, 0.66];

const row = (...values) => values;
export const TH_PATTERNS = [
  { id: 'TH-01', name: 'Slow Burn Backbeat', bpm: 78, swing: 0.6, tracks: {
    kick: row(118, 0, 0, 0, 0, 0, 84, 0, 0, 0, 102, 0, 0, 0, 0, 0), snare: row(0, 0, 0, 0, 112, 0, 0, 26, 0, 30, 0, 0, 110, 0, 0, 36),
    hat_c: row(92, 0, 58, 0, 80, 0, 56, 0, 88, 0, 58, 0, 80, 0, 0, 40), hat_o: row(0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 66, 0) } },
  { id: 'TH-02', name: 'Funky Drummer Crawl', bpm: 88, swing: 0.56, tracks: {
    kick: row(116, 0, 0, 72, 0, 0, 0, 0, 0, 0, 98, 0, 0, 0, 76, 0), snare: row(0, 0, 0, 0, 108, 0, 0, 28, 0, 34, 0, 0, 112, 0, 0, 0),
    hat_c: row(86, 38, 64, 34, 82, 36, 62, 34, 86, 38, 64, 34, 82, 36, 62, 34), shaker: row(40, 24, 34, 24, 40, 24, 34, 24, 40, 24, 34, 24, 40, 24, 34, 24) } },
  { id: 'TH-03', name: 'Half-Time Drag', bpm: 70, swing: 0.58, tracks: {
    kick: row(120, 0, 0, 68, 0, 0, 0, 0, 0, 0, 96, 0, 0, 0, 0, 0), snare: row(0, 0, 0, 0, 0, 0, 0, 24, 114, 0, 0, 0, 0, 0, 0, 32),
    hat_c: row(84, 0, 54, 0, 76, 0, 54, 0, 82, 0, 54, 34, 76, 0, 54, 0) } },
  { id: 'TH-04', name: 'Rimshot Noir', bpm: 76, swing: 0.54, timing: { rim: 14 }, tracks: {
    kick: row(112, 0, 0, 0, 0, 0, 70, 0, 0, 88, 0, 0, 0, 0, 0, 0), rim: row(0, 0, 0, 0, 96, 0, 0, 0, 0, 0, 0, 0, 92, 0, 0, 40),
    snare: row(0, 0, 0, 0, 0, 0, 0, 28, 0, 0, 0, 0, 0, 0, 0, 0), hat_c: row(70, 0, 0, 0, 62, 0, 0, 0, 68, 0, 0, 0, 60, 0, 0, 0),
    shaker: row(34, 22, 28, 22, 34, 22, 28, 22, 34, 22, 28, 22, 34, 22, 28, 22) } },
  { id: 'TH-05', name: 'Dub-Break Roll', bpm: 92, swing: 0.57, tracks: {
    kick: row(118, 0, 0, 86, 0, 0, 0, 0, 0, 0, 104, 0, 0, 92, 0, 0), snare: row(0, 0, 0, 0, 110, 0, 0, 0, 0, 0, 0, 38, 108, 0, 32, 0),
    hat_c: row(88, 0, 60, 0, 84, 0, 60, 0, 88, 0, 60, 0, 84, 0, 60, 0), hat_o: row(0, 0, 0, 0, 0, 0, 0, 62, 0, 0, 0, 0, 0, 0, 0, 58) } },
  { id: 'TH-06', name: 'Ghost-Note Shuffle', bpm: 96, swing: 0.64, tracks: {
    kick: row(118, 0, 70, 0, 0, 0, 0, 86, 0, 0, 100, 0, 0, 0, 0, 0), snare: row(0, 0, 0, 0, 110, 0, 0, 0, 0, 36, 0, 28, 112, 0, 0, 40),
    hat_c: row(90, 40, 0, 36, 84, 0, 60, 38, 90, 40, 0, 36, 84, 0, 60, 0), hat_o: row(0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 60),
    conga_lo: row(0, 0, 0, 0, 0, 0, 58, 0, 0, 0, 0, 0, 0, 0, 54, 0), conga_hi: row(0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 48, 0, 0) } },
];

// Fill steps are 1-indexed, inclusive. dropAll marks the one fill allowed to clear the rim backbeat.
export const TH_FILLS = [
  { id: 'FL-01', name: 'Snare Drag', scope: [13, 16], clear: ['snare', 'hat_c', 'hat_o'], add: { snare: { 13: 106, 14: 30, 15: 62, 16: 92 }, hat_c: { 13: 80 } } },
  { id: 'FL-02', name: 'Tom Cascade', scope: [9, 16], clear: ['kick', 'snare', 'hat_c', 'hat_o', 'shaker'], add: { snare: { 13: 100 }, tom_hi: { 9: 84 }, tom_mid: { 11: 90 }, tom_lo: { 15: 100 }, tom_floor: { 16: 108 }, kick: { 9: 70 } } },
  { id: 'FL-03', name: 'Kick Stutter', scope: [13, 16], clear: ['kick', 'hat_c', 'hat_o'], add: { kick: { 13: 98, 14: 70, 15: 92, 16: 66 }, hat_c: { 13: 78 } } },
  { id: 'FL-04', name: 'Silence and Throw', scope: [9, 16], dropAll: true, clear: ['kick', 'snare', 'hat_c', 'hat_o', 'shaker', 'rim', 'conga_hi', 'conga_lo'], add: { snare: { 13: 112 }, crash_rev: { 9: 90 } },
    sends: [{ target: 'delay', step: 13, value: 80, hold: 1, back: 0 }, { target: 'reverb', step: 13, value: 60, hold: 1, back: 0 }] },
  { id: 'FL-05', name: 'Ghost Flurry', scope: [13, 16], clear: ['snare', 'hat_c', 'hat_o'], add: { snare: { 13: 108, 14: 28, 15: 40, 16: 34 }, kick: { 15: 70 } } },
  { id: 'FL-06', name: 'Open-Hat Breath', scope: [13, 16], clear: ['hat_c', 'hat_o', 'kick'], add: { hat_c: { 13: 78 }, hat_o: { 15: 78 }, kick: { 16: 80 } } },
];

// Library fills: a step window (1-16), roles cleared inside it and hits added. Built-ins are never stored in projects.
export function builtinFills() {
  return TH_FILLS.map(fill => {
    const hits = Object.entries(fill.add).flatMap(([role, byStep]) => Object.entries(byStep).map(([step, vel]) => ({ role, step: Number(step), vel })));
    for (const send of fill.sends || []) for (const hit of hits) if (hit.role === 'snare' && hit.step === send.step) hit[send.target] = send.value;
    return { id: fill.id, name: fill.name, from: fill.scope[0], to: fill.scope[1], clear: [...fill.clear], hits, builtin: true };
  });
}
export const FILL_LIMITS = { name: 24, hits: 64, user: 24 };

const HAT_TEMPLATES = {
  quarter: { 0: 70, 4: 62, 8: 68, 12: 60 },
  eighth: { 0: 90, 2: 58, 4: 82, 6: 58, 8: 88, 10: 58, 12: 82, 14: 58 },
};
const sixteenth = () => Object.fromEntries(Array.from({ length: 16 }, (_, i) => [i, i % 4 === 0 ? [86, 82, 86, 82][i / 4] : i % 4 === 2 ? [64, 62, 64, 62][(i - 2) / 4] : (i % 4 === 1 ? 38 : 34)]));

export const clonePattern = pattern => ({ ...pattern, tracks: Object.fromEntries(Object.entries(pattern.tracks).map(([role, steps]) => [role, [...steps]])) });
const steps = (pattern, role) => pattern.tracks[role] || (pattern.tracks[role] = Array(16).fill(0));
const hits = (pattern, role) => (pattern.tracks[role] || []).flatMap((velocity, index) => velocity ? [index] : []);
const rimBackbeat = pattern => Math.max(...[4, 12].map(i => pattern.tracks.rim?.[i] || 0)) >= 80 && Math.max(...[4, 12].map(i => pattern.tracks.snare?.[i] || 0)) < 80;
const backbeatVelocity = (pattern, index) => Math.max(pattern.tracks.snare?.[index] || 0, pattern.tracks.rim?.[index] || 0);
export const isHalfTime = pattern => backbeatVelocity(pattern, 8) >= 90 && backbeatVelocity(pattern, 4) < 46 && backbeatVelocity(pattern, 12) < 46;
const backbeatSteps = pattern => isHalfTime(pattern) ? [8] : [4, 12];

export function validate(pattern) {
  const errors = [], warnings = [], error = (code, detail) => errors.push({ code, detail });
  for (const [role, values] of Object.entries(pattern.tracks)) {
    if (!Array.isArray(values) || values.length !== 16 || !values.every(Number.isInteger)) error('E_LEN', `${role} needs 16 integers.`);
    else if (values.some(v => v < 0 || v > 127)) error('E_VEL', `${role} velocity must be 0-127.`);
  }
  if (errors.length) return { errors, warnings };
  if (pattern.bpm !== undefined && (pattern.bpm < TEMPO_RANGE[0] || pattern.bpm > TEMPO_RANGE[1])) error('E_TEMPO', `Tempo ${pattern.bpm} is outside 62-104.`);
  if (pattern.swing !== undefined && (pattern.swing < SWING_RANGE[0] || pattern.swing > SWING_RANGE[1])) error('E_SWING', `Swing ${pattern.swing} is outside 0.52-0.66.`);
  const half = isHalfTime(pattern);
  if (half ? [4, 12].some(i => backbeatVelocity(pattern, i) >= 46) : backbeatVelocity(pattern, 4) < 90 || backbeatVelocity(pattern, 12) < 90) error('E_BACKBEAT', 'Snare or rim must hit steps 5 and 13 at 90+, or step 9 in half-time.');
  const kick = pattern.tracks.kick || [], kicks = hits(pattern, 'kick');
  if (!(kick[0] >= 100) || kick.some(v => v > kick[0])) error('E_KICK1', 'Step 1 needs the loudest kick, at 100+.');
  if (kick[4] || kick[12] || (kick[8] && (kick[8] > 95 || half))) error('E_KICK_STEP', 'No kick on 5 or 13; step 9 only at 95 or less and never in half-time.');
  if (kicks.length < 1 || kicks.length > 5 || kicks.some((index, i) => i && index - kicks[i - 1] === 1)) error('E_KICK_COUNT', 'Use 1-5 kicks with no neighbours.');
  const ghosts = hits(pattern, 'snare').filter(index => !backbeatSteps(pattern).includes(index) && pattern.tracks.snare[index] < 90);
  if (ghosts.length > 6 || ghosts.some((index, i) => (i && index - ghosts[i - 1] === 1) || pattern.tracks.snare[index] < 15)) error('E_GHOST', 'Ghost snares: 15-50, at most 6, none adjacent.');
  if (hits(pattern, 'hat_c').some(index => pattern.tracks.hat_o?.[index])) error('E_HAT_OVERLAP', 'Closed and open hat share a step.');
  if (hits(pattern, 'hat_o').length > 2) error('E_OPEN_COUNT', 'At most 2 open hats per bar.');
  const active = Object.keys(pattern.tracks).filter(role => hits(pattern, role).length).length;
  if (active > 8) error('E_TRACKS', 'At most 8 active tracks.'); else if (active > 7) warnings.push({ code: 'W_TRACKS', detail: 'More than 7 active tracks.' });
  if (kicks.length > 4) warnings.push({ code: 'W_KICKS', detail: 'More than 4 kicks.' });
  return { errors, warnings };
}

const nearest = (index, blocked) => [1, -1, 2, -2, 3, -3, 4, -4].map(delta => index + delta).find(i => i > 0 && i < 16 && !blocked(i));
// Moves each rule violation to the nearest valid value and never drops protected hits (kick step 1, backbeat).
export function clampToValid(source) {
  const pattern = clonePattern(source), fixes = [], half = () => isHalfTime(pattern);
  const notice = text => fixes.push(text);
  for (const role of Object.keys(pattern.tracks)) pattern.tracks[role] = pattern.tracks[role].map(v => Math.max(0, Math.min(127, Math.round(v) || 0)));
  const backbeat = steps(pattern, rimBackbeat(pattern) ? 'rim' : 'snare');
  for (const index of backbeatSteps(pattern)) if (backbeatVelocity(pattern, index) < 90) { backbeat[index] = 100; notice('Backbeat restored.'); }
  if (half()) for (const index of [4, 12]) { pattern.tracks.snare && (pattern.tracks.snare[index] = Math.min(pattern.tracks.snare[index], 40)); pattern.tracks.rim && (pattern.tracks.rim[index] = Math.min(pattern.tracks.rim[index], 40)); }
  const kick = steps(pattern, 'kick');
  if (!kick[0]) { kick[0] = 110; }
  for (const index of [4, 12]) if (kick[index]) {
    const velocity = kick[index]; kick[index] = 0;
    const target = nearest(index, i => kick[i] || kick[i - 1] || kick[i + 1] || [4, 12].includes(i) || (i === 8 && half()));
    if (target) kick[target] = Math.min(velocity, 105);
    notice(`Moved the kick off step ${index + 1}.`);
  }
  if (kick[8] && half()) { kick[8] = 0; notice('Removed the step 9 kick in half-time.'); }
  if (kick[8] > 95) { kick[8] = 95; notice('Capped the step 9 kick at 95.'); }
  for (let i = 1; i < 16; i++) if (kick[i] && kick[i - 1]) {
    const drop = i - 1 === 0 ? i : (kick[i] < kick[i - 1] ? i : i - 1);
    kick[drop] = 0; notice('Removed a neighbouring kick.');
  }
  while (hits(pattern, 'kick').length > 5) { const lowest = hits(pattern, 'kick').filter(i => i).sort((a, b) => kick[a] - kick[b])[0]; kick[lowest] = 0; notice('Removed an extra kick.'); }
  const loudest = Math.max(...kick.slice(1));
  if (kick[0] < 100 || kick[0] <= loudest) { kick[0] = Math.min(127, Math.max(100, loudest + 1)); notice('Raised the step 1 kick.'); }
  for (let i = 1; i < 16; i++) kick[i] = kick[i] ? Math.max(50, Math.min(110, kick[i])) : 0;
  for (let i = 0; i < 16; i++) if (pattern.tracks.hat_c?.[i] && pattern.tracks.hat_o?.[i]) { pattern.tracks.hat_c[i] = 0; notice('Closed hat dropped under an open hat.'); }
  const open = pattern.tracks.hat_o;
  while (open && hits(pattern, 'hat_o').length > 2) { const lowest = hits(pattern, 'hat_o').sort((a, b) => open[a] - open[b])[0]; open[lowest] = 0; notice('Removed an extra open hat.'); }
  const snare = pattern.tracks.snare;
  if (snare) {
    const ghosts = () => hits(pattern, 'snare').filter(i => !backbeatSteps(pattern).includes(i) && snare[i] < 90);
    for (const i of ghosts()) { if (snare[i] < 15) snare[i] = 15; if (snare[i] > 50 && snare[i] < 90) snare[i] = 50; }
    for (const i of ghosts()) if (snare[i - 1] && ghosts().includes(i - 1)) { snare[i] = 0; notice('Removed an adjacent ghost.'); }
    while (ghosts().length > 6) { snare[ghosts().sort((a, b) => snare[a] - snare[b])[0]] = 0; notice('Removed an extra ghost.'); }
  }
  return { pattern, fixes: [...new Set(fixes)] };
}

// One entry point for every change: validate, repair, and report what was repaired.
export function applyOp(pattern, op) {
  const next = clonePattern(pattern);
  const tracks = next.tracks, kick = steps(next, 'kick');
  const blockedKick = i => i < 1 || i > 15 || [4, 12].includes(i) || kick[i - 1] || kick[i + 1] || kick[i];
  if (op.op === 'move_kick') { const v = kick[op.from]; if (!v || op.from === 0) return { ok: false, reasons: ['No movable kick there.'] }; kick[op.from] = 0; kick[op.to] = Math.min(v, op.to === 8 ? 95 : 105); }
  else if (op.op === 'add_kick') { if (blockedKick(op.step)) return { ok: false, reasons: ['That kick step is not allowed.'] }; kick[op.step] = op.vel; }
  else if (op.op === 'remove_hit') { if (op.track === 'kick' && op.step === 0) return { ok: false, reasons: ['Step 1 kick is protected.'] }; steps(next, op.track)[op.step] = 0; }
  else if (op.op === 'add_ghost') {
    const snare = steps(next, 'snare');
    if (backbeatSteps(next).includes(op.step) || snare[op.step] || snare[op.step - 1] || snare[op.step + 1]) return { ok: false, reasons: ['Ghost needs a free, non-adjacent step.'] };
    snare[op.step] = op.step % 2 === 0 ? Math.min(op.vel, 30) : op.vel;
  } else if (op.op === 'set_hat_density') {
    const hat = steps(next, 'hat_c'), template = op.density === 'sixteenth' ? sixteenth() : HAT_TEMPLATES[op.density];
    for (let i = 0; i < 16; i++) hat[i] = template[i] && !tracks.hat_o?.[i] ? (next.swing > 0.62 && i % 2 ? Math.min(template[i], 45) : template[i]) : 0;
  } else if (op.op === 'add_open_hat') {
    if (tracks.hat_c?.[op.step]) return { ok: false, reasons: ['Closed hat is on that step.'] };
    steps(next, 'hat_o')[op.step] = op.vel;
  } else if (op.op === 'scale_velocity') { const t = steps(next, op.track); for (let i = 0; i < 16; i++) if (t[i]) t[i] = Math.max(1, t[i] + op.delta); }
  else return { ok: false, reasons: [`Unknown op ${op.op}`] };
  const checked = validate(next);
  if (!checked.errors.length) return { ok: true, pattern: next, warnings: checked.warnings };
  const fixed = clampToValid(next), again = validate(fixed.pattern);
  return again.errors.length ? { ok: false, reasons: again.errors } : { ok: true, pattern: fixed.pattern, notice: fixed.fixes, warnings: again.warnings };
}

// Pattern in role arrays -> this app's voice ids. Roles that share a voice keep the louder hit per step.
export function toVoiceBar(pattern) {
  const bar = {};
  for (const [role, values] of Object.entries(pattern.tracks)) {
    const target = bar[ROLES[role].voice] ||= Array(16).fill(0);
    values.forEach((velocity, i) => { if (velocity > target[i]) target[i] = velocity; });
  }
  return bar;
}

const pick = (random, list) => list[Math.floor(random() * list.length)];
// Seeds from one of the six patterns, then applies 1-2 genre-safe edits so the result differs but stays in genre.
export function generateTripHopBar(random, phrase) {
  phrase.thSeed ??= Math.floor(random() * TH_PATTERNS.length);
  let pattern = clonePattern(TH_PATTERNS[phrase.thSeed]);
  const notices = [], half = isHalfTime(pattern);
  const candidates = () => {
    const kicks = hits(pattern, 'kick').filter(i => i);
    return [
      () => kicks.length ? { op: 'move_kick', from: pick(random, kicks), to: pick(random, [2, 3, 6, 7, 9, 10, 11, 13, 14, 15].filter(i => !(half && i === 8))) } : null,
      () => ({ op: 'add_kick', step: pick(random, [3, 7, 10, 14]), vel: 70 + Math.floor(random() * 30) }),
      () => ({ op: 'add_ghost', step: pick(random, [1, 7, 9, 11, 13, 15, 6, 10, 14].filter(i => i !== 12 && i !== 4 && !(half && i === 8))), vel: 22 + Math.floor(random() * 22) }),
      () => ({ op: 'set_hat_density', density: pick(random, ['quarter', 'eighth', 'sixteenth']) }),
      () => ({ op: 'add_open_hat', step: pick(random, [6, 8, 14, 15]), vel: 58 + Math.floor(random() * 20) }),
      () => ({ op: 'scale_velocity', track: 'hat_c', delta: pick(random, [-6, -4, 4, 6]) }),
    ];
  };
  const wanted = 1 + (random() < 0.5 ? 1 : 0);
  for (let applied = 0, tries = 0; applied < wanted && tries < 12; tries++) {
    const op = pick(random, candidates())();
    if (!op) continue;
    const result = applyOp(pattern, op);
    if (!result.ok) continue;
    pattern = result.pattern; applied++;
    if (result.notice) notices.push(...result.notice);
  }
  return { pattern, notices };
}
