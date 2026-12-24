// 건물: 실제 외곽선을 실제 높이로 세우고, 창문은 셰이더가 층·칸 단위로 그린다
import * as THREE from 'three';
export const hash = (a: number, b = 0) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); };
export const FLOOR = [2.9, 4, 3.8, 3, 3.8, 5];
/** 외벽 그림 순서(optimize-assets.mjs 의 LAYERS 와 같다)와 한 장의 실제 크기 m */
const TILE = [[13.2, 11.6], [13.2, 11.6], [13.2, 11.6], [11.6, 11.6], [13.2, 7.6], [13.2, 4], [12, 16], [13.2, 12]], BLANK = 3, STORE = 5;
const WHITE = new THREE.Color('#ffffff'), CHAR = new THREE.Color('#5d6166');
/** 건물 종류: 0 아파트 1 유리 사무실 2 상가 3 주택 4 학교·관공서 5 공장 6 창 없는 벽 */
export class Mesher {
  p: number[] = []; n: number[] = []; c: number[] = []; cell: number[] = []; info: number[] = [];
  /** info: 외벽 그림 번호, 건물마다 다른 수, 땅에서 잰 높이 */
  quad(a: number[], b: number[], c: number[], d: number[], n: number[], col: THREE.Color, uv: number[], layer: number, seed: number, ground = a[1]) {
    for (const [v, u, w] of [[a, uv[0], uv[1]], [b, uv[0], uv[3]], [c, uv[2], uv[3]], [a, uv[0], uv[1]], [c, uv[2], uv[3]], [d, uv[2], uv[1]]] as [number[], number, number][]) { this.p.push(v[0], v[1], v[2]); this.n.push(n[0], n[1], n[2]); this.c.push(col.r, col.g, col.b); this.cell.push(u, w); this.info.push(layer, seed, v[1] - ground); }
  }
  /** 다각형 기둥. top 은 꼭대기를 가운데로 줄이는 비율, xi 는 자이 외벽 */
  prism(poly: number[], y0: number, y1: number, style: number, col: THREE.Color, seed: number, roof: THREE.Color, top = 1, xi = false) {
    const N = poly.length / 2; let cx = 0, cz = 0; for (let i = 0; i < N; i++) { cx += poly[i * 2] / N; cz += poly[i * 2 + 1] / N; }
    const T = (i: number) => [cx + (poly[i * 2] - cx) * top, cz + (poly[i * 2 + 1] - cz) * top], h = y1 - y0;
    for (let i = 0; i < N; i++) {
      const j = (i + 1) % N, ax = poly[i * 2], az = poly[i * 2 + 1], bx = poly[j * 2], bz = poly[j * 2 + 1], l = Math.hypot(bx - ax, bz - az); if (l < .05) continue;
      const nx = (bz - az) / l, nz = -(bx - ax) / l, a = T(i), b = T(j), ny = top < 1 ? Math.hypot(ax - a[0], az - a[1]) / h : 0, q = Math.hypot(1, ny), nn = [nx / q, ny / q, nz / q];
      const wall = (f0: number, f1: number, v0: number, v1: number, L: number, tint: THREE.Color) => { // 창이 잘리지 않게 그림을 4분의 1 장 단위로 맞춘다
        const [tw, th] = TILE[L], u = L === BLANK ? l * (f1 - f0) / tw : Math.max(.25, Math.round(l * (f1 - f0) / tw * 4) / 4), fl = FLOOR[style] ?? 4, v = L === BLANK ? (v1 - v0) * h / th : L === STORE ? 1 : Math.max(1, Math.round((v1 - v0) * h / fl)) / Math.round(th / fl), u0 = Math.floor(seed * 50 + i) * .5, P = (f: number, k: number) => { const x0 = ax + (bx - ax) * f, z0 = az + (bz - az) * f, x1 = a[0] + (b[0] - a[0]) * f, z1 = a[1] + (b[1] - a[1]) * f; return [x0 + (x1 - x0) * k, y0 + h * k, z0 + (z1 - z0) * k]; };
        this.quad(P(f0, v0), P(f0, v1), P(f1, v1), P(f1, v0), nn, tint, [u0, 0, u0 + u, v], L, seed + i * .013, y0); };
      if (style === 0) { if (l < 9) { if (xi && l > 5) { wall(0, .3, 0, 1, BLANK, CHAR); wall(.3, 1, 0, 1, BLANK, WHITE); } else wall(0, 1, 0, 1, BLANK, col); } else wall(0, 1, 0, 1, nz > -.25 ? (xi ? 0 : 2) : 1, xi ? WHITE : col); }
      else if (style === 1) wall(0, 1, 0, 1, l < 1 ? BLANK : 6, col);
      else if (style === 2 || style === 4) { const g = Math.min(1, 4 / h), L = l < 2.6 ? BLANK : -1; wall(0, 1, 0, g, L < 0 && style === 2 ? STORE : L < 0 ? 4 : L, style === 2 ? WHITE : col); if (h > 6) wall(0, 1, g, 1, L < 0 ? 4 : L, col); else if (g < 1) wall(0, 1, g, 1, BLANK, CHAR); }
      else wall(0, 1, 0, 1, style === 3 && l > 2.6 ? 7 : BLANK, col);
    }
    const cont: THREE.Vector2[] = []; for (let i = 0; i < N; i++) { const t = T(i); cont.push(new THREE.Vector2(t[0], t[1])); }
    for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(cont, [])) for (const k of [c, b, a]) { this.p.push(cont[k].x, y1, cont[k].y); this.n.push(0, 1, 0); this.c.push(roof.r, roof.g, roof.b); this.cell.push(cont[k].x / 11.6, cont[k].y / 11.6); this.info.push(BLANK, seed, 50); }
  }
  box(x: number, y: number, z: number, w: number, h: number, d: number, yaw: number, col: THREE.Color, style = 6) {
    const c = Math.cos(yaw), s = Math.sin(yaw), P = (a: number, b: number) => [x + a * c + b * s, z - a * s + b * c], q = [P(-w / 2, -d / 2), P(w / 2, -d / 2), P(w / 2, d / 2), P(-w / 2, d / 2)].flat();
    this.prism(q, y, y + h, style, col, 0, col);
  }
  geo() {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.setAttribute('aCell', new THREE.Float32BufferAttribute(this.cell, 2)); g.setAttribute('aInfo', new THREE.Float32BufferAttribute(this.info, 3)); return g;
  }
}
async function layers(kind: string, S: number, srgb: boolean) {
  const im = await new THREE.ImageLoader().loadAsync(`assets/facade_${kind}_${S}.webp`), cv = document.createElement('canvas'); cv.width = S; cv.height = S * 8; const g = cv.getContext('2d', { willReadFrequently: true })!; g.drawImage(im, 0, 0);
  const t = new THREE.DataArrayTexture(new Uint8Array(g.getImageData(0, 0, S, S * 8).data.buffer), S, S, 8); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true; cv.width = cv.height = 0; return t;
}
/** 구운 외벽 그림을 입힌다. 창과 난간의 깊이로 시점에 따른 어긋남, 요철, 그늘을 만든다 */
export async function facade(night: number, sun: THREE.Vector3, lite: boolean) {
  const S = lite ? 512 : 1024, [col, mask] = await Promise.all([layers('col', S, true), layers('mask', S, false)]);
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .85, metalness: 0 }); m.addEventListener('dispose', () => { col.dispose(); mask.dispose(); });
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, { uNight: { value: night }, uCol: { value: col }, uMask: { value: mask }, uSun: { value: sun } });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aCell; attribute vec3 aInfo; varying vec2 vCell; flat varying vec2 vInfo; varying float vUp; varying vec3 vWN; varying vec3 vWP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvCell = aCell; vInfo = aInfo.xy; vUp = aInfo.z; vWN = normal; vWP = position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
varying vec2 vCell; flat varying vec2 vInfo; varying float vUp; varying vec3 vWN; varying vec3 vWP; uniform float uNight; uniform sampler2DArray uCol; uniform sampler2DArray uMask; uniform vec3 uSun; float gGlass; float gSun; vec3 gGlow; vec3 gN;
const vec2 TILE[8] = vec2[8](${TILE.map(t => `vec2(${t[0].toFixed(1)}, ${t[1].toFixed(1)})`).join(', ')});
float h21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
{ float L = floor(vInfo.x + .5); vec2 size = TILE[int(L)], dx = dFdx(vCell) * vec2(1., -1.), dy = dFdy(vCell) * vec2(1., -1.), uv = vec2(vCell.x, 1. - vCell.y); gN = normalize(vWN); gSun = 1.; gGlow = vec3(0.);
  vec3 T = normalize(cross(gN, vec3(0., 1., 0.)) + vec3(1e-5)), V = normalize(cameraPosition - vWP); float px = length(dy * size) + length(dx * size), near = 1. - smoothstep(.04, .22, px), side = 1. - step(.5, gN.y), h = 0.;
  #define DEEP(p) (textureGrad(uMask, vec3(p, L), dx, dy).g * 1.2 - .6)
  if (near * side > 0.) { h = clamp(DEEP(uv), -.45, .3) * near; uv += vec2(dot(V, T), -V.y) / max(dot(V, gN), .3) * h / size; }
  vec2 ms = textureGrad(uMask, vec3(uv, L), dx, dy).rg; vec3 tx = textureGrad(uCol, vec3(uv, L), dx, dy).rgb; gGlass = ms.r * side; h = ms.g * 1.2 - .6;
  if (near * side > 0.) { float e = max(.025, px); vec2 g = vec2(DEEP(uv + vec2(e / size.x, 0.)) - h, DEEP(uv - vec2(0., e / size.y)) - h) / e; gN = normalize(gN - (T * g.x + vec3(0., 1., 0.) * g.y) * .45 * near * (1. - gGlass));
    vec3 sl = vec3(dot(uSun, T), uSun.y, max(dot(uSun, vWN), .12)); vec2 st = vec2(sl.x, -sl.y) / sl.z / size; float a = DEEP(uv + st * .07) - h - .07, b = DEEP(uv + st * .17) - h - .17; gSun = 1. - smoothstep(-.02, .06, max(a, b)) * near; }
  vec2 f = fract(uv), id = floor(uv) * vec2(8., 4.); float cx = L < .5 || abs(L - 2.) < .5 ? step(.325, f.x) + step(.505, f.x) + step(.83, f.x) : L > 5.5 && L < 6.5 ? floor(f.x * 8.) : floor(f.x * 4.); id += vec2(cx, floor(f.y * (abs(L - 4.) < .5 ? 2. : L > 4.5 && L < 5.5 ? 1. : 4.)));
  float r = h21(id + floor(vInfo.y * 977.)), r2 = h21(id.yx + 7.3 + vInfo.y), shop = step(4.5, L) * step(L, 5.5), off = step(5.5, L) * step(L, 6.5);
  tx = mix(tx, tx * mix(.55, 1.9, r) + vec3(.012, .016, .02), gGlass * (1. - shop * .7)); tx += tx * shop * gGlass * 1.6;
  vec3 tint = diffuseColor.rgb; float big = h21(floor(vec2(vCell.x * size.x / 2.9, vCell.y * size.y / 2.9))); diffuseColor.rgb = tx * mix(tint, mix(vec3(1.), tint, off), gGlass);
  diffuseColor.rgb *= mix(1., .97 + .05 * big, side * (1. - gGlass)); diffuseColor.rgb *= mix(1., mix(.72, 1., smoothstep(-.4, 2.6, vUp)), side);
  float lit = mix(step(1. - .46 * uNight, r2), step(1. - .42 * uNight, h21(vec2(floor(id.x / 9.), id.y) + vInfo.y)) * (.25 + .5 * r) * step(.18, r2) * (.35 + .65 * (1. - f.y * 4. + floor(f.y * 4.))), off); lit = max(lit, shop * step(.12, r) * (.3 + .7 * uNight)); lit *= mix(.12, 1., uNight);
  vec3 warm = mix(vec3(1., .68, .36), vec3(.86, .94, 1.), step(.66, h21(id + 3.1 + vInfo.y))); gGlow = warm * mix(vec3(.1) + tx * 3.2, vec3(.12) + tx * 2., off) * lit * gGlass; }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, .06, gGlass);')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = normalize((viewMatrix * vec4(gN, 0.)).xyz);')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += gGlow * (.6 + uNight * .9);')
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.specularColor = mix(material.specularColor, vec3(.17, .19, .2), gGlass); material.specularColorBlended = material.specularColor;')
      .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nreflectedLight.directDiffuse *= gSun; reflectedLight.directSpecular *= gSun;');
  };
  return m;
}
/** 글자판 모음: 한 장의 그림에 여러 간판을 담아 한 번에 그린다 */
export class Labels {
  cv = document.createElement('canvas'); g = this.cv.getContext('2d')!; k = 0; map = new Map<string, number>(); p: number[] = []; uv: number[] = []; n: number[] = [];
  constructor(public cols = 8, public rows = 32) { this.cv.width = 2048; this.cv.height = 2048; }
  cell(text: string, bg: string | null, fg: string, font = "'Black Han Sans'") {
    const key = text + bg + fg; let i = this.map.get(key); if (i !== undefined) return i; if (this.k >= this.cols * this.rows) return -1; i = this.k++; this.map.set(key, i);
    const w = 2048 / this.cols, h = 2048 / this.rows, x = (i % this.cols) * w, y = Math.floor(i / this.cols) * h, g = this.g; if (bg) { g.fillStyle = bg; g.fillRect(x, y, w, h); }
    g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle'; const lines = text.split('\n'); let sz = h * .74 / lines.length; g.font = `${sz}px ${font}`; const m = Math.max(...lines.map(l => g.measureText(l).width)); if (m > w * .92) { sz *= w * .92 / m; g.font = `${sz}px ${font}`; }
    lines.forEach((l, j) => g.fillText(l, x + w / 2, y + h * ((j + .5) / lines.length) + sz * .04)); return i;
  }
  /** 가운데 (x,y,z), 바라보는 쪽 (nx,nz) */
  add(i: number, x: number, y: number, z: number, nx: number, nz: number, w: number, h: number) {
    if (i < 0) return; const rx = nz, rz = -nx, a = w / 2, b = h / 2, u0 = (i % this.cols) / this.cols + .001, u1 = u0 + 1 / this.cols - .002, v1 = 1 - Math.floor(i / this.cols) / this.rows - .0005, v0 = v1 - 1 / this.rows + .001;
    const P = (s: number, t: number, u: number, v: number) => { this.p.push(x + rx * a * s, y + b * t, z + rz * a * s); this.uv.push(u, v); this.n.push(nx, 0, nz); };
    P(-1, -1, u0, v0); P(1, -1, u1, v0); P(1, 1, u1, v1); P(-1, -1, u0, v0); P(1, 1, u1, v1); P(-1, 1, u0, v1);
  }
  mesh(glow: number) {
    const t = new THREE.CanvasTexture(this.cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    return new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: t, transparent: true, alphaTest: .35, roughness: .6, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: glow, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
  }
}
