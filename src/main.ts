import './style.css';
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { type Car, DT, type Input, type MapData, type Race, SEG, clock, drive, lapOf, makeCourse, newRace, order, place, speed, stepRace } from './core.ts';
import { type World, buildWorld, radial } from './world.ts';
import { type CarView, PAINTS, makeCar } from './car.ts';
import { engine, muted, setMuted, sfx, startAudio } from './sound.ts';
const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector<T>(s)!, params = new URLSearchParams(location.search);
const renderer = new THREE.WebGLRenderer({ canvas: $<HTMLCanvasElement>('#view'), antialias: false, powerPreference: 'high-performance' });
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
const camera = new THREE.PerspectiveCamera(62, 1, .4, 5200); let scene = new THREE.Scene();
const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 })), rp = new RenderPass(scene, camera), bloom = new UnrealBloomPass(new THREE.Vector2(4, 4), .3, .5, 1);
composer.addPass(rp); composer.addPass(bloom); composer.addPass(new OutputPass());
// 화질: 0 높음 1 중간 2 낮음. 느리면 스스로 내린다. ?q= 로 고정
const autoQ = !params.has('q'); let quality = autoQ ? Math.min(2, +(localStorage.getItem('hangang-race-q') ?? 0)) : Math.min(2, Math.max(0, +params.get('q')! | 0));
function resize() {
  const w = innerWidth, h = innerHeight, r = Math.min(devicePixelRatio, [2, 1.4, 1][quality]); renderer.setPixelRatio(r); renderer.setSize(w, h, false); composer.setPixelRatio(r); composer.setSize(w, h);
  bloom.enabled = quality < 2; camera.aspect = w / h; camera.updateProjectionMatrix();
  if (world) { const s = [2048, 1024, 0][quality]; world.sun.castShadow = s > 0; if (s && world.sun.shadow.mapSize.x !== s) { world.sun.shadow.mapSize.set(s, s); world.sun.shadow.map?.dispose(); world.sun.shadow.map = null; } }
}
let world: World | null = null, map: MapData, race: Race, views: CarView[] = [], mode: 'menu' | 'race' | 'pause' | 'end' = 'menu', busy = false, view = 0, paint = +(localStorage.getItem('hangang-race-paint') ?? 0) % PAINTS.length;
const recKey = (id: string) => 'hangang-race-best-' + id;
const smoke = (() => { const N = 70, g = new THREE.BufferGeometry(), p = new Float32Array(N * 3).fill(-999), a = new Float32Array(N); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('aA', new THREE.BufferAttribute(a, 1)); const m = new THREE.PointsMaterial({ map: radial(), transparent: true, depthWrite: false, size: 3, color: 0xd9d9d9, opacity: .5 }); m.onBeforeCompile = s => { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aA; varying float vA;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvA = aA;').replace('gl_PointSize = size;', 'gl_PointSize = size * (1.6 - aA);'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vA;').replace('#include <map_particle_fragment>', 'diffuseColor.a *= texture2D(map, gl_PointCoord).r * vA;'); };
  const pts = new THREE.Points(g, m); pts.frustumCulled = false; let k = 0; return { pts, add(x: number, y: number, z: number) { p.set([x, y, z], k * 3); a[k] = 1; k = (k + 1) % N; }, tick(dt: number) { for (let i = 0; i < N; i++) if (a[i] > 0) { a[i] = Math.max(0, a[i] - dt * 1.3); p[i * 3 + 1] += dt * 1.1; } else p[i * 3 + 1] = -999; g.attributes.position.needsUpdate = g.attributes.aA.needsUpdate = true; } }; })();
