import { OUTPUT_RATE, parseWav, pcm16ToFloat, toWav48kMono } from "./audio";

export const MIN_PROFILE_SECONDS = 5;
/** Only the first minute is analysed: plenty for a stable median, and quick. */
const MAX_PROFILE_SECONDS = 60;

export class ClipTooShort extends Error {
  override name = "ClipTooShort";
  constructor(readonly seconds: number) {
    super(
      `The clip is ${seconds.toFixed(1)} s long. Use at least ${MIN_PROFILE_SECONDS} seconds of normal speech.`,
    );
  }
}

export interface MeasuredProfile {
  medianPitchHz: number;
  loudnessLufs: number;
  spectralTiltDbPerOctave: number;
  durationSec: number;
}

function biquad(x: Float32Array, b: readonly number[], a: readonly number[]): Float32Array {
  const y = new Float32Array(x.length);
  let x1 = 0,
    x2 = 0,
    y1 = 0,
    y2 = 0;
  for (let i = 0; i < x.length; i++) {
    const x0 = x[i]!;
    const y0 = b[0]! * x0 + b[1]! * x1 + b[2]! * x2 - a[0]! * y1 - a[1]! * y2;
    y[i] = y0;
    x2 = x1;
    x1 = x0;
    y2 = y1;
    y1 = y0;
  }
  return y;
}

/** Integrated loudness per ITU-R BS.1770-4: K-weighting, 400 ms blocks, two gates. 48 kHz only. */
export function integratedLoudness(samples: Float32Array): number {
  const shelf = biquad(
    samples,
    [1.53512485958697, -2.69169618940638, 1.19839281085285],
    [-1.69065929318241, 0.73248077421585],
  );
  const k = biquad(shelf, [1, -2, 1], [-1.99004745483398, 0.99007225036621]);
  const block = Math.round(0.4 * OUTPUT_RATE);
  const step = Math.round(0.1 * OUTPUT_RATE);
  const powers: number[] = [];
  for (let start = 0; start + block <= k.length; start += step) {
    let sum = 0;
    for (let i = start; i < start + block; i++) sum += k[i]! * k[i]!;
    powers.push(sum / block);
  }
  const lufs = (z: number) => -0.691 + 10 * Math.log10(z);
  const mean = (zs: number[]) => zs.reduce((s, z) => s + z, 0) / zs.length;
  const absolute = powers.filter((z) => z > 0 && lufs(z) > -70);
  if (!absolute.length) return -Infinity;
  const relativeGate = lufs(mean(absolute)) - 10;
  const gated = absolute.filter((z) => lufs(z) > relativeGate);
  return lufs(mean(gated));
}

/** Frames loud enough to be speech: within 30 dB of the loud end, and above -50 dBFS. */
function speechGate(rmsDb: number[]): (db: number) => boolean {
  const sorted = [...rmsDb].sort((a, b) => a - b);
  const loud = sorted[Math.floor(sorted.length * 0.95)] ?? -Infinity;
  const floor = Math.max(loud - 30, -50);
  return (db) => db > floor;
}

const rmsDb = (x: Float32Array, start: number, length: number) => {
  let sum = 0;
  for (let i = start; i < start + length; i++) sum += x[i]! * x[i]!;
  return 10 * Math.log10(sum / length + 1e-12);
};

/** Median fundamental frequency of the voiced frames, by YIN (de Cheveigné and Kawahara, 2002). */
export function medianPitch(samples: Float32Array): number {
  // 16 kHz is plenty for 60–400 Hz; average three samples as a simple low-pass.
  const rate = OUTPUT_RATE / 3;
  const x = new Float32Array(Math.floor(samples.length / 3));
  for (let i = 0; i < x.length; i++)
    x[i] = (samples[i * 3]! + samples[i * 3 + 1]! + samples[i * 3 + 2]!) / 3;
  const W = Math.round(0.04 * rate);
  const hop = Math.round(0.01 * rate);
  const tauMin = Math.floor(rate / 400);
  const tauMax = Math.ceil(rate / 60);
  const starts: number[] = [];
  for (let s = 0; s + W + tauMax < x.length; s += hop) starts.push(s);
  const levels = starts.map((s) => rmsDb(x, s, W));
  const speech = speechGate(levels);
  const d = new Float64Array(tauMax + 1);
  const pitches: number[] = [];
  starts.forEach((s, f) => {
    if (!speech(levels[f]!)) return;
    for (let tau = 1; tau <= tauMax; tau++) {
      let sum = 0;
      for (let j = 0; j < W; j++) {
        const diff = x[s + j]! - x[s + j + tau]!;
        sum += diff * diff;
      }
      d[tau] = sum;
    }
    // Cumulative mean normalised difference.
    let running = 0;
    const cmnd = new Float64Array(tauMax + 1);
    cmnd[0] = 1;
    for (let tau = 1; tau <= tauMax; tau++) {
      running += d[tau]!;
      cmnd[tau] = running > 0 ? (d[tau]! * tau) / running : 1;
    }
    let best = -1;
    for (let tau = tauMin; tau <= tauMax; tau++) {
      if (cmnd[tau]! < 0.15) {
        while (tau + 1 <= tauMax && cmnd[tau + 1]! < cmnd[tau]!) tau++;
        best = tau;
        break;
      }
    }
    if (best < 0) return;
    // Parabolic interpolation around the dip.
    const a = cmnd[best - 1] ?? cmnd[best]!;
    const b = cmnd[best]!;
    const c = cmnd[best + 1] ?? cmnd[best]!;
    const denom = a - 2 * b + c;
    const shift = denom !== 0 ? (0.5 * (a - c)) / denom : 0;
    pitches.push(rate / (best + shift));
  });
  if (!pitches.length) return 0;
  pitches.sort((p, q) => p - q);
  return pitches[Math.floor(pitches.length / 2)]!;
}

