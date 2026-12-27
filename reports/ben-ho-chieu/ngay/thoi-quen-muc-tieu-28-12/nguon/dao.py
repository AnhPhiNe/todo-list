"""Cành đào 12 tuần: blender -b -P dao.py -- <ra> <px/đơn vị> <mẫu> <canh,hoa,nu>
Mỗi tuần một nhánh, bảy chỗ hoa; toạ độ từng chỗ ghi ra dao.json (0..1 theo khung cành)."""
import bpy, sys, os, math, random, json
from mathutils import Vector, Matrix, noise
RA, PX, MAU, LAM = sys.argv[sys.argv.index('--') + 1:]; PX, MAU = int(PX), int(MAU); LAM = LAM.split(','); random.seed(11)
RONG, CAO = 12.6, 4.6
def moi():
    bpy.ops.wm.read_factory_settings(use_empty=True); s = bpy.context.scene; s.render.engine = 'CYCLES'; s.cycles.samples = MAU; s.cycles.use_denoising = True
    try:
        q = bpy.context.preferences.addons['cycles'].preferences; q.compute_device_type = 'OPTIX'; q.get_devices(); [setattr(d, 'use', True) for d in q.devices]; s.cycles.device = 'GPU'
    except Exception as e: print(e)
    s.render.film_transparent = True; s.view_settings.view_transform = 'Standard'; s.render.image_settings.color_mode = 'RGBA'
    w = bpy.data.worlds.new('w'); s.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (.62, .68, 1, 1); w.node_tree.nodes['Background'].inputs[1].default_value = .5
    for loc, e, c, sz in (((-4, -7, 7), 1100, (1, .90, .78), 5), ((7, -3, 5), 380, (1, .72, .66), 4), ((0, 5, 5), 700, (.72, .80, 1), 6)):
        l = bpy.data.lights.new('l', 'AREA'); l.energy = e; l.color = c; l.size = sz; o = bpy.data.objects.new('l', l); o.location = loc; o.rotation_euler = (-Vector(loc)).to_track_quat('-Z', 'Y').to_euler(); s.collection.objects.link(o)
    return s
def may(s, w, h, cx=0, cz=0):
    c = bpy.data.cameras.new('c'); c.type = 'ORTHO'; c.ortho_scale = max(w, h); o = bpy.data.objects.new('c', c); o.location = (cx, -20, cz); o.rotation_euler = (math.pi / 2, 0, 0); s.collection.objects.link(o); s.camera = o
    s.render.resolution_x = round(w * PX); s.render.resolution_y = round(h * PX)
def ve(s, ten): s.render.filepath = os.path.join(RA, ten + '.png'); bpy.ops.render.render(write_still=True); print('XONG', ten)
def vatlieu(ten, f):
    m = bpy.data.materials.new(ten); m.use_nodes = True; nt = m.node_tree; f(nt, nt.nodes['Principled BSDF']); return m
def vo(nt, b):
    t = nt.nodes.new('ShaderNodeTexCoord'); mp = nt.nodes.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value = (.55, 1.6, 1.6); n = nt.nodes.new('ShaderNodeTexNoise'); n.inputs['Scale'].default_value = 9; n.inputs['Detail'].default_value = 9; n.inputs['Distortion'].default_value = .8
    r = nt.nodes.new('ShaderNodeValToRGB'); e = r.color_ramp.elements; e[0].position = .34; e[0].color = (.012, .006, .010, 1); e[1].position = .68; e[1].color = (.115, .052, .044, 1)
    bp = nt.nodes.new('ShaderNodeBump'); bp.inputs['Strength'].default_value = .75; bp.inputs['Distance'].default_value = .05
    L = nt.links.new; L(t.outputs['Object'], mp.inputs[0]); L(mp.outputs[0], n.inputs['Vector']); L(n.outputs[0], r.inputs[0]); L(r.outputs[0], b.inputs['Base Color']); L(n.outputs[0], bp.inputs['Height']); L(bp.outputs[0], b.inputs['Normal']); b.inputs['Roughness'].default_value = .74
