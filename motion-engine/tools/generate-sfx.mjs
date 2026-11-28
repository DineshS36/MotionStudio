import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT_DIR = path.resolve(__dirname, "..", "public", "sfx");
const SAMPLE_RATE = 44100;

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

function encodeWavMono16(samples, sampleRate = SAMPLE_RATE) {
  const numSamples = samples.length;
  const dataBytes = numSamples * 2;
  const buffer = Buffer.alloc(44 + dataBytes);

  buffer.write("RIFF", 0);
  buffer.writeUInt32LE(36 + dataBytes, 4);
  buffer.write("WAVE", 8);
  buffer.write("fmt ", 12);
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(1, 20);
  buffer.writeUInt16LE(1, 22);
  buffer.writeUInt32LE(sampleRate, 24);
  buffer.writeUInt32LE(sampleRate * 2, 28);
  buffer.writeUInt16LE(2, 32);
  buffer.writeUInt16LE(16, 34);
  buffer.write("data", 36);
  buffer.writeUInt32LE(dataBytes, 40);

  for (let i = 0; i < numSamples; i++) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    buffer.writeInt16LE(Math.round(clamped * 32767), 44 + i * 2);
  }
  return buffer;
}

/**
 * Removes DC offset, applies 4ms anti-click fade-in/out, and normalizes peak
 * to target dBFS (e.g., -1.0 dBFS -> ~0.891).
 */
function masterPeak(samples, targetDbfs = -1.0, fadeMs = 4) {
  const fadeSamples = Math.max(1, Math.floor((fadeMs / 1000) * SAMPLE_RATE));
  let sum = 0;
  for (let i = 0; i < samples.length; i++) sum += samples[i];
  const mean = sum / Math.max(1, samples.length);

  let peak = 0;
  for (let i = 0; i < samples.length; i++) {
    let val = samples[i] - mean;
    if (i < fadeSamples) {
      val *= i / fadeSamples;
    } else if (i >= samples.length - fadeSamples) {
      val *= (samples.length - 1 - i) / fadeSamples;
    }
    samples[i] = val;
    const abs = Math.abs(val);
    if (abs > peak) peak = abs;
  }

  const targetAmp = Math.pow(10, targetDbfs / 20);
  if (peak > 1e-6) {
    const gain = targetAmp / peak;
    for (let i = 0; i < samples.length; i++) {
      samples[i] = Math.max(-0.99, Math.min(0.99, samples[i] * gain));
    }
  }
  return samples;
}

/**
 * Normalizes RMS to target dBFS (e.g., -14.0 dBFS) with soft-clip ceiling at -1.5 dBFS.
 */
function masterRms(samples, targetRmsDbfs = -14.0, fadeMs = 4) {
  const fadeSamples = Math.max(1, Math.floor((fadeMs / 1000) * SAMPLE_RATE));
  let sq = 0;
  for (let i = 0; i < samples.length; i++) {
    sq += samples[i] * samples[i];
  }
  const rms = Math.sqrt(sq / Math.max(1, samples.length));
  const targetRms = Math.pow(10, targetRmsDbfs / 20);
  const gain = rms > 1e-6 ? targetRms / rms : 1;

  for (let i = 0; i < samples.length; i++) {
    let val = Math.tanh(samples[i] * gain * 0.95) * 0.92;
    if (i < fadeSamples) {
      val *= i / fadeSamples;
    } else if (i >= samples.length - fadeSamples) {
      val *= (samples.length - 1 - i) / fadeSamples;
    }
    samples[i] = val;
  }
  return samples;
}

function synthWhipWhoosh() {
  const durationSec = 0.42;
  const total = Math.floor(SAMPLE_RATE * durationSec);
  const samples = new Float32Array(total);
  const rng = createRng("whip-whoosh-v2");

  let lp = 0;
  let hp = 0;
  let prevLp = 0;
  for (let i = 0; i < total; i++) {
    const t = i / SAMPLE_RATE;
    const norm = t / durationSec;
    const env =
      norm < 0.3
        ? Math.pow(norm / 0.3, 1.3)
        : Math.pow(1 - (norm - 0.3) / 0.7, 1.8);

    const white = rng() * 2 - 1;
    const centerHz = 280 + Math.sin(Math.PI * norm) * 2600;
    const alpha = Math.min(0.95, (2 * Math.PI * centerHz) / SAMPLE_RATE);
    lp += alpha * (white - lp);
    hp = 0.9 * (hp + lp - prevLp);
    prevLp = lp;

    const body =
      Math.sin(2 * Math.PI * (110 + 190 * Math.sin(Math.PI * norm)) * t) * 0.32;
    samples[i] = Math.tanh((hp * 1.6 + body) * env * 1.2);
  }
  return masterPeak(samples, -1.0);
}

