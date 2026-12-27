"""Nhà thủy tạ lục giác hai tầng mái cong. blender -b -P thuy_ta.py -- <thư mục ra> [cỡ ảnh]
Mỗi lớp sáng một ảnh trong suốt: a ánh trời, r nắng xiên, c1 đèn góc bên trái, c2 đèn góc bên phải, c3 đèn trong nhà."""
import bpy, sys, os, math
OUT, *q = sys.argv[sys.argv.index('--') + 1:]; CO = int(q[0]) if q else 700
bpy.ops.wm.read_factory_settings(use_empty=True); s = bpy.context.scene; pi = math.pi; N = 6; PHA = math.radians(-90 + 30 + 9)
def lin(c): return tuple((x / 12.92 if x <= .04045 else ((x + .055) / 1.055) ** 2.4) for x in c) + (1,)
def mat(t, c, rough=.7, em=0):
    m = bpy.data.materials.new(t); m.use_nodes = True; b = m.node_tree.nodes['Principled BSDF']; b.inputs['Base Color'].default_value = lin(c); b.inputs['Roughness'].default_value = rough
    if em: b.inputs['Emission Color'].default_value = lin(c); b.inputs['Emission Strength'].default_value = em
    return m
def mvc(t):
    m = mat(t, (1, 1, 1), .62); n = m.node_tree.nodes.new('ShaderNodeVertexColor'); n.layer_name = 'C'; m.node_tree.links.new(n.outputs[0], m.node_tree.nodes['Principled BSDF'].inputs['Base Color']); return m
NGOI, GO, GOS, SAN, GIAY = mvc('ngoi'), mat('go', (.50, .22, .13)), mat('gosang', (.66, .36, .20)), mat('san', (.56, .38, .25)), None
def mesh(t, vs, fs, m, cs=None, muot=True):
    d = bpy.data.meshes.new(t); d.from_pydata(vs, [], fs); d.materials.append(m)
    if cs:
        l = d.color_attributes.new('C', 'FLOAT_COLOR', 'POINT')
        for i, c in enumerate(cs): l.data[i].color = lin(c)
    for p in d.polygons: p.use_smooth = muot
    o = bpy.data.objects.new(t, d); s.collection.objects.link(o); return o
def goc(i, r, z=0): a = PHA + i * 2 * pi / N; return (r * math.cos(a), r * math.sin(a), z)
def thanh(a, b, r, m, n=10):
    d = [b[k] - a[k] for k in range(3)]; L = math.sqrt(sum(x * x for x in d)); bpy.ops.mesh.primitive_cylinder_add(radius=r, depth=L, vertices=n, location=[(a[k] + b[k]) / 2 for k in range(3)])
    o = bpy.context.object; o.rotation_euler = (0, math.acos(d[2] / L), math.atan2(d[1], d[0])); o.data.materials.append(m); return o