def ong(s, pts, rs, m):
    c = bpy.data.curves.new('n', 'CURVE'); c.dimensions = '3D'; c.bevel_depth = 1; c.bevel_resolution = 6; c.use_fill_caps = True; sp = c.splines.new('POLY'); sp.points.add(len(pts) - 1)
    for p, q, r in zip(sp.points, pts, rs): p.co = (*q, 1); p.radius = r * (1 + .16 * noise.noise(Vector(q) * 5))
    sp.use_smooth = True; o = bpy.data.objects.new('n', c); s.collection.objects.link(o); c.materials.append(m)
def than(x):  # trục cành lớn
    t = (x + 6.3) / 12.6; return Vector((x, .1 * math.sin(x * 1.7), -.62 + .95 * t + .24 * math.sin(x * .85 + .6) + .06 * math.sin(x * 3.1)))
def nhanh(k):  # nhánh tuần k: tám điểm nối từ thân ra ngọn, bảy chỗ hoa
    len_ = 1 if k % 2 == 0 else -1; x0 = -5.55 + k * .985; g = than(x0); d = 1.62 + .16 * math.sin(k * 2.3); ng = .42 + .16 * math.sin(k * 1.9); P = []
    for i in range(41):
        t = i / 40; P.append(g + Vector((ng * t + .20 * math.sin(t * 5.2 + k) * t + .24 * t * t, -.12 * t, len_ * d * (t ** .92) * (.95 if len_ > 0 else .90) + .05 * math.sin(t * 8 + k * 2))))
    return P, len_
HOA = []
if 'canh' in LAM:
    s = moi(); m = vatlieu('vo', vo)
    pts = [than(-6.75 + i * 12.75 / 220) for i in range(221)]; ong(s, pts, [.165 * (1 - i / 220) ** .8 + .034 for i in range(221)], m)
    for k in range(12):
        P, L = nhanh(k); r0 = .056 - .0018 * k; ong(s, P, [r0 * (1 - .72 * i / 40) for i in range(41)], m); W = []
        for d in range(7):
            i = round(6 + d * 34 / 6); q = P[i]; ben = 1 if d % 2 else -1; e = q + Vector((ben * (.185 + .03 * math.sin(d * 3 + k)), -.12, .09 * L + .02 * math.cos(d * 5 + k)))
            if d == 6: e = q + Vector((.03, -.10, .10 * L))
            g = [q.lerp(e, j / 8) + Vector((0, 0, .025 * math.sin(j / 8 * math.pi))) for j in range(9)]; ong(s, g, [.017 * (1 - .35 * j / 8) for j in range(9)], m); W.append([round((e.x + RONG / 2) / RONG, 5), round((CAO / 2 - e.z) / CAO, 5)])
        HOA.append(dict(len=L > 0, hoa=W, goc=[round((P[0].x + RONG / 2) / RONG, 5), round((CAO / 2 - P[0].z) / CAO, 5)], ngon=[round((P[-1].x + RONG / 2) / RONG, 5), round((CAO / 2 - P[-1].z) / CAO, 5)]))
    json.dump(dict(tl=RONG / CAO, nhanh=HOA), open(os.path.join(RA, 'dao.json'), 'w')); may(s, RONG, CAO); ve(s, 'canh')
def canhhoa(s, M, m, L, W, cong, hep=0):
    nu, nv = 21, 26; V, F = [], []
    for j in range(nv + 1):
        t = j / nv; w = W * math.sin(math.pi * min(1, t * .93 + .035)) ** .62 * (.55 + .45 * min(1, t * 2.2)); 
        for i in range(nu):
            u = i / (nu - 1) * 2 - 1; kh = .10 * L * math.exp(-(u / .17) ** 2) * max(0, (t - .8) / .2); y = L * t - kh; z = cong * (t ** 1.6) * L + .13 * W * u * u - .03 * L * math.sin(t * 9 + u * 3) * .35 * t
            V.append(M @ Vector((u * w * (1 - hep), y, z)))
    for j in range(nv):
        for i in range(nu - 1): a = j * nu + i; F.append((a, a + 1, a + nu + 1, a + nu))
    me = bpy.data.meshes.new('c'); me.from_pydata([tuple(v) for v in V], [], F); uv = me.uv_layers.new(name='u')
    for l in me.loops: j, i = divmod(l.vertex_index, nu); uv.data[l.index].uv = (i / (nu - 1), j / nv)
    for q in me.polygons: q.use_smooth = True
    me.materials.append(m); o = bpy.data.objects.new('c', me); s.collection.objects.link(o)
