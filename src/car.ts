import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { radial } from './world.ts';
export const PAINTS = [0xc4161c, 0xf2f2ee, 0x1746a8, 0x1c1f24, 0xf0a30a, 0x0d6b57];
export interface CarView { root: THREE.Group; body: THREE.Group; wheels: THREE.Object3D[]; brake: THREE.MeshStandardMaterial; paint: THREE.MeshPhysicalMaterial | THREE.MeshStandardMaterial }
const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const src: Record<string, Promise<THREE.Group>> = {};
const load = (f: string) => src[f] ??= loader.loadAsync(`assets/${f}.glb`).then(g => g.scene);
const FLAT: Record<string, [number, number, number]> = { trim: [0x14161a, .4, .3], dark: [0x0c0d0f, .75, 0], metal: [0xb9bec4, .25, .9], caliper: [0xd02418, .5, 0], seat: [0x5a1518, .8, 0], plate: [0xe8e8e4, .6, 0], signal: [0xd86a10, .4, 0] };
export async function makeCar(far: boolean, color: number, night: number): Promise<CarView> {
  const s = (await load(far ? 'car-far' : 'car')).clone(), root = new THREE.Group(), body = new THREE.Group(), wheels: THREE.Object3D[] = [];
  const paint = new THREE.MeshPhysicalMaterial({ color, roughness: .3, metalness: .6, envMapIntensity: night ? 3 : 1.7, clearcoat: far ? 0 : 1, clearcoatRoughness: .04 }), brake = new THREE.MeshStandardMaterial({ color: 0x7a0a0a, emissive: 0xff1a10, emissiveIntensity: 1 });
  const M: Record<string, THREE.Material> = { paint, brake, glass: new THREE.MeshStandardMaterial({ color: 0x0b1015, roughness: .06, metalness: .5, transparent: !far, opacity: far ? 1 : .72 }), head: new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xeaf2ff, emissiveIntensity: night ? 9 : 5 }) };
  for (const [k, [c, r, m]] of Object.entries(FLAT)) M[k] = new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m });
  const by: Record<string, THREE.Object3D> = {}, meshes: [string, string, THREE.Mesh][] = [];
  s.updateMatrixWorld(true); s.traverse(o => { if ((o as THREE.Mesh).isMesh) { let n: THREE.Object3D | null = o; while (n && !/^(Body|Wheel\w+)_\w+$/.test(n.name)) n = n.parent; const [w, k] = n!.name.split('_'); meshes.push([w, k, o as THREE.Mesh]); } });
  const pos: Record<string, number[]> = { WheelFrontL: [.976, .384, 1.485], WheelFrontR: [-.976, .384, 1.485], WheelRearL: [.982, .384, -1.314], WheelRearR: [-.982, .384, -1.314] };
  for (const [w, k, o] of meshes) {
    const e = new THREE.Mesh(o.geometry, M[k] ?? M.dark); e.castShadow = k !== 'glass'; e.matrixAutoUpdate = false;
    if (w === 'Body') { e.matrix.copy(o.matrixWorld); body.add(e); }
    else { if (!by[w]) { const hub = new THREE.Group(), spin = new THREE.Group(); hub.position.fromArray(pos[w]); hub.add(spin); by[w] = spin; root.add(hub); wheels.push(hub); } e.matrix.makeTranslation(-pos[w][0], -pos[w][1], -pos[w][2]).multiply(o.matrixWorld); by[w].add(e); }
  }
  { const sh = new THREE.Mesh(new THREE.PlaneGeometry(3.1, 6).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0, alphaMap: radial(), transparent: true, opacity: .85, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -14, polygonOffsetUnits: -60 })); sh.position.y = .03; root.add(sh); }
  wheels.sort((a, b) => b.position.z - a.position.z); root.add(body); root.rotation.order = 'YXZ'; return { root, body, wheels, brake, paint };
}
