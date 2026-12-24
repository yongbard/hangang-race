// 코스 길가: 도로 면, 연석, 보도블록, 산울타리, 난간, 길바닥 글자, 나무
import * as THREE from 'three';
import { type Course, type MapData, SEG, pointAt, roadY } from './core.ts';
import { hash } from './build.ts';
import { mirror } from './fx.ts';
type Set2 = { map: THREE.Texture; normalMap: THREE.Texture };
export interface Side { /** 칸마다 0 보도 1 다른 길과 만남 2 나란한 길 */ kind: Uint8Array[]; /** 보도 뒤가 비어 화단을 놓을 수 있음 */ yard: Uint8Array[] }

/** 코스 양옆 칸이 다른 길과 겹치는지 본다 */
export function sides(m: MapData, c: Course, free: (x: number, z: number) => boolean): Side {
  const seg: number[][] = []; for (const [w, , p] of m.roads) for (let i = 2; i < p.length; i += 2) seg.push([p[i - 2], p[i - 1], p[i], p[i + 1], w / 2]);
  const over = (x: number, z: number, tx: number, tz: number) => { let r = 0; for (const [ax, az, bx, bz, h] of seg) { const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz; if (!l2) continue; const t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / l2)); if ((ax + dx * t - x) ** 2 + (az + dz * t - z) ** 2 < h * h) { if (Math.abs(dx * tz - dz * tx) / Math.sqrt(l2) > .45) return 1; r = 2; } } return r; };
  const kind = [new Uint8Array(c.n), new Uint8Array(c.n)], yard = [new Uint8Array(c.n), new Uint8Array(c.n)];
  for (const k of [0, 1]) { const sd = k * 2 - 1; for (let i = 0; i < c.n; i++) { const s = (i + .5) * SEG, a = pointAt(c, s, sd * (c.half + 2.2)); kind[k][i] = over(a.x, a.z, a.tx, a.tz); yard[k][i] = kind[k][i] === 0 && [5.4, 7.4, 9].every(o => { const q = pointAt(c, s, sd * (c.half + o)); return free(q.x, q.z); }) ? 1 : 0; }
    for (let i = 1; i < c.n - 1; i++) if (kind[k][i - 1] === kind[k][i + 1]) kind[k][i] = kind[k][i - 1]; }
  return { kind, yard };
}
/** 진행 방향을 따라 붙는 띠. a, b 는 [가운데에서 거리, 길에서 높이] */
export class Strip {
  p: number[] = []; n: number[] = []; uv: number[] = []; ar: number[] = [];
  constructor(public c: Course, public rh: number[]) {}
  at(s: number, d: number, up: number) { const q = pointAt(this.c, s, d); return [q.x, roadY(this.c, this.rh, s) + up, q.z]; }
  add(i: number, sd: number, a: number[], b: number[], u: (s: number, o: number) => number[], l0 = 1, l1 = 1) {
    const s0 = i * SEG, s1 = s0 + SEG, Q = [this.at(s0, a[0] * sd, a[1] * l0), this.at(s1, a[0] * sd, a[1] * l1), this.at(s1, b[0] * sd, b[1] * l1), this.at(s0, b[0] * sd, b[1] * l0)], U = [u(s0, 0), u(s1, 0), u(s1, 1), u(s0, 1)], O = [a[0], a[0], b[0], b[0]];
    const e = [Q[1][0] - Q[0][0], Q[1][1] - Q[0][1], Q[1][2] - Q[0][2]], f = [Q[3][0] - Q[0][0], Q[3][1] - Q[0][1], Q[3][2] - Q[0][2]], n = [(e[1] * f[2] - e[2] * f[1]) * -sd, (e[2] * f[0] - e[0] * f[2]) * -sd, (e[0] * f[1] - e[1] * f[0]) * -sd], l = Math.hypot(n[0], n[1], n[2]) || 1;
    for (const k of sd > 0 ? [0, 2, 1, 0, 3, 2] : [0, 1, 2, 0, 2, 3]) { this.p.push(...Q[k]); this.n.push(n[0] / l, n[1] / l, n[2] / l); this.uv.push(...U[k]); this.ar.push(O[k] * sd, k === 0 || k === 3 ? s0 : s1); }
  }
  geo() { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2)); g.setAttribute('aR', new THREE.Float32BufferAttribute(this.ar, 2)); return g; }
}
/** 띠를 480m 씩 나눠 담는다: 안 보이는 구간은 그리지 않는다 */
class Strips { list = new Map<number, Strip>(); constructor(public c: Course, public rh: number[]) {} of(i: number) { const k = Math.floor(i / 120); let s = this.list.get(k); if (!s) this.list.set(k, s = new Strip(this.c, this.rh)); return s; }
  into(g: THREE.Group, m: THREE.Material, cast = false) { for (const s of this.list.values()) if (s.p.length) { const e = new THREE.Mesh(s.geo(), m); e.receiveShadow = true; e.castShadow = cast; g.add(e); } } }

