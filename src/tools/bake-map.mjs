// data/raw 의 OpenStreetMap·높이 자료 → src/public/maps/{이름}.json. 실행: node src/tools/bake-map.mjs
// 좌표는 미터, x 동쪽, z 남쪽(북쪽이 -z). 길이는 0.1m 까지만 남긴다.
import fs from 'node:fs'; import sharp from 'sharp';
const MAPS = {
  gimpo: {
    name: '김포 한강신도시', origin: [37.6392, 126.6745], loop: false, width: 13, first: '한강센트럴자이', sigma: 17, keep: 620, far: 1000,
    via: [[37.63525, 126.67565], [37.63365, 126.6784], [37.6342, 126.6797], [37.6352, 126.68], [37.63585, 126.6795], [37.6381, 126.679], [37.6413, 126.68], [37.64295, 126.6783], [37.6415, 126.677], [37.6421, 126.6724], [37.64405, 126.66895]],
    after: 90,
  },
  yeouido: {
    name: '여의도 파크원', origin: [37.5250, 126.9290], loop: true, width: 16, first: '여의대로', sigma: 17, keep: 520, far: 1250,
    roll: 30, via: [[37.5269, 126.92625], [37.5276, 126.9278, 1], [37.5289, 126.9299, 1], [37.5268, 126.9325], [37.5245, 126.9354], [37.5215, 126.9353], [37.522, 126.9307], [37.5269, 126.92625]],
  },
};
const r1 = v => Math.round(v * 10) / 10;
fs.mkdirSync('src/public/maps', { recursive: true });
const load = (id, k) => JSON.parse(fs.readFileSync(`data/raw/${id}-${k}.json`)).elements;
const dem = {};
for (const f of fs.readdirSync('data/raw').filter(f => f.startsWith('dem_'))) dem[f.slice(7, -4)] = await sharp('data/raw/' + f).removeAlpha().raw().toBuffer();
function demAt(la, lo) {
  const n = 2 ** 14, r = la * Math.PI / 180, fx = (lo + 180) / 360 * n, fy = (1 - Math.asinh(Math.tan(r)) / Math.PI) / 2 * n, x = fx | 0, y = fy | 0, b = dem[x + '_' + y];
  if (!b) return null;
  const i = (((fy - y) * 256 | 0) * 256 + ((fx - x) * 256 | 0)) * 3; return b[i] * 256 + b[i + 1] + b[i + 2] / 256 - 32768;
}
const inPoly = (x, z, p) => { let c = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) if ((p[i][1] > z) !== (p[j][1] > z) && x < (p[j][0] - p[i][0]) * (z - p[i][1]) / (p[j][1] - p[i][1]) + p[i][0]) c = !c; return c; };
const area = p => { let a = 0; for (let i = 0, j = p.length - 1; i < p.length; j = i++) a += p[j][0] * p[i][1] - p[i][0] * p[j][1]; return a / 2; };
const hyp = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

