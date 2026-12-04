import './style.css';
import { renderWav, SequencerAudio } from './audio';
import { arrange, CHORD_STEPS, compose, guideChords, pitchesForVoice, VARIATIONS, type Mood } from './assist';
import {
  blankSteps, note, noteName, presets, randomSteps, readSlots, SLOT_COUNT, STEPS, tracks, writeSlots,
  type Pattern, type Pitch, type Slot,
} from './patterns';

declare global {
  interface Window { loopReady: () => void }
}

function element<T extends HTMLElement>(id: string): T {
  const result = document.getElementById(id);
  if (!result) throw new Error(`Missing interface element: ${id}`);
  return result as T;
}

let fullPattern = structuredClone(presets[0].pattern);
let pattern = fullPattern;
let intensityActive = false;
let composeUndo: Pattern | null = null;
const omittedFills = new Set<number>();
let slots: (Slot | null)[] = Array.from({ length: SLOT_COUNT }, () => null);
let audio: SequencerAudio | undefined;
let starting = false;
let playing = false;
let hasPlayed = false;
let highlighted = -1;

const grid = element('grid');
const bpm = element<HTMLInputElement>('bpm');
const swing = element<HTMLInputElement>('swing');
const scale = element<HTMLSelectElement>('scale');
const preset = element<HTMLSelectElement>('preset');
const slot = element<HTMLSelectElement>('slot');
const slotName = element<HTMLInputElement>('slot-name');
const slotStatus = element('slot-status');
const audioStatus = element('audio-status');
const reaction = element('reaction');
const playReaction = element('play-reaction');
const intensity = element<HTMLInputElement>('intensity');
const resetIntensity = element<HTMLButtonElement>('reset-intensity');
const assistReaction = element('assist-reaction');
const reactions = {
  compose: ['焼けた〜！ 私の星屑、いい音してるでしょ？', 'できたっ！ 真空ドラムまでごきげんだよ。', '今度の星煎餅もいい焼き色！ 聴いてみて。'],
  firstPlay: ['私の星煎餅、鳴らすよ〜！'],
  save: ['よし、私の棚にしまっとこ！', '保存できた！ この焼き加減、覚えとこ。', 'はい、星ひとつお取り置き！'],
  random: ['落とすよ〜、ほんとに落とすよ〜。星、ばらまいちゃえ！', '今の並び、私もちょっとびっくりした。', '星屑ひとつまみ。どんな音になるかな？'],
  clear: ['お皿ぴかぴか！ 次は何を焼こう？', '星をお掃除。つまみ食いは……内緒ね。', 'よし、まっさら。私、次の一音が楽しみ！'],
};
const reactionIndex = { compose: 0, firstPlay: 0, save: 0, random: 0, clear: 0 };

function react(event: keyof typeof reactions): void {
  const lines = reactions[event];
  const status = event === 'firstPlay' ? playReaction : event === 'compose' ? assistReaction : reaction;
  status.textContent = lines[reactionIndex[event]];
  reactionIndex[event] = (reactionIndex[event] + 1) % lines.length;
}
const play = element<HTMLButtonElement>('play');
const load = element<HTMLButtonElement>('load');
const position = element('position');
const columns: HTMLElement[][] = Array.from({ length: STEPS }, () => []);
const rows: {
  track: number;
  pitch: Pitch;
  pitchLabel?: HTMLElement;
  cells: HTMLButtonElement[];
}[] = [];
let activeCell: HTMLButtonElement | undefined;

const guide = document.createElement('div');
guide.className = 'step-row chord-guide';
const guideLabel = document.createElement('span');
guideLabel.className = 'track-heading';
guideLabel.textContent = 'コードガイド';
guide.append(guideLabel);
const chordLabels = Array.from({ length: STEPS / CHORD_STEPS }, () => {
  const label = document.createElement('span');
  label.className = 'chord-label';
  label.style.gridColumn = `span ${CHORD_STEPS}`;
  guide.append(label);
  return label;
});
grid.append(guide);

const numbers = document.createElement('div');
numbers.className = 'step-row step-numbers';
const trackHeading = document.createElement('span');
trackHeading.className = 'track-heading';
trackHeading.textContent = 'トラック';
numbers.append(trackHeading);
const stepText = (step: number) => String(step + 1).padStart(2, '0');
for (let step = 0; step < STEPS; step += 1) {
  const number = document.createElement('span');
  number.className = 'step-number';
  if (step % 4 === 0) number.classList.add('beat');
  number.textContent = stepText(step);
  columns[step].push(number);
  numbers.append(number);
}
grid.append(numbers);

