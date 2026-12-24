import './style.css';
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { type Car, DT, type Input, type MapData, type Pose, type Race, SEG, between, clock, drive, lapOf, makeCourse, newRace, order, place, pose, project, speed, stepRace } from './core.ts';
import { type World, buildWorld, radial } from './world.ts';
import { type CarView, PAINTS, makeCar } from './car.ts';
import { drawAround, drawMirror, drift, finish as finishPass, flame, mirror, spray } from './fx.ts';
import { engine, muted, setMuted, sfx, startAudio } from './sound.ts';
const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector<T>(s)!, params = new URLSearchParams(location.search);
// 화질: 0 높음 1 폰 2 낮음(반사·번짐 끔). 폰은 1 에서 시작하고, 느리면 해상도를 먼저 줄인 뒤 단계를 내린다. ?q= 로 고정
const autoQ = !params.has('q'), QK = 'hangang-race-q3'; let quality = Math.min(2, Math.max(0, +(params.get('q') ?? localStorage.getItem(QK) ?? (matchMedia('(pointer: coarse)').matches ? 1 : 0)) | 0)), res = 1;
const lite = quality > 0; // 폰: 작은 그림을 쓴다
const renderer = new THREE.WebGLRenderer({ canvas: $<HTMLCanvasElement>('#view'), antialias: false, powerPreference: 'high-performance' });
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
const camera = new THREE.PerspectiveCamera(62, 1, .4, 5200); let scene = new THREE.Scene();
const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 })), rp = new RenderPass(scene, camera), bloom = new UnrealBloomPass(new THREE.Vector2(4, 4), .3, .6, 1);
composer.addPass(rp); composer.addPass(bloom); const last1 = finishPass(), post = last1.material.uniforms; composer.addPass(last1);
const fire = flame(), sunP = new THREE.Vector3(), fwd = new THREE.Vector3(); let air: ReturnType<typeof drift> | null = null, wet: ReturnType<typeof spray> | null = null, blur = 0;
const mirrorOnly = () => { const k = lite ? .3 : .5; if (world) drawMirror(renderer, scene, camera, world.road(nowS[0] ?? 0) + .02, world.floor, Math.round(renderer.domElement.width * k), Math.round(renderer.domElement.height * k)); };
function draw() {
  if (world) drawAround(renderer, scene, views[0].root.position, [views[0].root, smoke.pts, air!.e, wet!.e], quality < 1 && views[0].root.visible);
  mirror.uRefOn.value = quality < 2 && world ? 1 : 0; if (quality < 2) mirrorOnly();
  // 해가 화면 앞쪽에 있을 때만 햇살을 그린다
  if (world) { camera.updateMatrixWorld(); sunP.copy(world.sunDir).multiplyScalar(1000).add(camera.position).project(camera); const f = camera.getWorldDirection(fwd).dot(world.sunDir); post.uSun.value.set(sunP.x * .5 + .5, sunP.y * .5 + .5, 0); post.uRay.value = world.night || quality > 1 ? 0 : .9 * THREE.MathUtils.smoothstep(f, .3, .8); post.uNight.value = world.night; post.uBlur.value = quality > 1 ? 0 : blur; }
  composer.render();
}
function resize() {
  const w = innerWidth, h = innerHeight, r = Math.min(devicePixelRatio, [2, 1.5, 1.1][quality]) * res; renderer.setPixelRatio(r); renderer.setSize(w, h, false); composer.setPixelRatio(r); composer.setSize(w, h); if (lite) bloom.setSize(w * r / 2, h * r / 2);
  bloom.enabled = quality < 2; camera.aspect = w / h; camera.updateProjectionMatrix();
  if (world) { const s = [2048, 1536, 0][quality]; world.sun.castShadow = s > 0; if (s && world.sun.shadow.mapSize.x !== s) { world.sun.shadow.mapSize.set(s, s); world.sun.shadow.map?.dispose(); world.sun.shadow.map = null; } }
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
      const m: MapData = await (await fetch(`maps/${id}.json`)).json(); const next = new THREE.Scene(), c = makeCourse(m), w = await buildWorld(m, c, next, renderer, lite);
      const cars = await Promise.all([makeCar(false, PAINTS[paint], w.night), ...[1, 2, 3, 4, 5].map(i => makeCar(true, PAINTS[(paint + i) % PAINTS.length], w.night))]);
      scene.traverse(o => { const e = o as THREE.Mesh; if (e.geometry && !views.some(v => { let q: THREE.Object3D | null = o; while (q) { if (q === v.root) return true; q = q.parent; } return false; })) e.geometry.dispose(); });
      world?.group.traverse(o => { const q = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined; if (q) { for (const t of [q.map, q.normalMap, q.emissiveMap]) t?.dispose(); q.dispose(); } }); scene.environment?.dispose();
      scene = next; rp.scene = scene; world = w; map = m; views = cars; for (const v of cars) scene.add(v.root); 
      if (lite) for (const v of cars.slice(1)) v.root.traverse(o => { o.castShadow = false; }); // 폰: 상대 차는 바닥 그늘만
      scene.add(smoke.pts, headlight, headlight.target); cars[0].root.add(fire.g); air?.e.geometry.dispose(); air = drift(w.night, lite ? 160 : 320); wet?.e.geometry.dispose(); wet = spray(lite ? 1300 : 2600, w.night); scene.add(air.e, wet.e); w.floor.push(air.e, wet.e, smoke.pts);
      const s = w.sun.shadow; s.camera.left = s.camera.bottom = -SH; s.camera.right = s.camera.top = SH; s.camera.near = 1; s.camera.far = 700; s.bias = -.0005; s.normalBias = .12; s.camera.updateProjectionMatrix();
      renderer.toneMappingExposure = w.night ? 1.2 : 1.05; bloom.strength = w.night ? .5 : .34; headlight.intensity = w.night ? 55 : 12; drawMap(c);
    }
    race = newRace(makeCourse(map)); before = race.cars.map(pose); lastPlace = ''; camYaw = NaN; resize(); syncCars(0); follow(1); renderer.setRenderTarget(composer.renderTarget1); await renderer.compileAsync(scene, camera); renderer.setRenderTarget(null); draw();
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
const rescue = () => { if (mode === 'race' && race.count <= 0 && !race.cars[0].finish) { place(race.c, race.cars[0], race.cars[0].p.s); before = race.cars.map(pose); camYaw = NaN; } };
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
const look = new THREE.Vector3(), spin: number[] = [], SH = 100, lx = new THREE.Vector3(), ly = new THREE.Vector3(); let shake = 0, fov = 62, camYaw = NaN, before: Pose[] = [], now: Pose[] = [], nowS: number[] = [];
function syncCars(dt: number) {
  const t = mode === 'race' || mode === 'end' ? acc / DT : 1; // 계산은 1/60초마다 하고, 화면에는 그 사이를 이어 그린다
  now = race.cars.map((c, i) => between(before[i], c, t)); nowS = now.map((p, i) => project(race.c, p.x, p.z, race.cars[i].p.i).s);
  race.cars.forEach((car, i) => { const v = views[i], p = now[i], sx = Math.sin(p.yaw), cx = Math.cos(p.yaw), sp = speed(car), fw = car.vx * sx + car.vz * cx, along = Math.sign(car.p.tx * sx + car.p.tz * cx) || 1;
    v.root.position.set(p.x, world!.road(nowS[i]) + .02, p.z); v.root.rotation.set(-Math.atan2(world!.road(nowS[i] + 3) - world!.road(nowS[i] - 3), 6) * along, p.yaw, 0);
    v.body.rotation.z += (car.steer * Math.min(1, sp / 30) * .035 - v.body.rotation.z) * (1 - Math.exp(-dt * 8)); v.body.rotation.x += ((car.boosting ? -.018 : 0) - v.body.rotation.x) * (1 - Math.exp(-dt * 6));
    spin[i] = (spin[i] ?? 0) + fw * dt / .38; v.wheels.forEach((w, k) => { w.rotation.y = k < 2 ? -car.steer * .42 : 0; w.children[0].rotation.x = spin[i]; });
    const br = i ? drive(race.c, car, race.cars).brake : input().brake; v.brake.emissiveIntensity = br ? 9 : world!.night ? 2.2 : 1.8; });
}
function follow(dt: number) {
  const car = race.cars[0], p = now[0], s = nowS[0], v = speed(car), sx = Math.sin(p.yaw), cz = Math.cos(p.yaw), mixv = v > 4 ? .45 : 0, want = Math.atan2(sx * (1 - mixv) + car.vx / (v || 1) * mixv, cz * (1 - mixv) + car.vz / (v || 1) * mixv);
  // 카메라는 차에서 늘 같은 거리에 두고 보는 방향만 부드럽게 따라 돈다
  if (Number.isNaN(camYaw) || view === 2) camYaw = want; else camYaw += Math.atan2(Math.sin(want - camYaw), Math.cos(want - camYaw)) * (1 - Math.exp(-dt * 7));
  const dx = Math.sin(camYaw), dz = Math.cos(camYaw), y = world!.road(s), back = [5.4, 9, -.4][view], up = [1.78, 3.5, 1.12][view]; camera.position.set(p.x - dx * back, world!.road(s - back) + up, p.z - dz * back);
  shake = Math.max(0, shake - dt * 2.5); if (shake) { camera.position.x += (Math.random() - .5) * shake * .3; camera.position.y += (Math.random() - .5) * shake * .2; }
  look.set(p.x + dx * 9, y + [1.45, 1.2, 1.05][view], p.z + dz * 9); camera.lookAt(look);
  const port = innerHeight > innerWidth ? 14 : 0; fov += ((56 + port + v * .22 + (car.boosting ? 9 : 0)) - fov) * (1 - Math.exp(-dt * 5)); camera.fov = fov; camera.updateProjectionMatrix(); views[0].root.visible = view !== 2; aim(p.x + dx * 62, y, p.z + dz * 62);
  headlight.position.set(p.x + sx * 2, y + .9, p.z + cz * 2); headlight.target.position.set(p.x + sx * 24, y, p.z + cz * 24);
}
/** 해 그림자 자리. 그림자 그림의 한 점 크기로 맞춰 움직여야 달릴 때 가장자리가 떨지 않는다 */
function aim(x: number, y: number, z: number) {
  const sun = world!.sun, d = world!.sunDir, t = sun.target.position.set(x, y, z), k = 2 * SH / sun.shadow.mapSize.x; lx.set(0, 1, 0).cross(d).normalize(); ly.copy(d).cross(lx); const a = t.dot(lx), b = t.dot(ly); t.addScaledVector(lx, Math.round(a / k) * k - a).addScaledVector(ly, Math.round(b / k) * k - b); sun.position.copy(t).addScaledVector(d, 330);
  world!.group.getObjectByName('sky')!.position.set(camera.position.x, 0, camera.position.z);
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
/** 뒷바퀴가 튀기는 물. 내 차는 많이, 가까운 상대 차는 조금 */
function splash(dt: number) {
  const me = now[0]; race.cars.forEach((c, i) => { const sp = speed(c), p = now[i], v = views[i].root.position; if (sp < 9 || (p.x - me.x) ** 2 + (p.z - me.z) ** 2 > 3600) return; const f = Math.min(1, sp / 42), sx = Math.sin(p.yaw), cz = Math.cos(p.yaw), k = dt * f * (lite ? .5 : 1);
    for (const sd of [-1, 1]) for (const [rate, mist] of [[i ? 120 : 1300, false], [i ? 26 : 70, true]] as [number, boolean][]) for (let n = Math.floor(rate * k + Math.random()); n > 0; n--) { const b = 1.55 + Math.random() * sp * dt, o = sd * (.98 + (Math.random() - .5) * .22), out = sd * (.3 + Math.random() ** 2 * 5) * f, keep = .45 + Math.random() * .25; wet!.add(p.x - sx * b + cz * o, v.y + .08, p.z - cz * b - sx * o, c.vx * keep + cz * out, (mist ? .6 : .8 + Math.random() * 3) * f, c.vz * keep - sx * out, mist); } });
}
let last = performance.now(), acc = 0, T = 0, endT = 0, frames = 0, slow = 0; const auto = +(params.get('auto') ?? 0); // 시험용: 스스로 운전, 숫자는 빠르기
function frame(at: number) {
  requestAnimationFrame(frame); const raw = at - last; last = at; if (!world || busy) return; const dt = Math.min(.05, raw / 1000); T += dt; world.tick(T);
  if (mode === 'race' || mode === 'end') {
    acc += dt * (auto || 1); const me = race.cars[0]; while (acc >= DT) { acc -= DT; before = race.cars.map(pose); const hit = stepRace(race, auto ? drive(race.c, me, race.cars) : input()), h = Math.max(hit, me.hit); if (h > 3) { if (shake < .2) sfx.hit(h); shake = Math.min(1, h * .08); } }
    const sl = Math.min(1, Math.max(0, Math.abs(me.slip) * 3.4 - .3)); if (sl > .15 && Math.random() < .7) for (const sd of [-.9, .9]) smoke.add(me.x - Math.sin(me.yaw) * 1.4 + Math.cos(me.yaw) * sd, world.road(me.p.s) + .35, me.z - Math.cos(me.yaw) * 1.4 - Math.sin(me.yaw) * sd);
    syncCars(dt); follow(dt); splash(dt); hud(dt); smoke.tick(dt); engine(speed(me), race.count > 0 ? 0 : input().gas, sl, me.boosting, true);
    if (me.finish && mode === 'race') { endT += dt; if (endT > 2.2) finish(); } else endT = 0;
  } else { engine(0, 0, 0, false, false); if (mode === 'menu') { const a = T * .12, c = race.cars[0], y = world.road(c.p.s), w = innerWidth > innerHeight; camera.position.set(c.x + Math.sin(a) * 7.5, y + 1.7, c.z + Math.cos(a) * 7.5); camera.fov = w ? 52 : 70; camera.updateProjectionMatrix(); camera.lookAt(c.x, y + 2.2, c.z); views[0].root.visible = true; } }
  const boosting = mode === 'race' && race.cars[0].boosting, vel = speed(race.cars[0]); blur += ((mode === 'race' ? (boosting ? .16 : Math.max(0, vel - 22) * .0022) : 0) - blur) * (1 - Math.exp(-dt * 6)); fire.tick(T, boosting ? 1 : 0); air?.tick(T, camera.position, renderer.domElement.height); wet?.tick(T, renderer.domElement.height);
  draw();
  if (autoQ && !document.hidden && raw < 400 && mode === 'race') { frames++; if (raw > 21) slow++; if (frames >= 90) { if (slow > 40) { if (res > .7) res *= .85; else if (quality < 2) { quality++; res = 1; localStorage.setItem(QK, String(quality)); } resize(); } frames = slow = 0; } }
}
menu(); const first = params.get('map') === 'yeouido' ? 'yeouido' : 'gimpo'; await open(first); if (auto) begin(); requestAnimationFrame(frame);
if (import.meta.env.DEV) Object.assign(window, { __g: { THREE, camera, renderer, get race(): Race { return race; }, get world() { return world; }, get scene() { return scene; }, get mode() { return mode; }, get quality() { return quality; }, open, begin, draw, aim, bloom, last1, mirror, mirrorOnly, fire, smoke, headlight, get wet() { return wet; }, get air() { return air; }, composer, put(s: number, d = 0) { const c: Car = race.cars[0]; race.count = 0; place(race.c, c, s, d); c.dist = s - race.c.start; before = race.cars.map(pose); camYaw = NaN; syncCars(0); follow(1); } } });
