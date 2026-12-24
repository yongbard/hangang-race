// 지도 자료 → 3D 동네. 땅, 도로, 건물, 나무, 가로등, 표지판, 랜드마크
import * as THREE from 'three';
import { HDRLoader } from 'three/examples/jsm/loaders/HDRLoader.js';
import { type Course, type MapData, SEG, heightAt, pointAt, roadY } from './core.ts';
import { Labels, Mesher, facade, hash } from './build.ts';
import { HAZE, SUN_AZ, SUN_EL } from './fx.ts';
import { asphalt, ground, plant, sides, street } from './street.ts';
const C = (v: number | string) => new THREE.Color(v);
export interface World { group: THREE.Group; sun: THREE.DirectionalLight; night: number; road(s: number): number; tick(t: number): void; floor: THREE.Object3D[]; places: { s: number; text: string }[]; sunDir: THREE.Vector3 }
const tl = new THREE.TextureLoader();
const tex = async (f: string, srgb: boolean) => { const t = await tl.loadAsync(`assets/${f}.webp`); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t; };
const PLACES: Record<string, [number, string][]> = { // 코스 위 거리 m, 보여 줄 이름
  gimpo: [[70, '한강센트럴자이 1단지'], [700, '김포대수로'], [1080, '라베니체'], [1500, '라베니체 마치에비뉴'], [1900, '금빛수로'], [2060, '장기도서관'], [2280, '한강중앙공원'], [2800, '장기역 · 골드라인']],
  yeouido: [[20, '파크원 · 더현대 서울'], [270, '여의도 한강공원'], [560, '여의나루역'], [1130, '여의도고등학교'], [1300, '여의대방로'], [2050, '한국거래소'], [2420, '페어몬트 앰배서더'], [2600, 'IFC 서울']],
};
const SHOPS = '약국,치킨,카페,수학학원,부동산,치과,헬스장,미용실,분식,김밥,세탁소,안경,편의점,영어학원,정형외과,피자,국밥,노래방,필라테스,소아과,빵집,횟집,태권도,독서실,꽃집,삼겹살,네일,한의원,문구점,칼국수'.split(',');
const SIGN_BG = [['#f4f1e8', '#c22a24'], ['#14532d', '#fff'], ['#1d3f8f', '#fff'], ['#c8271f', '#fff'], ['#f2b705', '#222'], ['#20242b', '#fff'], ['#fff', '#1b4fa0'], ['#e8641b', '#fff'], ['#5b2a86', '#fff']];

