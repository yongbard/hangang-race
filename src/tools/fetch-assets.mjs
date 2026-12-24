// Poly Haven(CC0) 하늘·바닥 재질과 Khronos CarConcept(CC BY 4.0)을 data/raw 에 받는다. 실행: node src/tools/fetch-assets.mjs
import { mkdir, writeFile, access } from 'node:fs/promises'; import { dirname, join } from 'node:path';
const H = { 'User-Agent': 'asset-fetch/1.0' }, RAW = 'data/raw';
async function save(url, file) { if (await access(file).then(() => 1, () => 0)) return; const r = await fetch(url, { headers: H }); if (!r.ok) throw new Error(`${r.status} ${url}`); const b = Buffer.from(await r.arrayBuffer()); await mkdir(dirname(file), { recursive: true }); await writeFile(file, b); console.log(file, (b.length / 1024 | 0) + 'KB'); }
const files = async id => (await fetch(`https://api.polyhaven.com/files/${id}`, { headers: H })).json();
await Promise.all([
  ...['asphalt_04', 'pavement_06', 'brick_pavement_04', 'withered_grass', 'leaves_forest_ground'].map(async id => { const f = await files(id); for (const m of ['Diffuse', 'nor_gl']) await save(f[m]['1k'].jpg.url, join(RAW, id, m + '.jpg')); }),
  ...['qwantani_afternoon_puresky', 'qwantani_dusk_2_puresky'].map(async id => { const f = await files(id); await save(f.hdri['1k'].hdr.url, join(RAW, 'sky', id + '.hdr')); await save(f.tonemapped.url, join(RAW, 'sky', id + '.jpg')); }),
  save('https://raw.githubusercontent.com/KhronosGroup/glTF-Sample-Assets/main/Models/CarConcept/glTF-Binary/CarConcept.glb', join(RAW, 'CarConcept.glb')),
]);