function synthWipeShimmer() {
  const durationSec = 0.46;
  const total = Math.floor(SAMPLE_RATE * durationSec);
  const samples = new Float32Array(total);
  const rng = createRng("wipe-shimmer-v2");

  const freqs = [587.33, 880.0, 1174.66, 1760.0, 2349.32];
  let lp = 0;
  for (let i = 0; i < total; i++) {
    const t = i / SAMPLE_RATE;
    const norm = t / durationSec;
    const env = Math.sin(Math.PI * norm) * Math.exp(-norm * 1.1);

    let chord = 0;
    for (let k = 0; k < freqs.length; k++) {
      const glide = 1 + 0.018 * Math.sin(norm * Math.PI * 2 + k);
      chord +=
        Math.sin(2 * Math.PI * freqs[k] * glide * t) * (0.3 / (k * 0.45 + 1));
    }

    const white = rng() * 2 - 1;
    lp += 0.28 * (white - lp);
    samples[i] = Math.tanh((chord * 1.1 + lp * 0.35) * env * 1.3);
  }
  return masterPeak(samples, -1.0);
}

function synthImpactSub() {
  const durationSec = 0.48;
  const total = Math.floor(SAMPLE_RATE * durationSec);
  const samples = new Float32Array(total);
  const rng = createRng("impact-sub-v2");

  let phase = 0;
  for (let i = 0; i < total; i++) {
    const t = i / SAMPLE_RATE;
    const freq = 38 + 72 * Math.exp(-t * 28);
    phase += (2 * Math.PI * freq) / SAMPLE_RATE;

    const bodyEnv = Math.exp(-t * 7.2) * Math.min(1, t / 0.004);
    const clickEnv = Math.exp(-t * 150);
    const subBody = Math.sin(phase) * 0.9 + Math.sin(phase * 2) * 0.25;
    const transient =
      ((rng() * 2 - 1) * 0.4 + Math.sin(2 * Math.PI * 1400 * t) * 0.45) *
      clickEnv;

    samples[i] = Math.tanh((subBody * bodyEnv + transient) * 1.25);
  }
  return masterPeak(samples, -1.0);
}

function synthCounterTick() {
  const durationSec = 0.045;
  const total = Math.floor(SAMPLE_RATE * durationSec);
  const samples = new Float32Array(total);
  const rng = createRng("counter-tick-v2");

  for (let i = 0; i < total; i++) {
    const t = i / SAMPLE_RATE;
    const env = Math.exp(-t * 130) * Math.min(1, t / 0.0008);
    const ping =
      Math.sin(2 * Math.PI * 2100 * t) * 0.65 +
      Math.sin(2 * Math.PI * 3650 * t) * 0.3;
    const snap = (rng() * 2 - 1) * 0.35 * Math.exp(-t * 260);
    samples[i] = Math.tanh((ping + snap) * env * 1.3);
  }
  return masterPeak(samples, -3.0);
}

function synthUiPop() {
  const durationSec = 0.09;
  const total = Math.floor(SAMPLE_RATE * durationSec);
  const samples = new Float32Array(total);

  let phase = 0;
  for (let i = 0; i < total; i++) {
    const t = i / SAMPLE_RATE;
    const norm = t / durationSec;
    // Crisp creator-style pitch-up bubble/woodblock pop (380Hz -> 920Hz)
    const freq = 380 + 540 * Math.pow(norm, 0.55);
    phase += (2 * Math.PI * freq) / SAMPLE_RATE;
    const env = Math.sin(Math.PI * Math.min(1, norm * 1.15)) * Math.exp(-t * 32);
    samples[i] = (Math.sin(phase) * 0.85 + Math.sin(phase * 2.02) * 0.25) * env;
  }
  return masterPeak(samples, -1.0);
}

