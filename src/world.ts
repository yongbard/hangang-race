// 지도 자료 → 3D 동네. 땅, 도로, 건물, 나무, 가로등, 표지판, 랜드마크
import * as THREE from 'three';
import { HDRLoader } from 'three/examples/jsm/loaders/HDRLoader.js';
import { type Course, type MapData, SEG, heightAt, pointAt } from './core.ts';
import { Labels, Mesher, facade, hash } from './build.ts';
const C = (v: number | string) => new THREE.Color(v);
export interface World { group: THREE.Group; sun: THREE.DirectionalLight; night: number; ground(x: number, z: number): number; tick(t: number): void; places: { s: number; text: string }[]; sunDir: THREE.Vector3 }
const tl = new THREE.TextureLoader();
const tex = async (f: string, srgb: boolean) => { const t = await tl.loadAsync(`assets/${f}.webp`); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t; };
const PLACES: Record<string, [number, string][]> = { // 코스 위 거리 m, 보여 줄 이름
  gimpo: [[70, '한강센트럴자이 1단지'], [700, '김포대수로'], [1080, '라베니체'], [1500, '라베니체 마치에비뉴'], [1900, '금빛수로'], [2060, '장기도서관'], [2280, '한강중앙공원'], [2800, '장기역 · 골드라인']],
  yeouido: [[20, '파크원 · 더현대 서울'], [270, '여의도 한강공원'], [560, '여의나루역'], [1130, '여의도고등학교'], [1300, '여의대방로'], [2050, '한국거래소'], [2420, '페어몬트 앰배서더'], [2600, 'IFC 서울']],
};
const SHOPS = '약국,치킨,카페,수학학원,부동산,치과,헬스장,미용실,분식,김밥,세탁소,안경,편의점,영어학원,정형외과,피자,국밥,노래방,필라테스,소아과,빵집,횟집,태권도,독서실,꽃집,삼겹살,네일,한의원,문구점,칼국수'.split(',');
const SIGN_BG = [['#f4f1e8', '#c22a24'], ['#14532d', '#fff'], ['#1d3f8f', '#fff'], ['#c8271f', '#fff'], ['#f2b705', '#222'], ['#20242b', '#fff'], ['#fff', '#1b4fa0'], ['#e8641b', '#fff'], ['#5b2a86', '#fff']];

