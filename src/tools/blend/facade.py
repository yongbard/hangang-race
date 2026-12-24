# 건물 외벽을 모형으로 만들어 색·깊이·유리 자리를 굽는다.
# 실행: blender -b -P src/tools/blend/facade.py -- {이름|all}   결과: data/bake/{이름}_{col,mask}.png
import bpy, sys, random, math, os
from mathutils import Vector
OUT = os.path.abspath('data/bake'); os.makedirs(OUT, exist_ok=True)
RES = 1024
def hexc(h): h = h.lstrip('#'); return [((int(h[i:i+2], 16)/255 + .055)/1.055)**2.4 if int(h[i:i+2], 16) > 10 else int(h[i:i+2], 16)/255/12.92 for i in (0, 2, 4)]
MATS = {}
def mat(name, col, noise=.0, scale=4., glass=False, brick=None, streak=0.):
    if name in MATS: return MATS[name]
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree; b = nt.nodes['Principled BSDF']; c = hexc(col)
    b.inputs['Base Color'].default_value = (*c, 1); b.inputs['Roughness'].default_value = .8; b.inputs['Metallic'].default_value = 0
    geo = nt.nodes.new('ShaderNodeNewGeometry')
    if brick:
        t = nt.nodes.new('ShaderNodeTexBrick'); t.inputs['Color1'].default_value = (*c, 1); t.inputs['Color2'].default_value = (*hexc(brick), 1); t.inputs['Mortar'].default_value = (.33, .31, .28, 1); t.inputs['Scale'].default_value = 1; t.inputs['Mortar Size'].default_value = .012; t.inputs['Brick Width'].default_value = .22; t.inputs['Row Height'].default_value = .075
        sw = nt.nodes.new('ShaderNodeSeparateXYZ'); cb = nt.nodes.new('ShaderNodeCombineXYZ'); nt.links.new(geo.outputs['Position'], sw.inputs[0]); nt.links.new(sw.outputs[0], cb.inputs[0]); nt.links.new(sw.outputs[2], cb.inputs[1]); nt.links.new(cb.outputs[0], t.inputs['Vector']); nt.links.new(t.outputs['Color'], b.inputs['Base Color'])
    elif noise or streak:
        n = nt.nodes.new('ShaderNodeTexNoise'); n.inputs['Scale'].default_value = scale; n.inputs['Detail'].default_value = 8; mp = nt.nodes.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value = (2.2, 1, .16) if streak else (1, 1, 1); nt.links.new(geo.outputs['Position'], mp.inputs[0]); nt.links.new(mp.outputs[0], n.inputs['Vector'])
        mr = nt.nodes.new('ShaderNodeMapRange'); mr.inputs['From Min'].default_value = .3; mr.inputs['From Max'].default_value = .7; k = noise or streak; mr.inputs['To Min'].default_value = 1 - k; mr.inputs['To Max'].default_value = 1 + k * .4; nt.links.new(n.outputs[0], mr.inputs[0])
        mx = nt.nodes.new('ShaderNodeVectorMath'); mx.operation = 'SCALE'; mx.inputs[0].default_value = c; nt.links.new(mr.outputs[0], mx.inputs['Scale']); nt.links.new(mx.outputs[0], b.inputs['Base Color'])
    m['glass'] = 1. if glass else 0.; MATS[name] = m; return m
def box(x0, x1, z0, z1, y0, y1, m, bevel=0):
    # y 는 벽에서 튀어나온 정도(+ 가 바깥). 카메라는 -Y 쪽에서 본다
    me = bpy.data.meshes.new('b'); v = [(x, -y, z) for x in (x0, x1) for y in (y0, y1) for z in (z0, z1)]
    me.from_pydata(v, [], [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)]); me.materials.append(m); o = bpy.data.objects.new('b', me); bpy.context.collection.objects.link(o)
    if bevel: d = o.modifiers.new('v', 'BEVEL'); d.width = bevel; d.segments = 2
    return o
