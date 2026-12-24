// Web Audio 합성 소리. 파일 없음.
let ctx: AudioContext | null = null, out: GainNode, eng: OscillatorNode[] = [], engG: GainNode, engF: BiquadFilterNode, skid: GainNode, wind: GainNode, turbo: GainNode;
export let muted = localStorage.getItem('hangang-race-mute') === '1';
export function setMuted(m: boolean) { muted = m; localStorage.setItem('hangang-race-mute', m ? '1' : '0'); if (ctx) out.gain.setTargetAtTime(m ? 0 : .55, ctx.currentTime, .05); }
function noise(freq: number, type: BiquadFilterType, q = 1) { const b = ctx!.createBuffer(1, ctx!.sampleRate * 2, ctx!.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; const s = ctx!.createBufferSource(), f = ctx!.createBiquadFilter(), g = ctx!.createGain(); s.buffer = b; s.loop = true; f.type = type; f.frequency.value = freq; f.Q.value = q; g.gain.value = 0; s.connect(f).connect(g).connect(out); s.start(); return g; }
export function startAudio() {
  if (ctx) { void ctx.resume(); return; }
  ctx = new AudioContext(); out = ctx.createGain(); out.gain.value = muted ? 0 : .55; out.connect(ctx.destination);
  engG = ctx.createGain(); engG.gain.value = 0; engF = ctx.createBiquadFilter(); engF.type = 'lowpass'; engF.frequency.value = 500; engF.connect(engG).connect(out);
  for (const [t, v] of [['sawtooth', .5], ['square', .22], ['sawtooth', .3]] as [OscillatorType, number][]) { const o = ctx.createOscillator(), g = ctx.createGain(); o.type = t; g.gain.value = v; o.connect(g).connect(engF); o.start(); eng.push(o); }
  skid = noise(1150, 'bandpass', 2.5); wind = noise(520, 'lowpass'); turbo = noise(2300, 'bandpass', .8);
}
/** 매 화면마다: 속도 m/s, 가속, 미끄러짐 0~1, 부스터 */
export function engine(v: number, gas: number, slip: number, boost: boolean, on: boolean) {
  if (!ctx) return; const t = ctx.currentTime, gears = [0, 13, 24, 36, 48, 62, 90]; let g = 1; while (g < 6 && v > gears[g]) g++;
  const r = (v - gears[g - 1]) / (gears[g] - gears[g - 1]), f = 48 + 78 * (g === 1 ? r : .35 + .65 * r) + g * 5; eng[0].frequency.setTargetAtTime(f, t, .04); eng[1].frequency.setTargetAtTime(f * .5, t, .04); eng[2].frequency.setTargetAtTime(f * 1.503, t, .04);
  engF.frequency.setTargetAtTime(380 + gas * 900 + v * 14, t, .06); engG.gain.setTargetAtTime(on ? .13 + gas * .1 : 0, t, .08); skid.gain.setTargetAtTime(on ? slip * .32 : 0, t, .05); wind.gain.setTargetAtTime(on ? Math.min(.35, v * v / 11000) : 0, t, .1); turbo.gain.setTargetAtTime(on && boost ? .16 : 0, t, .08);
}
export function tone(freq: number, dur: number, vol: number, delay = 0, type: OscillatorType = 'triangle') { if (!ctx) return; const t = ctx.currentTime + delay, o = ctx.createOscillator(), g = ctx.createGain(); o.type = type; o.frequency.value = freq; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + .008); g.gain.exponentialRampToValueAtTime(.0001, t + dur); o.connect(g).connect(out); o.start(t); o.stop(t + dur); }
export const sfx = { beep: () => tone(440, .22, .3, 0, 'square'), go: () => tone(880, .6, .3, 0, 'square'), hit: (v: number) => { tone(70, .22, Math.min(.8, v * .06)); tone(230, .08, Math.min(.35, v * .03), 0, 'square'); }, lap: () => [660, 990].forEach((f, i) => tone(f, .35, .2, i * .1)), end: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, .7, .22, i * .14)) };
