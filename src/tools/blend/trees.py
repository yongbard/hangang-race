# 나무와 산울타리를 정면에서 찍어 그림 판으로 만든다. 실행: blender -b {나무}.blend -P src/tools/blend/trees.py -- {pine|leaf|hedge}
# 결과: data/bake/tree_{번호}_{col,nor}.png (0~3 은 512x1024, 4~7 은 1024x1024, 배경 투명), hedge_{0,1}_{col,nor}.png (1024x256)
import bpy, sys, math, os, random
from mathutils import Vector
OUT = os.path.abspath('data/bake'); os.makedirs(OUT, exist_ok=True); kind = sys.argv[-1]; s = bpy.context.scene
s.render.engine = 'CYCLES'; pr = bpy.context.preferences.addons['cycles'].preferences; pr.compute_device_type = 'OPTIX'; pr.get_devices(); [setattr(d, 'use', d.type == 'OPTIX') for d in pr.devices]; s.cycles.device = 'GPU'; s.cycles.use_denoising = False; s.cycles.transparent_max_bounces = 32; s.cycles.max_bounces = 4
s.render.film_transparent = True; s.render.image_settings.file_format = 'PNG'; s.render.image_settings.color_mode = 'RGBA'; s.render.image_settings.color_depth = '8'
w = bpy.data.worlds.new('w'); s.world = w; w.use_nodes = True; bg = w.node_tree.nodes['Background']; bg.inputs[0].default_value = (1, 1, 1, 1)
for o in bpy.data.objects: o.hide_render = True
cam = bpy.data.objects.new('c', bpy.data.cameras.new('c')); cam.data.type = 'ORTHO'; cam.data.clip_end = 500; bpy.context.scene.collection.objects.link(cam); s.camera = cam; cam.rotation_euler = (math.pi / 2, 0, 0)
def image(nt, word): return next((n for n in nt.nodes if n.type == 'TEX_IMAGE' and n.image and word in n.image.name), None)
def tint(m, hue, sat, val):
    nt = m.node_tree; t = image(nt, 'diff'); h = nt.nodes.get('물들임')
    if not h:
        h = nt.nodes.new('ShaderNodeHueSaturation'); h.name = '물들임'; to = [l.to_socket for l in t.outputs['Color'].links]; nt.links.new(t.outputs['Color'], h.inputs['Color'])
        for q in to: nt.links.new(h.outputs[0], q)
    h.inputs['Hue'].default_value = hue; h.inputs['Saturation'].default_value = sat; h.inputs['Value'].default_value = val
def shoot(name, cx, h, rx, ry):
    cam.location = (cx, -200, h / 2); cam.data.ortho_scale = max(h, h * rx / ry); s.render.resolution_x = rx; s.render.resolution_y = ry; s.render.resolution_percentage = 100
    bg.inputs[1].default_value = 1; s.view_settings.view_transform = 'Standard'; s.cycles.samples = 128; s.render.filepath = f'{OUT}/{name}_col.png'; bpy.ops.render.render(write_still=True)
    # 법선: 재질을 잠시 빛나는 법선색으로 덮는다. 잎의 구멍(alpha)은 살린다
    s.view_settings.view_transform = 'Raw'; bg.inputs[1].default_value = 0; s.cycles.samples = 32; keep = []
    for m in bpy.data.materials:
        if not m.node_tree: continue
        nt = m.node_tree; out = next((n for n in nt.nodes if n.type == 'OUTPUT_MATERIAL' and n.is_active_output), None); al = image(nt, 'alpha')
        if not out or not out.inputs[0].links: continue
        old = out.inputs[0].links[0].from_socket; g = nt.nodes.new('ShaderNodeNewGeometry'); a = nt.nodes.new('ShaderNodeVectorMath'); a.operation = 'MULTIPLY_ADD'; a.inputs[1].default_value = (.5, -.5, .5); a.inputs[2].default_value = (.5, .5, .5); em = nt.nodes.new('ShaderNodeEmission'); tr = nt.nodes.new('ShaderNodeBsdfTransparent'); mx = nt.nodes.new('ShaderNodeMixShader')
        nt.links.new(g.outputs['Normal'], a.inputs[0]); nt.links.new(a.outputs[0], em.inputs[0])
        if al: nt.links.new(al.outputs['Color'], mx.inputs[0])
        else: mx.inputs[0].default_value = 1
        nt.links.new(tr.outputs[0], mx.inputs[1]); nt.links.new(em.outputs[0], mx.inputs[2]); nt.links.new(mx.outputs[0], out.inputs[0]); keep.append((nt, out, old, (g, a, em, tr, mx)))
    s.render.filepath = f'{OUT}/{name}_nor.png'; bpy.ops.render.render(write_still=True)
    for nt, out, old, ns in keep:
        nt.links.new(old, out.inputs[0])
        for n in ns: nt.nodes.remove(n)
    print('구움', name)
