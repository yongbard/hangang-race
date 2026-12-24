// 원본 지도를 그림으로 본다. 실행: node src/tools/preview.mjs {gimpo|yeouido} 남,서,북,동
import fs from 'node:fs'; import sharp from 'sharp';
const [,, id, bb] = process.argv, [s, w, n, e] = bb.split(',').map(Number);
const kx = 111320 * Math.cos((s + n) / 2 * Math.PI / 180), W = 1800, k = W / ((e - w) * kx), H = Math.round((n - s) * 110950 * k);
const P = g => g.map(p => `${((p.lon - w) * kx * k).toFixed(1)},${(H - (p.lat - s) * 110950 * k).toFixed(1)}`);
const C = { trunk: '#e60', primary: '#fa0', secondary: '#dd0', tertiary: '#6d6', residential: '#aaa', unclassified: '#aaa', service: '#555' };
let o = '', seen = {}, labels = '';
const rd = JSON.parse(fs.readFileSync(`data/raw/${id}-roads.json`)).elements, bd = JSON.parse(fs.readFileSync(`data/raw/${id}-buildings.json`)).elements;
for (const r of rd) if (r.geometry && (r.tags.natural == 'water' || r.tags.leisure == 'park')) o += `<polygon points="${P(r.geometry).join(' ')}" fill="${r.tags.leisure ? '#132' : '#136'}"/>`;
for (const b of bd) if (b.geometry) { o += `<polygon points="${P(b.geometry).join(' ')}" fill="#424a55"/>`; if (b.tags.name) { const [x, y] = P(b.geometry)[0].split(','); labels += `<text x="${x}" y="${y}" fill="#9cf" font-size="9">${b.tags.name.replace(/[&<>]/g, '')}</text>`; } }
for (const r of rd) { const t = r.tags?.highway?.replace('_link', ''); if (C[t] && r.geometry) { o += `<polyline points="${P(r.geometry).join(' ')}" fill="none" stroke="${C[t]}" stroke-width="${t == 'service' ? 1 : 3}"/>`; if (r.tags.name && (seen[r.tags.name] = (seen[r.tags.name] ?? 0) + 1) % 5 == 1) { const [x, y] = P(r.geometry)[r.geometry.length >> 1].split(','); labels += `<text x="${x}" y="${y}" fill="#fff" font-size="13" stroke="#000" stroke-width="3" paint-order="stroke">${r.tags.name}</text>`; } } }
let g = ''; for (let a = Math.ceil(s * 500) / 500; a < n; a += .002) { const y = H - (a - s) * 110950 * k; g += `<line x1="0" x2="${W}" y1="${y}" y2="${y}" stroke="#fff3"/><text y="${y - 2}" fill="#f8f" font-size="12">${a.toFixed(3)}</text>`; }
for (let a = Math.ceil(w * 500) / 500; a < e; a += .002) { const x = (a - w) * kx * k; g += `<line y1="0" y2="${H}" x1="${x}" x2="${x}" stroke="#fff3"/><text x="${x + 2}" y="12" fill="#f8f" font-size="12">${a.toFixed(3)}</text>`; }
fs.mkdirSync('data/shots', { recursive: true });
await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><rect width="100%" height="100%" fill="#1b1d22"/>${o}${g}${labels}</svg>`)).png().toFile(`data/shots/map-${id}.png`);