def giay(trong, ngoai):
    def f(nt, b):
        t = nt.nodes.new('ShaderNodeUVMap'); x = nt.nodes.new('ShaderNodeSeparateXYZ'); r = nt.nodes.new('ShaderNodeValToRGB'); L = nt.links.new; L(t.outputs[0], x.inputs[0]); L(x.outputs[1], r.inputs[0]); e = r.color_ramp.elements
        e[0].position = .05; e[0].color = (*trong, 1); e[1].position = .62; e[1].color = (*ngoai, 1); L(r.outputs[0], b.inputs['Base Color']); b.inputs['Roughness'].default_value = .55; b.inputs['Subsurface Weight'].default_value = .0
        tr = nt.nodes.new('ShaderNodeBsdfTranslucent'); L(r.outputs[0], tr.inputs[0]); mx = nt.nodes.new('ShaderNodeMixShader'); mx.inputs[0].default_value = .42; L(b.outputs[0], mx.inputs[1]); L(tr.outputs[0], mx.inputs[2]); L(mx.outputs[0], nt.nodes['Material Output'].inputs[0])
    return f
def mau(c, r=.5): return lambda nt, b: (setattr(b.inputs['Base Color'], 'default_value', (*c, 1)), setattr(b.inputs['Roughness'], 'default_value', r))
if 'hoa' in LAM:
    for n, (nx, nz, xoay, cg) in enumerate(((-14, 8, 0, .30), (20, -16, 34, .36), (-24, -20, 15, .28), (8, 26, 52, .42))):
        s = moi(); m = vatlieu('g', giay((.80, .07, .22), (1., .56, .68))); G = Matrix.Rotation(math.radians(90 + nx), 4, 'X') @ Matrix.Rotation(math.radians(nz), 4, 'Y') @ Matrix.Rotation(math.radians(xoay), 4, 'Z')
        for i in range(5): canhhoa(s, G @ Matrix.Rotation(i * 2 * math.pi / 5 + random.uniform(-.06, .06), 4, 'Z') @ Matrix.Translation((0, .035, .012 * (i % 2))), m, .92 * random.uniform(.95, 1.04), .47, cg)
        v = vatlieu('v', mau((1, .72, .20))); h = vatlieu('h', mau((1, .86, .80))); d = vatlieu('d', mau((.55, .02, .10)))
        bpy.ops.mesh.primitive_uv_sphere_add(radius=.085, location=G @ Vector((0, 0, .05))); bpy.context.object.data.materials.append(d)
        for i in range(17):
            a = i * 2.399; r = .16 + .20 * ((i % 3) / 2); p = [G @ Vector((math.cos(a) * r * t, math.sin(a) * r * t, .05 + .27 * math.sin(t * 1.4))) for t in (0, .3, .6, .85, 1)]; ong(s, p, [.009] * 5, h)
            bpy.ops.mesh.primitive_uv_sphere_add(radius=.030, location=p[-1], segments=12, ring_count=8); bpy.context.object.data.materials.append(v)
        PX_ = PX; globals()['PX'] = 120; may(s, 2.15, 2.15); ve(s, f'hoa{n}'); globals()['PX'] = PX_
if 'nu' in LAM:
    s = moi(); m = vatlieu('g', giay((.42, .05, .13), (.86, .32, .45))); x = vatlieu('x', mau((.16, .20, .08)))
    for i in range(5): canhhoa(s, Matrix.Rotation(i * 2 * math.pi / 5, 4, 'Z') @ Matrix.Translation((0, .10, 0)) @ Matrix.Rotation(math.radians(80), 4, 'X') @ Matrix.Rotation(math.radians(0), 4, 'Y'), m, .74, .30, .22)
    bpy.ops.mesh.primitive_uv_sphere_add(radius=.17, location=(0, 0, 0)); o = bpy.context.object; o.scale = (1, 1, .8); o.data.materials.append(x)
    PX_ = PX; globals()['PX'] = 100; may(s, 1.3, 1.3, 0, .34); ve(s, 'nu')