R = random.Random(7)
def window(x0, x1, z0, z1, depth=.18, frame='#e9e9e6', panes=2, transom=0, curtain=True, tint='#26323c'):
    f = mat('f' + frame, frame); w = .055
    box(x0, x1, z0, z1, -depth - .5, -depth - .45, mat('room', '#1c1e20'))
    if curtain:
        k = R.random()
        if k < .34: box(x0, x1, z1 - (z1 - z0) * R.uniform(.35, 1), z1, -depth - .2, -depth - .18, mat('bl%d' % (int(k * 60) % 4), ['#d9d5cb', '#c9c4b6', '#e4e4e0', '#b8b3a8'][int(k * 60) % 4]))
        elif k < .7:
            c = ['#cfc9bd', '#e0ddd5', '#a79f92', '#8c8a88'][int(k * 90) % 4]; s = R.uniform(.15, .48) * (x1 - x0)
            for a, e in ((x0, x0 + s), (x1 - s, x1)):
                n = max(3, int((e - a) / .09))
                for i in range(n): box(a + (e - a) * i / n, a + (e - a) * (i + .8) / n, z0, z1, -depth - .25, -depth - .16 - (i % 2) * .04, mat('cu' + c, c))
    g = mat('glass' + tint, tint, glass=True); g2 = box(x0, x1, z0, z1, -depth - .02, -depth, g); g2['g'] = 1
    for a, e, c, d in ((x0, x1, z0, z0 + w), (x0, x1, z1 - w, z1), (x0, x0 + w, z0, z1), (x1 - w, x1, z0, z1)): box(a, e, c, d, -depth, -depth + .06, f)
    for i in range(1, panes): x = x0 + (x1 - x0) * i / panes; box(x - .03, x + .03, z0, z1, -depth, -depth + .05, f)
    if transom: z = z0 + (z1 - z0) * transom; box(x0, x1, z - .03, z + .03, -depth, -depth + .05, f)
def wall_holes(W, H, holes, m, colm=None):
    # 구멍을 뺀 벽: 격자로 나눠 채운다
    xs = sorted({0, W, *[h[0] for h in holes], *[h[1] for h in holes]}); zs = sorted({0, H, *[h[2] for h in holes], *[h[3] for h in holes]})
    for i in range(len(xs) - 1):
        z = 0; run = None
        for j in range(len(zs) - 1):
            cx, cz = (xs[i] + xs[i+1]) / 2, (zs[j] + zs[j+1]) / 2; hole = any(h[0] < cx < h[1] and h[2] < cz < h[3] for h in holes)
            if not hole: box(xs[i], xs[i+1], zs[j], zs[j+1], -.7, 0, colm(cx, cz) if colm else m)
def rail(x0, x1, z, y=.0, h=.95, col='#d9dbda'):
    m = mat('rail' + col, col); box(x0, x1, z + h - .05, z + h, y - .04, y + .02, m); box(x0, x1, z + .04, z + .08, y - .03, y + .01, m); n = int((x1 - x0) / .13)
    for i in range(n + 1): x = x0 + (x1 - x0) * i / n; box(x - .011, x + .011, z + .05, z + h, y - .02, y, m)
def louver(x0, x1, z0, z1, col='#9b9ea0'):
    m = mat('lv' + col, col); box(x0, x1, z0, z1, -.4, -.35, mat('dk', '#17181a')); n = int((z1 - z0) / .09)
    for i in range(n): z = z0 + (z1 - z0) * i / n; box(x0, x1, z + .02, z + .065, -.14, -.05, m)
F = 2.9
def xi_front():
    W, H = 13.2, F * 4; lt = mat('xl', '#c9cac8', streak=.10); dk = mat('xd', '#54585d', streak=.12); wh = mat('xw', '#e2e2de', streak=.06); holes = []
    cols = [(.35, 3.95, 'b'), (4.65, 6.35, 's'), (7.05, 10.65, 'b'), (11.2, 12.75, 's')]
    for f in range(4):
        for a, e, k in cols: holes.append((a, e, f * F + (.32 if k == 'b' else .95), f * F + 2.55))
    wall_holes(W, H, holes, lt, lambda x, z: dk if (4.0 < x < 4.62 or 10.7 < x < 11.15) else (wh if x < 4 or 7 < x < 10.7 else lt))
    for f in range(4):
        z = f * F
        for a, e, k in cols:
            if k == 'b': window(a, e, z + .32, z + 2.55, .16, '#eceeed', 3, .30); rail(a, e, z + .3, -.02, .85); box(a - .06, e + .06, z + .12, z + .3, 0, .09, wh)
            else: window(a, e, z + .95, z + 2.55, .14, '#eceeed', 2)
        box(0, W, z - .012, z + .012, -.01, .003, mat('jt', '#8c8e8f'))
        louver(6.42, 6.98, z + 1.0, z + 2.5)
    for x in (4.31, 10.92): box(x - .31, x + .31, 0, H, 0, .10, dk)
    return W, H
