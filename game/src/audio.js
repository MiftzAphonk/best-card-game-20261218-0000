// audio.js — every sound is synthesized with WebAudio: no audio files.
// A soft pentatonic music loop under card snaps, chimes and drum hits.

let ctx = null;
let master = null;
let musicGain = null;
let soundOn = true;
let musicOn = true;
let musicTimer = null;
let step = 0;

function ensureContext() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return ctx; }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  ctx = new AC();
  master = ctx.createGain(); master.gain.value = 0.5; master.connect(ctx.destination);
  musicGain = ctx.createGain(); musicGain.gain.value = 0.16; musicGain.connect(master);
  return ctx;
}

function tone(freq, { type = 'sine', dur = 0.25, vol = 0.3, slideTo = null, delay = 0, dest = null } = {}) {
  if (!ensureContext() || !soundOn) return;
  const t = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
  gain.gain.setValueAtTime(0, t);
  gain.gain.linearRampToValueAtTime(vol, t + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  osc.connect(gain); gain.connect(dest || master);
  osc.start(t); osc.stop(t + dur + 0.05);
}

function noise({ dur = 0.18, vol = 0.25, freq = 900, delay = 0 } = {}) {
  if (!ensureContext() || !soundOn) return;
  const t = ctx.currentTime + delay;
  const len = Math.max(1, Math.floor(ctx.sampleRate * dur));
  const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = ctx.createBufferSource(); src.buffer = buffer;
  const filter = ctx.createBiquadFilter(); filter.type = 'bandpass'; filter.frequency.value = freq;
  const gain = ctx.createGain(); gain.gain.value = vol;
  src.connect(filter); filter.connect(gain); gain.connect(master);
  src.start(t);
}

export const sfx = {
  draw() { noise({ dur: 0.12, vol: 0.12, freq: 2400 }); },
  play() { noise({ dur: 0.1, vol: 0.3, freq: 700 }); tone(196, { type: 'triangle', dur: 0.22, vol: 0.35 }); },
  spell() { tone(880, { dur: 0.35, vol: 0.2, slideTo: 1760 }); tone(1320, { dur: 0.3, vol: 0.12, delay: 0.07 }); },
  attack() { noise({ dur: 0.16, vol: 0.35, freq: 500 }); tone(110, { type: 'sawtooth', dur: 0.18, vol: 0.18, slideTo: 55 }); },
  hurt() { tone(220, { type: 'square', dur: 0.16, vol: 0.14, slideTo: 110 }); },
  death() { noise({ dur: 0.4, vol: 0.3, freq: 300 }); tone(160, { type: 'triangle', dur: 0.45, vol: 0.3, slideTo: 40 }); },
  heal() { [523, 659, 784].forEach((f, i) => tone(f, { dur: 0.3, vol: 0.16, delay: i * 0.09 })); },
  kindle() { [784, 988, 1175, 1568].forEach((f, i) => tone(f, { type: 'triangle', dur: 0.28, vol: 0.15, delay: i * 0.06 })); },
  select() { tone(660, { type: 'triangle', dur: 0.09, vol: 0.12 }); },
  error() { tone(174, { type: 'square', dur: 0.14, vol: 0.1 }); },
  turn() { tone(392, { type: 'triangle', dur: 0.2, vol: 0.18 }); tone(587, { type: 'triangle', dur: 0.26, vol: 0.18, delay: 0.1 }); },
  win() { [523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, { type: 'triangle', dur: 0.55, vol: 0.24, delay: i * 0.14 })); },
  lose() { [392, 330, 262, 196].forEach((f, i) => tone(f, { type: 'triangle', dur: 0.6, vol: 0.22, delay: i * 0.2 })); },
};

// A slow ember-lit loop: low root notes with sparse pentatonic plucks.
const ROOTS = [110, 87.3, 98, 130.8];                 // A2 F2 G2 C3
const PLUCKS = [440, 523.25, 587.33, 659.25, 783.99, 880];
function musicStep() {
  if (!musicOn || !ctx) return;
  const bar = Math.floor(step / 8) % ROOTS.length;
  if (step % 8 === 0) tone(ROOTS[bar], { type: 'triangle', dur: 2.4, vol: 0.5, dest: musicGain });
  if (step % 8 === 4) tone(ROOTS[bar] * 1.5, { type: 'triangle', dur: 1.6, vol: 0.28, dest: musicGain });
  if (step % 2 === 0 && Math.random() < 0.55) {
    const f = PLUCKS[Math.floor(Math.random() * PLUCKS.length)];
    tone(f, { type: 'sine', dur: 0.9, vol: 0.16, dest: musicGain });
  }
  step += 1;
}
export function startMusic() {
  if (!ensureContext() || musicTimer) return;
  musicTimer = setInterval(musicStep, 430);
}
export function setSound(on) { soundOn = on; }
export function setMusic(on) { musicOn = on; if (on) startMusic(); }
export const audioState = () => ({ soundOn, musicOn });
