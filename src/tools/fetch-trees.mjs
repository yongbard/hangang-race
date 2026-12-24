// Poly Haven(CC0) 나무 Blender 원본을 data/raw/trees 에 받는다(약 710MB). 실행: node src/tools/fetch-trees.mjs
import { createWriteStream, existsSync, mkdirSync, renameSync } from 'node:fs'; import { dirname } from 'node:path'; import { Readable } from 'node:stream'; import { pipeline } from 'node:stream/promises';
const H = { 'User-Agent': 'asset-fetch/1.0' };
const jobs = (await Promise.all(['tree_small_02', 'shrub_04', 'pine_tree_01'].map(async id => { const g = (await (await fetch('https://api.polyhaven.com/files/' + id, { headers: H })).json()).blend['1k'].blend; return [[g.url, `data/raw/trees/${id}/${id}.blend`], ...Object.entries(g.include ?? {}).map(([p, v]) => [v.url, `data/raw/trees/${id}/${p}`])]; }))).flat();
await Promise.all(jobs.map(async ([u, f]) => { if (existsSync(f)) return; mkdirSync(dirname(f), { recursive: true }); const r = await fetch(u, { headers: H }); if (!r.ok) throw new Error(r.status + ' ' + u); await pipeline(Readable.fromWeb(r.body), createWriteStream(f + '.part')); renameSync(f + '.part', f); console.log(f); }));
console.log('끝');