def xi_side():
    W, H = 13.2, F * 4; lt = mat('xl', '#c9cac8', streak=.10); dk = mat('xd', '#54585d', streak=.12); holes = []; cols = [(.8, 2.4), (3.6, 4.6), (6.9, 8.5), (10.1, 11.1)]
    for f in range(4):
        for a, e in cols: holes.append((a, e, f * F + 1.15, f * F + 2.4))
    wall_holes(W, H, holes, lt, lambda x, z: dk if 3.1 < x < 5.2 or 9.5 < x < 11.6 else lt)
    for f in range(4):
        z = f * F
        for a, e in cols: window(a, e, z + 1.15, z + 2.4, .16, '#e4e6e6', 2); box(a - .05, e + .05, z + 1.08, z + 1.15, 0, .07, mat('sill', '#b5b7b6'))
        box(0, W, z - .012, z + .012, -.01, .003, mat('jt', '#8c8e8f'))
    for x in (5.6, 12.4): box(x - .05, x + .05, 0, H, 0, .1, mat('pipe', '#b8babb'), .02)
    return W, H
def apt():
    W, H = 13.2, F * 4; wh = mat('aw', '#dedad0', streak=.12); be = mat('ab', '#b9a98d', streak=.12); br = mat('abr', '#8a7763', streak=.1); holes = []; cols = [(.4, 3.9, 'b'), (4.7, 6.3, 's'), (7.0, 10.5, 'b'), (11.1, 12.7, 's')]
    for f in range(4):
        for a, e, k in cols: holes.append((a, e, f * F + (.95 if k == 'b' else 1.0), f * F + 2.5))
    wall_holes(W, H, holes, wh, lambda x, z: be if 4.1 < x < 6.8 else (br if 10.7 < x < 13 else wh))
    for f in range(4):
        z = f * F
        for a, e, k in cols: window(a, e, z + (.95 if k == 'b' else 1.), z + 2.5, .15, '#f0efeb', 4 if k == 'b' else 2, 0, True, '#2b3b3a')
        for a, e in ((.2, 4.05), (6.85, 10.65)): box(a, e, z, z + .16, 0, .2, wh); box(a, e, z + .16, z + .9, 0, .05, mat('sp', '#cfc8b8', streak=.12))
        if f % 2 == 0: box(4.9, 5.7, z + .3, z + .85, 0, .3, mat('ac', '#d8d8d4'), .02); [box(4.98 + i * .06, 5.0 + i * .06, z + .36, z + .8, .3, .31, mat('dk', '#17181a')) for i in range(9)]
        box(0, W, z - .012, z + .012, -.01, .003, mat('jt', '#8c8e8f'))
    return W, H
def blank():
    W, H = 11.6, F * 4; m = mat('pl', '#d2d2cf', streak=.13, noise=0); box(0, W, 0, H, -.5, 0, m)
    for f in range(4): box(0, W, f * F - .014, f * F + .014, -.01, .004, mat('jt2', '#77797a'))
    for i in range(4): box(i * 2.9 - .008, i * 2.9 + .008, 0, H, -.01, .002, mat('jt3', '#a5a6a6'))
    return W, H
def shop():
    W, H = 13.2, 7.6; p = mat('sp1', '#b4b2ad', streak=.12); d = mat('sp2', '#4a4d50', streak=.1); holes = [(a, a + 2.9, f * 3.8 + 1.0, f * 3.8 + 3.1) for f in (0, 1) for a in (.2, 3.5, 6.8, 10.1)]
    wall_holes(W, H, holes, p, lambda x, z: d if z % 3.8 > 3.35 else p)
    for a, e, z0, z1 in holes: window(a, e, z0, z1, .2, '#5b6064', 3, .72, R.random() < .7, '#20303a')
    for i in range(5): box(i * 3.3 - .1, i * 3.3 + .1, 0, H, 0, .14, d)
    for f in (0, 1):
        for i in range(12): box(i * 1.1 - .006, i * 1.1 + .006, f * 3.8, f * 3.8 + 1.0, -.01, .003, mat('jt', '#8c8e8f'))
    return W, H