export async function buildWorld(m: MapData, c: Course, scene: THREE.Scene, renderer: THREE.WebGLRenderer): Promise<World> {
  const night = m.id === 'yeouido' ? 1 : 0, G = m.grid, group = new THREE.Group(), H = (x: number, z: number) => heightAt(G, x, z);
  const [asC, asN, grC, grN, coC, coN, sky, hdr] = await Promise.all([tex('asphalt_02_Diffuse', true), tex('asphalt_02_nor_gl', false), tex('leafy_grass_Diffuse', true), tex('leafy_grass_nor_gl', false), tex('concrete_pavement_Diffuse', true), tex('concrete_pavement_nor_gl', false), tl.loadAsync(`assets/sky-${night ? 'dusk' : 'day'}.webp`), new HDRLoader().loadAsync(`assets/sky-${night ? 'dusk' : 'day'}.hdr`), document.fonts.load("40px 'Black Han Sans'", '한강센트럴자이장기역출발도착0123동')]);
  // 하늘과 빛. 해는 늦은 오후의 서남서쪽
  const sunAz = Math.PI * .86, hdrAz = (night ? .61035 : .59961) * Math.PI * 2 - Math.PI, rot = hdrAz - sunAz, el = night ? .3 : .35;
  hdr.mapping = THREE.EquirectangularReflectionMapping; const pm = new THREE.PMREMGenerator(renderer); scene.environment = pm.fromEquirectangular(hdr).texture; hdr.dispose(); pm.dispose();
  scene.environmentRotation.set(0, rot, 0); scene.environmentIntensity = night ? .26 : .7;
  sky.colorSpace = THREE.SRGBColorSpace; const dome = new THREE.Mesh(new THREE.SphereGeometry(3800, 48, 24, 0, Math.PI * 2, 0, Math.PI * .5625), new THREE.MeshBasicMaterial({ map: sky, side: THREE.BackSide, fog: false, depthWrite: false, toneMapped: false, color: night ? 0x59628c : 0xffffff }));
  dome.rotation.y = rot; dome.renderOrder = -10; dome.name = 'sky'; group.add(dome);
  scene.fog = new THREE.FogExp2(night ? 0x171d33 : 0xcfd0cb, night ? .00062 : .00052);
  const sunDir = new THREE.Vector3(Math.cos(sunAz) * Math.cos(el), Math.sin(el), Math.sin(sunAz) * Math.cos(el));
  const sun = new THREE.DirectionalLight(night ? 0x8ea6e0 : 0xffd9a8, night ? .45 : 2.1); sun.castShadow = true; group.add(sun, sun.target);
  // 땅
  { const g = new THREE.BufferGeometry(), N = G.nx * G.nz, p = new Float32Array(N * 3), col = new Float32Array(N * 3), uv = new Float32Array(N * 2), ix: number[] = [], pal = night ? [C(0x8d8f94), C(0x4c5a44), C(0x3c5236)] : [C(0xdcd8d0), C(0x9fb070), C(0x7a9058)];
    for (let j = 0; j < G.nz; j++) for (let i = 0; i < G.nx; i++) { const k = j * G.nx + i, x = G.x + i * G.s, z = G.z + j * G.s, q = pal[+G.cover[k]]; p.set([x, G.h[k] / 10, z], k * 3); col.set([q.r, q.g, q.b], k * 3); uv.set([x / 7, z / 7], k * 2); if (i < G.nx - 1 && j < G.nz - 1) ix.push(k, k + G.nx, k + 1, k + 1, k + G.nx, k + G.nx + 1); }
    g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setIndex(ix); g.computeVertexNormals();
    const e = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: coC, normalMap: coN, vertexColors: true, roughness: .92 })); e.receiveShadow = true; group.add(e); }
  const wave = { value: 0 };
  const waterMat = new THREE.MeshStandardMaterial({ color: night ? 0x0a1626 : 0x24465a, roughness: .09, metalness: .35 });
  waterMat.onBeforeCompile = s => { s.uniforms.uT = wave; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvW = (modelMatrix * vec4(position, 1.)).xyz;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vW; uniform float uT;').replace('#include <normal_fragment_maps>', `vec2 q = vW.xz; vec2 g = vec2(0.); for (int i = 0; i < 5; i++) { float a = float(i) * 2.4, k = .35 + float(i) * .42; vec2 d = vec2(cos(a), sin(a)); g += d * cos(dot(q, d) * k + uT * (1. + k)) * .035; } normal = normalize((viewMatrix * vec4(normalize(vec3(-g.x, 1., -g.y)), 0.)).xyz);`); };
  const outer = new THREE.Mesh(new THREE.PlaneGeometry(9000, 9000), night ? waterMat : new THREE.MeshStandardMaterial({ color: 0x7c8862, roughness: 1 })); outer.rotation.x = -Math.PI / 2; outer.position.y = night ? -1.8 : -5.5; group.add(outer);
  if (!night) { const w = new THREE.Mesh(new THREE.PlaneGeometry(5000, 5000), waterMat); w.rotation.x = -Math.PI / 2; w.position.y = -4.4; group.add(w); }
  // 바닥에 붙는 면들: 층마다 polygonOffset 을 달리해 깜박임을 막는다
  const layer = (mat: THREE.MeshStandardMaterial, k: number) => { mat.polygonOffset = true; mat.polygonOffsetFactor = -k; mat.polygonOffsetUnits = -k * 4; return mat; };
  const flat = (rings: number[][], up: number, mat: THREE.Material, uvs: number, level = false) => {
    const p: number[] = [], uv: number[] = [];
    for (const r of rings) { let pts: THREE.Vector2[] = []; for (let i = 0; i < r.length; i += 2) pts.push(new THREE.Vector2(r[i], r[i + 1])); if (pts[0].distanceTo(pts[pts.length - 1]) < .3) pts = pts.slice(0, -1); if (pts.length < 3) continue; if (THREE.ShapeUtils.isClockWise(pts)) pts.reverse();
      const y0 = level ? Math.min(...pts.map(q => H(q.x, q.y))) : 0;
      const tri = (a: THREE.Vector2, b: THREE.Vector2, d: THREE.Vector2, dep: number) => { const L = [a.distanceTo(b), b.distanceTo(d), d.distanceTo(a)], M = Math.max(...L); if (!level && !night && M > 18 && dep < 9) { if (M === L[0]) { const q = a.clone().lerp(b, .5); tri(a, q, d, dep + 1); tri(q, b, d, dep + 1); } else if (M === L[1]) { const q = b.clone().lerp(d, .5); tri(a, b, q, dep + 1); tri(a, q, d, dep + 1); } else { const q = d.clone().lerp(a, .5); tri(a, b, q, dep + 1); tri(q, b, d, dep + 1); } return; } for (const v of [d, b, a]) { p.push(v.x, (level ? y0 : H(v.x, v.y)) + up, v.y); uv.push(v.x / uvs, v.y / uvs); } };
      for (const t of THREE.ShapeUtils.triangulateShape(pts, [])) tri(pts[t[0]], pts[t[1]], pts[t[2]], 0); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.computeVertexNormals(); const e = new THREE.Mesh(g, mat); e.receiveShadow = true; group.add(e); return e;
  };
  flat(m.parks.filter(p => p[0] !== 1).map(p => p[1]), .03, layer(new THREE.MeshStandardMaterial({ map: grC, normalMap: grN, roughness: 1, color: night ? 0x8a9a80 : 0xe0eec0 }), 1), 5);
  flat(m.parks.filter(p => p[0] === 1).map(p => p[1]), .05, layer(new THREE.MeshStandardMaterial({ map: coC, roughness: 1, color: 0xb5714e }), 2), 5);
  if (m.water.length) { flat(m.water, .22, layer(waterMat, 3), 5, false); }
  // 도로
  const roadMat = (race: boolean) => { const r = layer(new THREE.MeshStandardMaterial({ map: asC, normalMap: asN, roughness: night ? .5 : .88, color: race ? (night ? 0x9298a4 : 0xc4c4c6) : (night ? 0x868c98 : 0xb4b3b2) }), race ? 6 : 4);
    r.onBeforeCompile = s => { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aR; varying vec4 vR;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvR = aR;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec4 vR; float ln(float x, float c, float h){ float w = fwidth(vR.x); return 1. - smoothstep(h - w * .5, h + w, abs(x - c)); }').replace('#include <color_fragment>', `#include <color_fragment>
{ float a = vR.x, e = vR.z - .45, open = min(smoothstep(9., 12., vR.y), smoothstep(9., 12., vR.w - vR.y)); float lane = ${race ? '3.25' : '3.2'}; float dash = step(fract(vR.y / 9.), .45);
 float white = ln(abs(a), e, .08); float q = abs(a) - floor(abs(a) / lane + .5) * lane; if (abs(a) > 1.6 && abs(a) < e - 1.) white = max(white, ln(q, 0., .07) * dash); float yellow = vR.z > 3.2 ? max(ln(abs(a), .16, .07), 0.) : 0.;
 diffuseColor.rgb *= 1. - .14 * exp(-pow((abs(abs(a) - 1.7) - .8) * 2.2, 2.)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.78), white * open * .85); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.86, .55, .08), yellow * open * .9); }`); }; return r; };
  const ribbon = (lines: { pts: number[][]; w: number; closed?: boolean; bridge?: boolean }[], up: number, cuts: number, mat: THREE.Material) => {
    const p: number[] = [], uv: number[] = [], ar: number[] = [], ix: number[] = [];
    for (const { pts, w, closed, bridge } of lines) { let q = pts; if (!closed && !night) { q = [pts[0]]; for (let i = 1; i < pts.length; i++) { const a = pts[i - 1], b = pts[i], n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 9); for (let k = 1; k <= n; k++) q.push([a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n]); } }
      const n = q.length, base = p.length / 3; let len = 0; const L = q.map((a, i) => i ? len += Math.hypot(a[0] - q[i - 1][0], a[1] - q[i - 1][1]) : 0);
      for (let i = 0; i < n; i++) { const a = q[closed ? (i + n - 1) % n : Math.max(0, i - 1)], b = q[closed ? (i + 1) % n : Math.min(n - 1, i + 1)], d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, tx = (b[0] - a[0]) / d, tz = (b[1] - a[1]) / d;
        for (let k = 0; k <= cuts; k++) { const o = (k / cuts - .5) * w, x = q[i][0] - tz * o, z = q[i][1] + tx * o; let y = H(x, z); if (bridge || night) y = Math.max(y, 0); p.push(x, y + up, z); uv.push(x / 6, z / 6); ar.push(o, L[i], w / 2, closed ? 1e6 : len); }
        if (i < n - 1 || closed) for (let k = 0; k < cuts; k++) { const s = base + i * (cuts + 1) + k, t = base + ((i + 1) % n) * (cuts + 1) + k; ix.push(s, s + 1, t, s + 1, t + 1, t); } } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('aR', new THREE.Float32BufferAttribute(ar, 4)); g.setIndex(ix); g.computeVertexNormals(); const e = new THREE.Mesh(g, mat); e.receiveShadow = true; group.add(e); return e;
  };
  const pair = (a: number[]) => { const o: number[][] = []; for (let i = 0; i < a.length; i += 2) o.push([a[i], a[i + 1]]); return o; }, route = pair(m.route);
  ribbon(m.roads.map(r => ({ pts: pair(r[2]), w: r[0], bridge: !!r[1] })), .07, 2, roadMat(false)); ribbon([{ pts: route, w: m.width + 1, closed: m.loop }], .1, 6, roadMat(true));
  // 횡단보도, 출발선, 결승선
  { const p: number[] = [], add = (x: number, z: number, tx: number, tz: number, l: number, w: number) => { const q = [[-l, -w], [l, -w], [l, w], [-l, w]].map(([a, b]) => [x + tx * a - tz * b, z + tz * a + tx * b]); for (const k of [0, 2, 1, 0, 3, 2]) p.push(q[k][0], Math.max(H(q[k][0], q[k][1]), night ? 0 : -9) + .12, q[k][1]); };
    for (const [ax, az, bx, bz] of m.cross) { const l = Math.hypot(bx - ax, bz - az), tx = (bx - ax) / l, tz = (bz - az) / l; if (l < 45) for (let t = .5; t < l; t += 1) add(ax + tx * t, az + tz * t, -tz, tx, 1.8, .25); }
    for (const s of m.loop ? [c.start] : [c.start, c.start + c.length]) for (let i = 0; i < 3; i++) for (let d = -c.half + .5 + (i % 2); d < c.half; d += 2) { const q = pointAt(c, s + i, d); add(q.x, q.z, q.tx, q.tz, .5, .5); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.computeVertexNormals(); const e = new THREE.Mesh(g, layer(new THREE.MeshStandardMaterial({ color: 0xd8d8d4, roughness: .8 }), 8)); e.receiveShadow = true; group.add(e); }

  // 코스와의 거리(나무·간판 자리 고르기용)
  const near = (x: number, z: number) => { let b = 1e9, at = 0; for (let i = 0; i < c.n; i += 2) { const d = (c.x[i] - x) ** 2 + (c.z[i] - z) ** 2; if (d < b) { b = d; at = i; } } return [Math.sqrt(b), at]; };
  // 건물
  const lab = new Labels(), tiles = new Map<string, Mesher>(), solid = new Mesher(), glowM = new Mesher();
  const tile = (x: number, z: number) => { const k = Math.floor(x / 260) + ',' + Math.floor(z / 260); let t = tiles.get(k); if (!t) tiles.set(k, t = new Mesher()); return t; };
  const APT = ['#d3cdc1', '#c8c1b4', '#cfcfcb', '#c3bcb0', '#cec5b4'], GLASS = ['#9fb6c6', '#8aa4b4', '#a9b7bd', '#7f9aae', '#b5bfc0'], SHOP = ['#cfc6b8', '#b9a58e', '#d8d5cf', '#a9998a', '#c4b7a4', '#8f8a86'], HOUSE = ['#a3694c', '#b98a68', '#d6cdbf', '#8d6a55', '#c9b79f', '#9a9a96'];
  for (const [st, h, base, poly, name = ''] of m.buildings) {
    const N = poly.length / 2; let x = 0, z = 0, y = 1e9; for (let i = 0; i < N; i++) { x += poly[i * 2] / N; z += poly[i * 2 + 1] / N; y = Math.min(y, H(poly[i * 2], poly[i * 2 + 1])); }
    const seed = hash(x, z), pal = [APT, GLASS, SHOP, HOUSE, ['#d9c7a6', '#c98f6a', '#d8d6d0'], ['#b9c0c4', '#8fa3b0']][st], [d, at] = near(x, z), M = tile(x, z); y = Math.max(y, night ? 0 : -4) - .4;
    const cl = C(pal[Math.floor((st === 0 ? hash(Math.floor(x / 300), Math.floor(z / 300)) : seed) * pal.length)]), top = y + h + .4, roof = st === 2 || st === 3 ? C(seed > .45 ? '#5d7f68' : '#8b8a86') : C('#8d8d8a');
    const parc = /^파크원|^NH금융타워/.test(name), xi = m.id === 'gimpo' && st === 0 && x > 20 && x < 620 && z > 385 && z < 960;
    if (xi) cl.set('#d2c7b3'); if (/^63빌딩/.test(name)) cl.set('#e0a24a'); if (name === '63스퀘어') continue;
    if (parc) cl.set('#8fa0ad');
    if (/라베니체/.test(name)) cl.set(['#d9b48c', '#c98d6b', '#e3cfa6', '#b9705a'][Math.floor(seed * 4)]);
    M.prism(poly, y + base, top, st, cl, seed, roof, /IFC$/.test(name) ? .86 : /^63빌딩/.test(name) ? .74 : 1, st === 0 ? 9 : 0);
    if (st === 0 && h > 25) { // 아파트 옥탑과 밑동, 옆벽 동 번호
      const sc = (k: number) => poly.map((v, i) => i % 2 ? z + (v - z) * k : x + (v - x) * k); M.prism(sc(.42), top, top + 4.2, 6, xi ? C('#8a6f58') : cl, seed, roof); M.prism(sc(1.008), y, y + 6.2, 6, C(xi ? '#8a7561' : '#8d877e'), seed, roof);
      if (/^\d+\s?동$/.test(name) && d < 420) { let put = 0; const W: [number, number][] = []; for (let i = 0; i < N; i++) { const j = (i + 1) % N; W.push([Math.hypot(poly[j * 2] - poly[i * 2], poly[j * 2 + 1] - poly[i * 2 + 1]), i]); }
        for (const [l, i] of W.filter(w => w[0] > 6.5).sort((a, b) => a[0] - b[0])) { if (put >= 3) break; const j = (i + 1) % N, nx = (poly[j * 2 + 1] - poly[i * 2 + 1]) / l, nz = -(poly[j * 2] - poly[i * 2]) / l, px = (poly[i * 2] + poly[j * 2]) / 2, pz = (poly[i * 2 + 1] + poly[j * 2 + 1]) / 2; put++;
          if (xi) lab.add(lab.cell('자이', null, '#3e5a53'), px + nx * .15, top - 6, pz + nz * .15, nx, nz, 11, 2.75); lab.add(lab.cell(name.replace(/\s?동/, ''), null, '#4b4038'), px + nx * .15, top - (xi ? 10.5 : 7), pz + nz * .15, nx, nz, 13, 3.25); } }
    } else if (h > 12 && st !== 3 && N < 24) { const sc = poly.map((v, i) => i % 2 ? z + (v - z) * .35 : x + (v - x) * .35); M.prism(sc, top, top + 3, 6, C('#9b9c9c'), seed, roof); }
    if (parc) for (let i = 0; i < N; i++) { // 파크원: 모서리를 따라 꼭대기 위까지 솟는 빨간 기둥
      const a = [poly[(i * 2 - 2 + N * 2) % (N * 2)], poly[(i * 2 - 1 + N * 2) % (N * 2)]], b = [poly[i * 2], poly[i * 2 + 1]], e = [poly[(i * 2 + 2) % (N * 2)], poly[(i * 2 + 3) % (N * 2)]], cr = (b[0] - a[0]) * (e[1] - b[1]) - (b[1] - a[1]) * (e[0] - b[0]); if (cr < 0) continue; // 들어간 모서리는 뺀다
      const yaw = -Math.atan2(e[1] - b[1], e[0] - b[0]); (night ? glowM : solid).box(b[0], y, b[1], 3.4, h + 9, 3.4, yaw, C('#b01c22')); }
    if (/^페어몬트/.test(name)) for (let k = 0; k < 8; k++) { const i = Math.floor(k * N / 8); glowM.box(poly[i * 2], y, poly[i * 2 + 1], 1.4, h + 2, 1.4, 0, C('#a01a20')); }
    if (name === '더현대 서울') { // 지붕을 줄로 매단 빨간 기둥 8개
      const u = [poly[2] - poly[0], poly[3] - poly[1]], l = Math.hypot(u[0], u[1]), ux = u[0] / l, uz = u[1] / l; for (let k = 0; k < 4; k++) for (const s of [-1, 1]) { const px = x + ux * (k - 1.5) * 36 - uz * s * 26, pz = z + uz * (k - 1.5) * 36 + ux * s * 26; glowM.box(px, top - 2, pz, 1.8, 26, 1.8, 0, C('#c4201f')); for (const q of [-1, 1]) for (let t = 0; t < 12; t++) { const f = t / 12; solid.box(px + ux * q * 17 * f, top + 23 * (1 - f), pz + uz * q * 17 * f, .5, 2.1, .5, 0, C('#c9c9c9')); } }
    }
    if (name === '국회의사당') { const dm = new THREE.Mesh(new THREE.SphereGeometry(32, 40, 16, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x6fa89a, roughness: .5, emissive: 0x2f5a50, emissiveIntensity: .6 })); dm.scale.y = .72; dm.position.set(x, top, z); group.add(dm); }
    // 상가 간판과 건물 이름
    if (d < 130 && (st === 2 || st === 1 || st === 4)) { let named = false; for (let i = 0; i < N; i++) { const j = (i + 1) % N, ax = poly[i * 2], az = poly[i * 2 + 1], ex = poly[j * 2] - ax, ez = poly[j * 2 + 1] - az, l = Math.hypot(ex, ez); if (l < 7) continue; const nx = ez / l, nz = -ex / l, px = ax + ex / 2, pz = az + ez / 2; if ((c.x[at] - px) * nx + (c.z[at] - pz) * nz < 0) continue;
      if (name && !named && l > 9 && !/주유소|동$/.test(name)) { named = true; const w = Math.min(l * .8, h > 60 ? 26 : 16), nm = name.replace(/\(.*\)/, '').replace(' 앰배서더 서울', ''); lab.add(lab.cell(nm, null, night ? '#ffffff' : '#fdfaf2'), px + nx * .2, top - w * .16, pz + nz * .2, nx, nz, w, w / 4); }
      if (st === 2 && h < 60 && !/더현대|롯데마트/.test(name)) for (let f = 0; f < Math.min(4, h / 3.8 - .5); f++) for (let u = 3.4; u < l - 2.5; u += 6.6) { const r = hash(u + ax, f + az); if (r < .22) continue; const ti = Math.floor(hash(r, 9) * SHOPS.length), t = SHOPS[ti], b = SIGN_BG[ti % SIGN_BG.length], w = 4.4 + r * 1.6; lab.add(lab.cell(t, b[0], b[1]), ax + ex * u / l + nx * .18, y + .4 + 3.45 + f * 3.8, az + ez * u / l + nz * .18, nx, nz, w, 1.12); }
    } }
  }
  const fm = facade(night); for (const t of tiles.values()) { const e = new THREE.Mesh(t.geo(), fm); e.castShadow = e.receiveShadow = true; group.add(e); }

  // 방호벽: 굽은 곳은 빨강·하양, 곧은 곳은 콘크리트
  { const prof = [[0, 0], [.06, .28], [.2, .45], [.26, .92], [.44, .92], [.6, 0]], p: number[] = [], n: number[] = [], col: number[] = [], red = C('#c5281f'), wh = C('#d2d0c9'), gr = C('#a9a8a3');
    for (const sd of [-1, 1]) for (let i = 0; i < (c.loop ? c.n : c.n - 1); i++) { const j = (i + 1) % c.n; let bend = 0; for (let k = -6; k <= 6; k++) bend = Math.max(bend, Math.abs(c.k[c.loop ? (i + k + c.n) % c.n : Math.min(c.n - 1, Math.max(0, i + k))])); const q = bend > .012 ? (i % 2 ? red : wh) : i % 8 === 0 ? wh : gr;
      const P = (a: number, o: number, h: number) => { const w = (c.half + o) * sd, x = c.x[a] - c.tz[a] * w, z = c.z[a] + c.tx[a] * w; return [x, H(x, z) + h, z]; };
      for (let k = 0; k < prof.length - 1; k++) { const a = P(i, prof[k][0], prof[k][1]), b = P(i, prof[k + 1][0], prof[k + 1][1]), d = P(j, prof[k + 1][0], prof[k + 1][1]), e = P(j, prof[k][0], prof[k][1]); const u = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]), v = new THREE.Vector3(e[0] - a[0], e[1] - a[1], e[2] - a[2]), nn = sd > 0 ? u.cross(v) : v.cross(u); nn.normalize(); for (const t of sd > 0 ? [a, b, d, a, d, e] : [a, d, b, a, e, d]) { p.push(...t); n.push(nn.x, nn.y, nn.z); col.push(q.r, q.g, q.b); } } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); const e = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .75, side: THREE.DoubleSide })); e.castShadow = e.receiveShadow = true; group.add(e); }

  // 나무와 가로등: 건물·다른 도로와 겹치지 않는 자리만
  const roadGrid = new Set<string>(), key = (x: number, z: number) => Math.round(x / 3) + ',' + Math.round(z / 3);
  const mark = (x: number, z: number, r: number) => { for (let a = -r; a <= r; a += 3) for (let b = -r; b <= r; b += 3) roadGrid.add(key(x + a, z + b)); };
  for (const r of m.roads) { const q = pair(r[2]); for (let i = 1; i < q.length; i++) { const l = Math.hypot(q[i][0] - q[i - 1][0], q[i][1] - q[i - 1][1]); for (let t = 0; t <= l; t += 3) mark(q[i - 1][0] + (q[i][0] - q[i - 1][0]) * t / l, q[i - 1][1] + (q[i][1] - q[i - 1][1]) * t / l, r[0] / 2); } }
  for (let i = 0; i < c.n; i++) mark(c.x[i], c.z[i], c.half);
  for (const b of m.buildings) { const q = pair(b[3]); for (let i = 0; i < q.length; i++) { const e = q[(i + 1) % q.length], l = Math.hypot(e[0] - q[i][0], e[1] - q[i][1]); for (let t = 0; t <= l; t += 3) mark(q[i][0] + (e[0] - q[i][0]) * t / l, q[i][1] + (e[1] - q[i][1]) * t / l, 3); } }
  for (const w of m.water) { const q = pair(w); let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (const [a, b] of q) { x0 = Math.min(x0, a); x1 = Math.max(x1, a); z0 = Math.min(z0, b); z1 = Math.max(z1, b); } for (let x = x0; x < x1; x += 3) for (let z = z0; z < z1; z += 3) if (inside(x, z, q)) roadGrid.add(key(x, z)); }
  const free = (x: number, z: number) => !roadGrid.has(key(x, z)), dry = (x: number, z: number) => H(x, z) > (night ? -.5 : -2);
  const spots: number[][] = [], lamps: number[][] = [];
  for (let s = 6; s < c.n * SEG - 6; s += 11) for (const sd of [-1, 1]) for (const off of [3.4, 11]) { const q = pointAt(c, s + (off > 5 ? 5 : 0), sd * (c.half + off + hash(s, off) * .8)); if (free(q.x, q.z) && dry(q.x, q.z)) spots.push([q.x, q.z, 1]); }
  for (let s = 10, i = 0; s < c.n * SEG - 6; s += 30, i++) { const sd = i % 2 ? 1 : -1, q = pointAt(c, s, sd * (c.half + 1.3)); lamps.push([q.x, q.z, Math.atan2(q.tz * sd, -q.tx * sd)]); }
  for (const [k, r] of m.parks) if (k !== 1) { const q = pair(r); let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (const [a, b] of q) { x0 = Math.min(x0, a); x1 = Math.max(x1, a); z0 = Math.min(z0, b); z1 = Math.max(z1, b); } const n = Math.min(420, (x1 - x0) * (z1 - z0) / 260); for (let i = 0; i < n; i++) { const x = x0 + hash(i, x0) * (x1 - x0), z = z0 + hash(i, z0 + 5) * (z1 - z0); if (inside(x, z, q) && free(x, z) && dry(x, z)) spots.push([x, z, near(x, z)[0] < 160 ? 1 : 0]); } }
  for (let j = 0; j < G.nz; j++) for (let i = 0; i < G.nx; i++) if (G.cover[j * G.nx + i] === '2') for (let k = 0; k < 2; k++) { const x = G.x + (i + hash(i + k * 9, j)) * G.s, z = G.z + (j + hash(j, i + k * 7)) * G.s; if (near(x, z)[0] < 620 && free(x, z)) spots.push([x, z, 0]); }
  for (const b of m.buildings) if (b[0] === 0) for (let i = 0; i < b[3].length; i += 4) { const x = b[3][i] + (hash(i, b[3][0]) - .5) * 34, z = b[3][i + 1] + (hash(b[3][1], i) - .5) * 34; if (free(x, z) && near(x, z)[0] < 260) spots.push([x, z, 0]); }
  plant(group, spots, H, night);
  { const pole = new Mesher(), gray = C(night ? '#3b4048' : '#6d747b'); pole.box(0, 0, 0, .18, 8.4, .18, 0, gray); pole.box(1.3, 8.3, 0, 2.8, .13, .13, 0, gray); const head = new THREE.BoxGeometry(.95, .1, .3); head.translate(2.4, 8.22, 0);
    const L = lamps.length, a = new THREE.InstancedMesh(pole.geo(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .5, metalness: .4 }), L), b = new THREE.InstancedMesh(head, new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffd9a0, emissiveIntensity: night ? 9 : .2 }), L), mx = new THREE.Matrix4(), e = new THREE.Euler();
    const pool = new THREE.InstancedMesh(new THREE.PlaneGeometry(26, 26).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: radial(), color: 0xffb870, transparent: true, opacity: .3, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -12, polygonOffsetUnits: -40, fog: false }), L);
    lamps.forEach(([x, z, r], i) => { mx.makeRotationFromEuler(e.set(0, r, 0)); mx.setPosition(x, H(x, z), z); a.setMatrixAt(i, mx); b.setMatrixAt(i, mx); mx.identity(); mx.setPosition(x + Math.cos(r) * 3, H(x, z) + .16, z - Math.sin(r) * 3); pool.setMatrixAt(i, mx); }); group.add(a, b); if (night) group.add(pool); }

  // 파란 도로 표지판과 신호등: 길 이름이 바뀌는 모퉁이 앞에 실제 길 이름으로 세운다
  const gate = (s: number, text: string, bg: string, tall = 0) => { const q = pointAt(c, s), y = H(q.x, q.z), yaw = Math.atan2(q.tx, q.tz), W = c.half + 1; for (const sd of [-1, 1]) solid.box(q.x - q.tz * W * sd, y - .5, q.z + q.tx * W * sd, .4, 7.8 + tall, .4, yaw, C('#5d656d')); solid.box(q.x, y + 6.9 + tall, q.z, W * 2, .3, .3, yaw, C('#5d656d')); const w = tall ? W * 1.9 : 9, h = w / 4; for (const f of tall ? [1, -1] : [1]) lab.add(lab.cell(text, bg, '#ffffff'), q.x - q.tx * .3 * f, y + 6.9 + tall * .5, q.z - q.tz * .3 * f, -q.tx * f, -q.tz * f, w, h); return { q, y, yaw, W }; };
  const turns: [number, string][] = []; for (let i = 8; i < c.n - 8; i++) { let a = 0; for (let k = -7; k <= 7; k++) a += c.k[(i + k + c.n) % c.n] * SEG; const mid = Math.abs(c.k[i]) >= Math.max(...[-6, -4, -2, 2, 4, 6].map(k => Math.abs(c.k[(i + k + c.n) % c.n]))); if (Math.abs(a) > .75 && mid && (!turns.length || i * SEG - turns[turns.length - 1][0] > 60)) { let nm = ''; for (const [st, n] of m.names) if (st <= i + 14) nm = n; turns.push([i * SEG, (a > 0 ? '→ ' : '← ') + nm]); } }
  for (const [s, t] of turns) { if (s > 90) { const { q, y, yaw } = gate(s - 75, t, '#0b4ea2'); solid.box(q.x - q.tz * 5.6, y + 6.2, q.z + q.tx * 5.6, 2.3, .8, .35, yaw, C('#1c1f22')); }
    // 모퉁이 바깥의 방향 표시판
    const right = t[0] === '→'; for (let k = -2; k <= 3; k++) { const q = pointAt(c, s + k * 7, (right ? -1 : 1) * (c.half + 1.1)), y = H(q.x, q.z), b = pointAt(c, s + k * 7 - 26), l = Math.hypot(b.x - q.x, b.z - q.z), nx = (b.x - q.x) / l, nz = (b.z - q.z) / l; solid.box(q.x, y, q.z, .1, 1.4, .1, 0, C('#666')); lab.add(lab.cell(right ? '>>>>' : '<<<<', '#f2c200', '#15171a'), q.x + nx * .1, y + 1.75, q.z + nz * .1, nx, nz, 3.4, .85); } }
  gate(c.start, m.id === 'gimpo' ? '한강센트럴자이  출발' : '파크원  출발 · 도착', '#101418', 1.6); if (!c.loop) gate(c.start + c.length, '장기역  도착', '#6d5310', 1.6);
  // 지하철역 출입구
  for (const [x, z, ref] of m.entrances) { const [d, i] = near(x, z); if (d > 260) continue; const yaw = Math.atan2(c.tx[i], c.tz[i]); let ex = x, ez = z; if (d < c.half + 4) { const q = pointAt(c, i * SEG, Math.sign((x - c.x[i]) * -c.tz[i] + (z - c.z[i]) * c.tx[i]) * (c.half + 5)); ex = q.x; ez = q.z; } const y = H(ex, ez), st = m.id === 'gimpo' ? '장기역' : z > -80 && x < -100 ? '여의도역' : '여의나루역'; solid.box(ex, y - .3, ez, 3.4, 1.2, 7, yaw, C('#b8bcc0')); solid.box(ex, y + 3.1, ez, 4, .25, 8, yaw, C('#e8eaec')); for (const [a, b] of [[-1.6, -3.3], [1.6, -3.3], [-1.6, 3.3], [1.6, 3.3]]) solid.box(ex + a * Math.cos(yaw) + b * Math.sin(yaw), y, ez - a * Math.sin(yaw) + b * Math.cos(yaw), .16, 3.2, .16, yaw, C('#80878d')); for (const f of [1, -1]) lab.add(lab.cell(`${st} ${ref}번 출구`, m.id === 'gimpo' ? '#a17a14' : '#5a2d91', '#fff'), ex + c.tx[i] * 4.1 * f, y + 3.6, ez + c.tz[i] * 4.1 * f, c.tx[i] * f, c.tz[i] * f, 4.2, 1.05); }
  { const e = new THREE.Mesh(solid.geo(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .55, metalness: .2 })); e.castShadow = true; group.add(e); const g = new THREE.Mesh(glowM.geo(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .4, emissive: 0xc0101a, emissiveIntensity: night ? .75 : 0 })); g.castShadow = true; group.add(g); group.add(lab.mesh(night ? .32 : .08)); }
  scene.add(group);
  return { group, sun, night, ground: (x, z) => Math.max(H(x, z), night ? 0 : -9), tick: t => { wave.value = t; }, places: PLACES[m.id].map(([s, text]) => ({ s, text })), sunDir };
}
const inside = (x: number, z: number, p: number[][]) => { let r = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) if ((p[i][1] > z) !== (p[j][1] > z) && x < (p[j][0] - p[i][0]) * (z - p[i][1]) / (p[j][1] - p[i][1]) + p[i][0]) r = !r; return r; };
export function radial() { const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d')!, r = g.createRadialGradient(64, 64, 0, 64, 64, 64); r.addColorStop(0, '#fff'); r.addColorStop(.35, '#777'); r.addColorStop(1, '#000'); g.fillStyle = r; g.fillRect(0, 0, 128, 128); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; }
function leafTex() {
  const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d')!;
  for (let i = 0; i < 1300; i++) { const a = hash(i, 1) * 6.283, r = Math.sqrt(hash(i, 2)) * 104, x = 128 + Math.cos(a) * r, y = 128 + Math.sin(a) * r, v = 120 + hash(i, 3) * 135 | 0; g.save(); g.translate(x, y); g.rotate(hash(i, 4) * 6.28); g.fillStyle = `rgb(${v},${v},${v})`; g.beginPath(); g.ellipse(0, 0, 8.5, 4, 0, 0, 6.29); g.fill(); g.restore(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function plant(group: THREE.Group, spots: number[][], H: (x: number, z: number) => number, night: number) {
  const crown = (cards: number) => { const p: number[] = [], n: number[] = [], uv: number[] = [], o = new THREE.Object3D(), v = new THREE.Vector3();
    for (let i = 0; i < cards; i++) { const t = (i + .5) / cards, y = 1 - 2 * t, a = i * 2.4, r = Math.sqrt(1 - y * y) * .62; o.position.set(Math.cos(a) * r, y * .5, Math.sin(a) * r); o.rotation.set((hash(i, 5) - .5) * 1.2 - y * .5, a * 1.7, hash(i, 6)); o.updateMatrix(); const s = cards < 8 ? 1.05 : .78; for (const [x, w] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]) { v.set(x * s, w * s, 0).applyMatrix4(o.matrix); p.push(v.x, v.y, v.z); v.y += .35; v.normalize(); n.push(v.x, v.y, v.z); uv.push(x * .5 + .5, w * .5 + .5); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); return g; };
  const mat = new THREE.MeshStandardMaterial({ map: leafTex(), alphaTest: .45, side: THREE.DoubleSide, roughness: .9 }), bark = new THREE.MeshStandardMaterial({ color: 0x5a4a3c, roughness: 1 }), mx = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), col = new THREE.Color();
  mat.onBeforeCompile = s => { s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize(vNormal); if (abs(dot(normalize(cross(dFdx(vViewPosition), dFdy(vViewPosition))), normalize(vViewPosition))) < .4) discard;'); }; // 뒷면도 바깥 방향 빛을 받아 둥글게 보인다
  for (const k of [1, 0]) { const S = spots.filter(s => s[2] === k), a = new THREE.InstancedMesh(crown(k ? 15 : 6), mat, S.length), b = new THREE.InstancedMesh(new THREE.CylinderGeometry(.09, .16, 1, 6).translate(0, .5, 0), bark, S.length);
    S.forEach(([x, z], i) => { const r = hash(x, z), h = k ? 3 + r * 1.6 : 3 + r * 3, w = k ? 2.1 + r : 2.7 + r * 1.6, y = H(x, z); q.setFromAxisAngle(up, r * 6.28); mx.compose(new THREE.Vector3(x, y + h + w * .55, z), q, new THREE.Vector3(w, w * 1.12, w)); a.setMatrixAt(i, mx); const g = hash(z, x); col.set(k && g > .62 ? (g > .8 ? '#d8a32c' : '#b9b23c') : ['#5f8a3c', '#4f7a38', '#6f9444'][Math.floor(r * 3)]); col.multiplyScalar(night ? .5 : .78); a.setColorAt(i, col); mx.compose(new THREE.Vector3(x, y - .2, z), q, new THREE.Vector3(1.2, h + w * .4, 1.2)); b.setMatrixAt(i, mx); });
    a.castShadow = k === 1; a.receiveShadow = true; group.add(a, b); }
}
