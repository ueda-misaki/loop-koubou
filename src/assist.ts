import { blankSteps, note, scales, STEPS, type Pattern, type Pitch } from './patterns';

export const CHORD_STEPS = 4;

interface Chord {
  name: string;
  tones: readonly number[];
}

const chords: Record<string, Chord> = Object.fromEntries(([
  ['C', [0, 4, 7]], ['G', [7, 11, 2]], ['Am', [9, 0, 4]], ['Dm', [2, 5, 9]],
  ['F', [5, 9, 0]], ['Cm', [0, 3, 7]], ['B♭', [10, 2, 5]], ['Fm', [5, 8, 0]],
  ['E♭', [3, 7, 10]], ['Gm', [7, 10, 2]],
] as const).map(([name, tones]) => [name, { name, tones }]));

const progressions = {
  major: [chords.C, chords.G, chords.Am, chords.Dm],
  minor: [chords.Cm, chords['B♭'], chords.Fm, chords['E♭']],
};
const at = (step: number) => Math.floor(step / CHORD_STEPS);

function pentatonicTones(scale: 'major' | 'minor', step: number): number[] {
  return progressions[scale][at(step)].tones.filter((tone) => scales[scale].some((interval) => interval === tone));
}

export function pitchesForVoice(pattern: Pattern, track: number, pitch: Pitch, step: number): number[] {
  if (!pattern.harmony || pattern.scale === 'chromatic') {
    const offsets = track === 7 ? (pattern.scale === 'chromatic' ? [0, 4, 7] : [0, 2, 3])
      : track === 6 ? [0, 2] : [0];
    return offsets.map((offset) => note(track, pitch, pattern.scale, offset));
  }
  const tones = pentatonicTones(pattern.scale, step);
  const octaveRoot = note(track, 0, pattern.scale);
  const melody = octaveRoot + tones[pitch % tones.length] + 12 * Math.floor(pitch / tones.length);
  if (track === 7) {
    return [melody, ...tones.filter((tone) => tone !== melody % 12)
      .map((tone) => melody + (tone - melody + 120) % 12)];
  }
  return track === 6 ? [melody, melody + 12] : [melody];
}

export function guideChords(pattern: Pattern): Chord[] {
  if (pattern.harmony && pattern.scale !== 'chromatic') return progressions[pattern.scale];
  const fallback = progressions[pattern.scale === 'minor' ? 'minor' : 'major'];
  return fallback.map((chord, segment) => {
    const notes = [4, 5, 6, 7, 9].flatMap((track) =>
      pattern.steps[track].slice(segment * CHORD_STEPS, (segment + 1) * CHORD_STEPS)
        .flatMap((pitch) => pitch === null ? [] : [{ tone: note(track, pitch, pattern.scale) % 12, track }]));
    const score = (candidate: Chord) => notes.reduce((sum, { tone, track }) =>
      sum + (candidate.tones.includes(tone) ? 1 : -1) + (track === 4 && tone === candidate.tones[0] ? 3 : 0), 0);
    return Object.values(chords).reduce((best, candidate) => score(candidate) > score(best) ? candidate : best, chord);
  });
}

const moods = {
  genki: {
    bpm: 148, swing: 6, scale: 'major',
    drums: [[0, 4, 8, 12], [4, 12], [0, 2, 4, 6, 8, 10, 12, 14], [7, 15], [3, 11]],
    fills: [[6, 13], [14, 15], [5, 11], [11, 3], [15, 7]],
    bass: [0, 2], lead: [1, 2], pluck: [3], arp: [0, 3],
  },
  chill: {
    bpm: 94, swing: 23, scale: 'major',
    drums: [[0, 7, 8], [4, 12], [2, 6, 10, 14], [14], [11]],
    fills: [[10, 15], [11, 15], [3, 11], [6, 10], [7, 15]],
    bass: [0], lead: [2], pluck: [1], arp: [3],
  },
  cool: {
    bpm: 132, swing: 12, scale: 'minor',
    drums: [[0, 3, 8, 10], [4, 12], [0, 2, 6, 8, 10, 14], [6, 14], [5, 13]],
    fills: [[6, 15], [11, 15], [7, 15], [3, 11], [7, 15]],
    bass: [0, 3], lead: [2, 3], pluck: [1], arp: [1, 3],
  },
} as const;

export type Mood = keyof typeof moods;
export const VARIATIONS = 16;

export function compose(mood: Mood, variation: number): Pattern {
  const { bpm, swing, scale, drums, fills, bass, lead, pluck, arp } = moods[mood];
  const steps = blankSteps();
  [0, 1, 2, 3, 8].forEach((track, index) => {
    const fill = fills[index][(variation >> (index % 4)) & 1];
    for (const step of [...drums[index], fill]) steps[track][step] = 0;
  });
  const motif: Pitch[] = [
    (variation & 1) as Pitch,
    (1 + ((variation >> 1) & 1)) as Pitch,
    ((variation >> 2) & 1) as Pitch,
    (1 + ((variation >> 3) & 1)) as Pitch,
  ];
  motif.forEach((pitch, segment) => {
    const start = segment * CHORD_STEPS;
    for (const step of bass) steps[4][start + step] = 0;
    for (const step of lead) steps[5][start + step] = pitch;
    for (const step of pluck) steps[6][start + step] = motif[(segment + 1) % motif.length];
    steps[7][start] = 0;
    for (const step of arp) steps[9][start + step] = step === 3 ? pitch : 0;
  });
  return { bpm, swing, scale, harmony: true, steps };
}

const entryLevel = [0, 30, 0, 65, 0, 65, 30, 75, 80, 85];
const fillSteps = [
  [0, 8], [4, 12], [2, 6, 10, 14], [7, 15], [0, 4, 8, 12],
  [2, 10], [3, 11], [0, 8], [15], [7, 15],
];

export function arrange(source: Pattern, level: number, omitted: ReadonlySet<number> = new Set()): Pattern {
  const steps = source.steps.map((row, track) => {
    const first = row.findIndex((cell) => cell !== null);
    return row.map((cell, step) => {
      if (level < entryLevel[track]) return null;
      if (cell !== null) {
        const densityLevel = 1 + ((step * 13 + track * 7) % 70);
        const pulse = track === 0 && step % 8 === 0
          || track === 2 && step % 4 === 2
          || track === 4 && step % CHORD_STEPS === 0;
        return pulse || first === step || level >= densityLevel ? cell : null;
      }
      if (omitted.has(track * STEPS + step)) return null;
      if (track === 2 && level >= 90 && step % 4 === 3 && source.steps[3][step] === null) return 0;
      if (first < 0 && fillSteps[track].includes(step)) return 0;
      return null;
    });
  });
  return { ...source, steps };
}
