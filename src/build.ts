// 건물: 실제 외곽선을 실제 높이로 세우고, 창문은 셰이더가 층·칸 단위로 그린다
import * as THREE from 'three';
export const hash = (a: number, b = 0) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); };
export const FLOOR = [2.9, 4, 3.8, 3, 3.6, 5];
/** 창문 모양: 0 아파트 1 유리 사무실 2 상가 3 주택 4 학교·관공서 5 공장 6 창 없는 벽 7 옥상 */
export class Mesher {
  p: number[] = []; n: number[] = []; c: number[] = []; cell: number[] = []; info: number[] = [];
  quad(a: number[], b: number[], c: number[], d: number[], n: number[], col: THREE.Color, uv: number[], style: number, seed: number) {
    for (const [v, u, w] of [[a, uv[0], uv[1]], [b, uv[0], uv[3]], [c, uv[2], uv[3]], [a, uv[0], uv[1]], [c, uv[2], uv[3]], [d, uv[2], uv[1]]] as [number[], number, number][]) { this.p.push(v[0], v[1], v[2]); this.n.push(n[0], n[1], n[2]); this.c.push(col.r, col.g, col.b); this.cell.push(u, w); this.info.push(style, seed); }
  }
  /** 다각형 기둥. top 은 꼭대기를 가운데로 줄이는 비율 */
  prism(poly: number[], y0: number, y1: number, style: number, col: THREE.Color, seed: number, roof: THREE.Color, top = 1, blankUnder = 0) {
    const N = poly.length / 2; let cx = 0, cz = 0; for (let i = 0; i < N; i++) { cx += poly[i * 2] / N; cz += poly[i * 2 + 1] / N; }
    const T = (i: number) => [cx + (poly[i * 2] - cx) * top, cz + (poly[i * 2 + 1] - cz) * top], fl = Math.max(1, Math.round((y1 - y0) / FLOOR[style] || 1));
    for (let i = 0; i < N; i++) {
      const j = (i + 1) % N, ax = poly[i * 2], az = poly[i * 2 + 1], bx = poly[j * 2], bz = poly[j * 2 + 1], l = Math.hypot(bx - ax, bz - az); if (l < .05) continue;
      const nx = (bz - az) / l, nz = -(bx - ax) / l, a = T(i), b = T(j), blank = l < blankUnder, bay = Math.max(1, Math.round(l / [3.6, 1.6, 3.4, 3.6, 3.2, 6][style]));
      const ny = top < 1 ? Math.hypot(ax - a[0], az - a[1]) / (y1 - y0) : 0, q = Math.hypot(1, ny);
      this.quad([ax, y0, az], [a[0], y1, a[1]], [b[0], y1, b[1]], [bx, y0, bz], [nx / q, ny / q, nz / q], col, [0, 0, bay, fl], blank ? 6 : style, seed + i * .013);
    }
    const cont: THREE.Vector2[] = []; for (let i = 0; i < N; i++) { const t = T(i); cont.push(new THREE.Vector2(t[0], t[1])); }
    for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(cont, [])) for (const k of [c, b, a]) { this.p.push(cont[k].x, y1, cont[k].y); this.n.push(0, 1, 0); this.c.push(roof.r, roof.g, roof.b); this.cell.push(cont[k].x / 4, cont[k].y / 4); this.info.push(7, seed); }
  }
  box(x: number, y: number, z: number, w: number, h: number, d: number, yaw: number, col: THREE.Color, style = 6) {
    const c = Math.cos(yaw), s = Math.sin(yaw), P = (a: number, b: number) => [x + a * c + b * s, z - a * s + b * c], q = [P(-w / 2, -d / 2), P(w / 2, -d / 2), P(w / 2, d / 2), P(-w / 2, d / 2)].flat();
    this.prism(q, y, y + h, style, col, 0, col);
  }
  geo() {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.setAttribute('aCell', new THREE.Float32BufferAttribute(this.cell, 2)); g.setAttribute('aInfo', new THREE.Float32BufferAttribute(this.info, 2)); return g;
  }
}
export function facade(night: number) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .85, metalness: 0, envMapIntensity: 1 });
  m.onBeforeCompile = s => {
    s.uniforms.uNight = { value: night };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aCell; attribute vec2 aInfo; varying vec2 vCell; flat varying vec2 vInfo;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvCell = aCell; vInfo = aInfo;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
varying vec2 vCell; flat varying vec2 vInfo; uniform float uNight; float gGlass; vec3 gGlow;
float h21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float span(float x, float a, float b, float w){ return smoothstep(a - w, a + w, x) * (1. - smoothstep(b - w, b + w, x)); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
gGlass = 0.; gGlow = vec3(0.);
{ float st = floor(vInfo.x + .5); vec2 id = floor(vCell), f = fract(vCell), w = clamp(fwidth(vCell), .001, .5); float far = smoothstep(.35, 1.1, max(w.x, w.y));
  float r = h21(id + floor(vInfo.y * 977.)), r2 = h21(id.yx + 7.3 + vInfo.y); vec3 wall = diffuseColor.rgb, glass = vec3(.055, .075, .095); float win = 0., avg = .4, lit = 0.; vec3 glow = mix(vec3(1., .66, .33), vec3(.85, .93, 1.), step(.72, r2));
  if (st < .5) { win = span(f.x, .07, .93, w.x) * span(f.y, .3, .9, w.y); float mul = 1. - span(f.x, .485, .515, w.x); wall *= 1. - .22 * span(f.y, -.1, .06, w.y); wall *= .93 + .07 * step(.5, fract(id.x * .5)); win *= mul; glass = mix(glass, vec3(.32, .33, .34), step(.55, r2) * .55); avg = .5; lit = step(1. - .5 * uNight - .06, r); }
  else if (st < 1.5) { win = span(f.x, .05, .95, w.x) * span(f.y, .04, .97, w.y); glass = mix(diffuseColor.rgb * .30, diffuseColor.rgb * .16, step(.3, f.y)) * (.85 + .3 * r2); wall *= .55; avg = .88; float band = h21(vec2(floor(id.x / 6.), id.y) + vInfo.y); lit = step(1. - .52 * uNight, band) * (.5 + .5 * r); glow = mix(vec3(1., .82, .58), vec3(.8, .92, 1.), step(.5, h21(vec2(id.y, vInfo.y)))) * .75; }
  else if (st < 2.5) { float g = step(id.y, .5); win = mix(span(f.x, .06, .94, w.x) * span(f.y, .22, .84, w.y), span(f.x, .04, .96, w.x) * span(f.y, .04, .74, w.y), g); avg = .5; lit = max(step(1. - .5 * uNight, r), g * step(.25, r) * (.35 + .65 * uNight)); wall *= 1. - .3 * span(f.y, .93, 1.1, w.y); }
  else if (st < 3.5) { win = span(f.x, .24, .76, w.x) * span(f.y, .34, .8, w.y); avg = .24; lit = step(1. - .42 * uNight, r); wall *= .93 + .1 * h21(floor(vCell * vec2(14., 16.))) * (1. - far); }
  else if (st < 4.5) { win = span(f.x, .08, .92, w.x) * span(f.y, .3, .85, w.y); avg = .46; lit = step(1. - .3 * uNight, r); }
  else if (st < 5.5) { win = span(f.x, .1, .9, w.x) * span(f.y, .6, .82, w.y); avg = .18; wall *= .9 + .1 * step(.5, fract(vCell.x * 8.)); }
  else if (st > 6.5) { wall *= .9 + .12 * h21(floor(vCell * 2.)) * (1. - far); }
  if (st < 5.5) { win = mix(win, avg, far); gGlass = win; diffuseColor.rgb = mix(wall, glass, win); gGlow = glow * mix(lit, .28 * uNight, far) * win * (.35 + .65 * r2); } else diffuseColor.rgb = wall; }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, .12, gGlass);')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = gGlass * .62;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += gGlow * (.25 + uNight * 1.15);');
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
