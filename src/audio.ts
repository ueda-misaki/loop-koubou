import { pitchesForVoice } from './assist';
import { STEPS, type Pattern, type Pitch } from './patterns';

function stepDuration({ bpm, swing }: Pattern, step: number): number {
  return (60 / bpm / 4) * (1 + (step % 2 === 0 ? 1 : -1) * swing / 100);
}

function compressorFor(context: BaseAudioContext): DynamicsCompressorNode {
  const compressor = context.createDynamicsCompressor();
  compressor.threshold.value = -12;
  compressor.ratio.value = 4;
  return compressor;
}

const LOOKAHEAD = 0.1;
const TICK_MS = 25;
const RESUME_TIMEOUT_MS = 1500;
const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);

export class SequencerAudio {
  readonly context = new AudioContext();
  readonly analyser = this.context.createAnalyser();
  private readonly master: DynamicsCompressorNode;
  private readonly synth = new Synth(this.context, (source, gain, time, stepTime) =>
    this.trackSource(source, gain, time, stepTime));
  private bus: GainNode | null = null;
  private timer = 0;
  private nextTime = 0;
  private nextStep = 0;
  private playhead = -1;
  private positions: { time: number; step: number }[] = [];
  private readonly sources = new Map<AudioScheduledSourceNode, { time: number; stepTime: number }>();

  constructor(onPlaybackInterrupted: () => void) {
    this.analyser.fftSize = 1024;
    this.master = compressorFor(this.context);
    this.master.connect(this.analyser).connect(this.context.destination);

    let recovering: GainNode | null = null;
    const recover = async () => {
      const bus = this.bus;
      if (!bus || recovering === bus || this.context.state === 'running') return;
      recovering = bus;
      try {
        await this.resumeContext();
      } catch {
        // A rejected resume is handled by checking the context state below.
      } finally {
        if (recovering === bus) recovering = null;
      }
      if (this.bus === bus && !this.isRunning()) {
        this.stop();
        onPlaybackInterrupted();
      }
    };
    this.context.addEventListener('statechange', () => void recover());
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') void recover();
    });
  }

  private isRunning(): boolean {
    return this.context.state === 'running';
  }

  private async resumeContext(): Promise<void> {
    let timeout = 0;
    try {
      await Promise.race([
        this.context.resume(),
        new Promise<void>((resolve) => {
          timeout = window.setTimeout(resolve, RESUME_TIMEOUT_MS);
        }),
      ]);
    } finally {
      window.clearTimeout(timeout);
    }
  }

  async start(readPattern: () => Pattern): Promise<void> {
    await this.resumeContext();
    if (!this.isRunning()) throw new Error('Audio context is unavailable.');
    const bus = this.context.createGain();
    bus.gain.value = 0.7;
    bus.connect(this.master);
    this.bus = bus;
    this.nextTime = this.context.currentTime + 0.04;
    this.nextStep = 0;

    const schedule = () => {
      if (!this.isRunning()) return;
      const now = this.context.currentTime;
      if (this.nextTime < now) {
        // If the main thread was suspended, avoid firing backlogged notes together.
        this.nextTime = now + 0.02;
      }

      while (this.nextTime < now + LOOKAHEAD) {
        const pattern = readPattern();
        const step = this.nextStep;
        const time = this.nextTime;
        const duration = stepDuration(pattern, step);
        this.synth.schedule(bus, pattern, step, time, duration);
        this.positions.push({ time, step });
        if (this.positions.length > STEPS) this.positions.shift();
        this.nextTime += duration;
        this.nextStep = (step + 1) % STEPS;
      }
    };

    schedule();
    this.timer = window.setInterval(schedule, TICK_MS);
  }

  stop(): void {
    window.clearInterval(this.timer);
    this.cancelQueuedSources(this.context.currentTime);
    this.sources.clear();
    if (this.bus) {
      const bus = this.bus;
      if (this.isRunning()) {
        bus.gain.setTargetAtTime(0, this.context.currentTime, 0.006);
        window.setTimeout(() => bus.disconnect(), 40);
      } else {
        bus.disconnect();
      }
      this.bus = null;
    }
    this.positions = [];
    this.playhead = -1;
  }

  refreshPattern(): void {
    const now = this.context.currentTime;
    this.cancelQueuedSources(now, true);
    const firstQueued = this.positions.findIndex(({ time }) => time > now);
    if (firstQueued === -1) return;
    const { time, step } = this.positions[firstQueued];
    this.nextTime = time;
    this.nextStep = step;
    this.positions.length = firstQueued;
  }

  private cancelQueuedSources(now: number, preserveStartedSteps = false): void {
    for (const [source, { time, stepTime }] of this.sources) {
      if (preserveStartedSteps ? stepTime <= now : time < now) continue;
      source.stop(now);
      this.sources.delete(source);
    }
  }

  private trackSource(source: AudioScheduledSourceNode, gain: GainNode, time: number, stepTime: number): void {
    this.sources.set(source, { time, stepTime });
    source.onended = () => {
      this.sources.delete(source);
      gain.disconnect();
    };
  }

  currentStep(): number {
    const now = this.context.getOutputTimestamp?.().contextTime ?? this.context.currentTime;
    while (this.positions.length && this.positions[0].time <= now) {
      this.playhead = this.positions.shift()!.step;
    }
    return this.playhead;
  }

}