function synthRiserSwoosh() {
  const durationSec = 0.65;
  const total = Math.floor(SAMPLE_RATE * durationSec);
  const samples = new Float32Array(total);
  const rng = createRng("riser-swoosh-v2");

  let phase = 0;
  let lp = 0;
  let hp = 0;
  let prevLp = 0;
  for (let i = 0; i < total; i++) {
    const t = i / SAMPLE_RATE;
    const norm = t / durationSec;
    const env = Math.pow(norm, 1.7) * Math.min(1, (1 - norm) / 0.08);

    const freq = 140 + 780 * Math.pow(norm, 2.2);
    phase += (2 * Math.PI * freq) / SAMPLE_RATE;

    const white = rng() * 2 - 1;
    const cutoff = 400 + 3800 * Math.pow(norm, 1.6);
    const alpha = Math.min(0.95, (2 * Math.PI * cutoff) / SAMPLE_RATE);
    lp += alpha * (white - lp);
    hp = 0.9 * (hp + lp - prevLp);
    prevLp = lp;

    samples[i] = Math.tanh((Math.sin(phase) * 0.45 + hp * 1.1) * env * 1.4);
  }
  return masterPeak(samples, -1.0);
}

/**
 * 16.0-second seamlessly loopable dark electronic ambient pulse bed (120 BPM = 32 beats).
 * Integer harmonic cycles at 16s guarantee zero click at the loop seam.
 */
function synthAmbientPulseBed() {
  const durationSec = 16.0;
  const total = Math.floor(SAMPLE_RATE * durationSec);
  const samples = new Float32Array(total);

  // Quantize frequencies to multiples of 1/16 Hz so phase wraps seamlessly at 16.0s
  const quantize = (hz) => Math.round(hz * durationSec) / durationSec;
  const padFreqs = [
    quantize(110.0), // A2
    quantize(164.81), // E3
    quantize(220.0), // A3
    quantize(261.63), // C4
    quantize(329.63), // E4
  ];
  const bassRoot = quantize(55.0); // A1
  const bassFifth = quantize(82.41); // E2

  for (let i = 0; i < total; i++) {
    const t = i / SAMPLE_RATE;
    const beatPos = (t * 2.0) % 1.0; // 120 BPM (2 beats/sec)
    const barIdx = Math.floor(t / 2.0) % 4;
    const bassFreq = barIdx === 2 ? bassFifth : bassRoot;

    // Rhythmic 8th-note sub pulse + soft sidechain pump on quarter beats
    const sidechain = 0.48 + 0.52 * Math.pow(Math.sin(Math.PI * beatPos), 0.7);
    const eighthPos = (t * 4.0) % 1.0;
    const pulseEnv = Math.exp(-eighthPos * 5.2);

    const bass =
      (Math.sin(2 * Math.PI * bassFreq * t) * 0.72 +
        Math.sin(2 * Math.PI * bassFreq * 2 * t) * 0.24) *
      (0.45 + 0.55 * pulseEnv);

    let pad = 0;
    for (let k = 0; k < padFreqs.length; k++) {
      const shimmer = 0.75 + 0.25 * Math.sin(2 * Math.PI * ((k + 1) / durationSec) * t);
      pad += Math.sin(2 * Math.PI * padFreqs[k] * t) * (0.22 / (k * 0.35 + 1)) * shimmer;
    }

    // Subtle high arp tick every half-beat
    const arpFreq = barIdx % 2 === 0 ? quantize(440.0) : quantize(523.25);
    const arp =
      Math.sin(2 * Math.PI * arpFreq * t) *
      Math.exp(-beatPos * 11.0) *
      0.14;

    samples[i] = bass * 0.65 + pad * sidechain * 0.75 + arp;
  }

  return masterRms(samples, -14.0, 4);
}

function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });

  const assets = [
    { name: "whip-whoosh.wav", synth: synthWhipWhoosh },
    { name: "wipe-shimmer.wav", synth: synthWipeShimmer },
    { name: "impact-sub.wav", synth: synthImpactSub },
    { name: "counter-tick.wav", synth: synthCounterTick },
    { name: "ui-pop.wav", synth: synthUiPop },
    { name: "riser-swoosh.wav", synth: synthRiserSwoosh },
    { name: "ambient-pulse-bed.wav", synth: synthAmbientPulseBed },
  ];

  for (const asset of assets) {
    const samples = asset.synth();
    const wav = encodeWavMono16(samples);
    const outPath = path.join(OUT_DIR, asset.name);
    fs.writeFileSync(outPath, wav);
    console.log(
      `Generated ${path.relative(process.cwd(), outPath)} (${wav.length} bytes)`
    );
  }
}

main();