for (const [id, M] of Object.entries(MAPS)) {
  const [la0, lo0] = M.origin, kx = 111320 * Math.cos(la0 * Math.PI / 180), ky = 110990;
  const P = p => [(p.lon - lo0) * kx, -(p.lat - la0) * ky], LL = (x, z) => [la0 - z / ky, lo0 + x / kx];
  const roads = load(id, 'roads'), blds = load(id, 'buildings');
  const low = t => t.tunnel && t.tunnel !== 'no' || +t.layer < 0 || t.highway === 'construction' || t.highway === 'proposed';
  const DRIVE = /^(trunk|primary|secondary|tertiary|residential|unclassified|service|living_street)(_link)?$/;
  // 1) 길 찾기
  const adj = new Map(), pos = new Map(), key = p => p.lat + ',' + p.lon;
  for (const w of roads) if (w.geometry && DRIVE.test(w.tags?.highway) && !low(w.tags) && w.tags.highway !== 'service') {
    const g = w.geometry, ow = w.tags.oneway === 'yes';
    for (let i = 0; i < g.length; i++) { pos.set(key(g[i]), P(g[i])); if (!adj.has(key(g[i]))) adj.set(key(g[i]), []); }
    for (let i = 1; i < g.length; i++) { const d = hyp(P(g[i - 1]), P(g[i])) * (/residential|unclassified/.test(w.tags.highway) ? 1.5 : 1); adj.get(key(g[i - 1])).push([key(g[i]), d, w.tags.name]); adj.get(key(g[i])).push([key(g[i - 1]), ow ? d * 3 : d, w.tags.name]); /* 통제한 경주라 역방향도 가되 되도록 피한다 */ }
  }
  const near = ([lat, lon]) => { const q = P({ lat, lon }); let b, bd = 1e9; for (const [k, p] of pos) { const d = hyp(p, q); if (d < bd) { bd = d; b = k; } } return b; };
  function path(a, b) {
    const D = new Map([[a, 0]]), prev = new Map(), done = new Set(), q = [[0, a]];
    while (q.length) {
      q.sort((x, y) => y[0] - x[0]); const [d, k] = q.pop(); if (done.has(k)) continue; done.add(k); if (k === b) break;
      for (const [n, l, nm] of adj.get(k)) if (d + l < (D.get(n) ?? 1e9)) { D.set(n, d + l); prev.set(n, [k, nm]); q.push([d + l, n]); }
    }
    const out = []; for (let k = b; k !== a; k = prev.get(k)[0]) { if (!prev.has(k)) throw new Error(`길 없음 ${a} → ${b}`); out.unshift([pos.get(k), prev.get(k)[1]]); }
    return out;
  }
  const vk = M.via.map(near); let raw = [[pos.get(vk[0]), '']];
  for (let i = 1; i < vk.length; i++) { const s = M.via[i][2] ? [[pos.get(vk[i]), undefined]] : path(vk[i - 1], vk[i]); const L = s.reduce((a, p, j) => a + hyp(p[0], j ? s[j - 1][0] : pos.get(vk[i - 1])), 0), direct = hyp(pos.get(vk[i - 1]), pos.get(vk[i])); if (L > direct * 1.7 + 30) console.log(id, '돌아감', i, L | 0, direct | 0); raw.push(...s); }
  if (raw.length > 1) raw[0][1] = raw[1][1];
  if (M.after) { const a = raw.at(-2)[0], b = raw.at(-1)[0], d = hyp(a, b); raw.push([[b[0] + (b[0] - a[0]) / d * M.after, b[1] + (b[1] - a[1]) / d * M.after], raw.at(-1)[1]]); }
  const sample = (pts, step) => { const o = [pts[0]]; let left = step; for (let i = 1; i < pts.length; i++) { let a = pts[i - 1]; const b = pts[i]; let d = hyp(a[0], b[0]); while (d >= left) { const t = left / d; a = [[a[0][0] + (b[0][0] - a[0][0]) * t, a[0][1] + (b[0][1] - a[0][1]) * t], b[1]]; o.push(a); d = hyp(a[0], b[0]); left = step; } left -= d; } return o; };
  let s2 = sample(raw, 2); if (M.loop) s2.pop();
  const n2 = s2.length, sg = M.sigma / 2, R = Math.ceil(sg * 3);
  const sm = s2.map((p, i) => { let x = 0, z = 0, w = 0; for (let k = -R; k <= R; k++) { let j = i + k; if (M.loop) j = (j + n2) % n2; else if (j < 0 || j >= n2) { const e = j < 0 ? 0 : n2 - 1, q = s2[2 * e - j]?.[0]; if (!q) continue; const g = Math.exp(-k * k / 2 / sg / sg); x += g * (2 * s2[e][0][0] - q[0]); z += g * (2 * s2[e][0][1] - q[1]); w += g; continue; } const g = Math.exp(-k * k / 2 / sg / sg); x += g * s2[j][0][0]; z += g * s2[j][0][1]; w += g; } return [[x / w, z / w], p[1]]; });
  if (M.loop) sm.push(sm[0]);
  const route = sample(sm, 4); if (M.loop && hyp(route[0][0], route.at(-1)[0]) < 2) route.pop();
  if (M.roll) route.push(...route.splice(0, M.roll)); // 출발선을 모퉁이에서 떼어 놓는다
  const rp = route.map(p => p[0]), distR = (x, z) => { let b = 1e9; for (const p of rp) { const d = (p[0] - x) ** 2 + (p[1] - z) ** 2; if (d < b) b = d; } return Math.sqrt(b); };
  const names = []; route.forEach((p, i) => { const n = p[1] ?? names.at(-1)?.[1] ?? ''; if (!n) { if (!names.length) names.push([i, M.first]); return; } if (!names.length || names.at(-1)[1] !== n) names.push([i, n]); });
  const xs = rp.map(p => p[0]), zs = rp.map(p => p[1]), far = M.far;
  const bb = [Math.min(...xs) - far, Math.min(...zs) - far, Math.max(...xs) + far, Math.max(...zs) + far];
  // 2) 물. 큰 강은 땅 높이를 내려서, 작은 수로는 면으로
  const rings = [];
  for (const e of roads) if (e.tags?.natural === 'water') {
    if (e.type === 'way' && e.geometry) rings.push(e.geometry.map(P));
    else if (e.members) { const ws = e.members.filter(m => m.role !== 'inner' && m.geometry).map(m => m.geometry.map(P)); while (ws.length) { const r = ws.pop(); for (let f = true; f && hyp(r[0], r.at(-1)) > .5;) { f = false; for (let i = 0; i < ws.length; i++) { const w = ws[i]; if (hyp(r.at(-1), w[0]) < .5) { r.push(...w.slice(1)); ws.splice(i, 1); f = true; break; } if (hyp(r.at(-1), w.at(-1)) < .5) { r.push(...w.reverse().slice(1)); ws.splice(i, 1); f = true; break; } } } rings.push(r); } }
  }
  const isle = [];
  if (id === 'yeouido') { // 한강은 큰 관계라 본 서버에서 받은 파일을 따로 읽는다
    const d = JSON.parse(fs.readFileSync('data/raw/rel-152336.json')).elements, N = new Map(), Wy = new Map(); let R;
    for (const e of d) if (e.type === 'node') N.set(e.id, P(e)); else if (e.type === 'way') Wy.set(e.id, e.nodes); else if (e.id === 152336) R = e;
    const outer = []; for (const m of R.members) if (m.type === 'way') { if (m.role === 'inner') isle.push(Wy.get(m.ref).map(i => N.get(i))); else outer.push([...Wy.get(m.ref)]); }
    while (outer.length) { const r = outer.pop(); for (let f = true; f && r[0] !== r.at(-1);) { f = false; for (let i = 0; i < outer.length; i++) { const w = outer[i]; if (w[0] === r.at(-1) || w.at(-1) === r.at(-1)) { if (w[0] !== r.at(-1)) w.reverse(); r.push(...w.slice(1)); outer.splice(i, 1); f = true; break; } } } rings.push(r.map(i => N.get(i))); }
  }
  const big = rings.filter(r => Math.abs(area(r)) > 60000), small = rings.filter(r => Math.abs(area(r)) <= 60000 && r.some(p => distR(...p) < 700));
  // 3) 높이 격자
  const G = 16, nx = Math.ceil((bb[2] - bb[0]) / G) + 1, nz = Math.ceil((bb[3] - bb[1]) / G) + 1;
  let H = new Float32Array(nx * nz);
  if (id === 'gimpo') {
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) H[j * nx + i] = demAt(...LL(bb[0] + i * G, bb[1] + j * G)) ?? NaN;
    const mean = 10; for (let i = 0; i < H.length; i++) if (Number.isNaN(H[i])) H[i] = mean;
    const pass = (f, r) => { const o = new Float32Array(H.length); for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const v = []; for (let b = -r; b <= r; b++) for (let a = -r; a <= r; a++) v.push(H[Math.min(nz - 1, Math.max(0, j + b)) * nx + Math.min(nx - 1, Math.max(0, i + a))]); o[j * nx + i] = f(v); } H = o; };
    pass(v => v.sort((a, b) => a - b)[v.length >> 2], 2); // 건물·나무 높이가 섞인 값이라 낮은 쪽을 고른다
    for (let k = 0; k < 4; k++) pass(v => v.reduce((a, b) => a + b, 0) / v.length, 2);
  }
  for (const r of big) for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) if (inPoly(bb[0] + i * G, bb[1] + j * G, r) && !isle.some(q => inPoly(bb[0] + i * G, bb[1] + j * G, q))) H[j * nx + i] = -5;
  // 길 높이: 매끈하게 다듬고, 길 둘레 땅은 길보다 조금 낮게 맞춘다
  const hAt = (x, z) => { const fx = Math.min(nx - 1.001, Math.max(0, (x - bb[0]) / G)), fz = Math.min(nz - 1.001, Math.max(0, (z - bb[1]) / G)), i = fx | 0, j = fz | 0, u = fx - i, v = fz - j; return (H[j * nx + i] * (1 - u) + H[j * nx + i + 1] * u) * (1 - v) + (H[(j + 1) * nx + i] * (1 - u) + H[(j + 1) * nx + i + 1] * u) * v; };
  const rh0 = rp.map(p => Math.max(hAt(...p), id === 'yeouido' ? 0 : -9)), rn = rp.length, rh = rh0.map((_, i) => { let a = 0, w = 0; for (let k = -48; k <= 48; k++) { const j = M.loop ? (i + k + rn) % rn : Math.min(rn - 1, Math.max(0, i + k)), g = Math.exp(-k * k / 2 / 256); a += rh0[j] * g; w += g; } return a / w; });
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const x = bb[0] + i * G, z = bb[1] + j * G; let b = 1e9, at = 0; for (let k = 0; k < rn; k++) { const d = (rp[k][0] - x) ** 2 + (rp[k][1] - z) ** 2; if (d < b) { b = d; at = k; } } const d = Math.sqrt(b), t = Math.min(1, Math.max(0, (90 - d) / 58)); if (H[j * nx + i] > -4.9 && t > 0) { const s = t * t * (3 - 2 * t); H[j * nx + i] = H[j * nx + i] * (1 - s) + (rh[at] - .1) * s; } }
  // 4) 도로
  const W = { trunk: 11, primary: 13, secondary: 11, tertiary: 9, residential: 7, unclassified: 7, living_street: 6, service: 4.5 };
  const oR = [], cross = [], parks = [], woods = [];
  const thin = g => { const o = [g[0]]; for (const p of g.slice(1)) if (hyp(p, o.at(-1)) > 1) o.push(p); return o; };
  const inB = p => p[0] > bb[0] && p[0] < bb[2] && p[1] > bb[1] && p[1] < bb[3];
  for (const w of roads) {
    const t = w.tags ?? {}; if (!w.geometry) continue; const g = thin(w.geometry.map(P)).filter(inB); if (g.length < 2) continue;
    const dmin = Math.min(...g.map(p => distR(...p)));
    if (DRIVE.test(t.highway) && !low(t)) { const base = t.highway.replace('_link', ''); if (base === 'service' && dmin > 260 || dmin > 900) continue; const lanes = +t.lanes || 0; oR.push([r1(lanes ? Math.max(lanes * 3.3, 5) : W[base] * (/_link/.test(t.highway) ? .6 : 1)), t.bridge ? 1 : 0, g.flat().map(r1)]); }
    else if (t.footway === 'crossing' && dmin < 200) cross.push([g[0], g.at(-1)].flat().map(r1));
    else if (g.length > 3 && dmin < 900 && (/^(park|garden|pitch|golf_course)$/.test(t.leisure) || /^(grass|forest|village_green|cemetery)$/.test(t.landuse) )) parks.push([t.leisure === 'pitch' ? 1 : t.landuse === 'forest' ? 2 : 0, g.flat().map(r1)]);
  }
  // 5) 건물
  const STY = t => { const b = t.building, n = t.name ?? ''; if (/apartments|residential|dormitory/.test(b)) return (parseFloat(t.height) > 25 || +t['building:levels'] > 8 || /^\d+\s?동$/.test(n)) ? 0 : 3; if (/house|detached/.test(b)) return 3; if (/office|hotel|officetel|government|mice/.test(b)) return 1; if (/commercial|retail/.test(b)) return 2; if (/school|kindergarten|public|hospital|church/.test(b)) return 4; if (/industrial|parking|greenhouse/.test(b)) return 5; return -1; };
  const B = [], parts = blds.filter(e => e.tags?.['building:part']);
  const ring = e => e.geometry ? e.geometry.map(P) : e.members?.filter(m => m.role === 'outer' && m.geometry).map(m => m.geometry.map(P)).sort((a, b) => Math.abs(area(b)) - Math.abs(area(a)))[0];
  let drop = 0, est = 0;
  for (const e of blds) {
    const t = e.tags ?? {}; let g = ring(e); if (!g || g.length < 4) continue; if (hyp(g[0], g.at(-1)) < .3) g = g.slice(0, -1);
    g = g.filter((p, i) => hyp(p, g[(i + 1) % g.length]) > .25); if (g.length < 3) continue;
    const A = Math.abs(area(g)), c = [g.reduce((a, p) => a + p[0], 0) / g.length, g.reduce((a, p) => a + p[1], 0) / g.length]; if (!inB(c) || A < 12) continue;
    const d = Math.min(...g.map(p => distR(...p))); if (d < M.width / 2 + 1.2 || t.building === 'roof') { drop++; if (t.name || t.height) console.log(id, '코스와 겹쳐 뺌', t.name, t.building, d | 0); continue; }
    let s = STY(t), h = t.name === '국회의사당' ? 42 : /^자이 에/.test(t.name ?? '') ? 5.5 : parseFloat(t.height), base = parseFloat(t.min_height) || 0; const lv = +t['building:levels'];
    if (s < 0) s = A > 900 ? 2 : A > 160 ? 2 : 3;
    if (t['building:part']) s = 1;
    if (!h) { if (lv) h = lv * (s === 0 ? 2.9 : 3.8) + 1; else { est++; const u = Math.abs(Math.sin(c[0] * 12.9 + c[1] * 78.2)) % 1; h = [45, 24, A > 3000 ? 18 : 14 + u * 14, 7 + u * 5, 13, 8][s]; } }
    if (d > M.keep && t.name !== '국회의사당' && h < (d - M.keep) * .1 + 18) continue;
    // 부분 모형이 있는 건물은 겉상자를 부분의 낮은 높이로 줄이지 않고 부분만 그린다
    if (t.building && parts.some(p => { const q = ring(p); return q && Math.abs(area(q)) > A * .5 && inPoly(q[0][0] * .9 + c[0] * .1, q[0][1] * .9 + c[1] * .1, g) && parseFloat(p.tags.height) >= h * .9; }) && !/파크원|NH금융|IFC/.test(t.name ?? '')) continue;
    const o = [s, r1(h), r1(base), (area(g) < 0 ? g.reverse() : g).flat().map(r1)]; if (t.name) o.push(t.name); B.push(o);
  }
  // 땅 종류: 0 동네(보도), 1 풀밭, 2 숲
  const near2 = new Uint8Array(nx * nz), mark = (x, z, r) => { const a = Math.round((x - bb[0]) / G), b = Math.round((z - bb[1]) / G); for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) if (a + i >= 0 && a + i < nx && b + j >= 0 && b + j < nz) near2[(b + j) * nx + a + i] = 1; };
  for (const b of B) for (let i = 0; i < b[3].length; i += 2) mark(b[3][i], b[3][i + 1], 1);
  for (const r of oR) for (let i = 2; i < r[2].length; i += 2) { const n = Math.ceil(Math.hypot(r[2][i] - r[2][i - 2], r[2][i + 1] - r[2][i - 1]) / G); for (let k = 0; k <= n; k++) mark(r[2][i - 2] + (r[2][i] - r[2][i - 2]) * k / n, r[2][i - 1] + (r[2][i + 1] - r[2][i - 1]) * k / n, 1); }
  let cover = ''; for (let i = 0; i < nx * nz; i++) cover += near2[i] ? 0 : id === 'gimpo' && H[i] > 17 ? 2 : 1;
  const node = f => roads.filter(e => e.type === 'node' && f(e.tags ?? {})).map(e => [P(e), e.tags]).filter(([p]) => distR(...p) < 400);
  const out = { id, name: M.name, loop: M.loop, width: M.width, route: rp.flat().map(v => Math.round(v * 100) / 100), rh: rh.map(v => Math.round(v * 1e4) / 1e4), names, grid: { x: r1(bb[0]), z: r1(bb[1]), s: G, nx, nz, cover, h: Array.from(H, v => Math.round(v * 100)) }, roads: oR, cross, parks, water: small.map(r => r.flat().map(r1)), buildings: B,
    entrances: node(t => t.railway === 'subway_entrance').map(([p, t]) => [...p.map(r1), t.ref ?? '']), signals: node(t => t.highway === 'traffic_signals').map(([p]) => p.map(r1)) };
  const js = JSON.stringify(out); fs.writeFileSync(`src/public/maps/${id}.json`, js);
  console.log(id, '코스', rp.length * 4 + 'm', '건물', B.length, '높이 추정', est, '뺌', drop, '도로', oR.length, '횡단보도', cross.length, '물', big.length, small.length, '출입구', out.entrances.length, '신호', out.signals.length, (js.length / 1024 | 0) + 'KB');
  console.log('  길 이름', names.map(n => n.join(':')).join(' '));
  // 확인 그림
  const X = v => (v - bb[0] - far + 300), Z = v => (v - bb[1] - far + 300), w = bb[2] - bb[0] - 2 * far + 600, h = bb[3] - bb[1] - 2 * far + 600, pl = a => { const o = []; for (let i = 0; i < a.length; i += 2) o.push(X(a[i]).toFixed(1) + ',' + Z(a[i + 1]).toFixed(1)); return o.join(' '); };
  const c = ['#ddd', '#58a', '#c84', '#a77', '#8a8', '#777'];
  let svg = parks.map(p => `<polygon points="${pl(p[1])}" fill="#253"/>`).join('') + out.water.map(p => `<polygon points="${pl(p)}" fill="#27c"/>`).join('') + oR.map(r => `<polyline points="${pl(r[2])}" fill="none" stroke="#444" stroke-width="${r[0]}"/>`).join('') + B.map(b => `<polygon points="${pl(b[3])}" fill="${c[b[0]]}"/>`).join('') + `<polyline points="${pl(out.route)}" fill="none" stroke="#f33" stroke-width="${M.width}"/>` + cross.map(r => `<polyline points="${pl(r)}" stroke="#fff" stroke-width="2"/>`).join('') + out.route.filter((_, i) => i % 100 === 0).map((x, i) => `<text x="${X(x)}" y="${Z(out.route[i * 100 + 1])}" fill="#ff0" font-size="24">${i * 200}</text>`).join('');
  await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="100%" height="100%" fill="#181a1e"/>${svg}</svg>`)).resize(1100).png().toFile(`data/shots/bake-${id}.png`);
}
