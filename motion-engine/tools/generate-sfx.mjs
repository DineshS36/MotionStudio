import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT_DIR = path.resolve(__dirname, "..", "public", "sfx");
const SAMPLE_RATE = 44100;

/**
 * Deterministic 32-bit PRNG (Mulberry32) seeded from string so WAV bytes are
 * 100% reproducible across platforms without Math.random().
 */
function createRng(seedStr) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < seedStr.length; i++) {
    h ^= seedStr.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return function next() {
    h += 0x6d2b79f5;
    let t = Math.imul(h ^ (h >>> 15), 1 | h);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Encodes a mono Float32 [-1, 1] buffer into a standard 16-bit PCM WAV file.
 */
function encodeWavMono16(samples, sampleRate = SAMPLE_RATE) {
  const numSamples = samples.length;
  const dataBytes = numSamples * 2;
  const buffer = Buffer.alloc(44 + dataBytes);

  buffer.write("RIFF", 0);
  buffer.writeUInt32LE(36 + dataBytes, 4);
  buffer.write("WAVE", 8);
  buffer.write("fmt ", 12);
  buffer.writeUInt32LE(16, 16); // PCM chunk size
  buffer.writeUInt16LE(1, 20); // AudioFormat = 1 (PCM)
  buffer.writeUInt16LE(1, 22); // NumChannels = 1 (Mono)
  buffer.writeUInt32LE(sampleRate, 24);
  buffer.writeUInt32LE(sampleRate * 2, 28); // ByteRate
  buffer.writeUInt16LE(2, 32); // BlockAlign
  buffer.writeUInt16LE(16, 34); // BitsPerSample
  buffer.write("data", 36);
  buffer.writeUInt32LE(dataBytes, 40);

  for (let i = 0; i < numSamples; i++) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    const intSample = Math.round(clamped * 32767);
    buffer.writeInt16LE(intSample, 44 + i * 2);
  }
  return buffer;
}

function synthWhipWhoosh() {
  const durationSec = 0.42;
  const total = Math.floor(SAMPLE_RATE * durationSec);
  const samples = new Float32Array(total);
  const rng = createRng("whip-whoosh");

  let lp = 0;
  let hp = 0;
  let prevNoise = 0;
  for (let i = 0; i < total; i++) {
    const t = i / SAMPLE_RATE;
    const norm = t / durationSec;
    // Asymmetric fast-attack / smooth-tail envelope peaking around 32%
    const env =
      norm < 0.32
        ? Math.pow(norm / 0.32, 1.4)
        : Math.pow(1 - (norm - 0.32) / 0.68, 2.0);

    const white = rng() * 2 - 1;
    // Dynamic resonant sweep (320Hz -> 2400Hz -> 450Hz)
    const centerHz = 320 + Math.sin(Math.PI * norm) * 2080;
    const alphaLp = Math.min(0.95, (2 * Math.PI * centerHz) / SAMPLE_RATE);
    lp += alphaLp * (white - lp);
    hp = 0.92 * (hp + lp - prevNoise);
    prevNoise = lp;

    // Subtle tonal air core
    const airCore = Math.sin(2 * Math.PI * (140 + 240 * Math.sin(Math.PI * norm)) * t) * 0.12;
    samples[i] = Math.tanh((hp * 1.45 + airCore) * env * 0.85);
  }
  return samples;
}

function synthImpactSub() {
  const durationSec = 0.48;
  const total = Math.floor(SAMPLE_RATE * durationSec);
  const samples = new Float32Array(total);
  const rng = createRng("impact-sub");

  let phase = 0;
  for (let i = 0; i < total; i++) {
    const t = i / SAMPLE_RATE;
    // Pitch drops rapidly from 145Hz -> 44Hz
    const freq = 44 + 101 * Math.exp(-t * 26);
    phase += (2 * Math.PI * freq) / SAMPLE_RATE;

    const bodyEnv = Math.exp(-t * 8.2) * Math.min(1, t / 0.004);
    const clickEnv = Math.exp(-t * 160);
    const subBody = Math.sin(phase) * 0.85 + Math.sin(phase * 2) * 0.18;
    const transient = ((rng() * 2 - 1) * 0.35 + Math.sin(2 * Math.PI * 1250 * t) * 0.4) * clickEnv;

    samples[i] = Math.tanh((subBody * bodyEnv + transient) * 0.95);
  }
  return samples;
}

function synthCounterTick() {
  const durationSec = 0.045;
  const total = Math.floor(SAMPLE_RATE * durationSec);
  const samples = new Float32Array(total);
  const rng = createRng("counter-tick");

  for (let i = 0; i < total; i++) {
    const t = i / SAMPLE_RATE;
    const env = Math.exp(-t * 135) * Math.min(1, t / 0.0008);
    const ping =
      Math.sin(2 * Math.PI * 1950 * t) * 0.55 +
      Math.sin(2 * Math.PI * 3420 * t) * 0.25;
    const snap = (rng() * 2 - 1) * 0.28 * Math.exp(-t * 280);
    samples[i] = Math.tanh((ping + snap) * env * 0.85);
  }
  return samples;
}

function synthWipeShimmer() {
  const durationSec = 0.46;
  const total = Math.floor(SAMPLE_RATE * durationSec);
  const samples = new Float32Array(total);
  const rng = createRng("wipe-shimmer");

  const freqs = [587.33, 880.0, 1174.66, 1760.0]; // D5, A5, D6, A6 open fifth shimmer
  let lp = 0;

  for (let i = 0; i < total; i++) {
    const t = i / SAMPLE_RATE;
    const norm = t / durationSec;
    const env = Math.sin(Math.PI * norm) * Math.exp(-norm * 1.4);

    let chord = 0;
    for (let k = 0; k < freqs.length; k++) {
      const glide = 1 + 0.015 * Math.sin(norm * Math.PI * 2 + k);
      chord += Math.sin(2 * Math.PI * freqs[k] * glide * t) * (0.25 / (k * 0.5 + 1));
    }

    const white = rng() * 2 - 1;
    lp += 0.22 * (white - lp);
    samples[i] = Math.tanh((chord * 0.85 + lp * 0.28) * env * 0.9);
  }
  return samples;
}

/**
 * Applies a clean 4ms fade-in and fade-out envelope (plus DC-offset removal)
 * so PCM WAV triggers never click on frame boundaries.
 */
function applyCleanEnvelope(samples, fadeMs = 4) {
  const fadeSamples = Math.max(1, Math.floor((fadeMs / 1000) * SAMPLE_RATE));
  let sum = 0;
  for (let i = 0; i < samples.length; i++) sum += samples[i];
  const mean = sum / Math.max(1, samples.length);

  for (let i = 0; i < samples.length; i++) {
    let val = samples[i] - mean;
    if (i < fadeSamples) {
      val *= i / fadeSamples;
    } else if (i >= samples.length - fadeSamples) {
      val *= (samples.length - 1 - i) / fadeSamples;
    }
    samples[i] = val;
  }
  return samples;
}

function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });

  const assets = [
    { name: "whip-whoosh.wav", synth: synthWhipWhoosh },
    { name: "impact-sub.wav", synth: synthImpactSub },
    { name: "counter-tick.wav", synth: synthCounterTick },
    { name: "wipe-shimmer.wav", synth: synthWipeShimmer },
  ];

  for (const asset of assets) {
    const samples = applyCleanEnvelope(asset.synth(), 4);
    const wav = encodeWavMono16(samples);
    const outPath = path.join(OUT_DIR, asset.name);
    fs.writeFileSync(outPath, wav);
    console.log(`Generated ${path.relative(process.cwd(), outPath)} (${wav.length} bytes)`);
  }
}

main();
