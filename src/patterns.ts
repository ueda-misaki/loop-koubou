export const STEPS = 16;
export const SLOT_COUNT = 8;

export const tracks = [
  { ja: 'キック', en: 'Kick', color: '#d98a9e' },
  { ja: 'スネア', en: 'Snare / Clap', color: '#d98a9e' },
  { ja: 'クローズハット', en: 'Closed Hat', color: '#9caf88' },
  { ja: 'オープンハット', en: 'Open Hat', color: '#9caf88' },
  { ja: 'ベース', en: 'Bass', color: '#9caf88', root: 36 },
  { ja: 'リード', en: 'Lead', color: '#d98a9e', root: 60 },
  { ja: 'プラック', en: 'Pluck', color: '#a79bc4', root: 72 },
  { ja: 'パッド', en: 'Pad', color: '#9caf88', root: 48 },
  { ja: '真空ドラム', en: 'Vacuum Drum', color: '#d98a9e' },
  { ja: '液体金属マリンバ', en: 'Liquid-Metal Marimba', color: '#9caf88', root: 72 },
] as const;

export const scales = {
  major: [0, 2, 4, 7, 9],
  minor: [0, 3, 5, 7, 10],
  chromatic: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
} as const;

export type Scale = keyof typeof scales;
export type Pitch = 0 | 1 | 2;
export type Cell = Pitch | null;
export interface Pattern {
  bpm: number;
  swing: number;
  scale: Scale;
  steps: Cell[][];
  harmony?: true;
}
export interface Slot {
  name: string;
  pattern: Pattern;
}

export function blankSteps(): Cell[][] {
  return tracks.map(() => Array<Cell>(STEPS).fill(null));
}

function degrees(track: number, scale: Scale): readonly number[] {
  if (scale === 'chromatic') return track === 4 ? [0, 1, 6] : [0, 4, 6];
  return track === 4 ? [0, 1, 3] : [0, 2, 3];
}

export function note(track: number, pitch: Pitch, scale: Scale, offset = 0): number {
  const voice = tracks[track];
  if (!('root' in voice)) throw new Error('This track has no pitch.');
  const intervals = scales[scale];
  const degree = degrees(track, scale)[pitch] + offset;
  return voice.root + intervals[degree % intervals.length] + 12 * Math.floor(degree / intervals.length);
}

export function noteName(midi: number): string {
  return ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'][midi % 12] + (Math.floor(midi / 12) - 1);
}

function pattern(bpm: number, swing: number, scale: Scale, rows: string[]): Pattern {
  return {
    bpm, swing, scale,
    steps: rows.map((row) => [...row.replaceAll(' ', '')].map((cell) =>
      cell === '.' ? null : cell === 'x' ? 0 : (Number(cell) - 1) as Pitch)),
  };
}

export const presets = [
  { name: 'First Loop', pattern: pattern(120, 12, 'major', [
    'x... ..x. x... ....',
    '.... x... .... x...',
    '..x. ..x. ..x. ..xx',
    '.... .... .... ..x.',
    '1... ..1. 3... ..2.',
    '.... 2.3. .... 2.1.',
    '..1. .... ..2. ...3',
    '1... .... 3... ....',
    '.... ...x .... ....',
    '.... .... .1.. .3..',
  ]) },
  { name: 'Night Drive', pattern: pattern(108, 18, 'minor', [
    'x... x... x... x...',
    '.... x... .... x...',
    '.x.. .xx. .x.. .xx.',
    '..x. .... ..x. ....',
    '1.11 ..2. 3.33 ..2.',
    '.... ..2. 3... ..2.',
    '...1 ...2 ...3 ...2',
    '1... .... 3... ....',
    '.... ..x. .... ..x.',
    '..1. .... ..2. ....',
  ]) },
  { name: 'Kawaii Pop', pattern: pattern(146, 6, 'major', [
    'x... ..x. x... ..x.',
    '.... x... .... x...',
    'x.x. x.x. x.x. x.xx',
    '.... .... .... ..x.',
    '1.1. ..2. 3.3. ..2.',
    '2.3. ..2. 3.2. ..1.',
    '.1.3 .2.. .1.3 .2.3',
    '1... .... 3... ..2.',
    '.... .x.. .... .x..',
    '.... 1..2 .... 3..1',
  ]) },
  { name: 'Minimal Techno', pattern: pattern(132, 20, 'minor', [
    'x... x... x... x...',
    '.... x... .... x...',
    '.x.x .x.x .x.x .x.x',
    '..x. ..x. ..x. ..x.',
    '..1. ...1 ..1. ...2',
    '.... .... ...2 ....',
    '...1 .... .2.. ....',
    '.... 1... .... ....',
    '.... .... .... ...x',
    '.... .1.. .... .2..',
  ]) },
  { name: '星煎餅ブレイク', pattern: pattern(158, 8, 'major', [
    'x... ..x. x... .x..',
    '.... x... ...x x...',
    'x.x. ..xx x.x. ..xx',
    '.... ..x. .... ..x.',
    '1... ..1. 3..3 .2..',
    '..2. .... 3... ..2.',
    '...1 .2.. .... ...3',
    '1... .... 3... ....',
    '...x .x.. ..x. ...x',
    '1.2. ..3. .2.1 .3.2',
  ]) },
];

