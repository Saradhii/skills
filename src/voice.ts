// Voice-over for the red "ancient" line of each skill. The clips were generated with ElevenLabs
// (voice "Enchantress") and live in public/audio/<skill id>.mp3. They play through a small
// Web Audio chain to fit the theme: slightly lower pitch, a long stone-hall reverb and a faint
// whispered double.

const RATE = 0.94;     // < 1 lowers the pitch a little (and slows it slightly)
const WET = 0.32;      // reverb level
const WHISPER = 0.14;  // level of the airy doubled layer

interface Engine { ctx: AudioContext; master: GainNode; reverb: ConvolverNode }
interface Layer { src: AudioBufferSourceNode; gain: GainNode }

let engine: Engine | null = null;
const buffers = new Map<string, Promise<AudioBuffer>>();
let playing: Layer[] = [];

function setup(): Engine {
  if (engine) return engine;
  const ctx = new AudioContext();
  const master = ctx.createGain();
  master.gain.value = 0.95;
  master.connect(ctx.destination);
  // synthetic impulse response: decaying noise, roughly a large stone hall
  const len = Math.floor(ctx.sampleRate * 3.2);
  const ir = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = ir.getChannelData(ch);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3.2);
  }
  const reverb = ctx.createConvolver();
  reverb.buffer = ir;
  const wet = ctx.createGain();
  wet.gain.value = WET;
  reverb.connect(wet).connect(master);
  return (engine = { ctx, master, reverb });
}

function load(id: string): Promise<AudioBuffer> {
  const { ctx } = setup();
  let buf = buffers.get(id);
  if (!buf) {
    buf = fetch(`audio/${id}.mp3`)
      .then((r) => {
        if (!r.ok) throw new Error(`audio/${id}.mp3: HTTP ${r.status}`);
        return r.arrayBuffer();
      })
      .then((a) => ctx.decodeAudioData(a));
    buf.catch(() => buffers.delete(id)); // allow a retry after a failed load
    buffers.set(id, buf);
  }
  return buf;
}

/** Preload a clip; resolves to its playback duration in seconds (after the pitch change). */
export async function prepare(id: string): Promise<number> {
  const buf = await load(id);
  return buf.duration / RATE;
}

/** Fade out whatever is playing. */
export function stop(fade = 0.35): void {
  if (!engine) return;
  const t = engine.ctx.currentTime;
  for (const { src, gain } of playing) {
    gain.gain.cancelScheduledValues(t);
    gain.gain.setValueAtTime(gain.gain.value, t);
    gain.gain.linearRampToValueAtTime(0, t + fade);
    try { src.stop(t + fade + 0.05); } catch { /* already stopped */ }
  }
  playing = [];
}

/** Play a clip now. Call from (or after) a user gesture so the browser allows audio. */
export async function play(id: string, onEnd?: () => void): Promise<void> {
  const buf = await load(id);
  const { ctx, master, reverb } = setup();
  if (ctx.state === 'suspended') await ctx.resume();
  stop(0.1);
  const t = ctx.currentTime + 0.02;
  const layer = (rate: number, level: number, filter?: AudioNode): AudioBufferSourceNode => {
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = rate;
    const gain = ctx.createGain();
    gain.gain.value = level;
    const out = filter ? (src.connect(filter), filter) : src;
    out.connect(gain);
    gain.connect(master);
    gain.connect(reverb);
    src.start(t + (filter ? 0.025 : 0));
    playing.push({ src, gain });
    return src;
  };
  const main = layer(RATE, 1); // main voice
  main.onended = () => {
    if (playing.some((p) => p.src === main)) { playing = []; onEnd?.(); }
  };
  const hp = ctx.createBiquadFilter();
  hp.type = 'highpass';
  hp.frequency.value = 2200;
  layer(RATE * 1.004, WHISPER, hp); // airy whispered double
}