def store():
    W, H = 13.2, 4.; p = mat('st1', '#8f8b84', streak=.14); d = mat('st2', '#33363a'); cols = [(.25, 3.05), (3.55, 6.35), (6.85, 9.65), (10.15, 12.95)]; wall_holes(W, H, [(a, e, .12, 2.75) for a, e in cols], p, lambda x, z: d if z > 2.75 else p)
    pal = ['#c9702f', '#d8d2c2', '#4c7a56', '#b03a30', '#3a5f9a', '#e3c04a']
    for i, (a, e) in enumerate(cols):
        window(a, e, .12, 2.75, .25, '#3c4044', 3, .82, False, '#27323a')
        for s in range(4):
            box(a + .1, e - .1, .5 + s * .5, .54 + s * .5, -1.0, -.6, mat('shelf', '#b9b5aa'))
            x = a + .15
            while x < e - .3: w = R.uniform(.08, .24); h = R.uniform(.15, .38); c = R.choice(pal); box(x, x + w, .54 + s * .5, .54 + s * .5 + h, -.75, -.62, mat('it' + c, c)); x += w + .03
        if i in (1, 3): box((a + e) / 2 - .5, (a + e) / 2 + .5, .12, 2.3, -.2, -.14, mat('door' + str(i), '#a9b1b5')); 
        aw = mat('aw' + str(i), ['#4d6b8a', '#b04a3a', '#3f6b4c', '#7c6a4e'][i]); box(a - .1, e + .1, 2.72, 2.9, 0, .55, aw)
    for i in range(14): box(i - .006, i + .006, 2.95, 4, -.01, .004, mat('jt', '#8c8e8f'))
    return W, H
def office():
    W, H = 12., 16.; sp = mat('of1', '#4c5a66'); al = mat('of2', '#aab2b8')
    for f in range(4):
        z = f * 4
        for i in range(8):
            a, e = i * 1.5, i * 1.5 + 1.5; box(a, e, z, z + 4, -1.5, -1.4, mat('room2', '#22272c')); box(a, e, z + 3.0, z + 3.1, -1.4, -.2, mat('ceil', '#c9ccca'))
            if R.random() < .4: box(a, e, z + 3 - R.uniform(.4, 2), z + 3, -.3, -.28, mat('ob%d' % (i % 3), ['#c6cbcc', '#a9b0b3', '#d5d6d2'][i % 3]))
            g = box(a, e, z + 1.0, z + 4, -.08, -.06, mat('og%d' % (i % 3), ['#2a3b48', '#30424f', '#263743'][i % 3], glass=True)); s = box(a, e, z, z + 1.0, -.08, -.06, mat('osp', '#3d4a55', glass=True))
        box(0, W, z - .05, z + .05, -.05, .04, al); box(0, W, z + .97, z + 1.03, -.05, .02, al)
    for i in range(9): box(i * 1.5 - .035, i * 1.5 + .035, 0, H, -.05, .12, al)
    return W, H
def villa():
    W, H = 13.2, 12.; b = mat('br', '#8e4f38', brick='#a9654a'); st = mat('vst', '#cfc9bd', streak=.1); holes = [(a, e, f * 3 + 1.0, f * 3 + 2.4) for f in range(4) for a, e in ((.9, 3.1), (4.6, 5.8), (7.5, 9.7), (11.2, 12.4))]; wall_holes(W, H, holes, b)
    for a, e, z0, z1 in holes: window(a, e, z0, z1, .15, '#dedcd6', 2, 0, True, '#28332f'); box(a - .1, e + .1, z0 - .1, z0, 0, .09, st)
    for f in range(4): box(0, W, f * 3 - .12, f * 3 + .12, 0, .05, st)
    return W, H
