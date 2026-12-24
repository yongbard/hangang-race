// 경주 규칙: 코스, 차 움직임, 상대 차, 순위. 화면과 떼어 놓아 시험할 수 있게 한다. 길이 m, 시간 초.
export interface MapData {
  id: string; name: string; loop: boolean; width: number; route: number[]; rh: number[]; names: [number, string][];
  grid: { x: number; z: number; s: number; nx: number; nz: number; cover: string; h: number[] };
  roads: [number, number, number[]][]; cross: number[][]; parks: [number, number[]][]; water: number[][];
  buildings: [number, number, number, number[], string?][]; entrances: [number, number, string][]; signals: number[][];
}
export const DT = 1 / 60, SEG = 4, CAR_R = 1.25;
export interface Course { n: number; loop: boolean; half: number; x: Float64Array; z: Float64Array; tx: Float64Array; tz: Float64Array; k: Float64Array; start: number; length: number; laps: number }
export interface Proj { i: number; s: number; d: number; tx: number; tz: number }

export function makeCourse(m: Pick<MapData, 'route' | 'loop' | 'width'>, laps = m.loop ? 2 : 1): Course {
  const n = m.route.length / 2, x = new Float64Array(n), z = new Float64Array(n), tx = new Float64Array(n), tz = new Float64Array(n), k = new Float64Array(n);
  const at = (i: number) => m.loop ? (i + n) % n : Math.min(n - 1, Math.max(0, i));
  for (let i = 0; i < n; i++) { x[i] = m.route[i * 2]; z[i] = m.route[i * 2 + 1]; }
  for (let i = 0; i < n; i++) { const a = at(i - 1), b = at(i + 1), l = Math.hypot(x[b] - x[a], z[b] - z[a]) || 1; tx[i] = (x[b] - x[a]) / l; tz[i] = (z[b] - z[a]) / l; }
  for (let i = 0; i < n; i++) { const a = at(i - 2), b = at(i + 2); k[i] = Math.atan2(tx[a] * tz[b] - tz[a] * tx[b], tx[a] * tx[b] + tz[a] * tz[b]) / (4 * SEG); }
  // 한 방향 코스는 출발선 앞 60m, 결승선 뒤 90m 를 남긴다
  const start = m.loop ? 0 : 60, total = m.loop ? n * SEG : (n - 1) * SEG - 90 - start;
  return { n, loop: m.loop, half: m.width / 2, x, z, tx, tz, k, start, length: total, laps };
}
const wrap = (c: Course, i: number) => c.loop ? ((i % c.n) + c.n) % c.n : Math.min(c.n - 1, Math.max(0, i));
/** 코스 위 위치. d 는 진행 방향 오른쪽이 + */
export function pointAt(c: Course, s: number, d = 0) {
  const f = s / SEG, i0 = Math.floor(f), t = f - i0, a = wrap(c, i0), b = wrap(c, i0 + 1);
  let tx = c.tx[a] + (c.tx[b] - c.tx[a]) * t, tz = c.tz[a] + (c.tz[b] - c.tz[a]) * t; const l = Math.hypot(tx, tz) || 1; tx /= l; tz /= l;
  return { x: c.x[a] + (c.x[b] - c.x[a]) * t - tz * d, z: c.z[a] + (c.z[b] - c.z[a]) * t + tx * d, tx, tz };
}
/** 바로 전 칸 근처에서만 찾는다: 길이 서로 가까이 지나는 곳에서 옆길로 튀지 않는다 */
export function project(c: Course, x: number, z: number, hint: number): Proj {
  let best = 1e18, i = hint;
  for (let k = -10; k <= 10; k++) { const j = wrap(c, hint + k), q = (c.x[j] - x) ** 2 + (c.z[j] - z) ** 2; if (q < best) { best = q; i = j; } }
  const dx = x - c.x[i], dz = z - c.z[i], al = dx * c.tx[i] + dz * c.tz[i], p = pointAt(c, i * SEG + al);
  return { i, s: i * SEG + al, d: (x - p.x) * -p.tz + (z - p.z) * p.tx, tx: p.tx, tz: p.tz };
}
export interface Input { steer: number; gas: number; brake: number; drift: boolean; boost: boolean }
export interface Car {
  x: number; z: number; yaw: number; vx: number; vz: number; steer: number; slip: number; drifting: boolean; boost: number; boosting: boolean; hit: number;
  p: Proj; dist: number; finish: number; stuck: number; skill: number; lane: number; name: string; best: number; lapAt: number;
}
export const VMAX = 58, VBOOST = 74;
export const speed = (c: Car) => Math.hypot(c.vx, c.vz);
/** yaw 0 은 +z, 왼쪽(+x)으로 돌면 + */
export function spawn(c: Course, s: number, d: number, name: string, skill = 1): Car {
  const p = pointAt(c, s, d);
  const car: Car = { x: p.x, z: p.z, yaw: Math.atan2(p.tx, p.tz), vx: 0, vz: 0, steer: 0, slip: 0, drifting: false, boost: .35, boosting: false, hit: 0, p: project(c, p.x, p.z, wrap(c, Math.round(s / SEG))), dist: s - c.start, finish: 0, stuck: 0, skill, lane: d, name, best: 0, lapAt: 0 };
  return car;
}
export function place(c: Course, car: Car, s: number, d = 0) {
  const p = pointAt(c, s, d); car.x = p.x; car.z = p.z; car.yaw = Math.atan2(p.tx, p.tz); car.vx = p.tx * 8; car.vz = p.tz * 8; car.slip = car.stuck = 0; car.drifting = car.boosting = false;
  car.p = project(c, p.x, p.z, wrap(c, Math.round(s / SEG)));
}
export function stepCar(c: Course, car: Car, u: Input, dt = DT) {
  let fx = Math.sin(car.yaw), fz = Math.cos(car.yaw), vf = car.vx * fx + car.vz * fz, vl = car.vx * fz - car.vz * fx; // vl: 왼쪽 +
  car.steer += (u.steer - car.steer) * Math.min(1, dt * 9);
  if (u.drift && Math.abs(u.steer) > .3 && vf > 14) car.drifting = true;
  else if (!u.drift || vf < 9) car.drifting = false;
  car.boosting = u.boost && car.boost > 0 && vf > 3;
  if (car.boosting) car.boost = Math.max(0, car.boost - dt * .33); else car.boost = Math.min(1, car.boost + dt * .025);
  const top = (car.boosting ? VBOOST : VMAX) * car.skill;
  let a = u.gas * (car.boosting ? 26 : 15) * Math.max(-1, 1 - (vf / top) ** 2);
  if (u.brake) a -= vf > .5 ? 30 * u.brake : (vf > -8 ? 9 * u.brake : 0);
  if (!u.gas && !u.brake) a -= vf * .35;
  if (car.drifting) a -= 3.2;
  vf += a * dt;
  const turn = car.steer * Math.min(1, Math.abs(vf) / 7) * (car.drifting ? 1.75 : 1.32) / (1 + Math.max(0, Math.abs(vf) - 18) * .017) * Math.sign(vf || 1);
  car.yaw -= turn * dt;
  // 손을 놓으면 길 방향으로 살짝 따라간다 (폰 조작 도움)
  const road = Math.atan2(car.p.tx, car.p.tz); let e = Math.atan2(Math.sin(road - car.yaw), Math.cos(road - car.yaw));
  if (Math.abs(u.steer) < .08 && Math.abs(e) < .7 && vf > 6) car.yaw += e * dt * 1.6;
  const kx = fx * vf + fz * vl, kz = fz * vf - fx * vl; fx = Math.sin(car.yaw); fz = Math.cos(car.yaw);
  vf = kx * fx + kz * fz; vl = kx * fz - kz * fx;
  const before = Math.hypot(vf, vl); vl *= Math.exp(-dt * (car.drifting ? 2.1 : 8.5));
  // 미끄러지며 잃은 속도의 일부를 앞으로 돌려준다
  const after = Math.hypot(vf, vl); vf += Math.sign(vf) * (before - after) * (car.drifting ? .85 : .6);
  car.slip = Math.atan2(vl, Math.max(6, Math.abs(vf)));
  if (car.drifting && Math.abs(car.slip) > .12) car.boost = Math.min(1, car.boost + dt * .3);
  car.vx = fx * vf + fz * vl; car.vz = fz * vf - fx * vl; car.x += car.vx * dt; car.z += car.vz * dt;
  const old = car.p.s; car.p = project(c, car.x, car.z, car.p.i);
  car.hit = 0;
  const lim = c.half - CAR_R; const p = car.p;
  if (Math.abs(p.d) > lim) {
    const sg = Math.sign(p.d), over = Math.abs(p.d) - lim, nx = -p.tz * sg, nz = p.tx * sg; car.x -= nx * over; car.z -= nz * over; p.d = sg * lim;
    const vn = car.vx * nx + car.vz * nz;
    if (vn > 0) { car.vx -= nx * vn * 1.25; car.vz -= nz * vn * 1.25; const k = 1 - Math.min(.25, vn * .012) - dt * .5; car.vx *= k; car.vz *= k; car.hit = vn; e = Math.atan2(Math.sin(road - car.yaw), Math.cos(road - car.yaw)); if (Math.abs(e) < 1.5) car.yaw += e * Math.min(1, dt * 7); }
  }
  let ds = p.s - old; if (c.loop) { const L = c.n * SEG; if (ds > L / 2) ds -= L; else if (ds < -L / 2) ds += L; }
  car.dist += ds;
  car.stuck = speed(car) < 2.5 ? car.stuck + dt : 0;
}
/** 앞길의 굽은 정도로 속도를 정하고 앞쪽 한 점을 보고 튼다 */
export function drive(c: Course, car: Car, all: Car[], pace = 1): Input {
  const v = speed(car); let want = 90;
  for (let k = 0; k < 26; k++) { const i = wrap(c, car.p.i + k), kk = Math.abs(c.k[i]); if (kk > .004) want = Math.min(want, Math.sqrt((19 * car.skill) / kk + 2 * 17 * Math.max(0, k * SEG - 8))); }
  want *= pace;
  let lane = car.lane;
  for (const o of all) if (o !== car) { let g = o.dist - car.dist; if (g > 0 && g < 6 + v * .5 && Math.abs(o.p.d - car.p.d) < 2.6) lane = o.p.d > 0 ? o.p.d - 3.6 : o.p.d + 3.6; }
  const look = 8 + v * .42, i = wrap(c, car.p.i + Math.round(look / SEG)), k = c.k[i];
  lane += Math.max(-3, Math.min(3, k * 90)); const lim = c.half - 2; lane = Math.max(-lim, Math.min(lim, lane));
  const t = pointAt(c, car.p.s + look, lane), to = Math.atan2(t.x - car.x, t.z - car.z), e = Math.atan2(Math.sin(to - car.yaw), Math.cos(to - car.yaw));
  return { steer: Math.max(-1, Math.min(1, -e * 3.2)), gas: v < want ? 1 : 0, brake: v > want + 2 ? 1 : 0, drift: false, boost: false };
}
export function collide(cars: Car[]) {
  let hit = 0;
  for (let i = 0; i < cars.length; i++) for (let j = i + 1; j < cars.length; j++) {
    const a = cars[i], b = cars[j]; if (Math.abs(a.x - b.x) > 6 || Math.abs(a.z - b.z) > 6) continue;
    for (const oa of [-1.2, 1.2]) for (const ob of [-1.2, 1.2]) { // 차 한 대를 앞뒤 원 두 개로 본다
      const dx = b.x + Math.sin(b.yaw) * ob - a.x - Math.sin(a.yaw) * oa, dz = b.z + Math.cos(b.yaw) * ob - a.z - Math.cos(a.yaw) * oa, d = Math.hypot(dx, dz), o = 2.1 - d;
      if (o <= 0) continue; const nx = d > .01 ? dx / d : 1, nz = d > .01 ? dz / d : 0; a.x -= nx * o / 2; a.z -= nz * o / 2; b.x += nx * o / 2; b.z += nz * o / 2;
      const r = (a.vx - b.vx) * nx + (a.vz - b.vz) * nz; if (r > 0) { a.vx -= nx * r * .55; a.vz -= nz * r * .55; b.vx += nx * r * .55; b.vz += nz * r * .55; if (i === 0) hit = Math.max(hit, r); }
    }
  }
  return hit;
}
export interface Race { c: Course; cars: Car[]; time: number; count: number }
const NAMES = ['골드라인', '금빛수로', '허산', '모담', '샛강'];
export function newRace(c: Course): Race {
  // 내 차는 맨 뒤에서 출발한다
  const cars = [spawn(c, c.start - 6 - 5 * 8, c.half * .32, '나')];
  NAMES.forEach((n, i) => cars.push(spawn(c, c.start - 6 - (4 - i) * 8, c.half * (i % 2 ? .32 : -.32), n, .86 + i * .025)));
  return { c, cars, time: 0, count: 3.6 };
}
export const total = (c: Course) => c.length * c.laps;
export const lapOf = (r: Race, car: Car) => Math.min(r.c.laps, Math.max(1, Math.floor(car.dist / r.c.length) + 1));
export const order = (r: Race) => [...r.cars].sort((a, b) => a.finish && b.finish ? a.finish - b.finish : a.finish ? -1 : b.finish ? 1 : b.dist - a.dist);
export function stepRace(r: Race, me: Input) {
  if (r.count > 0) { r.count -= DT; return 0; }
  r.time += DT; const my = r.cars[0];
  r.cars.forEach((car, i) => {
    const prev = car.dist;
    // 상대는 나와 벌어진 만큼 조금만 빠르거나 느려진다
    const pace = 1 + Math.max(-.07, Math.min(.05, (my.dist - car.dist) / 2500));
    if (car.finish) { const s = speed(car); stepCar(r.c, car, { ...drive(r.c, car, r.cars, .5), gas: s < 12 && r.c.loop ? 1 : 0, brake: s > 14 || !r.c.loop ? 1 : 0, boost: false }); if (!r.c.loop && speed(car) < 1) car.vx = car.vz = 0; }
    else stepCar(r.c, car, i ? drive(r.c, car, r.cars, pace) : me);
    if (i && !car.finish && car.stuck > 2.5) place(r.c, car, car.p.s, car.lane);
    const lap = Math.floor(car.dist / r.c.length); if (lap > Math.floor(prev / r.c.length) && lap >= 1 && !car.finish) { const t = r.time - car.lapAt; if (t > 5) { car.best = car.best ? Math.min(car.best, t) : t; car.lapAt = r.time; } }
    if (!car.finish && car.dist >= total(r.c)) car.finish = r.time;
  });
  return collide(r.cars);
}
export interface Pose { x: number; z: number; yaw: number }
export const pose = (c: Car): Pose => ({ x: c.x, z: c.z, yaw: c.yaw });
/** 화면에 그릴 자리: 직전 계산과 지금 계산 사이를 t(0 ~ 1)로 잇는다. 화면 주사율이 60Hz 가 아니어도 덜컹거리지 않는다 */
export function between(a: Pose, b: Pose, t: number): Pose {
  if (Math.hypot(b.x - a.x, b.z - a.z) > 8) return pose(b as Car); // 길 위로 되돌릴 때는 잇지 않는다
  return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, yaw: a.yaw + Math.atan2(Math.sin(b.yaw - a.yaw), Math.cos(b.yaw - a.yaw)) * t };
}
/** 코스 위 높이. rh 는 4m 마다의 길 높이 */
export function roadY(c: Course, rh: number[], s: number) { const f = s / SEG, i = Math.floor(f), a = rh[wrap(c, i)]; return a + (rh[wrap(c, i + 1)] - a) * (f - i); }
/** 땅 높이. 바닥 격자의 삼각형과 똑같이 나눠서 길이 땅에 묻히지 않는다 */
export function heightAt(g: MapData['grid'], x: number, z: number) {
  const fx = Math.min(g.nx - 1.001, Math.max(0, (x - g.x) / g.s)), fz = Math.min(g.nz - 1.001, Math.max(0, (z - g.z) / g.s)), i = fx | 0, j = fz | 0, u = fx - i, v = fz - j;
  const a = g.h[j * g.nx + i], b = g.h[j * g.nx + i + 1], c = g.h[(j + 1) * g.nx + i], d = g.h[(j + 1) * g.nx + i + 1];
  return (u + v < 1 ? a + (b - a) * u + (c - a) * v : d + (c - d) * (1 - u) + (b - d) * (1 - v)) / 100;
}
export const clock = (t: number) => `${Math.floor(t / 60)}:${(t % 60).toFixed(2).padStart(5, '0')}`;
