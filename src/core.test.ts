import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DT, SEG, type MapData, between, drive, pose, roadY, heightAt, makeCourse, newRace, order, pointAt, project, spawn, speed, stepCar, stepRace, total, clock } from './core.ts';
const load = (id: string) => JSON.parse(readFileSync(`src/public/maps/${id}.json`, 'utf8')) as MapData;
describe.each(['gimpo', 'yeouido'])('%s', id => {
  const m = load(id), c = makeCourse(m);
  it('코스 간격이 고르고 급하게 꺾이는 칸이 없다', () => {
    for (let i = 1; i < c.n; i++) expect(Math.hypot(c.x[i] - c.x[i - 1], c.z[i] - c.z[i - 1])).toBeLessThan(4.1);
    expect(Math.max(...c.k.map(Math.abs))).toBeLessThan(.08);
  });
  it('건물이 코스 안으로 들어오지 않는다', () => {
    let min = 1e9; for (const b of m.buildings) for (let i = 0; i < b[3].length; i += 2) for (let j = 0; j < c.n; j++) min = Math.min(min, (b[3][i] - c.x[j]) ** 2 + (b[3][i + 1] - c.z[j]) ** 2);
    expect(Math.sqrt(min)).toBeGreaterThan(c.half);
  });
  it('위치를 코스에 옮겼다가 되돌리면 같다', () => {
    for (const s of [100, 777, 1500, 2500]) for (const d of [-4, 3]) { const p = pointAt(c, s, d), q = project(c, p.x, p.z, Math.round(s / 4) + 2); expect(q.s).toBeCloseTo(s, 0); expect(q.d).toBeCloseTo(d, 0); }
  });
  it('모든 차가 완주하고 순위가 도착 순서와 같다', () => {
    const r = newRace(c); let g = 0;
    while (r.cars.some(k => !k.finish) && g++ < 60 * 400) stepRace(r, drive(c, r.cars[0], r.cars));
    expect(r.cars.every(k => k.finish > 0)).toBe(true);
    const o = order(r); for (let i = 1; i < o.length; i++) expect(o[i].finish).toBeGreaterThanOrEqual(o[i - 1].finish);
    for (const k of r.cars) expect(Math.abs(k.p.d)).toBeLessThanOrEqual(c.half);
    console.log(id, total(c), o.map(k => k.name + ' ' + clock(k.finish)).join(', '));
  });
  it('오른쪽 핸들은 오른쪽(d +)으로 간다', () => {
    const k = spawn(c, 200, 0, 'a'); for (let i = 0; i < 60; i++) stepCar(c, k, { steer: 0, gas: 1, brake: 0, drift: false, boost: false });
    const d = k.p.d; for (let i = 0; i < 25; i++) stepCar(c, k, { steer: 1, gas: 1, brake: 0, drift: false, boost: false }); expect(k.p.d).toBeGreaterThan(d + .5);
  });
  it('드리프트로 부스터가 차고, 부스터를 쓰면 더 빠르다', () => {
    const k = spawn(c, 200, 0, 'a'); k.boost = 0; k.vx = k.p.tx * 30; k.vz = k.p.tz * 30;
    for (let i = 0; i < 40; i++) stepCar(c, k, { steer: 1, gas: 1, brake: 0, drift: true, boost: false }); expect(k.boost).toBeGreaterThan(0);
    const run = (boost: boolean) => { const q = spawn(c, 1300, 0, 'a'); q.boost = 1; for (let i = 0; i < 1.5 / DT; i++) stepCar(c, q, { steer: 0, gas: 1, brake: 0, drift: false, boost }); return speed(q); };
    expect(run(true)).toBeGreaterThan(run(false) + 3);
  });
  it('화면이 60Hz 가 아니어도 차가 고르게 움직인다', () => {
    for (const hz of [60, 90, 120, 144]) { const r = newRace(c); let acc = 0, old = pose(r.cars[0]), last = old; const v: number[] = [];
      for (let f = 0; f < hz * 14; f++) { acc += 1 / hz; while (acc >= DT) { acc -= DT; old = pose(r.cars[0]); stepRace(r, drive(c, r.cars[0], r.cars)); } const q = between(old, r.cars[0], acc / DT); if (f > hz * 9) v.push(Math.hypot(q.x - last.x, q.z - last.z) * hz); last = q; }
      let jump = 0; for (let i = 1; i < v.length; i++) jump = Math.max(jump, Math.abs(v[i] - v[i - 1])); expect(jump).toBeLessThan(2.5); }
  });
  it('길 높이가 매끈하다: 시속 180km 에서 위아래 가속이 1.5m/s² 아래', () => {
    let k = 0; for (let i = 2; i < c.n - 2; i++) k = Math.max(k, Math.abs(roadY(c, m.rh, (i + 1) * SEG) - 2 * roadY(c, m.rh, i * SEG) + roadY(c, m.rh, (i - 1) * SEG)) / SEG ** 2); expect(k * 2500).toBeLessThan(1.5);
  });
  it('코스 땅이 가파르지 않다', () => { for (let i = 1; i < c.n; i++) expect(Math.abs(heightAt(m.grid, c.x[i], c.z[i]) - heightAt(m.grid, c.x[i - 1], c.z[i - 1]))).toBeLessThan(.5); });
});
it('파크원과 한강센트럴자이가 실제 높이로 들어 있다', () => {
  const y = load('yeouido').buildings, g = load('gimpo').buildings; expect(y.find(b => b[4] === '파크원 타워1')?.[1]).toBe(322); expect(y.find(b => b[4]?.startsWith('NH금융타워'))?.[1]).toBe(256);
  expect(g.filter(b => b[4] === '133동' && b[1] === 60).length).toBe(1);
});