export function randomSteps(): Cell[][] {
  const steps = blankSteps();
  const chance = (probability: number) => Math.random() < probability;
  const motif: Pitch[] = [0, chance(0.6) ? 0 : 1, 2, chance(0.5) ? 1 : 2];

  for (let step = 0; step < STEPS; step += 1) {
    const beat = Math.floor(step / 4);
    const subdivision = step % 4;
    if (subdivision === 0 && (beat % 2 === 0 || chance(0.55))) steps[0][step] = 0;
    if (subdivision === 0 && beat % 2 === 1) steps[1][step] = 0;
    if (subdivision === 2 && beat % 2 === 1 && chance(0.65)) steps[3][step] = 0;
    if (steps[3][step] === null && chance(subdivision % 2 === 0 ? 0.8 : 0.25)) steps[2][step] = 0;
    if (subdivision === 0 || (subdivision === 2 && chance(0.55))) steps[4][step] = motif[beat];
    if (subdivision === 2 && (beat === 0 || chance(0.65))) steps[5][step] = motif[(beat + 2) % 4];
    if (subdivision === 3 && (beat === 1 || chance(0.5))) steps[6][step] = motif[beat];
    if (subdivision === 0 && beat % 2 === 0) steps[7][step] = motif[beat];
    if (subdivision === 3 && chance(0.4)) steps[8][step] = 0;
    if (subdivision === 1 && chance(0.55)) steps[9][step] = motif[(beat + 1) % 4];
  }
  return steps;
}

const storageKey = 'loop-koubou.slots.v1';

function validPattern(value: unknown): value is Pattern {
  if (typeof value !== 'object' || value === null) return false;
  const { bpm, swing, scale, steps, harmony } = value as Pattern;
  return Number.isInteger(bpm) && bpm >= 80 && bpm <= 160
    && Number.isInteger(swing) && swing >= 0 && swing <= 50
    && typeof scale === 'string' && Object.hasOwn(scales, scale)
    && (harmony === undefined || (harmony === true && scale !== 'chromatic'))
    && Array.isArray(steps) && (steps.length === 8 || steps.length === tracks.length)
    && steps.every((row, track) => Array.isArray(row) && row.length === STEPS
      && row.every((cell) => cell === null || cell === 0 || ('root' in tracks[track] && (cell === 1 || cell === 2))));
}

export function readSlots(): (Slot | null)[] {
  const raw = localStorage.getItem(storageKey);
  let stored: unknown;
  try {
    stored = raw === null ? null : JSON.parse(raw);
  } catch {
    stored = null;
  }
  const slots = Array.isArray(stored) ? stored : [];
  return Array.from({ length: SLOT_COUNT }, (_, index) => {
    const slot = slots[index];
    if (typeof slot?.name !== 'string' || !validPattern(slot.pattern)) return null;
    const { steps } = slot.pattern;
    return {
      name: slot.name,
      pattern: { ...slot.pattern, steps: [...steps, ...blankSteps().slice(steps.length)] },
    };
  });
}

export function writeSlots(slots: (Slot | null)[]): void {
  localStorage.setItem(storageKey, JSON.stringify(slots));
}