// 재질마다 평균 밝기(선형)로 나눠 쓴다: 무늬는 살리고 밝기는 우리가 정한다
const NOISE = 'float big(vec2 p){ return (texture2D(map, p * .013).g * .5 + texture2D(map, p.yx * .037 + .3).g * .5) / .229; }';
/** 바랜 아스팔트: 바퀴 자국, 땜질, 금, 닳은 선. race 는 코스, 아니면 둘레 길 */
export function asphalt(t: Set2, night: number, race: null | { half: number; end: number; red: number[]; yellowEdge: boolean }) {
  const r = new THREE.MeshStandardMaterial({ ...t, roughness: .93, color: night ? 0x7d828c : 0xdcdcdc, polygonOffset: true, polygonOffsetFactor: race ? -6 : -4, polygonOffsetUnits: race ? -24 : -16 }); r.normalScale.set(.7, .7); r.customProgramCacheKey = () => 'asphalt' + night + JSON.stringify(race); // 안에 넣은 값이 다르면 셰이더도 따로 만든다
  r.onBeforeCompile = s => { Object.assign(s.uniforms, mirror); s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nattribute ${race ? 'vec2' : 'vec4'} aR; varying vec4 vR; varying vec3 vW;`).replace('#include <begin_vertex>', `#include <begin_vertex>\nvR = ${race ? `vec4(aR, ${race.half.toFixed(2)}, ${race.end.toFixed(1)})` : 'aR'}; vW = position;`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec4 vR; varying vec3 vW; uniform sampler2D uRef; uniform mat4 uRefM; uniform float uRefOn; float gWet; float gPud; float ln(float x, float c, float h){ float w = max(fwidth(vR.x), .004); return (1. - smoothstep(h - w * .5, h + w, abs(x - c))) * min(1., h * 2.5 / w); }`).replace('#include <map_pars_fragment>', '#include <map_pars_fragment>\n' + NOISE).replace('#include <map_fragment>', `
 vec3 t1 = texture2D(map, vMapUv).rgb, t2 = texture2D(map, vMapUv.yx * .31 + .17).rgb; float n = big(vW.xz), n2 = big(vW.zx * 3.1 + 5.); vec3 road = mix(t1, t2, .45); road = mix(vec3(dot(road, vec3(.33))), road, .55); road *= (.3 + .7 * n); gWet = 0.;
 diffuseColor.rgb *= road; float a = vR.x, s = vR.y, e = vR.z - .55, lane = 3.25, fine = t1.g / .229;
 float q = abs(a) - (floor(abs(a) / lane) + .5) * lane; float track = exp(-pow((abs(q) - .78) * 2.6, 2.)), oil = exp(-q * q * 5.); diffuseColor.rgb *= 1. - .15 * track - .12 * oil * n2;
 vec2 pc = vec2(floor(s / 7.3), floor((a + 20.) / 1.62)); float ph = fract(sin(dot(pc, vec2(12.98, 78.23))) * 43758.5); vec2 pf = vec2(fract(s / 7.3), fract((a + 20.) / 1.62)); float inP = step(.955, ph) * step(.06, pf.x) * step(pf.x, .4 + ph * .5) * step(.05, pf.y) * step(pf.y, .95); diffuseColor.rgb *= 1. - .3 * inP;
 float seam = ln(a, ${race ? '3.32' : '99.'}, .012) + ln(a, ${race ? '-3.18' : '99.'}, .012); diffuseColor.rgb *= 1. - .35 * clamp(seam, 0., 1.);
 ${race?.red.length ? `{ float in1 = smoothstep(${race.red[0].toFixed(1)}, ${(race.red[0] + .3).toFixed(1)}, s) * (1. - smoothstep(${race.red[1].toFixed(1)}, ${(race.red[1] + .3).toFixed(1)}, s)) * step(abs(a), e - .1); vec3 rd = vec3(.36, .088, .06) * (.35 + fine * .65); diffuseColor.rgb = mix(diffuseColor.rgb, rd, in1 * (.95 - .35 * track * n2 - .25 * smoothstep(1.05, 1.3, n2))); }` : ''}
 float open = min(smoothstep(7., 10., s), smoothstep(7., 10., vR.w - s)), worn = smoothstep(.75, 1.5, fine + n2 * .55 - .15 * track) * .92;
 float white = 0., yellow = 0., dash = step(fract(s / 8.), .4); ${race ? `white = (ln(abs(a), 3.25, .065)) * dash; yellow = ln(abs(a), .16, .065); ${race.yellowEdge ? 'yellow = max(yellow, ln(abs(a), e, .06));' : 'white = max(white, ln(abs(a), e, .07));'}` : `white = ln(abs(a), e + .15, .06); if (abs(a) > 1.6 && abs(a) < e - 1.) white = max(white, ln(abs(a) - floor(abs(a) / lane + .5) * lane, 0., .06) * dash); yellow = vR.z > 3.2 ? ln(abs(a), .14, .06) : 0.;`}
 diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.66, .66, .64), white * open * worn); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.72, .43, .06), yellow * open * worn);
 ${race ? `float gut = smoothstep(${(race.half - .36).toFixed(2)}, ${(race.half - .33).toFixed(2)}, abs(a)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.42, .41, .39) * (.6 + fine * .4) * (1. - .4 * ln(fract(s / 2.) * 2., 1., .02)), gut); diffuseColor.rgb *= 1. - .3 * smoothstep(${(race.half - .2).toFixed(2)}, ${(race.half + .1).toFixed(2)}, abs(a));` : ''}
 gWet = track * .12 + inP * .1; float pool = n * .55 + n2 * .45 + track * .1 + .1 * smoothstep(${race ? (race.half - 2.5).toFixed(1) : '3.'}, ${race ? race.half.toFixed(1) : '5.'}, abs(a)); gPud = smoothstep(${night ? '.86, 1.08' : '.98, 1.14'}, pool + (fine - 1.) * .06); gWet += .3 * gPud; diffuseColor.rgb *= ${night ? '.72' : '.86'} - .34 * gPud;`).replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\nroughnessFactor -= gWet + ${night ? '.28' : '.08'};`).replace('#include <opaque_fragment>', `{ vec3 vd = normalize(cameraPosition - vW); float cs = max(vd.y, .02), fr = .03 + .97 * pow(1. - cs, 5.); vec4 rp = uRefM * vec4(vW, 1.); vec2 ruv = rp.xy / rp.w + (texture2D(normalMap, vW.xz * .4).xy - .5) * vec2(.03, .07) * (1.35 - gPud); float lod = mix(4.2, .8, gPud); vec3 rf = min((textureLod(uRef, ruv, lod).rgb * 2. + textureLod(uRef, ruv + vec2(0., .018), lod + .6).rgb + textureLod(uRef, ruv - vec2(0., .018), lod + .6).rgb) * .25, vec3(6.)); outgoingLight = mix(outgoingLight, rf, clamp(fr * uRefOn * mix(${night ? '.5, 1.15' : '.22, 1.05'}, gPud), 0., .92)); }\n#include <opaque_fragment>`); };
  return r;
}
/** 큰 무늬를 겹쳐 되풀이가 눈에 띄지 않는 바닥 */
export function ground(t: Set2, color: number, k: number, mean: number, albedo: number, extra = '') {
  const r = new THREE.MeshStandardMaterial({ ...t, roughness: .95, color, polygonOffset: k !== 0, polygonOffsetFactor: -k, polygonOffsetUnits: -k * 4 }); r.customProgramCacheKey = () => 'ground' + mean + albedo + extra;
  r.onBeforeCompile = s => { s.fragmentShader = s.fragmentShader.replace('#include <map_pars_fragment>', '#include <map_pars_fragment>\nfloat big(vec2 p){ return texture2D(map, p * .09).g * .6 + texture2D(map, p.yx * .023 + .3).g * .4; }').replace('#include <map_fragment>', `{ vec3 t = texture2D(map, vMapUv).rgb * ${(1 / mean).toFixed(3)}; float n = big(vMapUv) * ${(1 / mean).toFixed(3)}; diffuseColor.rgb *= t * ${albedo.toFixed(3)} * (.4 + .6 * n); ${extra} }`); };
  return r;
}
export function street(m: MapData, c: Course, group: THREE.Group, S: Side, T: { asphalt: Set2; pave: Set2; brick: Set2; leaf: Set2; tree: Set2 }, night: number) {
  const N = c.loop ? c.n : c.n - 1, gim = m.id === 'gimpo', h = c.half, on = (k: number, i: number) => S.kind[k][c.loop ? (i + c.n) % c.n : Math.min(N - 1, Math.max(0, i))] === 0;
  const road = new Strips(c, m.rh), curb = new Strips(c, m.rh), pave = new Strips(c, m.rh), brick = new Strips(c, m.rh), yard = new Strips(c, m.rh), hedge = new Strips(c, m.rh), rail = new Strips(c, m.rh);
  const W = 3.4, CH = .15, wuv = (o0: number, o1: number, k: number) => (s: number, o: number) => [(o ? o1 : o0) / k, s / k];
  const post: number[][] = [], pole: number[][] = [];
  for (let i = 0; i < N; i++) {
    for (let k = 0; k < 4; k++) road.of(i).add(i, 1, [-h - .12 + k * (h * 2 + .24) / 4, .02], [-h - .12 + (k + 1) * (h * 2 + .24) / 4, .02], (s, o) => { const d = -h - .12 + (k + o) * (h * 2 + .24) / 4; return [d / 3.2, s / 3.2]; });
    for (const k of [0, 1]) { const sd = k * 2 - 1, kind = S.kind[k][i];
      if (kind === 1) { for (const t of [0, 2]) { const q = pointAt(c, i * SEG + t, sd * (h + .35)); post.push([q.x, roadY(c, m.rh, i * SEG + t), q.z]); } continue; }
      const l0 = on(k, i - 1) || kind === 2 ? 1 : 0, l1 = on(k, i + 1) || kind === 2 ? 1 : 0, cu = curb.of(i), g = (s: number, o: number) => [o * .08, s / 4];
      cu.add(i, sd, [h + .1, 0], [h + .12, CH], g, l0, l1); cu.add(i, sd, [h + .12, CH], [h + .3, CH], g, l0, l1);
      if (kind === 2) { cu.add(i, sd, [h + .3, CH], [h + .95, CH], (s, o) => [o * .3, s / 4]); cu.add(i, sd, [h + .95, CH], [h + .97, -.1], g); const y = hedge.of(i), f = (s: number, o: number) => [s === i * SEG ? 0 : 1, o]; y.add(i, sd, [h + .42, CH], [h + .4, .85], f); y.add(i, sd, [h + .4, .82], [h + .85, .82], (s, o) => [s === i * SEG ? 0 : 1, .3 + o * .4]); continue; }
      const taejang = gim && i >= 226 && i < 355; (taejang ? brick : pave).of(i).add(i, sd, [h + .3, CH], [h + W, CH], wuv(.3, W, taejang ? 1.6 : 2.4), l0, l1);
      cu.add(i, sd, [h + W, CH], [h + W + .12, CH], g, l0, l1); cu.add(i, sd, [h + W + .12, CH], [h + W + .14, -.3], g, l0, l1);
      if (S.yard[k][i]) { yard.of(i).add(i, sd, [h + W + .12, .1], [h + 9.6, .02], wuv(W, 9.6, 2.6)); const y = hedge.of(i), top = .95 + .1 * hash(i, k), f = (s: number, o: number) => [s === i * SEG ? 0 : 1, o]; if (hash(Math.floor(i / 12), k + 3) > .22 && S.yard[k][Math.min(c.n - 1, i + 1)]) { y.add(i, sd, [h + W + .4, .05], [h + W + .36, top], f); y.add(i, sd, [h + W + .36, top - .04], [h + W + 1.25, top - .04], (s, o) => [s === i * SEG ? 0 : 1, .3 + o * .42]); } }
      // 보행자 난간: 콘크리트 기둥에 회색 가로대
      if (hash(Math.floor(i / 25), k + 11) > (gim ? .35 : .6) && l0 && l1) { for (const t of [0, 2]) { const q = pointAt(c, i * SEG + t, sd * (h + .5)); pole.push([q.x, roadY(c, m.rh, i * SEG + t) + CH, q.z]); } const r = rail.of(i); for (const y of [.42, .68, .94]) { r.add(i, sd, [h + .47, y + CH], [h + .47, y + .055 + CH], g); r.add(i, sd, [h + .47, y + .055 + CH], [h + .52, y + .055 + CH], g); } }
    } }
  const red = gim ? [452, 618] : []; road.into(group, asphalt(T.asphalt, night, { half: h, end: c.loop ? 1e6 : c.n * SEG, red, yellowEdge: gim }));
  const granite = ground(T.asphalt, night ? 0xa6a8ac : 0xfffdf8, 0, .229, .42, 'float sy = fract(vMapUv.y * 4.); diffuseColor.rgb *= 1. - .45 * (1. - smoothstep(.0, .02 + fwidth(vMapUv.y * 4.), sy)) * step(fwidth(vMapUv.y * 4.), .3);');
  curb.into(group, granite); pave.into(group, ground(T.pave, night ? 0x9a9ca2 : 0xe6e8ee, 0, .092, .27, 'diffuseColor.rgb = mix(vec3(dot(diffuseColor.rgb, vec3(.33))), diffuseColor.rgb, .45);')); brick.into(group, ground(T.brick, night ? 0x9a9ca2 : 0xffffff, 0, .042, .125)); yard.into(group, ground(T.leaf, night ? 0x6d7468 : 0xffffff, 0, .118, .135));
  const hm = new THREE.MeshStandardMaterial({ map: T.tree.map, alphaTest: .4, roughness: 1, side: THREE.DoubleSide, color: night ? 0x8a9484 : 0xffffff }); hm.customProgramCacheKey = () => 'hedge' + night;
  hm.onBeforeCompile = s => { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aR; varying float vS;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvS = aR.y;').replace('#include <uv_vertex>', '#include <uv_vertex>\nvMapUv = uv;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vS;').replace('#include <map_fragment>', `{ float rd = step(${gim ? '.55' : '2.'}, fract(sin(floor(vS / 96.) * 91.7) * 437.5)); vec2 q = vec2(clamp(fract(vMapUv.x), .002, .998), clamp(vMapUv.y, .01, .985)); vec2 a = vec2(.5 + q.x * .25, 1. - (1. - q.y + rd) * .125); vec4 t = textureGrad(map, a, dFdx(vMapUv) * vec2(.25, .125), dFdy(vMapUv) * vec2(.25, .125)); diffuseColor *= vec4(t.rgb * (.6 + .5 * q.y), t.a * 1.4); }`).replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize(normal + (viewMatrix * vec4(0., .8, 0., 0.)).xyz + (diffuseColor.rgb - .15) * 1.2);'); };
  hedge.into(group, hm, false); rail.into(group, new THREE.MeshStandardMaterial({ color: night ? 0x767b80 : 0xaeb3b5, roughness: .45, metalness: .5, side: THREE.DoubleSide }), true);
  const inst = (g: THREE.BufferGeometry, mt: THREE.Material, L: number[][]) => { const e = new THREE.InstancedMesh(g, mt, L.length), x = new THREE.Matrix4(); L.forEach((q, i) => e.setMatrixAt(i, x.makeTranslation(q[0], q[1], q[2]))); e.castShadow = e.receiveShadow = true; e.frustumCulled = false; group.add(e); };
  inst(new THREE.CylinderGeometry(.075, .085, 1.08, 6).translate(0, .54, 0), new THREE.MeshStandardMaterial({ color: night ? 0x6f7276 : 0xb4b1aa, roughness: .9 }), pole);
  const dm = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .5 }); dm.onBeforeCompile = s => { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying float vY;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvY = position.y;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vY;').replace('#include <color_fragment>', 'diffuseColor.rgb = mix(vec3(.62, .05, .02), vec3(.85), step(.42, vY) * step(vY, .52) + step(.6, vY) * step(vY, .7));'); };
  inst(new THREE.CylinderGeometry(.045, .055, .78, 7).translate(0, .39, 0), dm, post);
  decals(m, c, group, night, red);
}
/** 길바닥 글자와 화살표, 맨홀, 과속방지턱 */
function decals(m: MapData, c: Course, group: THREE.Group, night: number, red: number[]) {
  const cv = document.createElement('canvas'); cv.width = 1024; cv.height = 512; const g = cv.getContext('2d')!; g.fillStyle = '#e9e8e2'; g.textAlign = 'center'; g.textBaseline = 'middle';
  const text = (x: number, y: number, t: string[], sz: number) => { g.font = `${sz}px 'Black Han Sans'`; t.forEach((l, i) => g.fillText(l, x + 128, y + 256 * (i + .5) / t.length + sz * .05, 250)); };
  const arrow = (x: number, turn: number) => { g.save(); g.translate(x + 128, 0); g.scale(turn || 1, 1); g.beginPath(); if (!turn) { g.rect(-13, 90, 26, 160); g.moveTo(0, 6); g.lineTo(48, 100); g.lineTo(-48, 100); } else { g.moveTo(-40, 250); g.lineTo(-40, 100); g.quadraticCurveTo(-40, 62, 0, 62); g.lineTo(28, 62); g.lineTo(28, 24); g.lineTo(100, 78); g.lineTo(28, 132); g.lineTo(28, 94); g.lineTo(0, 94); g.quadraticCurveTo(-12, 94, -12, 108); g.lineTo(-12, 250); } g.fill(); g.restore(); };
  arrow(0, 0); arrow(256, 1); arrow(512, -1); text(768, 0, ['어린이', '보호', '구역'], 84); text(0, 256, ['30'], 190); text(256, 256, ['천천히'], 96);
  { const x = 640, y = 384; g.fillStyle = '#4c4a47'; g.beginPath(); g.arc(x, y, 104, 0, 7); g.fill(); g.strokeStyle = '#2d2c2a'; g.lineWidth = 10; g.stroke(); g.lineWidth = 5; for (let i = -3; i < 4; i++) { g.beginPath(); g.moveTo(x - 80, y + i * 24); g.lineTo(x + 80, y + i * 24); g.moveTo(x + i * 24, y - 80); g.lineTo(x + i * 24, y + 80); g.stroke(); } }
  { g.save(); g.beginPath(); g.rect(768, 256, 256, 256); g.clip(); for (let i = -6; i < 14; i++) { g.fillStyle = i % 2 ? '#2b2b2a' : '#d9a514'; g.beginPath(); g.moveTo(768 + i * 32, 512); g.lineTo(800 + i * 32, 512); g.lineTo(928 + i * 32, 256); g.lineTo(896 + i * 32, 256); g.fill(); } g.restore(); }
  { g.globalCompositeOperation = 'destination-out'; for (let i = 0; i < 5200; i++) { g.globalAlpha = hash(i, 3) * .75; g.beginPath(); g.arc(hash(i, 1) * 1024, hash(i, 2) * 512, .6 + hash(i, 4) * 2.2, 0, 7); g.fill(); } g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; }
  const s = new Strip(c, m.rh), put = (cell: number, at: number, d: number, w: number, l: number, rep = 1) => { // 긴 글자는 잘게 나눠 길 굽이를 따른다
    const n = Math.max(1, Math.round(l / 2)), u0 = (cell % 4) / 4 + .004, u1 = u0 + .242, v0 = .5 - Math.floor(cell / 4) * .5 + .004; for (let r = 0; r < rep; r++) for (let i = 0; i < n; i++) { const a = at + l * i / n, b = at + l * (i + 1) / n, x0 = d - w * rep / 2 + w * r, x1 = x0 + w, Q = [s.at(a, x0, .035), s.at(a, x1, .035), s.at(b, x1, .035), s.at(b, x0, .035)], U = [[u0, i / n], [u1, i / n], [u1, (i + 1) / n], [u0, (i + 1) / n]]; for (const k of [0, 1, 2, 0, 2, 3]) { s.p.push(...Q[k]); s.n.push(0, 1, 0); s.uv.push(U[k][0], v0 + U[k][1] * .492); s.ar.push(0, 0); } } };
  const lanes = [1.63, 4.8], end = c.n * SEG - 20;
  for (let q = 40; q < end; q += 95) { let bend = 0; for (let k = 4; k < 16; k++) { const v = c.k[Math.min(c.n - 1, Math.floor(q / SEG) + k) % c.n]; if (Math.abs(v) > Math.abs(bend)) bend = v; } const right = bend > .02, left = bend < -.02; lanes.forEach((d, i) => { put(right && i ? 1 : left && !i ? 2 : 0, q, d, 1.25, 5); }); }
  for (let q = 22, i = 0; q < end; q += 37 + hash(i, 5) * 40, i++) put(6, q, (hash(i, 8) - .5) * (c.half * 2 - 2.4), .85, .85);
  if (red.length) { for (const d of lanes) { put(3, red[0] + 8, d, 2.5, 8); put(4, red[0] + 40, d, 1.9, 4.5); put(4, red[1] - 40, d, 1.9, 4.5); put(3, red[1] - 24, d, 2.5, 8); } for (const q of [red[0] - 14, red[1] + 12]) put(7, q, 0, 1.55, 3, 8); for (const d of lanes) put(5, red[0] - 34, d, 2.4, 5); }
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 16; const e = new THREE.Mesh(s.geo(), new THREE.MeshStandardMaterial({ map: t, transparent: true, opacity: .88, roughness: .85, color: night ? 0xb0b4bc : 0xd8d8d4, polygonOffset: true, polygonOffsetFactor: -10, polygonOffsetUnits: -40, depthWrite: false })); e.receiveShadow = true; group.add(e);
}
/** 나무: 실제 나무 모형을 미리 찍은 그림을 카메라 쪽으로 세운다. 그루마다 삼각형 두 개. spots: x, z, 높이, 그림 번호 */
const TREES = [[0, 0, 512, .476], [512, 0, 512, .49], [1024, 0, 512, .522], [1536, 0, 512, .533], [0, 1024, 1024, .467], [1024, 1024, 1024, .383], [2048, 1024, 1024, .377], [3072, 1024, 1024, .554]];
export function plant(group: THREE.Group, spots: number[][], H: (x: number, z: number) => number, T: Set2, night: number, sun: THREE.Vector3) {
  const n = spots.length, g = new THREE.InstancedBufferGeometry(), P = new Float32Array(n * 4), R = new Float32Array(n * 4), K = new Float32Array(n * 4);
  spots.forEach(([x, z, h, k], i) => { const [u, v, w, a] = TREES[k], r = hash(x, z), flip = r > .5 ? -1 : 1; P.set([x, H(x, z) - .05, z, h], i * 4); R.set([u / 4096, 1 - (v + 1024) / 2048, w / 4096, .5], i * 4); K.set([flip, a, w / 1024, .82 + .36 * hash(z, x)], i * 4); });
  g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0], 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2)); g.setIndex([0, 1, 2, 0, 2, 3]);
  g.setAttribute('aP', new THREE.InstancedBufferAttribute(P, 4)); g.setAttribute('aRect', new THREE.InstancedBufferAttribute(R, 4)); g.setAttribute('aK', new THREE.InstancedBufferAttribute(K, 4)); g.instanceCount = n;
  const vert = (s: { vertexShader: string }, shadow: boolean) => { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aP; attribute vec4 aRect; attribute vec4 aK; varying vec3 vRt; varying float vB; uniform vec3 uSun;').replace('#include <uv_vertex>', '#include <uv_vertex>\nvMapUv = aRect.xy + uv * aRect.zw;').replace('#include <begin_vertex>', `vec3 rt = ${shadow ? 'normalize(vec3(viewMatrix[0][0], 0., viewMatrix[2][0]))' : 'normalize(cross(vec3(0., 1., 0.), cameraPosition - aP.xyz) + vec3(1e-5, 0., 0.))'}; vRt = rt * aK.x; vB = aK.w; vec3 transformed = aP.xyz + rt * aK.x * (uv.x - aK.y) * aK.z * aP.w + vec3(0., uv.y * aP.w, 0.);`).replace('#include <shadowmap_vertex>', 'worldPosition.xyz += uSun * aP.w * .22;\n#include <shadowmap_vertex>'); };
  const mat = new THREE.MeshStandardMaterial({ map: T.map, alphaTest: .32, alphaToCoverage: true, side: THREE.DoubleSide, roughness: 1, color: night ? 0x7f8790 : 0xffffff });
  mat.onBeforeCompile = s => { s.uniforms.uSun = { value: sun }; s.uniforms.uNor = { value: T.normalMap }; vert(s, false);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vRt; varying float vB; uniform sampler2D uNor;').replace('#include <map_fragment>', '#include <map_fragment>\n{ vec2 px = fwidth(vMapUv) * vec2(4096., 2048.); diffuseColor.a *= 1. + .28 * max(0., log2(max(px.x, px.y))); diffuseColor.rgb *= vB; }')
      .replace('#include <normal_fragment_maps>', 'vec3 tn = texture2D(uNor, vMapUv).rgb * 2. - 1.; normal = normalize((viewMatrix * vec4(vRt * tn.r + vec3(0., 1., 0.) * (tn.b + .25) + cross(normalize(vRt), vec3(0., 1., 0.)) * sign(dot(cross(vRt, vec3(0., 1., 0.)), vec3(viewMatrix[0][2], 0., viewMatrix[2][2]))) * abs(tn.g), 0.)).xyz);')
      .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nreflectedLight.directDiffuse += diffuseColor.rgb * directionalLights[0].color * .055;'); };
  const dep = new THREE.MeshDepthMaterial({ map: T.map, alphaTest: .32, side: THREE.DoubleSide }); dep.onBeforeCompile = s => { (s as any).uniforms.uSun = { value: sun }; vert(s, true); };
  const e = new THREE.Mesh(g, mat); e.customDepthMaterial = dep; e.frustumCulled = false; e.castShadow = e.receiveShadow = true; group.add(e);
}