export async function buildWorld(m: MapData, c: Course, scene: THREE.Scene, renderer: THREE.WebGLRenderer, lite: boolean): Promise<World> {
  const night = m.id === 'yeouido' ? 1 : 0, G = m.grid, group = new THREE.Group(), H = (x: number, z: number) => heightAt(G, x, z);
  const two = async (f: string) => { const [map, normalMap] = await Promise.all([tex(f + '_Diffuse', true), tex(f + '_nor_gl', false)]); return { map, normalMap }; }, card = async (f: string, srgb: boolean) => { const t = await tex(f, srgb); t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; return t; };
  const [road, pave, brick, straw, leaf, treeC, treeN, sky, hdr] = await Promise.all([two('asphalt_04'), two('pavement_06'), two('brick_pavement_04'), two('withered_grass'), two('leaves_forest_ground'), card(`tree_col_${lite ? 2048 : 4096}`, true), card('tree_nor', false), tl.loadAsync(`assets/sky-${night ? 'dusk' : 'day'}.webp`), new HDRLoader().loadAsync(`assets/sky-${night ? 'dusk' : 'day'}.hdr`), document.fonts.load("40px 'Black Han Sans'", '한강센트럴자이장기역출발도착어린이보호구역천천히0123동')]);
  const trees = { map: treeC, normalMap: treeN };
  // 하늘과 빛. 해는 늦은 오후의 서남서쪽
  const sunAz = SUN_AZ, hdrAz = (night ? .61035 : .6123) * Math.PI * 2 - Math.PI, rot = hdrAz - sunAz, el = night ? .3 : SUN_EL;
  { const d = hdr.image.data as Uint16Array, top = THREE.DataUtils.toHalfFloat(9); for (let i = 0; i < d.length; i++) if (i % 4 < 3 && d[i] > top) d[i] = top; } // 해는 따로 비추므로 하늘 그림의 해는 눌러 둔다
  hdr.mapping = THREE.EquirectangularReflectionMapping; const pm = new THREE.PMREMGenerator(renderer); scene.environment = pm.fromEquirectangular(hdr).texture; hdr.dispose(); pm.dispose();
  scene.environmentRotation.set(0, rot, 0); scene.environmentIntensity = night ? .17 : .58;
  sky.colorSpace = THREE.SRGBColorSpace; const dome = new THREE.Mesh(new THREE.SphereGeometry(3800, 48, 24, 0, Math.PI * 2, 0, Math.PI * .5625), new THREE.MeshBasicMaterial({ map: sky, side: THREE.BackSide, fog: false, depthWrite: false, color: night ? 0x59628c : 0xffe2cc }));
  dome.rotation.y = rot; dome.renderOrder = -10; dome.name = 'sky'; group.add(dome);
  if (!night) (dome.material as THREE.Material).onBeforeCompile = s => { s.uniforms.uSun = { value: sunDir }; s.uniforms.uHz = { value: (scene.fog as THREE.FogExp2).color }; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vD;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvD = mat3(modelMatrix) * position;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vD; uniform vec3 uSun, uHz; ' + HAZE).replace('#include <opaque_fragment>', 'float k = max(0., dot(normalize(vD), uSun)); outgoingLight = outgoingLight * (.62 + outgoingLight * .7) + vec3(1., .62, .3) * (pow(k, 24.) * .5 + pow(k, 400.) * 2.) + vec3(1., .85, .6) * smoothstep(.99965, .9998, k) * 9.; vec3 hd = normalize(vD); outgoingLight = mix(outgoingLight, haze(hd, uHz), 1. - exp(-.06 / max(hd.y, .004)));\n#include <opaque_fragment>'); }; // 해 둘레는 화면보다 밝은 값으로 두어 번지게 한다
  scene.fog = new THREE.FogExp2(night ? 0x171d33 : 0xc08a6c, night ? .0008 : .00105);
  const sunDir = new THREE.Vector3(Math.cos(sunAz) * Math.cos(el), Math.sin(el), Math.sin(sunAz) * Math.cos(el));
  const sun = new THREE.DirectionalLight(night ? 0x8ea6e0 : 0xff9a4e, night ? .22 : 6.5); sun.castShadow = true; group.add(sun, sun.target); if (!night) group.add(new THREE.HemisphereLight(0xd8c0c0, 0xc08a60, .45)); // 땅과 건물에서 튀어 온 빛: 그늘이 파랗고 까맣게 죽지 않게 한다
  // 땅: 동네는 보도블록, 빈 땅은 마른 풀. 경계는 풀 무늬를 따라 들쭉날쭉하게 섞는다
  { const g = new THREE.BufferGeometry(), N = G.nx * G.nz, p = new Float32Array(N * 3), k1 = new Float32Array(N), uv = new Float32Array(N * 2), ix: number[] = [];
    for (let j = 0; j < G.nz; j++) for (let i = 0; i < G.nx; i++) { const k = j * G.nx + i, x = G.x + i * G.s, z = G.z + j * G.s; p.set([x, G.h[k] / 100, z], k * 3); k1[k] = G.cover[k] === '0' ? 0 : 1; uv.set([x / 3, z / 3], k * 2); if (i < G.nx - 1 && j < G.nz - 1) ix.push(k, k + G.nx, k + 1, k + 1, k + G.nx, k + G.nx + 1); }
    g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('aG', new THREE.BufferAttribute(k1, 1)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setIndex(ix); g.computeVertexNormals();
    const gm = new THREE.MeshStandardMaterial({ map: pave.map, roughness: .95, color: night ? 0x85888e : 0xffffff }); gm.customProgramCacheKey = () => 'land' + night;
    gm.onBeforeCompile = s => { s.uniforms.uDry = { value: straw.map }; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aG; varying float vG;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvG = aG;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vG; uniform sampler2D uDry;').replace('#include <map_fragment>', `vec3 pv = mix(vec3(texture2D(map, vMapUv).g), texture2D(map, vMapUv).rgb, .4) * 2.8, dg = mix(texture2D(uDry, vMapUv * .9).rgb, texture2D(uDry, vMapUv.yx * .23).rgb, .45); float n = texture2D(uDry, vMapUv * .061).g, n2 = texture2D(uDry, vMapUv.yx * .017 + .4).g; float k = smoothstep(.4, .6, vG + (n - .31) * 1.3); diffuseColor.rgb *= mix(pv * (.5 + n2 * 1.6), dg * (.3 + n * 1.1) * ${night ? 'vec3(.45, .55, .42)' : 'vec3(1.02, .98, .8)'}, k);`); };
    const e = new THREE.Mesh(g, gm); e.receiveShadow = true; group.add(e); }
  const wave = { value: 0 };
  const waterMat = new THREE.MeshStandardMaterial({ color: night ? 0x0a1626 : 0x24465a, roughness: .09, metalness: .35 });
  waterMat.onBeforeCompile = s => { s.uniforms.uT = wave; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvW = (modelMatrix * vec4(position, 1.)).xyz;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vW; uniform float uT;').replace('#include <normal_fragment_maps>', `vec2 q = vW.xz; vec2 g = vec2(0.); for (int i = 0; i < 5; i++) { float a = float(i) * 2.4, k = .35 + float(i) * .42; vec2 d = vec2(cos(a), sin(a)); g += d * cos(dot(q, d) * k + uT * (1. + k)) * .035; } normal = normalize((viewMatrix * vec4(normalize(vec3(-g.x, 1., -g.y)), 0.)).xyz);`); };
  const outer = new THREE.Mesh(new THREE.PlaneGeometry(9000, 9000), night ? waterMat : new THREE.MeshStandardMaterial({ color: 0x8a8468, roughness: 1 })); outer.rotation.x = -Math.PI / 2; outer.position.y = night ? -1.8 : -5.5; group.add(outer);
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
  flat(m.parks.filter(p => p[0] !== 1).map(p => p[1]), .03, ground(straw, night ? 0x5f7058 : 0xffffff, 1, .311, .2), 3);
  flat(m.parks.filter(p => p[0] === 1).map(p => p[1]), .05, ground(road, 0xc0694a, 2, .229, .4), 4);
  if (m.water.length) { flat(m.water, .22, layer(waterMat, 3), 5, false); }
  // 도로
  const ribbon = (lines: { pts: number[][]; w: number; closed?: boolean; bridge?: boolean }[], up: number, cuts: number, mat: THREE.Material) => {
    const p: number[] = [], uv: number[] = [], ar: number[] = [], ix: number[] = [];
    for (const { pts, w, closed, bridge } of lines) { let q = pts; if (!closed && !night) { q = [pts[0]]; for (let i = 1; i < pts.length; i++) { const a = pts[i - 1], b = pts[i], n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 9); for (let k = 1; k <= n; k++) q.push([a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n]); } }
      const n = q.length, base = p.length / 3; let len = 0; const L = q.map((a, i) => i ? len += Math.hypot(a[0] - q[i - 1][0], a[1] - q[i - 1][1]) : 0);
      for (let i = 0; i < n; i++) { const a = q[closed ? (i + n - 1) % n : Math.max(0, i - 1)], b = q[closed ? (i + 1) % n : Math.min(n - 1, i + 1)], d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, tx = (b[0] - a[0]) / d, tz = (b[1] - a[1]) / d;
        for (let k = 0; k <= cuts; k++) { const o = (k / cuts - .5) * w, x = q[i][0] - tz * o, z = q[i][1] + tx * o; let y = H(x, z); if ((bridge || night) && y < -.5) y = 0; p.push(x, y + up, z); uv.push(x / 3.2, z / 3.2); ar.push(o, L[i], w / 2, closed ? 1e6 : len); }
        if (i < n - 1 || closed) for (let k = 0; k < cuts; k++) { const s = base + i * (cuts + 1) + k, t = base + ((i + 1) % n) * (cuts + 1) + k; ix.push(s, s + 1, t, s + 1, t + 1, t); } } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('aR', new THREE.Float32BufferAttribute(ar, 4)); g.setIndex(ix); g.computeVertexNormals(); const e = new THREE.Mesh(g, mat); e.receiveShadow = true; group.add(e); return e;
  };
  const pair = (a: number[]) => { const o: number[][] = []; for (let i = 0; i < a.length; i += 2) o.push([a[i], a[i + 1]]); return o; };
  ribbon(m.roads.map(r => ({ pts: pair(r[2]), w: r[0], bridge: !!r[1] })), .07, 2, asphalt(road, night, null));
  const near = (x: number, z: number) => { let b = 1e9, at = 0; for (let i = 0; i < c.n; i += 2) { const d = (c.x[i] - x) ** 2 + (c.z[i] - z) ** 2; if (d < b) { b = d; at = i; } } return [Math.sqrt(b), at]; };
  const skin = (x: number, z: number) => { const [d, i] = near(x, z), y = H(x, z); return d < c.half + 1 ? roadY(c, m.rh, i * SEG) + .035 : (night && y < -.5 ? 0 : y) + .1; };
  // 횡단보도, 출발선, 결승선
  { const p: number[] = [], add = (x: number, z: number, tx: number, tz: number, l: number, w: number) => { const q = [[-l, -w], [l, -w], [l, w], [-l, w]].map(([a, b]) => [x + tx * a - tz * b, z + tz * a + tx * b]); for (const k of [0, 2, 1, 0, 3, 2]) p.push(q[k][0], skin(q[k][0], q[k][1]), q[k][1]); };
    for (const [ax, az, bx, bz] of m.cross) { const l = Math.hypot(bx - ax, bz - az), tx = (bx - ax) / l, tz = (bz - az) / l; if (l < 45) for (let t = .5; t < l; t += 1) add(ax + tx * t, az + tz * t, -tz, tx, 1.8, .25); }
    for (const s of m.loop ? [c.start] : [c.start, c.start + c.length]) for (let i = 0; i < 3; i++) for (let d = -c.half + .5 + (i % 2); d < c.half; d += 2) { const q = pointAt(c, s + i, d); add(q.x, q.z, q.tx, q.tz, .5, .5); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(p.flatMap((v, i) => i % 3 === 0 ? [v / 3, p[i + 2] / 3] : []), 2)); g.computeVertexNormals(); const e = new THREE.Mesh(g, layer(new THREE.MeshStandardMaterial({ color: 0xbfbfba, roughness: .85, map: road.map }), 9)); e.receiveShadow = true; group.add(e); }

  // 코스와의 거리(나무·간판 자리 고르기용)
  const floor: THREE.Object3D[] = group.children.filter(o => (o as THREE.Mesh).isMesh && o.name !== 'sky');
  // 건물
  const lab = new Labels(), tiles = new Map<string, Mesher>(), solid = new Mesher(), glowM = new Mesher();
  const tile = (x: number, z: number) => { const k = Math.floor(x / 260) + ',' + Math.floor(z / 260); let t = tiles.get(k); if (!t) tiles.set(k, t = new Mesher()); return t; };
  // 외벽 그림에 곱하는 색
  const APT = ['#ffffff', '#f6ecd9', '#e6ecef', '#f4e2d2', '#fff6e6'], GLASS = ['#ffffff', '#dfeaf2', '#cfe2ec', '#f2f4ee', '#d6dde6'], SHOP = ['#ffffff', '#ecdcc6', '#f6f2ea', '#cbc2b8', '#dcc6ac', '#aeaaa6'], HOUSE = ['#ffffff', '#f2dcc6', '#d2c6ba', '#ffe9d4', '#dcb09a', '#e8e4dc'];
  for (const [st, h, base, poly, name = ''] of m.buildings) {
    const N = poly.length / 2; let x = 0, z = 0, y = 1e9; for (let i = 0; i < N; i++) { x += poly[i * 2] / N; z += poly[i * 2 + 1] / N; y = Math.min(y, H(poly[i * 2], poly[i * 2 + 1])); }
    const seed = hash(x, z), pal = [APT, GLASS, SHOP, HOUSE, ['#ffe9c8', '#e2ab88', '#ffffff'], ['#dfe4e6', '#b4c4ce']][st], [d, at] = near(x, z), M = tile(x, z); y = Math.max(y, night ? 0 : -4) - .4;
    const cl = C(pal[Math.floor((st === 0 ? hash(Math.floor(x / 300), Math.floor(z / 300)) : seed) * pal.length)]), top = y + h + .4, roof = st === 2 || st === 3 ? C(seed > .45 ? '#5d7f68' : '#8b8a86') : C('#8d8d8a');
    const parc = /^파크원|^NH금융타워/.test(name), xi = m.id === 'gimpo' && st === 0 && x > 20 && x < 620 && z > 385 && z < 960;
    if (/^63빌딩/.test(name)) cl.set('#ffb04a'); if (name === '63스퀘어') continue;
    if (parc) cl.set('#dfe8ee');
    if (/라베니체/.test(name)) cl.set(['#ffd9ae', '#eab090', '#fff0cc', '#dc967e'][Math.floor(seed * 4)]);
    M.prism(poly, y + base, top, st, cl, seed, roof, /IFC$/.test(name) ? .86 : /^63빌딩/.test(name) ? .74 : 1, xi);
    if (st === 0 && h > 25) { // 아파트 옥탑과 밑동, 옆벽 동 번호
      const sc = (k: number) => poly.map((v, i) => i % 2 ? z + (v - z) * k : x + (v - x) * k); M.prism(sc(.42), top, top + 4.2, 6, xi ? C('#6a6e73') : cl, seed, roof); M.prism(sc(1.006), y, y + 3.4, 6, C(xi ? '#cfc4b2' : '#a8a096'), seed, roof);
      if (/^\d+\s?동$/.test(name) && d < 420) { let put = 0; const W: [number, number][] = []; for (let i = 0; i < N; i++) { const j = (i + 1) % N; W.push([Math.hypot(poly[j * 2] - poly[i * 2], poly[j * 2 + 1] - poly[i * 2 + 1]), i]); }
        for (const [l, i] of W.filter(w => w[0] > 6.5).sort((a, b) => a[0] - b[0])) { if (put >= 3) break; const j = (i + 1) % N, nx = (poly[j * 2 + 1] - poly[i * 2 + 1]) / l, nz = -(poly[j * 2] - poly[i * 2]) / l, px = (poly[i * 2] + poly[j * 2]) / 2, pz = (poly[i * 2 + 1] + poly[j * 2 + 1]) / 2; put++;
          if (xi) lab.add(lab.cell('자이', null, '#2f4a45'), px + nx * .15, top - 6, pz + nz * .15, nx, nz, 11, 2.75); if (xi) lab.add(lab.cell(name.replace(/\s?동/, ''), null, '#4b4038'), px + nx * .15, y + 15, pz + nz * .15, nx, nz, 9, 2.25); lab.add(lab.cell(name.replace(/\s?동/, ''), null, '#4b4038'), px + nx * .15, top - (xi ? 10.5 : 7), pz + nz * .15, nx, nz, 13, 3.25); } }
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
      if (st === 2 && h < 60 && !/더현대|롯데마트/.test(name)) for (let f = 0; f < Math.min(4, h / 3.8 - .5); f++) for (let u = 3.4; u < l - 2.5; u += 6.6) { const r = hash(u + ax, f + az); if (r < .22) continue; const ti = Math.floor(hash(r, 9) * SHOPS.length), t = SHOPS[ti], b = SIGN_BG[ti % SIGN_BG.length], w = 4.4 + r * 1.6; const sx = ax + ex * u / l, sz = az + ez * u / l, sy = y + .4 + 3.45 + f * 3.8; solid.box(sx + nx * .12, sy - .6, sz + nz * .12, w + .1, 1.2, .3, Math.atan2(nx, nz), C(b[0]).multiplyScalar(.7)); lab.add(lab.cell(t, b[0], b[1]), sx + nx * .29, sy, sz + nz * .29, nx, nz, w, 1.12); }
    } }
  }
  const fm = await facade(night || .42, sunDir, lite); for (const t of tiles.values()) { const e = new THREE.Mesh(t.geo(), fm); e.castShadow = e.receiveShadow = true; group.add(e); }

  // 나무와 가로등: 건물·다른 도로와 겹치지 않는 자리만
  const roadGrid = new Set<string>(), key = (x: number, z: number) => Math.round(x / 3) + ',' + Math.round(z / 3);
  const mark = (x: number, z: number, r: number) => { for (let a = -r; a <= r; a += 3) for (let b = -r; b <= r; b += 3) roadGrid.add(key(x + a, z + b)); };
  for (const r of m.roads) { const q = pair(r[2]); for (let i = 1; i < q.length; i++) { const l = Math.hypot(q[i][0] - q[i - 1][0], q[i][1] - q[i - 1][1]); for (let t = 0; t <= l; t += 3) mark(q[i - 1][0] + (q[i][0] - q[i - 1][0]) * t / l, q[i - 1][1] + (q[i][1] - q[i - 1][1]) * t / l, r[0] / 2); } }
  for (let i = 0; i < c.n; i++) mark(c.x[i], c.z[i], c.half);
  for (const b of m.buildings) { const q = pair(b[3]); for (let i = 0; i < q.length; i++) { const e = q[(i + 1) % q.length], l = Math.hypot(e[0] - q[i][0], e[1] - q[i][1]); for (let t = 0; t <= l; t += 3) mark(q[i][0] + (e[0] - q[i][0]) * t / l, q[i][1] + (e[1] - q[i][1]) * t / l, 3); } }
  for (const w of m.water) { const q = pair(w); let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (const [a, b] of q) { x0 = Math.min(x0, a); x1 = Math.max(x1, a); z0 = Math.min(z0, b); z1 = Math.max(z1, b); } for (let x = x0; x < x1; x += 3) for (let z = z0; z < z1; z += 3) if (inside(x, z, q)) roadGrid.add(key(x, z)); }
  const free = (x: number, z: number) => !roadGrid.has(key(x, z)), dry = (x: number, z: number) => H(x, z) > (night ? -.5 : -2);
  const S = sides(m, c, free), had = group.children.length; street(m, c, group, S, { asphalt: road, pave, brick, leaf, tree: trees }, night); floor.push(...group.children.slice(had));
  // 나무 그림 번호: 0 ~ 3 소나무, 4·5 겨울나무, 6 갈색 잎, 7 누런 잎
  const spots: number[][] = [], lamps: number[][] = [], pine = (x: number, z: number) => { const r = hash(x, z); spots.push([x, z, 8 + r * 5, Math.floor(hash(z, x) * 4)]); }, leafy = (x: number, z: number, bare: number) => { const r = hash(z, x); spots.push([x, z, 5.2 + hash(x, z) * 2.6, r < bare ? 4 + Math.floor(r * 40) % 2 : 6 + Math.floor(r * 40) % 2]); };
  for (let s = 8; s < c.n * SEG - 6; s += 9) for (const k of [0, 1]) { const sd = k * 2 - 1, i = Math.floor(s / SEG) % c.n, q = pointAt(c, s, sd * (c.half + 1.7)); if (S.kind[k][i] === 0) leafy(q.x, q.z, night ? .25 : .55); if (S.kind[k][i] === 2 && s % 2) { const w = pointAt(c, s, sd * (c.half + .62)); spots.push([w.x, w.z, 4.2, Math.floor(hash(s, k) * 4)]); }
    if (S.yard[k][i]) for (const o of [6, 8.6]) { const w = pointAt(c, s + o - 4 + hash(s, o) * 3, sd * (c.half + o + hash(o, s))); if (free(w.x, w.z)) hash(Math.floor(s / 60), k) > .4 ? pine(w.x, w.z) : leafy(w.x, w.z, .4); } }
  for (let s = 12, i = 0; s < c.n * SEG - 6; s += 30, i++) { const k = i % 2, sd = k * 2 - 1, q = pointAt(c, s, sd * (c.half + 1)); if (S.kind[k][Math.floor(s / SEG) % c.n] === 0) lamps.push([q.x, q.z, Math.atan2(q.tz * sd, -q.tx * sd)]); }
  for (const [k, r] of m.parks) if (k !== 1) { const q = pair(r); let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (const [a, b] of q) { x0 = Math.min(x0, a); x1 = Math.max(x1, a); z0 = Math.min(z0, b); z1 = Math.max(z1, b); } const n = Math.min(420, (x1 - x0) * (z1 - z0) / 260); for (let i = 0; i < n; i++) { const x = x0 + hash(i, x0) * (x1 - x0), z = z0 + hash(i, z0 + 5) * (z1 - z0); if (inside(x, z, q) && free(x, z) && dry(x, z)) hash(i, 77) > .45 ? pine(x, z) : leafy(x, z, .5); } }
  for (let j = 0; j < G.nz; j++) for (let i = 0; i < G.nx; i++) if (G.cover[j * G.nx + i] === '2') for (let k = 0; k < 2; k++) { const x = G.x + (i + hash(i + k * 9, j)) * G.s, z = G.z + (j + hash(j, i + k * 7)) * G.s; if (near(x, z)[0] < 620 && free(x, z)) pine(x, z); }
  for (const b of m.buildings) if (b[0] === 0) for (let i = 0; i < b[3].length; i += 4) { const x = b[3][i] + (hash(i, b[3][0]) - .5) * 34, z = b[3][i + 1] + (hash(b[3][1], i) - .5) * 34; if (free(x, z) && near(x, z)[0] < 260) hash(x, 5) > .5 ? pine(x, z) : leafy(x, z, .5); }
  plant(group, spots, H, trees, night, sunDir);
  { const pole = new Mesher(), gray = C(night ? '#3b4048' : '#8d9194'); pole.box(0, 0, 0, .18, 8.4, .18, 0, gray); pole.box(1.3, 8.3, 0, 2.8, .13, .13, 0, gray); const head = new THREE.BoxGeometry(.95, .1, .3); head.translate(2.4, 8.22, 0);
    const L = lamps.length, a = new THREE.InstancedMesh(pole.geo(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .5, metalness: .4 }), L), b = new THREE.InstancedMesh(head, new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffd9a0, emissiveIntensity: night ? 11 : 5 }), L), mx = new THREE.Matrix4(), e = new THREE.Euler();
    const pool = new THREE.InstancedMesh(new THREE.PlaneGeometry(26, 26).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: radial(), color: 0xffb870, transparent: true, opacity: .3, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -12, polygonOffsetUnits: -40, fog: false }), L);
    lamps.forEach(([x, z, r], i) => { mx.makeRotationFromEuler(e.set(0, r, 0)); mx.setPosition(x, H(x, z), z); a.setMatrixAt(i, mx); b.setMatrixAt(i, mx); mx.identity(); mx.setPosition(x + Math.cos(r) * 3, H(x, z) + .16, z - Math.sin(r) * 3); pool.setMatrixAt(i, mx); }); group.add(a, b); (pool.material as THREE.MeshBasicMaterial).opacity = night ? .3 : .1; group.add(pool); floor.push(pool); }

  // 파란 도로 표지판과 신호등: 길 이름이 바뀌는 모퉁이 앞에 실제 길 이름으로 세운다
  const gate = (s: number, text: string, bg: string, tall = 0) => { const q = pointAt(c, s), y = H(q.x, q.z), yaw = Math.atan2(q.tx, q.tz), W = c.half + 1; for (const sd of [-1, 1]) solid.box(q.x - q.tz * W * sd, y - .5, q.z + q.tx * W * sd, .4, 7.8 + tall, .4, yaw, C('#5d656d')); solid.box(q.x, y + 6.9 + tall, q.z, W * 2, .3, .3, yaw, C('#5d656d')); const w = tall ? W * 1.9 : 9, h = w / 4; for (const f of tall ? [1, -1] : [1]) lab.add(lab.cell(text, bg, '#ffffff'), q.x - q.tx * .3 * f, y + 6.9 + tall * .5, q.z - q.tz * .3 * f, -q.tx * f, -q.tz * f, w, h); return { q, y, yaw, W }; };
  const turns: [number, string][] = []; for (let i = 8; i < c.n - 8; i++) { let a = 0; for (let k = -7; k <= 7; k++) a += c.k[(i + k + c.n) % c.n] * SEG; const mid = Math.abs(c.k[i]) >= Math.max(...[-6, -4, -2, 2, 4, 6].map(k => Math.abs(c.k[(i + k + c.n) % c.n]))); if (Math.abs(a) > .75 && mid && (!turns.length || i * SEG - turns[turns.length - 1][0] > 60)) { let nm = ''; for (const [st, n] of m.names) if (st <= i + 14) nm = n; turns.push([i * SEG, (a > 0 ? '→ ' : '← ') + nm]); } }
  for (const [s, t] of turns) { if (s > 90) { const { q, y, yaw } = gate(s - 75, t, '#0b4ea2'); solid.box(q.x - q.tz * 5.6, y + 6.2, q.z + q.tx * 5.6, 2.3, .8, .35, yaw, C('#1c1f22')); }
    // 모퉁이 바깥의 방향 표시판
    const right = t[0] === '→'; for (let k = -2; k <= 3; k++) { const q = pointAt(c, s + k * 7, (right ? -1 : 1) * (c.half + 1.1)), y = H(q.x, q.z), b = pointAt(c, s + k * 7 - 26), l = Math.hypot(b.x - q.x, b.z - q.z), nx = (b.x - q.x) / l, nz = (b.z - q.z) / l; solid.box(q.x, y, q.z, .08, 1.5, .08, 0, C('#666')); lab.add(lab.cell(right ? '>>>>' : '<<<<', '#f2c200', '#15171a'), q.x + nx * .1, y + 1.75, q.z + nz * .1, nx, nz, 2.4, .6); } }
  gate(c.start, m.id === 'gimpo' ? '한강센트럴자이  출발' : '파크원  출발 · 도착', '#101418', 1.6); if (!c.loop) gate(c.start + c.length, '장기역  도착', '#6d5310', 1.6);
  // 지하철역 출입구
  for (const [x, z, ref] of m.entrances) { const [d, i] = near(x, z); if (d > 260) continue; const yaw = Math.atan2(c.tx[i], c.tz[i]); let ex = x, ez = z; if (d < c.half + 4) { const q = pointAt(c, i * SEG, Math.sign((x - c.x[i]) * -c.tz[i] + (z - c.z[i]) * c.tx[i]) * (c.half + 5)); ex = q.x; ez = q.z; } const y = H(ex, ez), st = m.id === 'gimpo' ? '장기역' : z > -80 && x < -100 ? '여의도역' : '여의나루역'; solid.box(ex, y - .3, ez, 3.4, 1.2, 7, yaw, C('#b8bcc0')); solid.box(ex, y + 3.1, ez, 4, .25, 8, yaw, C('#a9b0b5')); for (const [a, b] of [[-1.6, -3.3], [1.6, -3.3], [-1.6, 3.3], [1.6, 3.3]]) solid.box(ex + a * Math.cos(yaw) + b * Math.sin(yaw), y, ez - a * Math.sin(yaw) + b * Math.cos(yaw), .16, 3.2, .16, yaw, C('#80878d')); for (const f of [1, -1]) lab.add(lab.cell(`${st} ${ref}번 출구`, m.id === 'gimpo' ? '#a17a14' : '#5a2d91', '#fff'), ex + c.tx[i] * 4.1 * f, y + 3.6, ez + c.tz[i] * 4.1 * f, c.tx[i] * f, c.tz[i] * f, 4.2, 1.05); }
  { const e = new THREE.Mesh(solid.geo(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .55, metalness: .2 })); e.castShadow = true; group.add(e); const g = new THREE.Mesh(glowM.geo(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .4, emissive: 0xc0101a, emissiveIntensity: night ? .75 : 0 })); g.castShadow = true; group.add(g); group.add(lab.mesh(night ? .6 : .3)); }
  scene.add(group);
  return { group, floor, sun, night, road: s => roadY(c, m.rh, s), tick: t => { wave.value = t; }, places: PLACES[m.id].map(([s, text]) => ({ s, text })), sunDir };
}
const inside = (x: number, z: number, p: number[][]) => { let r = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) if ((p[i][1] > z) !== (p[j][1] > z) && x < (p[j][0] - p[i][0]) * (z - p[i][1]) / (p[j][1] - p[i][1]) + p[i][0]) r = !r; return r; };
export function radial() { const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d')!, r = g.createRadialGradient(64, 64, 0, 64, 64, 64); r.addColorStop(0, '#fff'); r.addColorStop(.35, '#777'); r.addColorStop(1, '#000'); g.fillStyle = r; g.fillRect(0, 0, 128, 128); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; }
