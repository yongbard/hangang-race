// 화면 효과: 젖은 길 반사, 햇살·속도감·색 보정, 부스터 불꽃, 날리는 잎
import * as THREE from 'three';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
/** 젖은 길에 비치는 모습. 길 셰이더들이 같이 쓴다 */
export const mirror = { uRef: { value: null as THREE.Texture | null }, uRefM: { value: new THREE.Matrix4() }, uRefOn: { value: 0 } };
const rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }), cam = new THREE.PerspectiveCamera(); mirror.uRef.value = rt.texture;
const v = new THREE.Vector3(), t = new THREE.Vector3(), plane = new THREE.Plane(), clip = new THREE.Vector4(), q = new THREE.Vector4(), UP = new THREE.Vector3(0, 1, 0);
/** 높이 y 의 물거울에 비친 장면을 작은 그림에 그린다. hide 는 바닥처럼 비칠 필요가 없는 것 */
export function drawMirror(r: THREE.WebGLRenderer, scene: THREE.Scene, c: THREE.PerspectiveCamera, y: number, hide: THREE.Object3D[], w: number, h: number) {
  if (rt.width !== w || rt.height !== h) rt.setSize(w, h); c.updateMatrixWorld();
  cam.position.set(c.position.x, 2 * y - c.position.y, c.position.z); c.getWorldDirection(v); t.copy(c.position).add(v); t.y = 2 * y - t.y; cam.up.set(0, 1, 0).applyQuaternion(c.quaternion); cam.up.y *= -1; cam.lookAt(t); cam.near = c.near; cam.far = c.far; cam.updateMatrixWorld(); cam.projectionMatrix.copy(c.projectionMatrix);
  mirror.uRefM.value.set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1).multiply(cam.projectionMatrix).multiply(cam.matrixWorldInverse);
  // 거울 아래쪽은 잘라 낸다 (three.js Reflector 와 같은 방법)
  plane.setFromNormalAndCoplanarPoint(UP, t.set(0, y - .05, 0)).applyMatrix4(cam.matrixWorldInverse); clip.set(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant); const p = cam.projectionMatrix.elements; q.set((Math.sign(clip.x) + p[8]) / p[0], (Math.sign(clip.y) + p[9]) / p[5], -1, (1 + p[10]) / p[14]); clip.multiplyScalar(2 / clip.dot(q)); p[2] = clip.x; p[6] = clip.y; p[10] = clip.z + 1; p[14] = clip.w; cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
  const was = hide.map(o => o.visible), old = r.getRenderTarget(), sh = r.shadowMap.autoUpdate; for (const o of hide) o.visible = false; r.shadowMap.autoUpdate = false; r.setRenderTarget(rt); r.clear(); r.render(scene, cam); r.setRenderTarget(old); r.shadowMap.autoUpdate = sh; hide.forEach((o, i) => { o.visible = was[i]; });
}
/** 마지막 한 장: 해에서 뻗는 햇살, 빠를 때 가장자리 흐림, 색 보정, 가장자리 어둡게, 톤 매핑 */
export const finish = () => new ShaderPass(new THREE.ShaderMaterial({
  uniforms: { tDiffuse: { value: null }, uSun: { value: new THREE.Vector3() }, uRay: { value: 0 }, uBlur: { value: 0 }, uNight: { value: 0 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
  fragmentShader: `varying vec2 vUv; uniform sampler2D tDiffuse; uniform vec3 uSun; uniform float uRay, uBlur, uNight;
void main(){ float j = fract(52.98 * fract(dot(gl_FragCoord.xy, vec2(.0671, .00584)))); vec2 c = vUv - vec2(.5, .46); float r = length(c); vec3 col = texture2D(tDiffuse, vUv).rgb;
 float b = uBlur * smoothstep(.2, .75, r); if (b > .002) { vec3 s = col; for (int i = 1; i < 7; i++) s += texture2D(tDiffuse, vUv - c * b * (float(i) + j - .5) / 6.).rgb; col = s / 7.; }
 if (uRay > .01) { vec2 d = (uSun.xy - vUv) * .9; vec3 g = vec3(0.); float w = 1.; for (int i = 0; i < 12; i++) { vec2 p = vUv + d * (float(i) + j) / 12.; vec2 e = step(vec2(0.), p) * step(p, vec2(1.)); g += min(max(texture2D(tDiffuse, p).rgb - 1.5, 0.), vec3(1.6)) * w * e.x * e.y; w *= .93; } col += g * uRay * vec3(1., .72, .42) / 12.; }
 float l = dot(col, vec3(.2126, .7152, .0722)); col = mix(vec3(l), col, 1.14); col *= mix(mix(vec3(.98, .95, 1.04), vec3(.86, .93, 1.14), uNight), mix(vec3(1.08, .99, .88), vec3(1.05, 1., .94), uNight), smoothstep(.02, .6, l)); col *= 1. - .42 * smoothstep(.35, .95, r);
 gl_FragColor = vec4(max(col, 0.), 1.);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
}` }));
/** 부스터 불꽃: 배기구 두 곳. power 0 ~ 1 */
export function flame() {
  const u = { uT: { value: 0 }, uP: { value: 0 } }, g = new THREE.Group(), m = new THREE.ShaderMaterial({ uniforms: u, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    vertexShader: 'varying vec2 vUv; uniform float uP; void main(){ vUv = uv; vec3 p = position; p.z *= .3 + uP; gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.); }',
    fragmentShader: 'varying vec2 vUv; uniform float uT, uP; void main(){ float x = abs(vUv.x - .5) * 2., y = vUv.y, n = .5 + .5 * sin(y * 26. - uT * 70. + sin(uT * 31.) * 2.); float a = smoothstep(1., 0., x / max(.08, (1. - y) * (.75 + .25 * n))) * (1. - y) * uP; vec3 c = mix(vec3(.25, .5, 3.2), vec3(4., 2.2, .8), smoothstep(.0, .55, y) * (1. - .4 * n)) + vec3(3.) * smoothstep(.4, 0., x + y * 1.4); gl_FragColor = vec4(c * a * 1.3, a); }' });
  const p = new THREE.PlaneGeometry(.34, 2.1).translate(0, -1.05, 0); p.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 1, 1], 2)); p.rotateX(Math.PI / 2);
  for (const x of [-.52, .52]) for (const a of [0, Math.PI / 2]) { const e = new THREE.Mesh(p, m); e.position.set(x, .4, -1.98); e.rotation.z = a; g.add(e); }
  // 뒤에서 보면 면이 얇아 보이므로 둥근 빛을 겹친다
  const hot = new THREE.ShaderMaterial({ uniforms: u, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: 'varying vec2 vUv; uniform float uT, uP; void main(){ float d = length(vUv - .5) * 2.; float f = uP * (.85 + .15 * sin(uT * 90.)); vec3 c = vec3(6., 5., 4.) * smoothstep(.28, .05, d) + vec3(.5, .9, 4.) * smoothstep(.55, .15, d) * .7 + vec3(3., 1.1, .25) * pow(max(0., 1. - d), 2.) * .8; gl_FragColor = vec4(c * f * .42, f); }' }), disc = new THREE.PlaneGeometry(.95, .95);
  for (const x of [-.52, .52]) for (const [z, k] of [[-2.02, 1], [-2.45, .7], [-2.9, .42]]) { const e = new THREE.Mesh(disc, hot); e.position.set(x, .4, z); e.scale.setScalar(k); g.add(e); }
  return { g, tick(t: number, power: number) { u.uT.value = t % 100; u.uP.value += (power - u.uP.value) * .25; g.visible = u.uP.value > .02; } };
}
/** 카메라 둘레에 떠다니는 것: 낮에는 햇빛 받은 잎과 먼지, 밤에는 옅은 물방울 */
export function drift(night: number, n: number) {
  const g = new THREE.BufferGeometry(), a = new Float32Array(n * 3); for (let i = 0; i < a.length; i++) a[i] = Math.random(); g.setAttribute('position', new THREE.BufferAttribute(a, 3)); const u = { uT: { value: 0 }, uC: { value: new THREE.Vector3() }, uH: { value: 800 } };
  const m = new THREE.ShaderMaterial({ uniforms: u, transparent: true, depthWrite: false, blending: night ? THREE.AdditiveBlending : THREE.NormalBlending,
    vertexShader: `uniform float uT, uH; uniform vec3 uC; varying float vK; varying float vA; void main(){ vec3 B = vec3(44., 13., 44.), s = position; vK = fract(s.x * 91.7 + s.z * 37.); vec3 w = s * B + vec3(sin(uT * .7 + s.y * 40.) * .8 + uT * .9, ${night ? '-uT * 9.' : '-uT * (.5 + vK)'}, cos(uT * .6 + s.x * 50.) * .8); w = mod(w - uC + B * .5, B) - B * .5 + uC + vec3(0., 3., 0.); vec4 q = viewMatrix * vec4(w, 1.); gl_Position = projectionMatrix * q; float d = -q.z; vA = smoothstep(1.5, 5., d) * smoothstep(22., 14., d); gl_PointSize = uH * ${night ? '.03' : '(vK > .7 ? .085 : .022)'} / max(d, .5); }`,
    fragmentShader: `varying float vK; varying float vA; uniform float uT; void main(){ vec2 p = gl_PointCoord - .5; ${night ? 'float a = smoothstep(.12, 0., abs(p.x)) * smoothstep(.5, .1, abs(p.y)) * .22; vec3 c = vec3(.6, .7, 1.);' : 'float t = uT * (2. + vK * 3.) + vK * 60.; p = mat2(cos(t), -sin(t), sin(t), cos(t)) * p; p.y *= 1.6 + 1.4 * abs(sin(t * .7)); float a = vK > .7 ? step(length(p), .42) : smoothstep(.5, 0., length(p)) * .5; vec3 c = vK > .7 ? mix(vec3(.85, .34, .05), vec3(1.25, .8, .15), fract(vK * 17.)) : vec3(2.2, 1.5, .8);'} if (a * vA < .01) discard; gl_FragColor = vec4(c, a * vA); }` });
  const e = new THREE.Points(g, m); e.frustumCulled = false; return { e, tick(t: number, c: THREE.Vector3, h: number) { u.uT.value = t; u.uC.value.copy(c); u.uH.value = h; } };
}
