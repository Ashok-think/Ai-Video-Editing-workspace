// Synthesises LayerStage's sound effects (no samples from anywhere: our own, CC0).
//   node scripts/make-sfx.mjs
import { writeFile } from "node:fs/promises";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "../packages/sfx");
const RATE = 44100;
let seed = 7;
const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;

/** One-pole low-pass with a cutoff that may change over time. */
function lowpass(x, cutoff) {
  const y = new Float32Array(x.length);
  let v = 0;
  for (let i = 0; i < x.length; i++) {
    const c = typeof cutoff === "function" ? cutoff(i / x.length) : cutoff;
    const a = 1 - Math.exp((-2 * Math.PI * c) / RATE);
    v += a * (x[i] - v);
    y[i] = v;
  }
  return y;
}
const highpass = (x, c) => {
  const lp = lowpass(x, c);
  return x.map((v, i) => v - lp[i]);
};
const noise = (n) => Float32Array.from({ length: n }, rand);
const env = (n, f) => Float32Array.from({ length: n }, (_, i) => f(i / n));
const mul = (a, b) => a.map((v, i) => v * b[i]);
const add = (...xs) => xs[0].map((_, i) => xs.reduce((s, x) => s + (x[i] ?? 0), 0));
function normalise(x, peak = 0.8) {
  const m = x.reduce((a, v) => Math.max(a, Math.abs(v)), 0) || 1;
  return x.map((v) => (v / m) * peak);
}
const sec = (s) => Math.round(s * RATE);

const SOUNDS = {
  whoosh: { label: "Whoosh", category: "transition", make: () => { const n = sec(0.9); return normalise(mul(lowpass(highpass(noise(n), 300), (t) => 400 + 5200 * Math.sin(Math.PI * t)), env(n, (t) => Math.sin(Math.PI * t) ** 2))); } },
  "whoosh-fast": { label: "Fast whoosh", category: "transition", make: () => { const n = sec(0.45); return normalise(mul(lowpass(highpass(noise(n), 500), (t) => 800 + 7000 * t), env(n, (t) => Math.sin(Math.PI * t ** 0.7) ** 2))); } },
  impact: { label: "Impact", category: "hit", make: () => { const n = sec(1.6); const boom = env(n, (t) => Math.sin(2 * Math.PI * (55 * t * 1.6 - 30 * (t * 1.6) ** 2 / 2)) * Math.exp(-t * 5)); const crack = mul(lowpass(noise(n), 3000), env(n, (t) => Math.exp(-t * 40))); return normalise(add(boom, crack.map((v) => v * 0.6))); } },
  riser: { label: "Riser", category: "build-up", make: () => { const n = sec(2.4); let ph = 0; const tone = env(n, (t) => { ph += (2 * Math.PI * (180 + 900 * t * t)) / RATE; return Math.sin(ph) * 0.35; }); const air = mul(lowpass(highpass(noise(n), 800), (t) => 600 + 9000 * t * t), env(n, (t) => t ** 2)); return normalise(mul(add(tone, air), env(n, (t) => Math.min(1, t * 1.5) * (t > 0.97 ? (1 - t) / 0.03 : 1)))); } },
  pop: { label: "Pop", category: "ui", make: () => { const n = sec(0.18); let ph = 0; return normalise(env(n, (t) => { ph += (2 * Math.PI * (900 - 600 * t)) / RATE; return Math.sin(ph) * Math.exp(-t * 18); })); } },
  click: { label: "Click", category: "ui", make: () => { const n = sec(0.06); return normalise(mul(highpass(noise(n), 2000), env(n, (t) => Math.exp(-t * 60))), 0.6); } },
  glitch: { label: "Glitch", category: "transition", make: () => { const n = sec(0.42); const out = new Float32Array(n); let hold = 0; let v = 0; for (let i = 0; i < n; i++) { if (hold-- <= 0) { hold = Math.floor(Math.abs(rand()) * 400) + 30; v = rand() * (Math.abs(rand()) > 0.5 ? 1 : 0.2); } out[i] = v * (Math.sin(i / 7) > 0 ? 1 : -1); } return normalise(mul(out, env(n, (t) => (t < 0.9 ? 1 : (1 - t) * 10))), 0.55); } },
  "swoosh-down": { label: "Swoosh down", category: "transition", make: () => { const n = sec(0.7); return normalise(mul(lowpass(highpass(noise(n), 200), (t) => 6000 - 5400 * t), env(n, (t) => Math.sin(Math.PI * t) ** 1.5))); } },
};

function wav(samples) {
  const data = Buffer.alloc(samples.length * 2);
  samples.forEach((v, i) => data.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(v * 32767))), i * 2));
  const h = Buffer.alloc(44);
  h.write("RIFF", 0); h.writeUInt32LE(36 + data.length, 4); h.write("WAVE", 8); h.write("fmt ", 12);
  h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22); h.writeUInt32LE(RATE, 24); h.writeUInt32LE(RATE * 2, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34);
  h.write("data", 36); h.writeUInt32LE(data.length, 40);
  return Buffer.concat([h, data]);
}

const catalog = [];
for (const [id, s] of Object.entries(SOUNDS)) {
  const samples = s.make();
  const bytes = wav(samples);
  await writeFile(path.join(root, "files", `${id}.wav`), bytes);
  catalog.push({ id, label: s.label, category: s.category, file: `files/${id}.wav`, seconds: Math.round((samples.length / RATE) * 1000) / 1000, bytes: bytes.length });
  console.log(id, bytes.length);
}
await writeFile(path.join(root, "catalog.json"), JSON.stringify(catalog, null, 2) + "\n");