function fft(re: Float64Array, im: Float64Array) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j]!, re[i]!];
      [im[i], im[j]] = [im[j]!, im[i]!];
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const angle = (-2 * Math.PI) / len;
    for (let i = 0; i < n; i += len) {
      for (let k = 0; k < len / 2; k++) {
        const wr = Math.cos(angle * k);
        const wi = Math.sin(angle * k);
        const ar = re[i + k + len / 2]!;
        const ai = im[i + k + len / 2]!;
        const tr = ar * wr - ai * wi;
        const ti = ar * wi + ai * wr;
        re[i + k + len / 2] = re[i + k]! - tr;
        im[i + k + len / 2] = im[i + k]! - ti;
        re[i + k] = re[i + k]! + tr;
        im[i + k] = im[i + k]! + ti;
      }
    }
  }
}

/**
 * The slope of the long-term spectrum in dB per octave, from third-octave bands between
 * 125 Hz and 8 kHz. Breathy or hushed delivery tilts down more steeply than full voice.
 */
export function spectralTilt(samples: Float32Array): number {
  const N = 2048;
  const window = Float64Array.from(
    { length: N },
    (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N),
  );
  const starts: number[] = [];
  for (let s = 0; s + N <= samples.length; s += N) starts.push(s);
  const levels = starts.map((s) => rmsDb(samples, s, N));
  const speech = speechGate(levels);
  const power = new Float64Array(N / 2);
  let frames = 0;
  starts.forEach((s, f) => {
    if (!speech(levels[f]!)) return;
    const re = new Float64Array(N);
    const im = new Float64Array(N);
    for (let i = 0; i < N; i++) re[i] = samples[s + i]! * window[i]!;
    fft(re, im);
    for (let k = 0; k < N / 2; k++) power[k] = power[k]! + re[k]! * re[k]! + im[k]! * im[k]!;
    frames++;
  });
  if (!frames) return 0;
  const xs: number[] = [];
  const ys: number[] = [];
  for (let band = -9; band <= 9; band++) {
    const centre = 1000 * 2 ** (band / 3);
    const lo = Math.ceil((centre * 2 ** (-1 / 6) * N) / OUTPUT_RATE);
    const hi = Math.floor((centre * 2 ** (1 / 6) * N) / OUTPUT_RATE);
    let sum = 0;
    let count = 0;
    for (let k = Math.max(1, lo); k <= hi; k++) {
      sum += power[k]!;
      count++;
    }
    if (!count || sum <= 0) continue;
    xs.push(Math.log2(centre));
    ys.push(10 * Math.log10(sum / count));
  }
  const mx = xs.reduce((s, v) => s + v, 0) / xs.length;
  const my = ys.reduce((s, v) => s + v, 0) / ys.length;
  let num = 0;
  let den = 0;
  xs.forEach((x, i) => {
    num += (x - mx) * (ys[i]! - my);
    den += (x - mx) ** 2;
  });
  return den ? num / den : 0;
}

const round = (n: number, places: number) => Number(n.toFixed(places));

/** Measures pitch, loudness and tilt from 48 kHz mono samples (F05-T05). */
export function measureProfile(samples: Float32Array): MeasuredProfile {
  const durationSec = samples.length / OUTPUT_RATE;
  if (durationSec < MIN_PROFILE_SECONDS) throw new ClipTooShort(durationSec);
  const clip = samples.subarray(0, MAX_PROFILE_SECONDS * OUTPUT_RATE);
  return {
    medianPitchHz: round(medianPitch(clip), 1),
    loudnessLufs: round(integratedLoudness(clip), 1),
    spectralTiltDbPerOctave: round(spectralTilt(clip), 2),
    durationSec: round(durationSec, 2),
  };
}

/** Decodes any audio file ffmpeg can read, then measures it. */
export async function measureClip(bytes: Buffer, signal?: AbortSignal): Promise<MeasuredProfile> {
  const wav = parseWav(await toWav48kMono({ kind: "file", bytes }, signal ? { signal } : {}));
  return measureProfile(pcm16ToFloat(wav.data));
}