class Synth {
  private readonly noise: AudioBuffer;

  constructor(
    private readonly context: BaseAudioContext,
    private readonly trackSource: (
      source: AudioScheduledSourceNode, gain: GainNode, time: number, stepTime: number,
    ) => void = () => {},
  ) {
    this.noise = context.createBuffer(1, context.sampleRate, context.sampleRate);
    const data = this.noise.getChannelData(0);
    for (let index = 0; index < data.length; index += 1) data[index] = Math.random() * 2 - 1;
  }

  schedule(bus: GainNode, pattern: Pattern, step: number, time: number, duration: number): void {
    pattern.steps.forEach((row, track) => {
      const pitch = row[step];
      if (pitch !== null) this.voice(bus, pattern, track, pitch, step, time, duration);
    });
  }

  private envelope(
    destination: GainNode | AudioParam, time: number, peak: number, attack: number, length: number,
  ): GainNode {
    const gain = this.context.createGain();
    gain.gain.setValueAtTime(0, time);
    gain.gain.linearRampToValueAtTime(peak, time + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + length);
    if (destination instanceof AudioParam) gain.connect(destination);
    else gain.connect(destination);
    return gain;
  }

  private tone(
    bus: GainNode, time: number, type: OscillatorType, frequency: number,
    volume: number, attack: number, length: number, cutoff?: number, endFrequency?: number, stepTime = time,
  ): void {
    const oscillator = this.context.createOscillator();
    const gain = this.envelope(bus, time, volume, attack, length);
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(frequency, time);
    if (endFrequency) oscillator.frequency.exponentialRampToValueAtTime(endFrequency, time + 0.095);
    if (cutoff) {
      const filter = this.context.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(cutoff, time);
      filter.frequency.exponentialRampToValueAtTime(cutoff * 0.35, time + length);
      oscillator.connect(filter).connect(gain);
    } else {
      oscillator.connect(gain);
    }
    oscillator.start(time);
    oscillator.stop(time + length + 0.005);
    this.trackSource(oscillator, gain, time, stepTime);
  }

  private hiss(
    bus: GainNode, time: number, type: BiquadFilterType, cutoff: number, volume: number, length: number, stepTime = time,
  ): void {
    const source = this.context.createBufferSource();
    const filter = this.context.createBiquadFilter();
    source.buffer = this.noise;
    filter.type = type;
    filter.frequency.value = cutoff;
    const gain = this.envelope(bus, time, volume, 0.002, length);
    source.connect(filter).connect(gain);
    source.start(time, Math.random() * 0.5, length);
    this.trackSource(source, gain, time, stepTime);
  }

  private metalMarimba(bus: GainNode, time: number, frequency: number): void {
    const decay = 0.36;
    const carrier = this.context.createOscillator();
    const modulator = this.context.createOscillator();
    const wobble = this.context.createOscillator();
    const output = this.envelope(bus, time, 0.29, 0.003, decay);
    const modulation = this.envelope(carrier.frequency, time, frequency * 2.2, 0.002, 0.19);
    const bend = this.context.createGain();
    bend.gain.value = 42;

    carrier.frequency.value = frequency;
    modulator.frequency.value = frequency * 3.51;
    wobble.frequency.value = 4.2;
    wobble.connect(bend);
    bend.connect(carrier.detune);
    bend.connect(modulator.detune);
    modulator.connect(modulation);
    carrier.connect(output);

    for (const [source, gain] of [[carrier, output], [modulator, modulation], [wobble, bend]] as const) {
      source.start(time);
      source.stop(time + decay + 0.005);
      this.trackSource(source, gain, time, time);
    }
  }

