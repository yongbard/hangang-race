// data/raw → src/public/assets. 실행: node src/tools/optimize-assets.mjs
import { Document, NodeIO } from '@gltf-transform/core'; import { ALL_EXTENSIONS } from '@gltf-transform/extensions'; import { meshopt } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer'; import { DataUtils } from 'three'; import { HDRLoader } from 'three/examples/jsm/loaders/HDRLoader.js';
import sharp from 'sharp'; import fs from 'node:fs';
const RAW = 'data/raw', OUT = 'src/public/assets'; fs.mkdirSync(OUT, { recursive: true });
await Promise.all([MeshoptEncoder.ready, MeshoptSimplifier.ready]);
// 자동차: 재질 종류와 바퀴별로 묶고 삼각형을 줄인다. 색은 게임에서 정한다
const CAT = [[/Paint 1/, 'paint'], [/Paint 2/, 'trim'], [/Glass/, 'glass'], [/Brakelight/, 'brake'], [/Headlight/, 'head'], [/Signal/, 'signal'], [/Rim|Disc|Mirror|Hardware/, 'metal'], [/^Brake$/, 'caliper'], [/Carmine/, 'seat'], [/License/, 'plate']];
const src = await new NodeIO().registerExtensions(ALL_EXTENSIONS).read(RAW + '/CarConcept.glb');
async function car(file, keep, err) {
  const B = {}; const wheelPos = {};
  const walk = (n, wheel) => {
    const nm = n.getName(); if (/^Wheel(Front|Rear)[LR]$/.test(nm)) { wheel = nm; wheelPos[nm] = n.getWorldTranslation(); }
    if (/Wipers|Pedal|HoodInterior|Emblem/.test(nm) || keep < .2 && /Interior|Engine|Underside/.test(nm) && !/Cage|Floor/.test(nm)) { if (!/Underside/.test(nm)) return; }
    const m = n.getWorldMatrix(), o = wheel ? wheelPos[wheel] : [0, 0, 0];
    for (const p of n.getMesh()?.listPrimitives() ?? []) {
      const mat = p.getMaterial()?.getName() ?? '', cat = CAT.find(c => c[0].test(mat))?.[1] ?? 'dark', b = B[(wheel ?? 'Body') + '_' + cat] ??= { p: [], n: [], i: [] };
      const pa = p.getAttribute('POSITION'), na = p.getAttribute('NORMAL'), base = b.p.length / 3, v = [0, 0, 0];
      for (let i = 0; i < pa.getCount(); i++) {
        pa.getElement(i, v); b.p.push(m[0] * v[0] + m[4] * v[1] + m[8] * v[2] + m[12] - o[0], m[1] * v[0] + m[5] * v[1] + m[9] * v[2] + m[13] - o[1], m[2] * v[0] + m[6] * v[1] + m[10] * v[2] + m[14] - o[2]);
        na.getElement(i, v); const q = [m[0] * v[0] + m[4] * v[1] + m[8] * v[2], m[1] * v[0] + m[5] * v[1] + m[9] * v[2], m[2] * v[0] + m[6] * v[1] + m[10] * v[2]], l = Math.hypot(...q) || 1; b.n.push(q[0] / l, q[1] / l, q[2] / l);
      }
      const ix = p.getIndices(); for (let i = 0, c = ix ? ix.getCount() : pa.getCount(); i < c; i++) b.i.push(base + (ix ? ix.getScalar(i) : i));
    }
    n.listChildren().forEach(c => walk(c, wheel));
  };
  src.getRoot().listScenes()[0].listChildren().forEach(n => walk(n));
  const d = new Document(), buf = d.createBuffer(), sc = d.createScene(); let T = 0;
  for (const [k, b] of Object.entries(B)) {
    const P = new Float32Array(b.p), N = new Float32Array(b.n); let I = new Uint32Array(b.i);
    const k2 = /glass|head|brake|signal/.test(k) ? Math.max(keep, .25) : keep; if (I.length > 300) I = MeshoptSimplifier.simplifyWithAttributes(I, P, 3, N, 3, [.4, .4, .4], null, Math.floor(I.length * k2 / 3) * 3, err)[0];
    const map = new Map(), p = [], n = [], ix = new Uint32Array(I.length); I.forEach((v, i) => { let m = map.get(v); if (m === undefined) { map.set(v, m = map.size); p.push(P[v * 3], P[v * 3 + 1], P[v * 3 + 2]); n.push(N[v * 3], N[v * 3 + 1], N[v * 3 + 2]); } ix[i] = m; });
    T += ix.length / 3; const w = k.split('_')[0];
    sc.addChild(d.createNode(k).setTranslation(wheelPos[w] ?? [0, 0, 0]).setMesh(d.createMesh(k).addPrimitive(d.createPrimitive().setIndices(d.createAccessor().setType('SCALAR').setArray(ix).setBuffer(buf)).setAttribute('POSITION', d.createAccessor().setType('VEC3').setArray(new Float32Array(p)).setBuffer(buf)).setAttribute('NORMAL', d.createAccessor().setType('VEC3').setArray(new Float32Array(n)).setBuffer(buf)))));
  }
  await d.transform(meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
  await new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder }).write(`${OUT}/${file}`, d); console.log(file, '삼각형', T | 0, '묶음', Object.keys(B).length, wheelPos);
}
await car('car.glb', .3, .01); await car('car-far.glb', .07, .03);
await Promise.all(['asphalt_02', 'leafy_grass', 'concrete_pavement'].flatMap(id => ['Diffuse', 'nor_gl'].map(m => sharp(`${RAW}/${id}/${m}.jpg`).modulate(id === 'concrete_pavement' && m === 'Diffuse' ? { saturation: .2, brightness: 1.5 } : {}).webp({ quality: 80 }).toFile(`${OUT}/${id}_${m}.webp`))));
for (const [f, o] of [['qwantani_late_afternoon_puresky', 'day'], ['qwantani_dusk_2_puresky', 'dusk']]) {
  await sharp(`${RAW}/sky/${f}.jpg`, { limitInputPixels: false }).resize(4096, 2048).extract({ left: 0, top: 0, width: 4096, height: 1152 }).webp({ quality: 84 }).toFile(`${OUT}/sky-${o}.webp`);
  fs.copyFileSync(`${RAW}/sky/${f}.hdr`, `${OUT}/sky-${o}.hdr`);
  const b = fs.readFileSync(`${RAW}/sky/${f}.hdr`), h = new HDRLoader().parse(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); let best = 0, at = 0;
  for (let i = 0; i < h.width * h.height; i++) { const v = DataUtils.fromHalfFloat(h.data[i * 4]) + DataUtils.fromHalfFloat(h.data[i * 4 + 1]); if (v > best) { best = v; at = i; } }
  console.log(o, '해 위치 u,v', (at % h.width) / h.width, Math.floor(at / h.width) / h.height, best);
}
for (const f of fs.readdirSync(OUT)) console.log(f, (fs.statSync(`${OUT}/${f}`).size / 1024 | 0) + 'KB');