ALL = dict(xi_front=xi_front, xi_side=xi_side, apt=apt, blank=blank, shop=shop, store=store, office=office, villa=villa)
def render(name):
    global R; R = random.Random(hash(name) % 1 + 11); bpy.ops.wm.read_factory_settings(use_empty=True); MATS.clear(); W, H = ALL[name]()
    # 이음새가 없게 양옆·위아래에 같은 것을 붙인다
    src = [o for o in bpy.context.collection.objects]
    col = bpy.data.collections.new('tile')
    for o in src: bpy.context.collection.objects.unlink(o); col.objects.link(o)
    for dx in (-1, 0, 1):
        for dz in (-1, 0, 1): e = bpy.data.objects.new('i', None); e.instance_type = 'COLLECTION'; e.instance_collection = col; e.location = (dx * W, 0, dz * H); bpy.context.collection.objects.link(e)
    s = bpy.context.scene; s.render.engine = 'CYCLES'; pr = bpy.context.preferences.addons['cycles'].preferences; pr.compute_device_type = 'OPTIX'; pr.get_devices(); [setattr(d, 'use', d.type == 'OPTIX') for d in pr.devices]; s.cycles.device = 'GPU'; s.cycles.samples = 96; s.cycles.use_denoising = True
    cam = bpy.data.objects.new('c', bpy.data.cameras.new('c')); cam.data.type = 'ORTHO'; bpy.context.collection.objects.link(cam); s.camera = cam; cam.location = (W / 2, -30, H / 2); cam.rotation_euler = (math.pi / 2, 0, 0); cam.data.ortho_scale = max(W, H)
    s.render.resolution_x = RES; s.render.resolution_y = RES; s.render.pixel_aspect_x = 1; s.render.pixel_aspect_y = 1
    if W >= H: s.render.pixel_aspect_y = W / H; s.render.pixel_aspect_x = 1
    else: s.render.pixel_aspect_x = 1; s.render.pixel_aspect_y = 1; cam.data.ortho_scale = H; s.render.pixel_aspect_x = W / H if W / H >= 1 else 1; s.render.resolution_x = round(RES * W / H)
    if W >= H: s.render.pixel_aspect_y = 1; s.render.resolution_y = round(RES * H / W)
    s.view_settings.view_transform = 'Raw'; s.render.image_settings.file_format = 'PNG'; s.render.image_settings.color_depth = '8'
    w = bpy.data.worlds.new('w'); s.world = w; w.use_nodes = True; bg = w.node_tree.nodes['Background']; bg.inputs[0].default_value = (1, 1, 1, 1); bg.inputs[1].default_value = 1
    glass = {m.name: m.get('glass', 0) for m in bpy.data.materials}
    # 1) 색: 고른 하늘빛만 받은 모습 = 색 x 틈새 그늘. 유리는 거의 투명한 어두운 막으로
    for m in bpy.data.materials:
        if glass[m.name]:
            nt = m.node_tree; out = nt.nodes['Material Output']; tr = nt.nodes.new('ShaderNodeBsdfTransparent'); mx = nt.nodes.new('ShaderNodeMixShader'); mx.inputs[0].default_value = .25; tr.inputs[0].default_value = (.72, .78, .8, 1); b = nt.nodes['Principled BSDF']; b.inputs['Specular IOR Level'].default_value = 0; nt.links.new(tr.outputs[0], mx.inputs[1]); nt.links.new(b.outputs[0], mx.inputs[2]); nt.links.new(mx.outputs[0], out.inputs[0])
        else: m.node_tree.nodes['Principled BSDF'].inputs['Specular IOR Level'].default_value = 0
    s.view_settings.view_transform = 'Standard'; s.render.filepath = f'{OUT}/{name}_col.png'; bpy.ops.render.render(write_still=True)
    # 2) R 유리 자리, G 튀어나온 정도(-0.6m ~ +0.6m): 빛을 내는 재질로 바꿔 찍는다
    s.view_settings.view_transform = 'Raw'; s.cycles.samples = 24; s.cycles.use_denoising = False; bg.inputs[1].default_value = 0
    for m in bpy.data.materials:
        nt = m.node_tree; out = nt.nodes['Material Output']; em = nt.nodes.new('ShaderNodeEmission'); g = nt.nodes.new('ShaderNodeNewGeometry'); sp = nt.nodes.new('ShaderNodeSeparateXYZ'); mr = nt.nodes.new('ShaderNodeMapRange'); mr.inputs['From Min'].default_value = .6; mr.inputs['From Max'].default_value = -.6; cb = nt.nodes.new('ShaderNodeCombineXYZ'); cb.inputs[0].default_value = glass[m.name]
        nt.links.new(g.outputs['Position'], sp.inputs[0]); nt.links.new(sp.outputs[1], mr.inputs[0]); nt.links.new(mr.outputs[0], cb.inputs[1]); nt.links.new(cb.outputs[0], em.inputs[0]); nt.links.new(em.outputs[0], out.inputs[0])
    s.render.filepath = f'{OUT}/{name}_mask.png'; bpy.ops.render.render(write_still=True)
    print('구움', name, W, H)
a = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else ['all']
for n in (ALL if a[0] == 'all' else a): render(n)