def mai(R, r, z0, z1, hat):
    """một tầng mái: võng ở lưng, sáu góc hất lên, sống ngói chạy dọc"""
    nu, nv = 85, 26
    for i in range(N):
        A, B = goc(i, 1), goc(i + 1, 1); vs, fs, cs = [], [], []
        for j in range(nv + 1):
            v = j / nv; k = R + (r - R) * v
            for t in range(nu):
                u = t / (nu - 1); e = abs(2 * u - 1); song = abs(math.sin(u * pi * 15)); m = k * (1 + .10 * e ** 5 * (1 - v) ** 2)
                z = z0 + (z1 - z0) * (.52 * v + .48 * v ** 2.2) + hat * e ** 4 * (1 - v) ** 2.2 + .016 * song
                vs.append(((A[0] + (B[0] - A[0]) * u) * m, (A[1] + (B[1] - A[1]) * u) * m, z))
                h = (.80 + .28 * song) * (.90 + .10 * math.sin(v * 70)); h *= .94 + .12 * ((t // 6 * 7 + j // 3 * 3) % 5) / 5; cs.append((.72 * h, .30 * h, .20 * h))
        for j in range(nv):
            for t in range(nu - 1): a = j * nu + t; fs.append((a, a + 1, a + nu + 1, a + nu))
        o = mesh('mai', vs, fs, NGOI, cs); f = o.modifiers.new('d', 'SOLIDIFY'); f.thickness = .035
        # bờ nóc dọc theo góc mái và đầu đao
        P = []
        for j in range(0, nv + 1, 2):
            v = j / nv; k = (R + (r - R) * v) * (1 + .10 * (1 - v) ** 2); x, y, _ = goc(i, k); P.append((x, y, z0 + (z1 - z0) * (.52 * v + .48 * v ** 2.2) + hat * (1 - v) ** 2.2 + .03))
        x, y, _ = goc(i, R * 1.20); P.insert(0, (x, y, z0 + hat * 1.75))
        for a, b in zip(P, P[1:]): thanh(a, b, .034, GOS, 8)
    for i in range(N): thanh(goc(i, R * .95, z0 + .01), goc(i + 1, R * .95, z0 + .01), .035, GO)
# sàn trên cọc, lan can
bpy.ops.mesh.primitive_cylinder_add(radius=1.30, depth=.09, vertices=N, location=(0, 0, .30), rotation=(0, 0, PHA)); bpy.context.object.data.materials.append(SAN)
bpy.ops.mesh.primitive_cylinder_add(radius=1.34, depth=.05, vertices=N, location=(0, 0, .25), rotation=(0, 0, PHA)); bpy.context.object.data.materials.append(GO)
for i in range(N):
    thanh(goc(i, 1.16, -.1), goc(i, 1.16, .3), .055, GO); thanh(goc(i, 1.10, .3), goc(i, 1.10, 1.42), .058, GO, 14)
    if i != 3:
        for z in (.50, .64): thanh(goc(i, 1.12, z), goc(i + 1, 1.12, z), .020, GOS)
        A, B = goc(i, 1.12), goc(i + 1, 1.12)
        for k in range(1, 9): x, y = (A[0] + (B[0] - A[0]) * k / 9, A[1] + (B[1] - A[1]) * k / 9); thanh((x, y, .34), (x, y, .64), .013, GOS, 6)
    thanh(goc(i, 1.10, 1.30), goc(i + 1, 1.10, 1.30), .034, GO)
    thanh(goc(i, .56, 1.6), goc(i, .56, 1.98), .036, GO); thanh(goc(i, .56, 1.72), goc(i + 1, .56, 1.72), .03, GOS)
mai(1.52, .52, 1.40, 1.80, .17); mai(.86, .02, 1.95, 2.52, .13)
for z, r in ((2.53, .075), (2.62, .055), (2.70, .032)): bpy.ops.mesh.primitive_uv_sphere_add(radius=r, location=(0, 0, z)); bpy.context.object.data.materials.append(GOS)
bpy.ops.mesh.primitive_cylinder_add(radius=.30, depth=.05, location=(0, 0, .62)); bpy.context.object.data.materials.append(GOS); thanh((0, 0, .3), (0, 0, .62), .05, GO)
# lồng đèn treo sáu góc mái và một chiếc giữa nhà
DEN = {}
def den(k, p, r):
    m = mat('den' + str(k), (1., .55, .22), .8); bpy.ops.mesh.primitive_uv_sphere_add(radius=r, location=p, segments=20, ring_count=14); o = bpy.context.object; o.scale = (1, 1, 1.12); o.data.materials.append(m); o.visible_shadow = False
    thanh((p[0], p[1], p[2] + r), (p[0], p[1], p[2] + r + .14), .008, GO, 6); DEN[k] = (m, p)
for i in range(N): x, y, _ = goc(i, 1.50); den(i, (x, y, 1.27), .088)
den('giua', (0, 0, 1.18), .13)
cam = bpy.data.cameras.new('c'); co = bpy.data.objects.new('c', cam); s.collection.objects.link(co); s.camera = co; cam.type = 'ORTHO'; cam.ortho_scale = 3.8
e = math.radians(7); co.location = (0, -10 * math.cos(e), 1.30 + 10 * math.sin(e)); co.rotation_euler = (pi / 2 - e, 0, 0)
s.render.engine = 'CYCLES'; s.cycles.samples = 48; s.cycles.use_denoising = True; s.render.film_transparent = True; s.render.resolution_x = s.render.resolution_y = CO; s.view_settings.view_transform = 'Standard'
w = bpy.data.worlds.new('w'); s.world = w; w.use_nodes = True; nen = w.node_tree.nodes['Background']
def ve(t, troi=0, nang=0, ds=()):
    nen.inputs[0].default_value = (1, 1, 1, 1); nen.inputs[1].default_value = troi; tam = []
    if nang: l = bpy.data.lights.new('n', 'SUN'); l.energy = nang; l.angle = .05; o = bpy.data.objects.new('n', l); o.rotation_euler = (math.radians(52), 0, math.radians(-42)); s.collection.objects.link(o); tam.append(o)
    for k, (m, p) in DEN.items():
        b = m.node_tree.nodes['Principled BSDF']; on = k in ds; b.inputs['Emission Color'].default_value = (1, .60, .24, 1); b.inputs['Emission Strength'].default_value = 2.2 if on else 0
        if on: l = bpy.data.lights.new('d', 'POINT'); l.energy = 34 if k == 'giua' else 9; l.color = (1, .60, .28); l.shadow_soft_size = .09; o = bpy.data.objects.new('d', l); o.location = p; s.collection.objects.link(o); tam.append(o)
    s.render.filepath = os.path.join(OUT, t + '.png'); bpy.ops.render.render(write_still=True)
    for o in tam: bpy.data.objects.remove(o)
trai = sorted(range(N), key=lambda i: goc(i, 1)[0])
ve('a', .9); ve('r', 0, 3.2); ve('c1', ds=trai[:3]); ve('c2', ds=trai[3:]); ve('c3', ds=('giua',)); print('XONG')
