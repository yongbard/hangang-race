// 메뉴 → 경주 → 결과까지 눌러 본다. 실행: node src/tools/play.mjs {gimpo|yeouido} 가로 세로 [주소]
import puppeteer from 'puppeteer-core'; import fs from 'node:fs';
const [,, id, W, H, url = 'http://localhost:5190/'] = process.argv, tag = `${id}-${W}`, phone = +W < 1000; fs.mkdirSync('data/shots', { recursive: true });
const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio'] }), p = await b.newPage(); const errs = [];
p.on('console', m => { if (m.type() === 'error') errs.push(m.text().slice(0, 300)); }); p.on('pageerror', e => errs.push(e.message)); const wait = t => new Promise(r => setTimeout(r, t));
await p.setViewport({ width: +W, height: +H, deviceScaleFactor: phone ? 2 : 1, isMobile: phone, hasTouch: phone });
let t = Date.now(); await p.goto(url + `?q=${phone ? 1 : 0}&auto=5&map=` + id); await p.waitForFunction("document.querySelector('#fade').classList.contains('off')", { timeout: 40000 }); console.log(tag, '첫 화면', Date.now() - t + 'ms');
// 자동으로 바로 달린다. 달리는 중 화면
await wait(4200); await p.screenshot({ path: `data/shots/${tag}-race.png` });
const fps = await p.evaluate(() => new Promise(r => { let n = 0; const s = performance.now(); const f = () => { n++; performance.now() - s < 2500 ? requestAnimationFrame(f) : r(n / 2.5); }; requestAnimationFrame(f); })); console.log(tag, '초당 화면', fps.toFixed(0));
await p.waitForFunction("!document.querySelector('#end').hidden", { timeout: 45000 }); await wait(300); await p.screenshot({ path: `data/shots/${tag}-end.png` }); console.log(tag, await p.$eval('#end h2', e => e.textContent), await p.$eval('#end p', e => e.textContent), await p.$$eval('#end li', e => e.map(x => x.innerText.replace(/\s+/g, ' ')).join(' | ')));
await p.click('#end .quit'); await wait(500); await p.screenshot({ path: `data/shots/${tag}-menu.png` });
await p.click(`#maps [data-map=${id}]`); await wait(1500); await p.keyboard.press('Escape'); await wait(200); console.log(tag, '멈춤 창', !(await p.$eval('#stop', e => e.hidden))); await p.click('#resume'); await wait(200); console.log(tag, '계속', await p.$eval('#stop', e => e.hidden)); console.log(tag, '오류', errs.length, errs.slice(0, 3)); await b.close();
