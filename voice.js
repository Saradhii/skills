// Voice-over for the red "ancient" line. Clips were generated with ElevenLabs (voice: Enchantress,
// model eleven_v4) and live in audio/<skill id>.mp3. Played through a small Web Audio chain to
// fit the theme: slightly lower pitch, a long stone-hall reverb and a faint whispered double.
const RATE = 0.94;          // < 1 lowers the pitch a little (and slows it slightly)
const WET = 0.32;           // reverb level
const WHISPER = 0.14;       // level of the airy doubled layer

let ctx = null, master = null, reverb = null;
const buffers = new Map();
let playing = [];

function setup() {
  if (ctx) return;
  ctx = new (window.AudioContext || window.webkitAudioContext)();
  master = ctx.createGain(); master.gain.value = 0.95; master.connect(ctx.destination);
  // synthetic impulse response: decaying noise ≈ a large stone hall
  const len = Math.floor(ctx.sampleRate * 3.2), ir = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = ir.getChannelData(ch);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3.2);
  }
  reverb = ctx.createConvolver(); reverb.buffer = ir;
  const wet = ctx.createGain(); wet.gain.value = WET;
  reverb.connect(wet).connect(master);
}

async function load(id) {
  setup();
  if (!buffers.has(id)) {
    buffers.set(id, fetch(`audio/${id}.mp3`).then((r) => r.arrayBuffer()).then((a) => ctx.decodeAudioData(a)));
  }
  return buffers.get(id);
}

/** Preload a clip; resolves to its playback duration in seconds (after the pitch change). */
export async function prepare(id) {
  const buf = await load(id);
  return buf.duration / RATE;
}

export function stop(fade = 0.35) {
  if (!ctx) return;
  const t = ctx.currentTime;
  for (const { src, gain } of playing) {
    gain.gain.cancelScheduledValues(t);
    gain.gain.setValueAtTime(gain.gain.value, t);
    gain.gain.linearRampToValueAtTime(0, t + fade);
    try { src.stop(t + fade + 0.05); } catch {}
  }
  playing = [];
}

/** Play a clip now. Call from (or after) a user gesture so the browser allows audio. */
export async function play(id, onEnd) {
  const buf = await load(id);
  if (ctx.state === 'suspended') await ctx.resume();
  stop(0.1);
  const t = ctx.currentTime + 0.02;
  const voice = (rate, level, filter) => {
    const src = ctx.createBufferSource(); src.buffer = buf; src.playbackRate.value = rate;
    const gain = ctx.createGain(); gain.gain.value = level;
    let node = src;
    if (filter) { node.connect(filter); node = filter; }
    node.connect(gain); gain.connect(master); gain.connect(reverb);
    src.start(t + (filter ? 0.025 : 0));
    playing.push({ src, gain });
  };
  voice(RATE, 1, null);                                   // main voice
  const main = playing[playing.length - 1].src;
  main.onended = () => { if (playing.some((p) => p.src === main)) { playing = []; onEnd && onEnd(); } };
  const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 2200;
  voice(RATE * 1.004, WHISPER, hp);                       // airy whispered double
}

/** Unlock audio inside a user gesture (first click), so later playback isn't blocked. */
export function unlock() { setup(); if (ctx.state === 'suspended') ctx.resume(); }

/** For debugging: audio engine state and how many layers are currently playing. */
export function status() { return { state: ctx ? ctx.state : 'not started', layers: playing.length }; }