const headlight = new THREE.SpotLight(0xdfeaff, 0, 90, .5, .6, 1.2);
async function open(id: string) {
  if (busy) return; busy = true; $('#fade').classList.remove('off');
  try {
    if (map?.id !== id) {
      const m: MapData = await (await fetch(`maps/${id}.json`)).json(); const next = new THREE.Scene(), c = makeCourse(m), w = await buildWorld(m, c, next, renderer);
      const cars = await Promise.all([makeCar(false, PAINTS[paint], w.night), ...[1, 2, 3, 4, 5].map(i => makeCar(true, PAINTS[(paint + i) % PAINTS.length], w.night))]);
      scene.traverse(o => { const e = o as THREE.Mesh; if (e.geometry && !views.some(v => { let q: THREE.Object3D | null = o; while (q) { if (q === v.root) return true; q = q.parent; } return false; })) e.geometry.dispose(); });
      world?.group.traverse(o => { const q = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined; if (q) { for (const t of [q.map, q.normalMap, q.emissiveMap]) t?.dispose(); q.dispose(); } }); scene.environment?.dispose();
      scene = next; rp.scene = scene; world = w; map = m; views = cars; for (const v of cars) scene.add(v.root); scene.add(smoke.pts, headlight, headlight.target);
      const s = w.sun.shadow; s.camera.left = s.camera.bottom = -110; s.camera.right = s.camera.top = 110; s.camera.near = 1; s.camera.far = 700; s.bias = -.0004; s.normalBias = .25; s.camera.updateProjectionMatrix();
      renderer.toneMappingExposure = w.night ? 1.15 : .82; bloom.strength = w.night ? .42 : .12; headlight.intensity = w.night ? 55 : 0; drawMap(c);
    }
    race = newRace(makeCourse(map)); lastPlace = ''; camPos.set(0, 0, 0); resize(); syncCars(0); follow(1); composer.render();
  } finally { busy = false; $('#fade').classList.add('off'); }
}
function begin() { mode = 'race'; acc = 0; lastCount = 9; $('#menu').hidden = $('#stop').hidden = $('#end').hidden = true; $('#hud').hidden = false; startAudio(); $('#pads').hidden = !touch; document.body.classList.toggle('touch-on', touch); }
function menu() { mode = 'menu'; $('#menu').hidden = false; $('#hud').hidden = $('#stop').hidden = $('#end').hidden = true; for (const b of document.querySelectorAll<HTMLElement>('#maps button')) { const t = +(localStorage.getItem(recKey(b.dataset.map!)) ?? 0); b.querySelector('em')!.textContent = t ? '내 최고 기록 ' + clock(t) : '아직 기록 없음'; } }
// 조작
let touch = matchMedia('(pointer: coarse)').matches; const keys = new Set<string>(), pad: Record<string, boolean> = {};
const input = (): Input => { const k = (...a: string[]) => a.some(x => keys.has(x)), left = k('ArrowLeft', 'KeyA') || pad.left, right = k('ArrowRight', 'KeyD') || pad.right, brake = k('ArrowDown', 'KeyS') || pad.brake; return { steer: (right ? 1 : 0) - (left ? 1 : 0), gas: k('ArrowUp', 'KeyW') || (touch && !brake) ? 1 : 0, brake: brake ? 1 : 0, drift: k('Space') || !!pad.drift, boost: k('ShiftLeft', 'ShiftRight') || !!pad.boost }; };
addEventListener('keydown', e => { if (/Arrow|Space/.test(e.code) && mode === 'race') e.preventDefault(); if (e.repeat) return; keys.add(e.code); if (e.code === 'KeyR') rescue(); if (e.code === 'KeyC') view = (view + 1) % 3; if (e.code === 'Escape' || e.code === 'KeyP') pause(); });
addEventListener('keyup', e => keys.delete(e.code)); addEventListener('blur', () => { keys.clear(); for (const k in pad) pad[k] = false; if (mode === 'race' && !params.has('auto')) pause(); }); addEventListener('resize', resize); addEventListener('contextmenu', e => e.preventDefault());
for (const b of document.querySelectorAll<HTMLElement>('#pads button')) { const set = (v: boolean) => { pad[b.dataset.k!] = v; b.classList.toggle('on', v); }; b.addEventListener('pointerdown', e => { b.setPointerCapture(e.pointerId); set(true); }); for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(t, () => set(false)); }
const rescue = () => { if (mode === 'race' && race.count <= 0 && !race.cars[0].finish) { place(race.c, race.cars[0], race.cars[0].p.s); camPos.set(0, 0, 0); } };
function pause() { if (mode === 'race') { mode = 'pause'; $('#stop').hidden = false; $('#mute').textContent = muted ? '소리 켜기' : '소리 끄기'; } else if (mode === 'pause') begin(); }
$('#pause').onclick = pause; $('#resume').onclick = pause; $('#cam').onclick = () => { view = (view + 1) % 3; }; $('#mute').onclick = () => { setMuted(!muted); $('#mute').textContent = muted ? '소리 켜기' : '소리 끄기'; };
const again = async () => { await open(map.id); begin(); }; $('#retry').onclick = again; $('#again').onclick = again; for (const b of document.querySelectorAll<HTMLElement>('.quit')) b.onclick = menu;
for (const b of document.querySelectorAll<HTMLElement>('#maps button')) b.onclick = async () => { startAudio(); await open(b.dataset.map!); begin(); };
PAINTS.forEach((c, i) => { const b = document.createElement('button'); b.style.background = '#' + c.toString(16).padStart(6, '0'); b.ariaLabel = ['빨강', '하양', '파랑', '검정', '노랑', '초록'][i]; b.ariaPressed = String(i === paint); b.onclick = () => { paint = i; localStorage.setItem('hangang-race-paint', String(i)); views.forEach((v, k) => v.paint.color.setHex(PAINTS[(paint + k) % PAINTS.length])); document.querySelectorAll('#paints button').forEach((x, k) => { x.ariaPressed = String(k === i); }); }; $('#paints').append(b); });
// 작은 지도
let mapBase: HTMLCanvasElement, mapT = [1, 0, 0];
function drawMap(c: Race['c']) { const xs = [...c.x], zs = [...c.z], x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs), k = 264 / Math.max(x1 - x0, z1 - z0); mapT = [k, 150 - (x0 + x1) / 2 * k, 150 - (z0 + z1) / 2 * k]; mapBase = document.createElement('canvas'); mapBase.width = mapBase.height = 300; const g = mapBase.getContext('2d')!; g.lineJoin = 'round'; for (const [w, s] of [[15, '#0009'], [8, '#fff']] as [number, string][]) { g.lineWidth = w; g.strokeStyle = s; g.beginPath(); for (let i = 0; i < c.n; i++) g.lineTo(c.x[i] * k + mapT[1], c.z[i] * k + mapT[2]); if (c.loop) g.closePath(); g.stroke(); } }
const dot = $<HTMLCanvasElement>('#map').getContext('2d')!;
// 차와 카메라
const camPos = new THREE.Vector3(), look = new THREE.Vector3(), tmp = new THREE.Vector3(), spin: number[] = []; let shake = 0, fov = 62;
function syncCars(dt: number) {
  race.cars.forEach((car, i) => { const v = views[i], y = world!.ground(car.x, car.z), sx = Math.sin(car.yaw), cx = Math.cos(car.yaw), sp = speed(car), fw = car.vx * sx + car.vz * cx;
    const f = world!.ground(car.x + sx * 1.6, car.z + cx * 1.6), b = world!.ground(car.x - sx * 1.6, car.z - cx * 1.6); v.root.position.set(car.x, y + .1, car.z); v.root.rotation.set(-Math.atan2(f - b, 3.2), car.yaw, 0);
    v.body.rotation.z += (car.steer * Math.min(1, sp / 30) * .035 - v.body.rotation.z) * Math.min(1, dt * 8); v.body.rotation.x += ((car.boosting ? -.018 : 0) - v.body.rotation.x) * Math.min(1, dt * 6);
    spin[i] = (spin[i] ?? 0) + fw * dt / .38; v.wheels.forEach((w, k) => { w.rotation.y = k < 2 ? -car.steer * .42 : 0; w.children[0].rotation.x = spin[i]; });
    const br = i ? drive(race.c, car, race.cars).brake : input().brake; v.brake.emissiveIntensity = br ? 7 : world!.night ? 1.8 : .5; });
}
function follow(dt: number) {
  const car = race.cars[0], v = speed(car), vx = v > 4 ? car.vx / v : Math.sin(car.yaw), vz = v > 4 ? car.vz / v : Math.cos(car.yaw), mixv = v > 4 ? .45 : 0, dx = Math.sin(car.yaw) * (1 - mixv) + vx * mixv, dz = Math.cos(car.yaw) * (1 - mixv) + vz * mixv, l = Math.hypot(dx, dz) || 1, y = world!.ground(car.x, car.z), back = [6.2, 9, -.4][view], up = [2.05, 3.5, 1.12][view];
  tmp.set(car.x - dx / l * back, 0, car.z - dz / l * back); tmp.y = Math.max(y, world!.ground(tmp.x, tmp.z)) + up;
  if (view === 2 || camPos.lengthSq() === 0) camPos.copy(tmp); else { const k = 1 - Math.exp(-dt * 13); camPos.x += car.vx * dt * .9; camPos.z += car.vz * dt * .9; camPos.lerp(tmp, k); }
  camera.position.copy(camPos); shake = Math.max(0, shake - dt * 2.5); if (shake) { camera.position.x += (Math.random() - .5) * shake * .4; camera.position.y += (Math.random() - .5) * shake * .3; }
  look.set(car.x + dx / l * 9, y + [1.35, 1.2, 1.05][view], car.z + dz / l * 9); camera.lookAt(look);
  const port = innerHeight > innerWidth ? 14 : 0; fov += ((58 + port + v * .22 + (car.boosting ? 9 : 0)) - fov) * Math.min(1, dt * 5); camera.fov = fov; camera.updateProjectionMatrix(); views[0].root.visible = view !== 2;
  world!.sun.target.position.set(car.x + dx * 55, y, car.z + dz * 55); world!.sun.position.copy(world!.sun.target.position).addScaledVector(world!.sunDir, 330); const sky = world!.group.getObjectByName('sky')!; sky.position.set(camera.position.x, 0, camera.position.z);
  headlight.position.set(car.x + Math.sin(car.yaw) * 2, y + .9, car.z + Math.cos(car.yaw) * 2); headlight.target.position.set(car.x + Math.sin(car.yaw) * 24, y, car.z + Math.cos(car.yaw) * 24);
}
let lastCount = 9, lastPlace = '', placeT = 0, lastLap = 1, stuckT = 0;
function hud(dt: number) {
  const me = race.cars[0], o = order(race), pos = o.indexOf(me) + 1, set = (s: string, t: string) => { const e = $(s); if (e.textContent !== t) e.textContent = t; };
  set('#rank b', String(pos)); set('#clock', clock(me.finish || race.time)); set('#speed b', String(Math.round(speed(me) * 3.6))); $('#gauge i').style.transform = `scaleX(${me.boost})`;
  const lp = lapOf(race, me); set('#lap', race.c.laps > 1 ? `${lp} / ${race.c.laps} 바퀴` : `${Math.max(0, (race.c.length - me.dist) / 1000).toFixed(1)}km 남음`); if (lp > lastLap) sfx.lap(); lastLap = lp;
  const b = +(localStorage.getItem(recKey(map.id)) ?? 0); set('#best', b ? '최고 ' + clock(b) : ''); let nm = ''; for (const [i, n] of map.names) if (i <= me.p.i) nm = n; set('#plate span', nm);
  const s = me.p.i * SEG, near = world!.places.find(p => s >= p.s - 40 && s < p.s + 60)?.text ?? ''; if (near && near !== lastPlace && race.count <= 0) { set('#place', near); placeT = 2.4; } if (near) lastPlace = near; placeT -= dt; $('#place').classList.toggle('on', placeT > 0);
  const n = Math.ceil(race.count); if (n !== lastCount) { lastCount = n; if (n > 0 && n < 4) { set('#count', String(n)); sfx.beep(); } else if (n <= 0) { set('#count', '출발'); sfx.go(); setTimeout(() => { if ($('#count').textContent === '출발') set('#count', ''); }, 800); } else set('#count', ''); }
  stuckT = race.count <= 0 && me.stuck > 2 && !me.finish ? stuckT + dt : 0; $('#warn').hidden = stuckT < .5 || touch; if (touch && stuckT > 1.2) rescue();
  dot.clearRect(0, 0, 300, 300); dot.drawImage(mapBase, 0, 0); for (let i = 5; i >= 0; i--) { const c = race.cars[i]; dot.fillStyle = i ? '#15305c' : '#f2c200'; dot.strokeStyle = '#fff'; dot.lineWidth = 3; dot.beginPath(); dot.arc(c.x * mapT[0] + mapT[1], c.z * mapT[0] + mapT[2], i ? 8 : 12, 0, 7); dot.fill(); dot.stroke(); }
}
function finish() {
  mode = 'end'; const me = race.cars[0], pos = order(race).indexOf(me) + 1, old = +(localStorage.getItem(recKey(map.id)) ?? 0), rec = !old || me.finish < old; if (rec) localStorage.setItem(recKey(map.id), String(me.finish)); sfx.end();
  $('#end h2').textContent = pos === 1 ? '우승!' : `${pos}등`; $('#end p').textContent = clock(me.finish) + (rec ? ' · 새 최고 기록' : ` · 최고 ${clock(old)}`);
  $('#end ol').replaceChildren(...order(race).map((c, i) => { const li = document.createElement('li'); if (c === me) li.className = 'me'; for (const t of [String(i + 1), c.name, c.finish ? clock(c.finish) : '달리는 중']) { const s = document.createElement('span'); s.textContent = t; li.append(s); } return li; })); $('#hud').hidden = true; $('#end').hidden = false;
}
let last = performance.now(), acc = 0, T = 0, endT = 0, frames = 0, slow = 0; const auto = +(params.get('auto') ?? 0); // 시험용: 스스로 운전, 숫자는 빠르기
function frame(now: number) {
  requestAnimationFrame(frame); const raw = now - last; last = now; if (!world || busy) return; const dt = Math.min(.05, raw / 1000); T += dt; world.tick(T);
  if (mode === 'race' || mode === 'end') {
    acc += dt * (auto || 1); const me = race.cars[0]; while (acc >= DT) { acc -= DT; const hit = stepRace(race, auto ? drive(race.c, me, race.cars) : input()), h = Math.max(hit, me.hit); if (h > 3) { if (shake < .2) sfx.hit(h); shake = Math.min(1, h * .08); } }
    const sl = Math.min(1, Math.max(0, Math.abs(me.slip) * 3.4 - .3)); if (sl > .15 && Math.random() < .7) for (const sd of [-.9, .9]) smoke.add(me.x - Math.sin(me.yaw) * 1.4 + Math.cos(me.yaw) * sd, world.ground(me.x, me.z) + .35, me.z - Math.cos(me.yaw) * 1.4 - Math.sin(me.yaw) * sd);
    syncCars(dt); follow(dt); hud(dt); smoke.tick(dt); engine(speed(me), race.count > 0 ? 0 : input().gas, sl, me.boosting, true);
    if (me.finish && mode === 'race') { endT += dt; if (endT > 2.2) finish(); } else endT = 0;
  } else { engine(0, 0, 0, false, false); if (mode === 'menu') { const a = T * .12, c = race.cars[0], y = world.ground(c.x, c.z), w = innerWidth > innerHeight; camera.position.set(c.x + Math.sin(a) * 7.5, y + 1.7, c.z + Math.cos(a) * 7.5); camera.fov = w ? 52 : 70; camera.updateProjectionMatrix(); camera.lookAt(c.x, y + 2.2, c.z); views[0].root.visible = true; } }
  composer.render();
  if (autoQ && !document.hidden && raw < 400 && mode === 'race' && quality < 2) { frames++; if (raw > 24) slow++; if (frames >= 120) { if (slow > 70) { quality++; localStorage.setItem('hangang-race-q', String(quality)); resize(); } frames = slow = 0; } }
}
menu(); const first = params.get('map') === 'yeouido' ? 'yeouido' : 'gimpo'; await open(first); if (auto) begin(); requestAnimationFrame(frame);
if (import.meta.env.DEV) Object.assign(window, { __g: { THREE, camera, renderer, get race(): Race { return race; }, get world() { return world; }, get scene() { return scene; }, get mode() { return mode; }, get quality() { return quality; }, open, begin, composer, freeze(on: boolean) { world!.group.userData.f = on; }, put(s: number, d = 0) { const c: Car = race.cars[0]; race.count = 0; place(race.c, c, s, d); c.dist = s - race.c.start; camPos.set(0, 0, 0); syncCars(0); follow(1); } } });