tracks.forEach((track, index) => {
  const group = document.createElement('div');
  group.className = 'track';
  group.style.setProperty('--track-color', track.color);
  const melodic = 'root' in track;
  const pitches: Pitch[] = melodic ? [2, 1, 0] : [0];
  const identity = document.createElement('div');
  identity.className = 'track-name';
  const title = document.createElement('span');
  title.textContent = track.ja;
  identity.append(title);

  pitches.forEach((pitch, rowIndex) => {
    const row = document.createElement('div');
    row.className = 'step-row';
    const label = document.createElement('div');
    label.className = 'row-label';
    if (rowIndex === 0) label.append(identity);
    const pitchLabel = melodic ? document.createElement('span') : undefined;
    if (pitchLabel) {
      pitchLabel.className = 'pitch-label';
      label.append(pitchLabel);
    }
    row.append(label);
    const gridRow = rows.length;
    const cells = Array.from({ length: STEPS }, (_, step) => {
      const cell = document.createElement('button');
      cell.type = 'button';
      cell.className = 'cell';
      activeCell ??= cell;
      cell.tabIndex = cell === activeCell ? 0 : -1;
      cell.addEventListener('focus', () => {
        if (activeCell) activeCell.tabIndex = -1;
        cell.tabIndex = 0;
        activeCell = cell;
      });
      cell.addEventListener('keydown', (event) => {
        if (event.isComposing || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
        let nextRow = gridRow;
        let nextStep = step;
        switch (event.key) {
          case 'ArrowUp': nextRow -= 1; break;
          case 'ArrowDown': nextRow += 1; break;
          case 'ArrowLeft': nextStep -= 1; break;
          case 'ArrowRight': nextStep += 1; break;
          default: return;
        }
        event.preventDefault();
        rows[nextRow]?.cells[nextStep]?.focus();
      });
      if (step % 4 === 0) cell.classList.add('beat');
      cell.addEventListener('click', () => {
        const remove = pattern.steps[index][step] === pitch;
        const key = index * STEPS + step;
        fullPattern.steps[index][step] = remove ? null : pitch;
        if (remove && intensityActive) omittedFills.add(key);
        else omittedFills.delete(key);
        preset.value = '';
        updateArrangement();
      });
      columns[step].push(cell);
      row.append(cell);
      return cell;
    });
    rows.push({ track: index, pitch, pitchLabel, cells });
    group.append(row);
  });
  grid.append(group);
});

function setPressed(row: typeof rows[number], step: number): void {
  row.cells[step].setAttribute('aria-pressed', String(pattern.steps[row.track][step] === row.pitch));
}

function renderSteps(): void {
  const chords = guideChords(fullPattern);
  chordLabels.forEach((label, segment) => { label.textContent = chords[segment].name; });
  for (const row of rows) {
    const track = tracks[row.track];
    if (row.pitchLabel) {
      row.pitchLabel.textContent = pattern.harmony ? `音 ${row.pitch + 1}`
        : noteName(note(row.track, row.pitch, pattern.scale));
    }
    row.cells.forEach((cell, step) => {
      const midi = row.pitchLabel ? pitchesForVoice(pattern, row.track, row.pitch, step)[0] : undefined;
      const chord = chords[Math.floor(step / CHORD_STEPS)];
      const chordTone = midi !== undefined && chord.tones.includes(midi % 12);
      const pitch = midi === undefined ? '' : noteName(midi);
      cell.classList.toggle('chord-tone', chordTone);
      cell.title = pitch ? `${pitch} · ${chord.name}` : '';
      cell.setAttribute('aria-label', [track.en, pitch, `Step ${step + 1}`].filter(Boolean).join(', '));
      if (chordTone) cell.setAttribute('aria-description', `${chord.name} のコードの音`);
      else cell.removeAttribute('aria-description');
      setPressed(row, step);
    });
  }
}

function renderSettings(): void {
  bpm.value = String(pattern.bpm);
  swing.value = String(pattern.swing);
  scale.value = pattern.scale;
  element('bpm-value').textContent = bpm.value;
  element('swing-value').textContent = `${swing.value}%`;
}

function updateArrangement(): void {
  pattern = intensityActive ? arrange(fullPattern, intensity.valueAsNumber, omittedFills) : fullPattern;
  audio?.refreshPattern();
  renderSteps();
}

function resetArrangement(): void {
  intensityActive = false;
  omittedFills.clear();
  composeUndo = null;
  intensity.value = '100';
  element('intensity-value').textContent = intensity.value;
  resetIntensity.disabled = true;
  updateArrangement();
}

// 「元の編成」: おまかせ作曲の直後なら作曲前の編成に戻し、
// それ以外（盛り上げスライダーだけ動かした場合）は従来どおり盛り上げ100%に戻す。
function restoreOriginal(): void {
  if (composeUndo) {
    const previous = composeUndo;
    composeUndo = null;
    applyPattern(previous);
  } else {
    resetArrangement();
  }
}

function applyPattern(next: Pattern): void {
  fullPattern = structuredClone(next);
  resetArrangement();
  renderSettings();
}

intensity.addEventListener('input', () => {
  intensityActive = true;
  resetIntensity.disabled = false;
  element('intensity-value').textContent = intensity.value;
  updateArrangement();
});
resetIntensity.addEventListener('click', restoreOriginal);

const mood = element<HTMLSelectElement>('mood');
const lastVariation = new Map<Mood, number>();
element('compose').addEventListener('click', () => {
  const selected = mood.value as Mood;
  const previous = lastVariation.get(selected);
  const variation = previous === undefined ? Math.floor(Math.random() * VARIATIONS)
    : (previous + 1 + Math.floor(Math.random() * (VARIATIONS - 1))) % VARIATIONS;
  lastVariation.set(selected, variation);
  // applyPattern は内部で resetArrangement を呼んで composeUndo を消すため、
  // 作曲前の編成は applyPattern のあとに退避する（1段だけの取り消し）。
  const beforeCompose = structuredClone(fullPattern);
  applyPattern(compose(selected, variation));
  composeUndo = beforeCompose;
  resetIntensity.disabled = false;
  preset.value = '';
  react('compose');
});

const exportButton = element<HTMLButtonElement>('export');
const exportStatus = element('export-status');
exportButton.addEventListener('click', async () => {
  exportButton.disabled = true;
  exportStatus.textContent = '星ふた回り、焼いてるよ〜。';
  try {
    const wav = await renderWav(pattern);
    const url = URL.createObjectURL(wav);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'loop-koubou.wav';
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
    exportStatus.textContent = '焼けたよ！ WAVに星ふた回り、入れといた！';
  } catch {
    exportStatus.textContent = 'あれ、WAVが焼けなかった。もう一回やってみて！';
  } finally {
    exportButton.disabled = false;
  }
});

presets.forEach(({ name }, index) => preset.add(new Option(name, String(index))));
preset.value = '0';
preset.addEventListener('change', () => {
  if (preset.value !== '') applyPattern(presets[Number(preset.value)].pattern);
});
bpm.addEventListener('input', () => {
  fullPattern.bpm = pattern.bpm = bpm.valueAsNumber;
  element('bpm-value').textContent = bpm.value;
  preset.value = '';
});
swing.addEventListener('input', () => {
  fullPattern.swing = pattern.swing = swing.valueAsNumber;
  element('swing-value').textContent = `${swing.value}%`;
  preset.value = '';
});
scale.addEventListener('change', () => {
  fullPattern.scale = scale.value as Pattern['scale'];
  if (fullPattern.scale === 'chromatic') delete fullPattern.harmony;
  preset.value = '';
  updateArrangement();
});
element('clear').addEventListener('click', () => {
  applyPattern({ bpm: pattern.bpm, swing: pattern.swing, scale: pattern.scale, steps: blankSteps() });
  preset.value = '';
  react('clear');
});
element('random').addEventListener('click', () => {
  applyPattern({ bpm: pattern.bpm, swing: pattern.swing, scale: pattern.scale, steps: randomSteps() });
  preset.value = '';
  react('random');
});

function renderSlots(index: number): void {
  slot.replaceChildren(...slots.map((saved, number) =>
    new Option(`${stepText(number)} · ${saved?.name ?? '空き。星、置いてみる？'}`, String(number))));
  slot.value = String(index);
  slotName.value = slots[index]?.name ?? '';
  load.disabled = slots[index] === null;
}
try {
  slots = readSlots();
} catch {
  slotStatus.textContent = 'あれ、棚が開かない。保存した星を読めなかったよ。';
}
renderSlots(0);
slot.addEventListener('change', () => {
  renderSlots(Number(slot.value));
  slotStatus.textContent = '';
});
element('save').addEventListener('click', () => {
  const index = Number(slot.value);
  const name = slotName.value.trim() || `Loop ${stepText(index)}`;
  try {
    const next = readSlots();
    next[index] = { name, pattern: structuredClone(pattern) };
    writeSlots(next);
    slots = next;
    renderSlots(index);
    slotStatus.textContent = '';
    react('save');
  } catch {
    slotStatus.textContent = 'あれ、棚に入らない。ブラウザに保存できなかったよ。';
  }
});
load.addEventListener('click', () => {
  const saved = slots[Number(slot.value)];
  if (!saved) return;
  applyPattern(saved.pattern);
  preset.value = '';
  slotStatus.textContent = `「${saved.name}」を棚から出したよ！`;
});

function showStep(step: number): void {
  if (step === highlighted) return;
  columns[highlighted]?.forEach((item) => item.classList.remove('current'));
  columns[step]?.forEach((item) => item.classList.add('current'));
  highlighted = step;
  position.textContent = step < 0 ? '––' : stepText(step);
}

async function togglePlayback(): Promise<void> {
  if (starting) return;
  if (playing) {
    audio?.stop();
    playing = false;
    showStep(-1);
  } else {
    starting = true;
    audioStatus.hidden = true;
    try {
      audio ??= new SequencerAudio(() => {
        playing = false;
        showStep(-1);
        renderTransport();
        audioStatus.textContent = 'あれ、音が止まっちゃった。もう一回、再生してみて！';
        audioStatus.hidden = false;
      });
      await audio.start(() => pattern);
      playing = true;
      if (!hasPlayed) {
        react('firstPlay');
        hasPlayed = true;
      }
    } catch (error) {
      audio?.stop();
      audioStatus.textContent = `あれ、音が起きないみたい。もう一回、再生してみて！ ${String(error)}`;
      audioStatus.hidden = false;
    } finally {
      starting = false;
    }
  }
  renderTransport();
}

function renderTransport(): void {
  play.classList.toggle('playing', playing);
  element('play-icon').textContent = playing ? '■' : '▶';
  element('play-ja').textContent = playing ? '停止' : '再生';
}

play.addEventListener('click', () => void togglePlayback());
window.addEventListener('keydown', (event) => {
  if (event.code !== 'Space' || event.isComposing || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
  if (event.target instanceof HTMLElement
    && event.target.closest('button.cell, button:focus-visible, input, select, textarea, [contenteditable]')) return;
  event.preventDefault();
  if (!event.repeat) void togglePlayback();
});

const canvas = element<HTMLCanvasElement>('waveform');
const drawing = canvas.getContext('2d');
if (!drawing) throw new Error('A canvas drawing context is unavailable.');
const samples = new Uint8Array(1024);
let waveformIdle = false;

function draw(): void {
  const width = canvas.width;
  const height = canvas.height;
  drawing!.clearRect(0, 0, width, height);
  drawing!.beginPath();
  drawing!.strokeStyle = '#d8c7b5';
  drawing!.lineWidth = 1;
  for (let line = 1; line < 4; line += 1) {
    drawing!.moveTo(width * line / 4, 0);
    drawing!.lineTo(width * line / 4, height);
  }
  drawing!.stroke();

  drawing!.beginPath();
  drawing!.strokeStyle = '#b03060';
  drawing!.lineWidth = Math.max(1, devicePixelRatio * 1.2);
  if (playing && audio) {
    audio.analyser.getByteTimeDomainData(samples);
    for (let index = 0; index < samples.length; index += 4) {
      const x = width * index / (samples.length - 4);
      const y = height / 2 + (128 - samples[index]) / 128 * height * 0.48;
      if (index === 0) drawing!.moveTo(x, y);
      else drawing!.lineTo(x, y);
    }
  } else {
    drawing!.moveTo(0, height / 2);
    drawing!.lineTo(width, height / 2);
  }
  drawing!.stroke();
}

new ResizeObserver(() => {
  canvas.width = Math.round(canvas.clientWidth * devicePixelRatio);
  canvas.height = Math.round(canvas.clientHeight * devicePixelRatio);
  draw();
}).observe(canvas);

function animate(): void {
  if (playing && audio) {
    showStep(audio.currentStep());
    draw();
  } else if (!waveformIdle) {
    draw();
  }
  waveformIdle = !playing;
  requestAnimationFrame(animate);
}

renderSteps();
renderSettings();
requestAnimationFrame(animate);
window.loopReady();
