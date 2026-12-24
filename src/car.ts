import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { around } from './fx.ts';
import { radial } from './world.ts';
export const PAINTS = [0xc4161c, 0xf2f2ee, 0x1746a8, 0x1c1f24, 0xf0a30a, 0x0d6b57];
export interface CarView { root: THREE.Group; body: THREE.Group; wheels: THREE.Object3D[]; brake: THREE.MeshStandardMaterial; paint: THREE.MeshPhysicalMaterial | THREE.MeshStandardMaterial }
const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const src: Record<string, Promise<THREE.Group>> = {};
const load = (f: string) => src[f] ??= loader.loadAsync(`assets/${f}.glb`).then(g => g.scene);
const FLAT: Record<string, [number, number, number]> = { trim: [0x14161a, .4, .3], dark: [0x0c0d0f, .75, 0], metal: [0xb9bec4, .25, .9], caliper: [0xd02418, .5, 0], seat: [0x5a1518, .8, 0], plate: [0x8c8c88, .7, 0], signal: [0xd86a10, .4, 0] };
// 차체 뒷면의 깊이(z). 높이 .25 ~ .85, 가운데에서 옆으로 0 ~ 1.0m, 둘 다 .1m 간격으로 모델에서 잰 값. 덧붙이는 부품이 곡면을 따라가게 한다
const BACK = [[-1.891, -1.89, -1.89, -1.888, -1.883, -1.877, -1.869, -1.871, -1.843, -1.824, -1.803], [-1.912, -1.912, -1.907, -1.918, -1.913, -1.906, -1.897, -1.883, -1.868, -1.848, -1.83], [-1.937, -1.937, -1.936, -1.933, -1.927, -1.92, -1.91, -1.896, -1.878, -1.857, -1.838], [-1.938, -1.938, -1.937, -1.934, -1.928, -1.92, -1.909, -1.894, -1.876, -1.852, -1.829], [-1.929, -1.929, -1.926, -1.923, -1.917, -1.909, -1.898, -1.881, -1.862, -1.833, -1.803], [-1.904, -1.904, -1.902, -1.898, -1.891, -1.883, -1.87, -1.853, -1.826, -1.791, -1.756], [-1.842, -1.842, -1.84, -1.837, -1.831, -1.822, -1.81, -1.789, -1.751, -1.699, -1.656]];
const backZ = (x: number, y: number) => { const u = Math.min(9.999, Math.abs(x) * 10), v = Math.min(5.999, Math.max(0, (y - .25) * 10)), i = u | 0, j = v | 0, L = THREE.MathUtils.lerp; return L(L(BACK[j][i], BACK[j][i + 1], u - i), L(BACK[j + 1][i], BACK[j + 1][i + 1], u - i), v - j); };
function grid(nx: number, ny: number, at: (u: number, v: number) => [number, number, number]) { const p: number[] = [], ix: number[] = [], w = nx + 1; for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) p.push(...at(i / nx, j / ny)); for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const a = j * w + i; ix.push(a, a + w, a + 1, a + 1, a + w, a + w + 1); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(ix); g.computeVertexNormals(); return g; }
/** 뒷면을 따라 붙는 띠. lo·hi 는 옆으로 간 거리에 따른 아래·위 높이, off 는 튀어나온 만큼 */
const band = (x0: number, x1: number, lo: (x: number) => number, hi: (x: number) => number, off: number) => grid(Math.ceil((x1 - x0) * 14) + 1, 4, (u, v) => { const x = x0 + (x1 - x0) * u, y = lo(Math.abs(x)) + (hi(Math.abs(x)) - lo(Math.abs(x))) * v; return [x, y, backZ(x, y) - off]; });
const box = (x: number, y: number, z: number, w: number, h: number, d: number, rx = 0) => new THREE.BoxGeometry(w, h, d).rotateX(rx).translate(x, y, z);
let parts: Record<string, THREE.BufferGeometry> | null = null;
/** 뒷모습 부품: 검은 판과 가는 후미등, 배기구, 디퓨저, 뒷날개. 차마다 같은 모양을 같이 쓴다 */
function rear() {
  if (parts) return parts; const carbon: THREE.BufferGeometry[] = [], lamp: THREE.BufferGeometry[] = [], metal: THREE.BufferGeometry[] = [], dark: THREE.BufferGeometry[] = [];
  carbon.push(band(-.99, .99, x => .5 + .1 * x ** 4, () => .775, .012)); for (const y of [.545, .59, .635, .68]) metal.push(band(-.62, .62, () => y, () => y + .009, .026));
  lamp.push(band(-.96, .96, x => .735 - .02 * x * x, x => .757 - .02 * x * x, .03)); for (const s of [-1, 1]) { const f = (a: number, b: number): [number, number] => s > 0 ? [a, b] : [-b, -a]; lamp.push(band(...f(.7, .96), () => .612, () => .628, .03), band(...f(.94, .96), () => .62, () => .725, .03)); }
  for (const x of [-.52, .52]) { metal.push(new THREE.CylinderGeometry(.084, .08, .12, 24, 1, true).rotateX(-Math.PI / 2).translate(x, .4, -1.92), new THREE.TorusGeometry(.079, .008, 8, 24).translate(x, .4, -1.98)); dark.push(new THREE.CircleGeometry(.08, 20).rotateY(Math.PI).translate(x, .4, -1.935)); }
  carbon.push(box(0, .215, -1.72, 1.56, .02, .44, .34)); for (const x of [-.72, -.48, -.24, 0, .24, .48, .72]) carbon.push(box(x, .215, -1.79, .016, .13, .32)); carbon.push(box(0, .152, -1.86, 1.62, .014, .18));
  const wing = (u: number, v: number): [number, number, number] => { const x = -.88 + 1.76 * u, a = v * Math.PI * 2; return [x, 1.19 - .05 * x * x + Math.sin(a) * .016 * (1.3 + Math.cos(a)) - Math.cos(a) * .035, -1.7 + Math.cos(a) * .16]; };
  carbon.push(grid(24, 14, wing)); for (const x of [-.885, .885]) carbon.push(box(x, 1.13, -1.71, .016, .13, .36)); for (const x of [-.46, .46]) carbon.push(box(x, 1.05, -1.62, .022, .26, .12, .25));
  const one = (a: THREE.BufferGeometry[]) => mergeGeometries(a.map(g => { const e = g.index ? g.toNonIndexed() : g; e.deleteAttribute('uv'); return e; }))!; return parts = { carbon: one(carbon), brake: one(lamp), pipe: one(metal), dark: one(dark) };
}
export async function makeCar(far: boolean, color: number, night: number): Promise<CarView> {
  const s = (await load(far ? 'car-far' : 'car')).clone(), root = new THREE.Group(), body = new THREE.Group(), wheels: THREE.Object3D[] = [];
  const paint = new THREE.MeshPhysicalMaterial({ color, roughness: .3, metalness: .6, envMapIntensity: night ? 3 : 1.7, clearcoat: far ? 0 : 1, clearcoatRoughness: .05 }), brake = new THREE.MeshStandardMaterial({ color: 0x240000, emissive: 0xff0402, emissiveIntensity: 1 });
  const M: Record<string, THREE.Material> = { paint, brake, glass: new THREE.MeshStandardMaterial({ color: 0x0b1015, roughness: .06, metalness: .5, transparent: !far, opacity: far ? 1 : .72 }), head: new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xeaf2ff, emissiveIntensity: night ? 9 : 5 }) };
  for (const [k, [c, r, m]] of Object.entries(FLAT)) M[k] = new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m });
  M.pipe = new THREE.MeshStandardMaterial({ color: 0x4a4d52, roughness: .3, metalness: .9 }); M.carbon = new THREE.MeshStandardMaterial({ color: 0x0b0c0e, roughness: .32, metalness: .35, envMapIntensity: 1.4 }); if (!far) { around(paint, 2.2); around(M.glass, 0); }
  const by: Record<string, THREE.Object3D> = {}, meshes: [string, string, THREE.Mesh][] = [];
  s.updateMatrixWorld(true); s.traverse(o => { if ((o as THREE.Mesh).isMesh) { let n: THREE.Object3D | null = o; while (n && !/^(Body|Wheel\w+)_\w+$/.test(n.name)) n = n.parent; const [w, k] = n!.name.split('_'); meshes.push([w, k, o as THREE.Mesh]); } });
  const pos: Record<string, number[]> = { WheelFrontL: [.976, .384, 1.485], WheelFrontR: [-.976, .384, 1.485], WheelRearL: [.982, .384, -1.314], WheelRearR: [-.982, .384, -1.314] };
  for (const [w, k, o] of meshes) {
    const e = new THREE.Mesh(o.geometry, M[k] ?? M.dark); e.castShadow = k !== 'glass'; e.matrixAutoUpdate = false;
    if (w === 'Body') { e.matrix.copy(o.matrixWorld); body.add(e); }
    else { if (!by[w]) { const hub = new THREE.Group(), spin = new THREE.Group(); hub.position.fromArray(pos[w]); hub.add(spin); by[w] = spin; root.add(hub); wheels.push(hub); } e.matrix.makeTranslation(-pos[w][0], -pos[w][1], -pos[w][2]).multiply(o.matrixWorld); by[w].add(e); }
  }
  for (const [k, g] of Object.entries(rear())) { const e = new THREE.Mesh(g, M[k]); e.castShadow = k === 'carbon'; body.add(e); }
  { const sh = new THREE.Mesh(new THREE.PlaneGeometry(3.1, 6).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0, alphaMap: radial(), transparent: true, opacity: .85, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -14, polygonOffsetUnits: -60 })); sh.position.y = .03; root.add(sh); }
  wheels.sort((a, b) => b.position.z - a.position.z); root.add(body); root.rotation.order = 'YXZ'; return { root, body, wheels, brake, paint };
}
