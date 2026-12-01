import './style.css';
import { SequencerAudio } from './audio';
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

let pattern = structuredClone(presets[0].pattern);
let slots: (Slot | null)[] = Array.from({ length: SLOT_COUNT }, () => null);
let audio: SequencerAudio | undefined;
let starting = false;
let playing = false;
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

const numbers = document.createElement('div');
numbers.className = 'step-row step-numbers';
const trackHeading = document.createElement('span');
trackHeading.className = 'track-heading';
trackHeading.innerHTML = 'トラック <small>TRACK</small>';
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
  const subtitle = document.createElement('small');
  subtitle.textContent = track.en;
  identity.append(title, subtitle);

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
    const cells = Array.from({ length: STEPS }, (_, step) => {
      const cell = document.createElement('button');
      cell.type = 'button';
      cell.className = 'cell';
      if (step % 4 === 0) cell.classList.add('beat');
      cell.addEventListener('click', () => {
        pattern.steps[index][step] = pattern.steps[index][step] === pitch ? null : pitch;
        preset.value = '';
        for (const pitchRow of rows) {
          if (pitchRow.track === index) setPressed(pitchRow, step);
        }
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
  for (const row of rows) {
    const track = tracks[row.track];
    const pitch = row.pitchLabel ? noteName(note(row.track, row.pitch, pattern.scale)) : '';
    if (row.pitchLabel) row.pitchLabel.textContent = pitch;
    row.cells.forEach((cell, step) => {
      cell.setAttribute('aria-label', [track.en, pitch, `Step ${step + 1}`].filter(Boolean).join(', '));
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

function applyPattern(next: Pattern): void {
  pattern = structuredClone(next);
  audio?.refreshPattern();
  renderSettings();
  renderSteps();
}

presets.forEach(({ name }, index) => preset.add(new Option(name, String(index))));
preset.value = '0';
preset.addEventListener('change', () => {
  if (preset.value !== '') applyPattern(presets[Number(preset.value)].pattern);
});
bpm.addEventListener('input', () => {
  pattern.bpm = bpm.valueAsNumber;
  element('bpm-value').textContent = bpm.value;
  preset.value = '';
});
swing.addEventListener('input', () => {
  pattern.swing = swing.valueAsNumber;
  element('swing-value').textContent = `${swing.value}%`;
  preset.value = '';
});
scale.addEventListener('change', () => {
  pattern.scale = scale.value as Pattern['scale'];
  preset.value = '';
  renderSteps();
});
element('clear').addEventListener('click', () => {
  applyPattern({ ...pattern, steps: blankSteps() });
  preset.value = '';
});
element('random').addEventListener('click', () => {
  applyPattern({ ...pattern, steps: randomSteps() });
  preset.value = '';
});

function renderSlots(index: number): void {
  slot.replaceChildren(...slots.map((saved, number) =>
    new Option(`${stepText(number)} · ${saved?.name ?? '空き / Empty'}`, String(number))));
  slot.value = String(index);
  slotName.value = slots[index]?.name ?? '';
  load.disabled = slots[index] === null;
}
try {
  slots = readSlots();
} catch {
  slotStatus.textContent = '保存済みスロットを読み込めませんでした / Could not read saved slots.';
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
    slotStatus.textContent = `保存しました / Saved “${name}”.`;
  } catch {
    slotStatus.textContent = '保存できませんでした / Could not save to browser storage.';
  }
});
load.addEventListener('click', () => {
  const saved = slots[Number(slot.value)];
  if (!saved) return;
  applyPattern(saved.pattern);
  preset.value = '';
  slotStatus.textContent = `読み込みました / Loaded “${saved.name}”.`;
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
        audioStatus.textContent = '音声が中断されました / Audio interrupted. Press Play to restart.';
        audioStatus.hidden = false;
      });
      await audio.start(() => pattern);
      playing = true;
    } catch (error) {
      audio?.stop();
      audioStatus.textContent = `音声を開始できませんでした / Could not start audio. ${String(error)}`;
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
  element('play-en').textContent = playing ? 'STOP' : 'PLAY';
}

play.addEventListener('click', () => void togglePlayback());
window.addEventListener('keydown', (event) => {
  if (event.code !== 'Space' || event.isComposing || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
  if (event.target instanceof HTMLElement
    && event.target.closest('button:focus-visible, input, select, textarea, [contenteditable]')) return;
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
  drawing!.strokeStyle = '#30313d';
  drawing!.lineWidth = 1;
  for (let line = 1; line < 4; line += 1) {
    drawing!.moveTo(width * line / 4, 0);
    drawing!.lineTo(width * line / 4, height);
  }
  drawing!.stroke();

  drawing!.beginPath();
  drawing!.strokeStyle = '#b5f883';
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