  private voice(
    bus: GainNode, pattern: Pattern, track: number, pitch: Pitch, index: number, time: number, step: number,
  ): void {
    const pitches = () => pitchesForVoice(pattern, track, pitch, index);
    switch (track) {
      case 0:
        this.tone(bus, time, 'sine', 155, 0.95, 0.003, 0.29, undefined, 44);
        break;
      case 1:
        this.tone(bus, time, 'triangle', 178, 0.22, 0.002, 0.10, undefined, 105);
        this.hiss(bus, time, 'bandpass', 1600, 0.56, 0.16);
        this.hiss(bus, time + 0.013, 'highpass', 1300, 0.24, 0.08, time);
        break;
      case 2:
        this.hiss(bus, time, 'highpass', 8000, 0.26, 0.048);
        break;
      case 3:
        this.hiss(bus, time, 'highpass', 5900, 0.29, 0.32);
        break;
      case 4:
        this.tone(bus, time, 'sawtooth', hz(pitches()[0]), 0.40, 0.008, step * 1.1, 820);
        break;
      case 5:
        this.tone(bus, time, 'square', hz(pitches()[0]), 0.16, 0.008, step * 1.25, 2200);
        break;
      case 6: {
        const [attack, echo] = pitches();
        this.tone(bus, time, 'triangle', hz(attack), 0.26, 0.003, 0.14);
        this.tone(bus, time + step * 0.5, 'triangle', hz(echo), 0.15, 0.003, 0.11, undefined, undefined, time);
        break;
      }
      case 7: {
        for (const midi of pitches()) {
          this.tone(bus, time, 'triangle', hz(midi), 0.135, 0.035, step * 3.1, 1450);
        }
        break;
      }
      case 8:
        this.tone(bus, time, 'sine', 228, 0.65, 0.003, 0.21, undefined, 57);
        this.hiss(bus, time, 'bandpass', 470, 0.38, 0.075);
        break;
      case 9:
        this.metalMarimba(bus, time, hz(pitches()[0]));
        break;
    }
  }
}

export async function renderWav(pattern: Pattern): Promise<Blob> {
  const sampleRate = 44100;
  const frames = Math.round(sampleRate * (60 / pattern.bpm / 4) * STEPS * 2);
  const context = new OfflineAudioContext(1, frames, sampleRate);
  const bus = context.createGain();
  bus.gain.value = 0.7;
  bus.connect(compressorFor(context)).connect(context.destination);
  const synth = new Synth(context);
  let time = 0;
  for (let index = 0; index < STEPS * 2; index += 1) {
    const step = index % STEPS;
    const duration = stepDuration(pattern, step);
    synth.schedule(bus, pattern, step, time, duration);
    time += duration;
  }

  const rendered = await context.startRendering();
  const samples = rendered.getChannelData(0);
  const peak = samples.reduce((maximum, sample) => Math.max(maximum, Math.abs(sample)), 0);
  const outputGain = peak > 0.98 ? 0.98 / peak : 1;
  const data = new DataView(new ArrayBuffer(44 + samples.length * 2));
  data.setUint32(0, 0x52494646); // RIFF
  data.setUint32(4, data.byteLength - 8, true);
  data.setUint32(8, 0x57415645); // WAVE
  data.setUint32(12, 0x666d7420); // fmt
  data.setUint32(16, 16, true);
  data.setUint16(20, 1, true); // PCM
  data.setUint16(22, 1, true); // mono
  data.setUint32(24, sampleRate, true);
  data.setUint32(28, sampleRate * 2, true);
  data.setUint16(32, 2, true);
  data.setUint16(34, 16, true);
  data.setUint32(36, 0x64617461); // data
  data.setUint32(40, samples.length * 2, true);
  samples.forEach((sample, index) => {
    const value = sample * outputGain;
    data.setInt16(44 + index * 2, Math.round(value * (value < 0 ? 32768 : 32767)), true);
  });
  return new Blob([data.buffer], { type: 'audio/wav' });
}