def tree(i, ob, yaw):
    ob.hide_render = False; ob.rotation_euler = (0, 0, yaw); ob.location = (0, 0, 0); bpy.context.view_layer.update(); me = ob.data; n = len(me.vertices); st = max(1, n // 20000); M = ob.matrix_world; P = [M @ me.vertices[k].co for k in range(0, n, st)]
    top = max(p.z for p in P); lo, hi = min(p.x for p in P), max(p.x for p in P); base = [p.x for p in P if p.z < top * .06]; cx = (sum(base) / len(base)) if base else (lo + hi) / 2; mid = (lo + hi) / 2; rx = 512 if i < 4 else 1024; h = max(top, (hi - lo) * 1024 / rx) * 1.02; shoot(f'tree_{i}', mid, h, rx, 1024); print('크기', i, '높이', round(h, 2), '줄기 자리', round((cx - mid) / (h * rx / 1024) + .5, 3)); ob.hide_render = True
D = bpy.data.objects
if kind == 'pine':
    n = [o for o in D if o.name.endswith('LOD0') and o.type == 'MESH' and 'pine_tree' in o.name]; print([o.name for o in n])
    for i, (k, y) in enumerate(((0, 0), (1, 1), (2, 2), (0, 2.2))): tree(i, n[min(k, len(n) - 1)], y)
elif kind == 'leaf':
    lf = D['tree_small_02_LOD0']; me = lf.data; tree(6, lf, .6) if False else None
    m = bpy.data.materials['tree_small_02_leaves']; tint(m, .37, 1.5, 1.7); tree(6, lf, .6); tint(m, .41, 1.3, 1.6); tree(7, lf, 3.4)
    import bmesh; bm = bmesh.new(); bm.from_mesh(me); k = [x.name for x in me.materials].index('tree_small_02_leaves'); bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.material_index == k], context='FACES'); bm.to_mesh(me); bm.free(); tree(4, lf, 0); tree(5, lf, 2.1)
else:
    R = random.Random(3); src = [D[f'shrub_04_{c}_LOD1'] for c in 'abcd']; m = bpy.data.materials['shrub_04']; W, H = 4., 1.
    for i in range(2600):
        o = src[i % 4].copy(); s.collection.objects.link(o); o.hide_render = False; x = R.uniform(0, W); z = R.uniform(-.05, .74); y = -.35 + .7 * R.random(); k = R.uniform(.8, 1.25); o.scale = (k, k, k); o.rotation_euler = (R.uniform(-.9, .5), R.uniform(-.5, .5), R.uniform(0, 6.28)); o.location = (x, y, z)
        for d in (-W, W):
            if (d > 0 and x < .5) or (d < 0 and x > W - .5): q = o.copy(); s.collection.objects.link(q); q.location.x = x + d
    tint(m, .5, .95, .85); shoot('hedge_0', W / 2, H, 1024, 256); tint(m, .40, 1.05, .95); shoot('hedge_1', W / 2, H, 1024, 256)
