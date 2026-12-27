"""Bàn mình, vẽ sẵn bằng Cycles. blender -b -P ban.py -- <ra> <px mỗi đơn vị> <mẫu> <việc...>
việc: troi den hat day (bốn nhóm đèn, cả khung) | chong (chồng sách 0..8, chỉ vùng nhỏ) | thu (một ảnh trộn để soi)
Trục: trước là -Y, lên là +Z. Máy ảnh đứng yên; app cắt khung theo cỡ màn (xem MAY)."""
import bpy, bmesh, math, random, sys, os, json
import numpy as np
from mathutils import Vector, Matrix, Euler
A = sys.argv[sys.argv.index('--') + 1:]; OUT, PX, MAU, VIEC = A[0], float(A[1]), int(A[2]), A[3:]
os.makedirs(OUT, exist_ok=True); R = math.radians; rnd = random.Random(5)
bpy.ops.wm.read_factory_settings(use_empty=True); S = bpy.context.scene; COL = bpy.context.collection
MB, YW = .78, 3.0
MAY = dict(nhin=(0, .9, 1.70), xa=8.4, doc=.115, rong=9.6, cao=6.8)   # khung ở mặt phẳng nhìn, đơn vị cảnh


# ---------- chất liệu ----------
def lin(h): return tuple(((int(h[i:i + 2], 16) / 255) ** 2.2) for i in (0, 2, 4)) + (1,)
class N:
    def __init__(s, ten):
        s.m = bpy.data.materials.new(ten); s.m.use_nodes = True; s.t = s.m.node_tree; s.b = s.t.nodes['Principled BSDF']
    def n(s, loai, vao=None, **k):
        o = s.t.nodes.new('ShaderNode' + loai)
        for a, b in k.items(): setattr(o, a, b)
        for a, b in (vao or {}).items():
            if isinstance(b, bpy.types.NodeSocket): s.t.links.new(b, o.inputs[a])
            else: o.inputs[a].default_value = b
        return o
    def noi(s, a, ten):
        if isinstance(a, bpy.types.NodeSocket): s.t.links.new(a, s.b.inputs[ten])
        else: s.b.inputs[ten].default_value = a
    def tron(s, f, a, b, kieu='MIX'):
        o = s.t.nodes.new('ShaderNodeMix'); o.data_type = 'RGBA'; o.blend_type = kieu
        for i, v in ((0, f), (6, a), (7, b)):
            if isinstance(v, bpy.types.NodeSocket): s.t.links.new(v, o.inputs[i])
            else: o.inputs[i].default_value = v
        return o.outputs[2]
    def gon(s, cao, manh, xa=.01):
        s.noi(s.n('Bump', {'Height': cao, 'Strength': manh, 'Distance': xa}).outputs[0], 'Normal')
    def doc(s, v, a, b, c=0., d=1.): return s.n('MapRange', {0: v, 1: a, 2: b, 3: c, 4: d}).outputs[0]
KHO = {}
def nho(f):
    def g(*a, **k):
        q = (f.__name__, a, tuple(k.items()))
        if q not in KHO: KHO[q] = f(*a, **k)
        return KHO[q]
    return g
@nho
def go(mau, truc='x', bong=.42, dam=.55, ti=1.):
    """gỗ: vân chạy dọc `truc`, mỗi thanh lệch vân và lệch màu một chút"""
    s = N('go'); tc = s.n('TexCoord').outputs['Object']; oi = s.n('ObjectInfo').outputs['Random']
    d = s.n('Combine' 'XYZ', {0: s.n('Math', {0: oi, 1: 37.}, operation='MULTIPLY').outputs[0], 1: s.n('Math', {0: oi, 1: 91.}, operation='MULTIPLY').outputs[0], 2: 0.}).outputs[0]
    p = s.n('VectorMath', {0: tc, 1: d}, operation='ADD').outputs[0]
    k = {'x': (.55, 7, 7), 'y': (7, .55, 7), 'z': (7, 7, .55)}[truc]; q = s.n('Mapping', {0: p, 3: tuple(v * ti for v in k)}).outputs[0]
    a = s.n('TexNoise', {'Vector': q, 'Scale': 1.6, 'Detail': 9., 'Roughness': .62, 'Distortion': 1.1}).outputs[0]
    k2 = {'x': (2, 60, 60), 'y': (60, 2, 60), 'z': (60, 60, 2)}[truc]; q2 = s.n('Mapping', {0: p, 3: tuple(v * ti for v in k2)}).outputs[0]
    b = s.n('TexNoise', {'Vector': q2, 'Scale': 1.5, 'Detail': 5., 'Roughness': .6}).outputs[0]
    v = s.n('Math', {0: s.n('Math', {0: a, 1: 22.}, operation='MULTIPLY').outputs[0]}, operation='SINE').outputs[0]
    v = s.doc(v, -1., 1.); c = lin(mau); toi = tuple(x * .42 for x in c[:3]) + (1,); sang = tuple(min(1, x * 1.22) for x in c[:3]) + (1,)
    m = s.tron(s.doc(v, .1, .95, 0, dam), sang, toi); m = s.tron(s.doc(b, .42, .72, 0, .55), m, tuple(x * .5 for x in c[:3]) + (1,))
    h = s.n('HueSaturation', {'Color': m, 'Value': s.doc(oi, 0, 1, .82, 1.12), 'Hue': s.doc(oi, 0, 1, .492, .508)}).outputs[0]
    s.noi(h, 'Base Color'); s.noi(s.doc(b, .3, .8, bong - .07, bong + .16), 'Roughness'); s.noi(.5, 'Specular IOR Level'); s.gon(b, .22, .004); return s.m
@nho
def tron_(mau, bong=.6, sss=0., gon=0., spec=.4, ao=0.):
    s = N('tron'); s.noi(lin(mau), 'Base Color'); s.noi(bong, 'Roughness'); s.noi(spec, 'Specular IOR Level')
    if sss: s.noi(sss, 'Subsurface Weight'); s.noi((.05, .03, .02), 'Subsurface Radius')
    if ao: s.noi(ao, 'Coat Weight'); s.noi(.08, 'Coat Roughness')
    if gon: s.gon(s.n('TexNoise', {'Scale': 45., 'Detail': 6.}).outputs[0], gon, .006)
    return s.m
@nho
def vai(mau, min_=130., nhung=0., xuyen=0.):
    """vải dệt"""
    s = N('vai'); tc = s.n('TexCoord').outputs['Object']
    a = s.n('TexWave', {'Vector': tc, 'Scale': min_ * .33, 'Distortion': .6}, bands_direction='X').outputs[0]; b = s.n('TexWave', {'Vector': tc, 'Scale': min_ * .33, 'Distortion': .6}, bands_direction='Z').outputs[0]; e = s.n('TexWave', {'Vector': tc, 'Scale': min_ * .33, 'Distortion': .6}, bands_direction='Y').outputs[0]
    h = s.n('Math', {0: s.n('Math', {0: a, 1: b}, operation='MULTIPLY').outputs[0], 1: e}, operation='ADD').outputs[0]; n = s.n('TexNoise', {'Vector': tc, 'Scale': 9., 'Detail': 6.}).outputs[0]
    c = lin(mau); s.noi(s.tron(s.doc(n, .3, .7, 0, .5), c, tuple(x * .72 for x in c[:3]) + (1,)), 'Base Color'); s.noi(.92, 'Roughness'); s.noi(.15, 'Specular IOR Level'); s.noi(.35 + nhung, 'Sheen Weight'); s.gon(h, .35, .003)
    if xuyen:
        tl = s.n('BsdfTranslucent', {'Color': c}); mx = s.n('MixShader', {0: xuyen, 1: s.b.outputs[0], 2: tl.outputs[0]}); s.t.links.new(mx.outputs[0], s.t.nodes['Material Output'].inputs[0])
    return s.m
@nho
def kim(mau='c9984a', bong=.26):
    s = N('kim'); s.noi(lin(mau), 'Base Color'); s.noi(1., 'Metallic'); n = s.n('TexNoise', {'Scale': 14., 'Detail': 5.}).outputs[0]; s.noi(s.doc(n, .3, .7, bong - .06, bong + .14), 'Roughness'); return s.m
@nho
def bia(mau):
    """bìa sách bọc vải, sờn nhẹ"""
    s = N('bia'); tc = s.n('TexCoord').outputs['Object']; n = s.n('TexNoise', {'Vector': tc, 'Scale': 160., 'Detail': 3.}).outputs[0]; q = s.n('TexNoise', {'Vector': tc, 'Scale': 6., 'Detail': 8.}).outputs[0]
    c = lin(mau); m = s.tron(s.doc(q, .35, .75, 0, .45), c, tuple(x * .62 for x in c[:3]) + (1,)); cv = s.n('NewGeometry').outputs['Pointiness']; m = s.tron(s.doc(cv, .515, .56, 0, .35), m, tuple(min(1, x * 1.6 + .08) for x in c[:3]) + (1,))
    s.noi(m, 'Base Color'); s.noi(.62, 'Roughness'); s.noi(.3, 'Specular IOR Level'); s.gon(n, .3, .003); return s.m
@nho
def giay(xep=0):
    s = N('giay'); tc = s.n('TexCoord').outputs['Object']; c = lin('f3e7cd')
    if xep: w = s.n('TexNoise', {'Vector': s.n('Mapping', {0: tc, 3: (1.5, 1.5, 260.)}).outputs[0], 'Scale': 1., 'Detail': 3.}).outputs[0]; s.noi(s.tron(s.doc(w, .35, .65, 0, .75), c, lin('b79f78')), 'Base Color'); s.gon(w, .5, .004)
    else: n = s.n('TexNoise', {'Vector': tc, 'Scale': 60., 'Detail': 4.}).outputs[0]; s.noi(s.tron(s.doc(n, .3, .7, 0, .16), c, lin('d9c6a0')), 'Base Color'); s.noi(.12, 'Subsurface Weight'); s.noi((.03, .02, .012), 'Subsurface Radius')
    s.noi(.85, 'Roughness'); s.noi(.2, 'Specular IOR Level'); return s.m
@nho
def la_(mau):
    s = N('la'); u = s.n('UVMap').outputs[0]; x = s.n('SeparateXYZ', {0: u}); c = lin(mau)
    ga = s.n('Math', {0: s.n('Math', {0: x.outputs[1], 1: .5}, operation='SUBTRACT').outputs[0]}, operation='ABSOLUTE').outputs[0]
    m = s.tron(s.doc(ga, .0, .035, 1, 0), c, tuple(min(1, v * 2.2 + .03) for v in c[:3]) + (1,)); g = s.n('Math', {0: s.n('Math', {0: x.outputs[0], 1: s.n('Math', {0: ga, 1: -.8}, operation='MULTIPLY').outputs[0]}, operation='ADD').outputs[0], 1: 62.}, operation='MULTIPLY').outputs[0]
    si = s.doc(s.n('Math', {0: g}, operation='SINE').outputs[0], .8, 1., 0, .35); m = s.tron(si, m, tuple(min(1, v * 1.6) for v in c[:3]) + (1,)); m = s.tron(s.doc(s.n('ObjectInfo').outputs['Random'], 0, 1, 0, .4), m, lin('8fb65c'), 'MIX')
    s.noi(m, 'Base Color'); s.noi(.38, 'Roughness'); s.gon(si, .25, .004); tl = s.n('BsdfTranslucent', {'Color': m}); mx = s.n('MixShader', {0: .22, 1: s.b.outputs[0], 2: tl.outputs[0]}); s.t.links.new(mx.outputs[0], s.t.nodes['Material Output'].inputs[0]); return s.m
@nho
def tuong_():
    s = N('tuong'); tc = s.n('TexCoord').outputs['Object']; n = s.n('TexNoise', {'Vector': tc, 'Scale': 1.3, 'Detail': 8., 'Roughness': .6}).outputs[0]; k = s.n('TexNoise', {'Vector': tc, 'Scale': 26., 'Detail': 6.}).outputs[0]
    c = lin('8fa694'); s.noi(s.tron(s.doc(n, .3, .7, 0, .5), c, tuple(v * .78 for v in c[:3]) + (1,)), 'Base Color'); s.noi(.9, 'Roughness'); s.noi(.15, 'Specular IOR Level'); s.gon(k, .28, .012); return s.m
@nho
def anh_(tep):
    s = N('anh'); i = s.n('TexImage', {'Vector': s.n('UVMap').outputs[0]}); i.image = bpy.data.images.load(tep); s.noi(i.outputs[0], 'Base Color'); s.noi(.85, 'Roughness'); s.noi(.15, 'Specular IOR Level'); return s.m
@nho
def phat(mau, luc):
    s = N('phat'); e = s.n('Emission', {0: lin(mau), 1: luc}); s.t.links.new(e.outputs[0], s.t.nodes['Material Output'].inputs[0]); return s.m


# ---------- khối ----------
def dat(loc=(0, 0, 0), rot=(0, 0, 0)): return Matrix.LocRotScale(Vector(loc), Euler(rot), None)
def vat(b, m, M=None, min_=True, ten='o', tam=(0, 0, 0)):
    bmesh.ops.recalc_face_normals(b, faces=b.faces); me = bpy.data.meshes.new(ten); b.to_mesh(me); b.free(); o = bpy.data.objects.new(ten, me); COL.objects.link(o); o.data.materials.append(m)
    o.matrix_world = (M or Matrix()) @ dat(tam)
    if min_:
        for p in me.polygons: p.use_smooth = True
    return o
def bo_goc(o, w, doan=3, goc=30):
    x = o.modifiers.new('b', 'BEVEL'); x.width = w; x.segments = doan; x.limit_method = 'ANGLE'; x.angle_limit = R(goc); x.harden_normals = False; o.modifiers.new('w', 'WEIGHTED_NORMAL').keep_sharp = True; return o
def hop(loc, sc, m, rot=(0, 0, 0), bo=.012, M=None):
    b = bmesh.new(); bmesh.ops.create_cube(b, size=1); b.transform(Matrix.Diagonal((*sc, 1))); o = vat(b, m, (M or Matrix()) @ dat(loc, rot)); return bo_goc(o, min(bo, min(sc) * .45)) if bo else o
def xoay(v, m, M=None, n=56, song=0, sau=0., tron=True):
    """tiện tròn; song > 0: xếp nếp"""
    b = bmesh.new(); vs = []
    for r, z in v: vs.append([b.verts.new(((r + (sau * r * math.cos(i / n * 2 * math.pi * song) if song else 0)) * math.cos(2 * math.pi * i / n), (r + (sau * r * math.cos(i / n * 2 * math.pi * song) if song else 0)) * math.sin(2 * math.pi * i / n), z)) for i in range(n)])
    for p, q in zip(vs, vs[1:]):
        for i in range(n): b.faces.new((p[i], p[(i + 1) % n], q[(i + 1) % n], q[i]))
    bmesh.ops.remove_doubles(b, verts=b.verts, dist=1e-5); o = vat(b, m, M, tron); return o
def muot(ps, k=6):
    """làm mềm đường gấp khúc (Catmull-Rom)"""
    ra = []; q = [ps[0], *ps, ps[-1]]
    for i in range(1, len(q) - 2):
        for j in range(k):
            t = j / k; ra.append(tuple(.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3) for a, b, c, d in zip(q[i - 1], q[i], q[i + 1], q[i + 2])))
    return ra + [ps[-1]]
def ong(ps, r, m, M=None, vong=False, k=8):
    c = bpy.data.curves.new('c', 'CURVE'); c.dimensions = '3D'; c.bevel_depth = 1; c.bevel_resolution = 5; c.use_fill_caps = True; p = ps if vong or len(ps) < 3 else muot(ps, k); s = c.splines.new('POLY'); s.points.add(len(p) - 1); s.use_cyclic_u = vong
    for a, b in zip(s.points, p): a.co = (*b[:3], 1); a.radius = b[3] if len(b) > 3 else r
    s.use_smooth = True; o = bpy.data.objects.new('ong', c); COL.objects.link(o); o.data.materials.append(m); o.matrix_world = M or Matrix(); return o
def cau(loc, sc, m, M=None, rot=(0, 0, 0)):
    b = bmesh.new(); bmesh.ops.create_uvsphere(b, u_segments=32, v_segments=20, radius=1); b.transform(Matrix.Diagonal((*sc, 1))); return vat(b, m, (M or Matrix()) @ dat(loc, rot))
def luoi(f, nu, nv, m, M=None, day=0.):
    """mặt cong f(u, v) có uv"""
    b = bmesh.new(); l = b.loops.layers.uv.new('UVMap'); g = [[b.verts.new(f(i / nu, j / nv)) for j in range(nv + 1)] for i in range(nu + 1)]
    for i in range(nu):
        for j in range(nv):
            q = b.faces.new((g[i][j], g[i + 1][j], g[i + 1][j + 1], g[i][j + 1]))
            for lp, (a, c) in zip(q.loops, ((i, j), (i + 1, j), (i + 1, j + 1), (i, j + 1))): lp[l].uv = (a / nu, c / nv)
    me = bpy.data.meshes.new('luoi'); b.normal_update(); b.to_mesh(me); b.free(); o = bpy.data.objects.new('luoi', me); COL.objects.link(o); o.data.materials.append(m); o.matrix_world = M or Matrix()
    for p in me.polygons: p.use_smooth = True
    if day: x = o.modifiers.new('s', 'SOLIDIFY'); x.thickness = day; x.offset = 0
    return o


MAUS = ['a9493a', '2f6f6c', 'd49a3c', '3c5488', 'e4d3b0', '74476b', '6b8a55', 'c4693f', 'b39a72', '274b57', '8f3930', '556b4a']
def sach(M, w, d, h, mau, gay='tron', van=2, ruot=True):
    """một quyển nằm: rộng w (gáy ở -X... nhìn từ -Y), sâu d, dày h. Gốc ở giữa đáy. Gáy quay về -Y."""
    c = bia(mau); t = .010 + h * .05
    for z in (t / 2, h - t / 2): hop((0, 0, z), (w, d, t), c, bo=.005, M=M)
    if ruot: hop((0, .006, h / 2), (w - .028, d - .030, h - 2 * t), giay(1), bo=0, M=M)
    # gáy cong
    n = 12; b = bmesh.new(); g = []
    for i in range(n + 1): a = math.pi * i / n; g.append([b.verts.new((x, -d / 2 + .004 - .030 * math.sin(a), h / 2 - h / 2 * math.cos(a))) for x in (-w / 2, w / 2)])
    for p, q in zip(g, g[1:]): b.faces.new((p[0], p[1], q[1], q[0]))
    o = vat(b, c, M); x = o.modifiers.new('s', 'SOLIDIFY'); x.thickness = .006
    for x in ([-.36, .36, -.30, .30][:van * 2] if van else []):
        b = bmesh.new(); g = []
        for i in range(n + 1): a = math.pi * i / n; g.append([b.verts.new((x * w + s, -d / 2 + .004 - .0338 * math.sin(a), h / 2 - (h / 2 + .0008) * math.cos(a))) for s in (-.004, .004)])
        for p, q in zip(g[1:-1], g[2:-1]): b.faces.new((p[0], p[1], q[1], q[0]))
        vat(b, kim('d8ab58', .35), M)
def sach_dung(M, t, h, d, mau, kieu):
    """quyển đứng trên kệ: gáy quay về -Y"""
    sach(M @ Matrix.Rotation(R(90), 4, 'Y') @ dat((-h / 2, 0, -t / 2)), h, d, t, mau, van=kieu, ruot=True)


def la(M, dai, rong, cong, mau, quan=.25):
    def f(u, v):
        w = rong * (math.sin(math.pi * min(1, u ** .75)) ** .8) * (1 - .25 * u); y = (v - .5) * w; a = cong * u; r = dai / max(cong, .01)
        return (r * math.sin(a), y, -r * (1 - math.cos(a)) + quan * abs(y) + .02 * math.sin(u * 9 + v * 3) * rong)
    luoi(f, 22, 8, la_(mau), M, .0018)
def chau(M, r, mau, h=None):
    h = h or r * 1.7; m = tron_(mau, .38, ao=.35, gon=.05)
    xoay([(0, 0), (r * .66, 0), (r * .72, .008), (r * .95, h * .80), (r * 1.0, h * .82), (r * 1.06, h * .86), (r * 1.07, h * .97), (r * 1.02, h), (r * .95, h), (r * .92, h * .88), (0, h * .88)], m, M); xoay([(0, h * .885), (r * .9, h * .885)], tron_('3a2a1e', .95, gon=.9), M); xoay([(0, .004), (r * .98, .004), (r * 1.12, .022), (r * 1.15, .022), (r * 1.0, -.002)], m, M)
def cay(M, r, cao, n, dai, rong, mau, hinh='bui', mc='e2d2b4'):
    chau(M, r, mc); z = r * 1.5
    for i in range(n):
        u = (i + .5) / n; a = i * 2.39996; ng = R(82 - 62 * u ** .8 + rnd.uniform(-6, 6)); L = dai * (.7 + .3 * rnd.random()); g = Vector((math.cos(a) * r * .25, math.sin(a) * r * .25, z)); hw = cao * (.35 + .65 * (1 - u)) * rnd.uniform(.8, 1.05)
        d = Vector((math.cos(a), math.sin(a), 0)); x = g + d * hw * math.cos(ng) + Vector((0, 0, hw * math.sin(ng)))
        ong([tuple(g), tuple(g.lerp(x, .55) + Vector((0, 0, .04))), tuple(x)], .0045 + r * .012, tron_('6f8f4a', .5), M)
        la(M @ Matrix.Translation(x) @ Matrix.Rotation(a, 4, 'Z') @ Matrix.Rotation(-(ng * .75) + rnd.uniform(-.15, .15), 4, 'Y') @ Matrix.Rotation(rnd.uniform(-.35, .35), 4, 'X'), L, rong * L / dai, rnd.uniform(.7, 1.35), mau)


# ---------- tường, cửa sổ, kệ ----------
G1, G2, G3 = 'a9713f', '8a5730', 'b98350'
r_, z0, zc, rz = 2.72, 1.36, 2.98, .66
cung = [(r_ * math.cos(math.pi * i / 64), zc + rz * math.sin(math.pi * i / 64)) for i in range(65)]
def tuong():
    # tường có ô cửa: ghép mặt quanh đường viền
    b = bmesh.new(); vien = [(-r_, z0), (r_, z0)] + cung; ng = [(-7, -1.6), (7, -1.6), (7, 6), (-7, 6)]
    vt = [b.verts.new((x, YW, z)) for x, z in vien]; vn = [b.verts.new((x, YW, z)) for x, z in ng]; e = [b.edges.new((vt[i], vt[(i + 1) % len(vt)])) for i in range(len(vt)) if (vt[i].co - vt[(i + 1) % len(vt)].co).length > 1e-6] + [b.edges.new((vn[i], vn[(i + 1) % 4])) for i in range(4)]
    bmesh.ops.triangle_fill(b, use_beauty=True, use_dissolve=False, edges=e)
    for f in [f for f in b.faces if (lambda c: abs(c.x) < r_ and z0 < c.z < zc + rz * math.sqrt(max(0, 1 - (c.x / r_) ** 2)))(f.calc_center_median())]: b.faces.remove(f)
    o = vat(b, tuong_(), min_=False); x = o.modifiers.new('s', 'SOLIDIFY'); x.thickness = .34; x.offset = -1 if o.data.polygons[0].normal.y < 0 else 1
    g = go(G1, 'x'); gz = go(G1, 'z')
    # khung cửa nhiều lớp gờ
    dg = [(-r_, z0), *cung[::-1], (r_, z0)]
    for lech, rad, y, mm in ((0., .078, -.03, G1), (.075, .034, -.055, G2), (-.062, .026, -.01, G3)): ong([(x * (1 + lech / r_), YW + y, zc + (z - zc) * (1 + lech / rz) if z > zc else z) for x, z in dg], rad, go(mm, 'x', ti=1.3), k=1)
    for x in (-1.36, 0, 1.36):
        h = zc + rz * math.sqrt(1 - (x / r_) ** 2); hop((x, YW + .14, (z0 + h) / 2), (.062, .07, h - z0), gz, bo=.014); hop((x, YW + .105, (z0 + h) / 2), (.026, .03, h - z0), go(G3, 'z'), bo=.008)
    hop((0, YW + .14, zc - .14), (2 * r_, .07, .056), g, bo=.014); hop((0, YW + .105, zc - .14), (2 * r_, .03, .024), go(G3, 'x'), bo=.008)
    # bậu cửa có gờ dưới
    hop((0, YW - .16, z0 - .035), (2 * r_ + .56, .66, .07), g, bo=.024); hop((0, YW - .10, z0 - .095), (2 * r_ + .40, .46, .055), go(G2, 'x'), bo=.018)
    for x in (-2.5, -1.25, 0, 1.25, 2.5): hop((x, YW - .12, z0 - .20), (.075, .30, .17), gz, bo=.02)
    # ốp gỗ chân tường: ván dọc, nẹp trên
    for i in range(38): hop((-6.9 + i * .372, YW - .045, .42), (.362, .05, 1.55), go('9d6839', 'z', .5, ti=1.), bo=.014)
    hop((0, YW - .075, 1.215), (14, .11, .055), g, bo=.016)
def ke(x0, w, tren, tang, cao):
    """kệ sách dựa tường, từ dưới lên"""
    y = YW - .27; gz = go(G2, 'z'); g = go(G1, 'x'); z1 = tren - tang * cao
    hop((x0 + w / 2, YW - .06, (tren + z1) / 2), (w, .03, tren - z1), go('6d4327', 'z', .7), bo=0)
    for x in (x0, x0 + w): hop((x, y, (tren + z1) / 2), (.07, .46, tren - z1 + .06), gz, bo=.012)
    for i in range(tang + 1): hop((x0 + w / 2, y, z1 + i * cao), (w, .45, .05), g, bo=.012); hop((x0 + w / 2, y - .222, z1 + i * cao), (w, .022, .066), go(G3, 'x'), bo=.007)
    hop((x0 + w / 2, y - .02, tren + .05), (w + .16, .54, .07), g, bo=.02); return z1
def xep(x0, w, z, cao, dac=.95, hat=0):
    r = random.Random(hat); x = x0 + .05; bo = r.sample(MAUS, 6); y = YW - .30
    while x < x0 + w - .07:
        if r.random() > dac: x += r.uniform(.05, .16); continue
        if r.random() < .10 and x + .36 < x0 + w:   # chồng nằm ngang, trên có đồ nhỏ
            zz = z
            for j in range(r.randint(2, 4)): t = r.uniform(.045, .06); sach(dat((x + .17, y, zz), (0, 0, r.uniform(-.06, .06))), r.uniform(.28, .33), .24, t, r.choice(bo), van=1); zz += t
            x += .37; continue
        t = r.uniform(.038, .082); h = cao * r.uniform(.62, .86)
        if x + t > x0 + w - .04: break
        ng = 0 if r.random() < .93 else r.uniform(.08, .16); sach_dung(dat((x + t / 2 + ng * h * .5, y + r.uniform(-.015, .02), z), (0, ng, 0)), t * .96, h, .26 * r.uniform(.88, 1), r.choice(bo), r.choice((0, 1, 2, 2))); x += t + ng * h
def ke_ben():
    for s in (-1, 1):
        w = 2.1; x0 = 3.05 if s > 0 else -3.05 - w; z1 = ke(x0, w, 4.05, 6, .47)
        for x in (x0,): 
            for a in range(6):
                q = a * 7 + (s > 0) * 31
                if (s, a) in ((-1, 2), (1, 3), (1, 1)):   # vài ô có đồ, không chỉ toàn sách
                    phai = s < 0; xep(x + (0 if phai else .62), w - .62, z1 + .025 + a * .47, .47, 1., q); do_ke(dat((x + (w - .33 if phai else .33), YW - .30, z1 + .025 + a * .47)), (s, a))
                else: xep(x, w, z1 + .025 + a * .47, .47, .97, q)
def do_ke(M, k):
    if k == (-1, 2): dia_cau(M, .13)
    elif k == (1, 3): xoay([(0, 0), (.055, 0), (.10, .05), (.115, .11), (.095, .18), (.045, .24), (.040, .28), (.055, .30), (.048, .30), (.032, .28)], tron_('4f8a86', .22, ao=.6), M); [ong([(0, 0, .28), (dx * .5, 0, .33), (dx, dy, .40)], .003, tron_('8b7448', .8), M) for dx, dy in ((-.05, 0), (.03, .02), (.06, -.02))]; [cau((dx, dy, .40), (.02, .02, .025), tron_('d9a441', .8), M) for dx, dy in ((-.05, 0), (.03, .02), (.06, -.02))]
    else: khung_anh(M, .24, .30)
def dia_cau(M, r):
    b = kim(); xoay([(0, 0), (r * .62, 0), (r * .64, .012), (r * .5, .022), (r * .12, .035), (r * .10, .08), (0, .08)], b, M); s = N('dc'); tc = s.n('TexCoord').outputs['Object']; n = s.n('TexNoise', {'Vector': tc, 'Scale': 11., 'Detail': 7.}).outputs[0]; s.noi(s.tron(s.doc(n, .50, .53), lin('4d8794'), lin('c9b06e')), 'Base Color'); s.noi(.35, 'Roughness')
    c = Vector((0, 0, .09 + r * 1.05)); cau(c, (r, r, r), s.m, M); ong([(c.x + r * 1.12 * math.cos(a) * .92, 0, c.z + r * 1.12 * math.sin(a)) for a in [R(-105 + i * 10) for i in range(22)]], .006, b, M, k=1)
def khung_anh(M, w, h):
    K = M @ dat((0, 0, h / 2), (R(-10), 0, 0)); g = go(G3, 'x'); hop((0, .006, 0), (w - .03, .01, h - .03), tron_('f1e6cf', .8), M=K, bo=0)
    for x in (-1, 1): hop((x * (w / 2 - .012), 0, 0), (.026, .024, h), go(G3, 'z'), M=K, bo=.006); hop((0, 0, x * (h / 2 - .012)), (w, .024, .026), g, M=K, bo=.006)
    for j, (c, a, bz) in enumerate((('7d9cae', .10, .02), ('5b7f86', .07, -.02), ('3f6169', .05, -.05))): luoi(lambda u, v, a=a, bz=bz, j=j: ((u - .5) * (w - .09), -.001 - j * .001, -h / 2 + .045 + v * (h * .5 + bz + a * .5 * math.sin(u * 5 + j * 2))), 24, 1, tron_(c, .9), K)
def rem(s):
    """rèm vải lanh buộc lại một bên"""
    m = vai('d9c39a', 90., xuyen=.35); xa, xb = s * (r_ + .34), s * (r_ - .42); zt, zb, zt_ = 4.02, z0 - .02, 2.18
    def f(u, v):
        z = zt + (zb - zt) * v; k = math.exp(-((z - zt_) / .55) ** 2); rong = 1 - .62 * k - .12 * (1 - v); tam = u * rong; x = xa + (xb - xa) * tam; x += s * -.02
        return (x, YW - .20 + (.050 + .02 * k) * math.sin(u * 2 * math.pi * 6.5 + .5 * math.sin(v * 5)) - .02 * math.sin(v * 9 + u * 7), z)
    luoi(f, 150, 60, m, None, .006); xm = xa + (xb - xa) * .19
    xoay([(.0, -.028), (.17, -.030), (.185, 0), (.17, .030), (0, .028)], vai('b5673f', 120.), dat((xm, YW - .20, zt_), (0, R(s * 9), 0)) @ Matrix.Diagonal((1, .62, 1, 1)))
def bau():
    ong([(-r_ - .62, YW - .20, 4.05), (r_ + .62, YW - .20, 4.05)], .022, kim(), k=1); [cau((s * (r_ + .66), YW - .20, 4.05), (.045, .045, .045), kim()) for s in (-1, 1)]; rem(-1); rem(1)
    cay(dat((-2.02, YW - .17, z0)), .125, .30, 26, .20, .085, '4e8047', mc='b9653f'); cay(dat((.72, YW - .17, z0)), .105, .20, 34, .13, .10, '5c8c4f', mc='e6d9bd')
    zz = z0
    for w, t, c in ((.44, .055, '2f6f6c'), (.40, .062, 'e4d3b0'), (.41, .05, 'a9493a')): sach(dat((-1.38, YW - .19, zz), (0, 0, rnd.uniform(-.1, .1))), w, .27, t, c, van=1); zz += t
    cau((-1.41, YW - .2, zz + .045), (.075, .06, .046), tron_('9aa3a0', .6, gon=.4)); cau((-1.32, YW - .22, zz + .03), (.042, .038, .030), tron_('c8bba6', .6, gon=.4))
    # dây đèn: dây xoắn, chuôi, bóng thủy tinh
    p = [(x * .985, YW - .115, zc + (z - zc) * .97 - .055 - .055 * abs(math.sin(i * math.pi / 6.4))) for i, (x, z) in enumerate(cung)]; ong(p, .006, tron_('3b2a1c', .8), k=2)
    for i in range(3, 63, 4): x, y, z = p[i]; xoay([(0, 0), (.012, 0), (.013, -.030), (0, -.030)], tron_('3b2a1c', .5), dat((x, y, z))); BONG.append((x, y, z - .060))
BONG = []


# ---------- mặt bàn ----------
def mat_ban():
    y = -1.42
    for i, w in enumerate((.50, .56, .48, .54, .52, .50)): hop((0, y + w / 2, MB - .045), (10.4, w - .005, .09), go(('8f5a32', '9a6339', '87542e', '965e35', '8c5831', '935c34')[i], 'x', .33, .5), bo=.007); y += w
    hop((0, -1.44, MB - .055), (10.4, .05, .13), go('7d4c29', 'x', .36), bo=.020); hop((0, -1.36, MB - .30), (10.2, .05, .40), go('6d4125', 'x', .45), bo=.012); hop((0, -1.385, MB - .135), (10.2, .035, .03), go(G1, 'x'), bo=.012); hop((0, -1.40, MB - 1.7), (10.2, .05, 2.4), go('54301b', 'x', .5), bo=0)
    for x in (-2.6, 0, 2.6):   # ngăn kéo
        hop((x, -1.392, MB - .30), (2.2, .03, .27), go('7a4a2a', 'x', .4), bo=.012); xoay([(0, 0), (.016, 0), (.014, .018), (.030, .030), (.032, .042), (.022, .052), (0, .054)], kim(), dat((x, -1.405, MB - .30), (R(90), 0, 0)))
def den(M):
    b = kim(); xoay([(0, 0), (.150, 0), (.156, .008), (.150, .018), (.120, .026), (.112, .040), (.060, .052), (.030, .070), (.022, .100), (.034, .125), (.036, .140), (.020, .160), (.0155, .20), (.0155, .40), (.024, .415), (.026, .43), (.015, .445), (.015, .56), (0, .56)], b, M, 72)
    s = N('chup'); u = s.n('TexCoord').outputs['Object']; w = s.n('TexNoise', {'Vector': u, 'Scale': 70., 'Detail': 3.}).outputs[0]; c = s.tron(s.doc(w, .3, .7, 0, .3), lin('f0dcb0'), lin('d9bd86')); s.noi(c, 'Base Color'); s.noi(.9, 'Roughness'); tl = s.n('BsdfTranslucent', {'Color': lin('ffd9a0')}); mx = s.n('MixShader', {0: .55, 1: s.b.outputs[0], 2: tl.outputs[0]}); s.t.links.new(mx.outputs[0], s.t.nodes['Material Output'].inputs[0])
    o = xoay([(.300, .485), (.268, .60), (.232, .73), (.196, .86)], s.m, M, 288, 48, .012); o.modifiers.new('s', 'SOLIDIFY').thickness = .004
    for rr, z in ((.304, .485), (.198, .862)): ong([(rr * math.cos(a), rr * math.sin(a), z) for a in [2 * math.pi * i / 72 for i in range(72)]], .0095, vai('9c5b34', 200.), M, True)
    for a in range(3): t = R(120 * a + 20); ong([(0, 0, .80), (.19 * math.cos(t), .19 * math.sin(t), .855)], .004, b, M, k=1)
    cau((0, 0, .845), (.012, .012, .035), b, M); cau((0, 0, .875), (.020, .020, .020), b, M); ong([(.04, -.06, .56), (.055, -.085, .48), (.055, -.09, .40)], .0022, b, M); cau((.055, -.09, .392), (.011, .011, .015), b, M)
def trang(tep, hat):
    """hình một trang sách: chữ là các gạch nhỏ như từ, có tựa và hình vẽ"""
    W, H = 700, 1000; r = random.Random(hat); a = np.ones((H, W, 4), 'f'); a[..., :3] = np.array([.955, .905, .80]) ; muc = np.array([.30, .22, .17])
    def ve(x0, y0, x1, y1, k): a[int(y0):int(y1), int(x0):int(x1), :3] = a[int(y0):int(y1), int(x0):int(x1), :3] * (1 - k) + muc * k
    if hat == 1: ve(90, 84, 380, 100, .85); y = 150
    else: y = 90
    while y < H - 90:
        if hat == 2 and 420 < y < 700:
            if y < 440:
                for i in range(260): xx = 170 + i * 1.4; v = 60 * math.exp(-((i - 90) / 38) ** 2) + 105 * math.exp(-((i - 180) / 46) ** 2); ve(xx, 660 - v - 2, xx + 3, 660 - v + 3, .9); ve(xx, 660 - v + 3, xx + 1.6, 660, .16)
                ve(160, 660, 560, 663, .8); ve(160, 470, 163, 663, .8)
            y += 22; continue
        x = 90 if r.random() > .16 else 122; het = W - 90 - (r.uniform(60, 300) if r.random() < .14 else 0)
        while x < het: w = r.uniform(16, 74); ve(x, y, min(het, x + w), y + 7, .62); x += w + 9
        y += 23
    im = bpy.data.images.new('t', W, H, float_buffer=False); im.pixels.foreach_set(np.ascontiguousarray(a[::-1]).ravel().astype('f')); im.filepath_raw = tep; im.file_format = 'PNG'; im.save(); return tep
def sach_mo(M):
    W, D = .40, .54; c = bia('a9493a')
    for t in (-1, 1): hop((t * (W / 2 + .012), 0, .006), (W + .010, D + .026, .010), c, M=M, bo=.004)
    hop((0, 0, .004), (.05, D + .026, .007), c, M=M, bo=.003)
    for t in (-1, 1):
        for lop in range(5):
            k = .62 + lop * .095; ra = W - .003 - (4 - lop) * .0035
            def f(u, v, k=k, ra=ra, lop=lop): x = u * ra; return (t * x, (v - .5) * (D - .004 * (4 - lop)), .012 + k * .052 * (math.sin(math.pi * min(1, u * 1.02 + .10)) ** .62) * (1 - .30 * u) + .004 * lop * (1 - u) + .0012 * math.sin(v * 7 + lop) * u)
            tren = lop == 4; m = anh_(trang(os.path.join(OUT, f't{(t > 0) + 1}.png'), (t > 0) + 1)) if tren else giay()
            o = luoi(f, 40, 6, m, M)
            if tren and t < 0:
                for l in o.data.uv_layers.active.data: l.uv = (1 - l.uv[0], l.uv[1])
        # khối giấy bên dưới
        luoi(lambda u, v: (t * (W - .006) * (1 if u < .5 else 1) - t * .0, (v - .5) * (D - .012), .011 + .030 * u), 1, 1, giay(1), M); luoi(lambda u, v: (t * u * (W - .006), -D / 2 + .008, .011 + v * (.005 + .046 * math.sin(math.pi * min(1, u * 1.02 + .10)) ** .62 * (1 - .30 * u))), 40, 1, giay(1), M)
    luoi(lambda u, v: (.012 + (v - .5) * .018 + .02 * math.sin(u * 4) * u, D / 2 - .02 - u * (D + .13), .066 - .058 * max(0, (u - .72) / .28) ** .6 if u < .86 else .008), 40, 2, vai('c9953d', 200.), M, .0012)
def but_chi(M, dai=.36, mau='d49a3c'):
    r = .0125
    def luc(z0, z1, ra, rb, m, n=6, muot_=False): b = bmesh.new(); bmesh.ops.create_cone(b, cap_ends=True, segments=n, radius1=ra, radius2=rb, depth=z1 - z0); b.transform(Matrix.Translation((0, 0, (z0 + z1) / 2))); o = vat(b, m, M, muot_); return o
    bo_goc(luc(0, dai, r, r, tron_(mau, .28, ao=.5)), .002); luc(dai, dai + .046, r * .98, r * .30, tron_('dcb887', .8), 24, True); luc(dai + .046, dai + .062, r * .30, .0008, tron_('2b2624', .4), 24, True); luc(-.032, 0, r * 1.06, r * 1.06, kim('b9b4a8', .3), 24, True); luc(-.058, -.032, r * .98, r * .98, tron_('d0766c', .8), 24, True)
def coc(M):
    m = tron_('3f7f80', .20, ao=.8); xoay([(0, .012), (.060, .012), (.066, .004), (.078, .006), (.098, .030), (.106, .075), (.105, .190), (.107, .200), (.103, .206), (.098, .200), (.097, .080), (.088, .035), (0, .030)], m, M, 80); xoay([(0, .172), (.0985, .172)], tron_('3a1d0e', .10, ao=.6), M, 64)
    ong([(.098, 0, .168), (.150, 0, .172), (.172, 0, .125), (.150, 0, .070), (.100, 0, .060)], .0125, m, M); xoay([(0, .002), (.10, .002), (.105, -.0), (.165, .012), (.178, .020), (.176, .025), (.160, .018), (.105, .008), (0, .008)], tron_('e9dcc0', .25, ao=.6), M @ dat((0, 0, -.004)), 80)
    ong([(-.05, -.135, .020), (.04, -.150, .022), (.12, -.135, .030)], .004, kim('c9c4b6', .2), M); cau((-.075, -.128, .022), (.030, .018, .005), kim('c9c4b6', .2), M, (0, 0, -.2))
def ong_but(M):
    xoay([(0, 0), (.080, 0), (.084, .006), (.084, .200), (.080, .206), (.074, .200), (.074, .012), (0, .012)], go('a87443', 'z', .4, ti=2.), M, 64); [ong([(.0852 * math.cos(a), .0852 * math.sin(a), z) for a in [2 * math.pi * i / 48 for i in range(48)]], .003, kim(), M, True) for z in (.03, .175)]
    for i, (c, nx, ny) in enumerate((('a9493a', .20, .05), ('3c5488', -.18, .10), ('6b8a55', .06, .22), ('d49a3c', -.05, -.14))): but_chi(M @ dat((nx * -.12, ny * -.12, .075), (-ny, nx, .5 * i)), .27 + .02 * i, c)
    hop((-.02, .035, .20), (.036, .004, .38), go('d9b06a', 'z', .4, ti=3.), (.10, -.10, .2), M=M, bo=.001)
def dong_ho(M):
    b = kim(); K = M @ dat((0, 0, .155), (R(90 - 8), 0, 0)); xoay([(0, -.045), (.128, -.045), (.138, -.030), (.140, .030), (.132, .048), (.122, .048), (.120, .036)], go(G2, 'x', .3, ti=2.), K, 72); xoay([(0, .034), (.121, .034)], tron_('f4ead2', .6), K, 64); ong([(.123 * math.cos(a), .123 * math.sin(a), .046) for a in [2 * math.pi * i / 64 for i in range(64)]], .005, b, K, True)
    for i in range(12): a = R(30 * i); hop((.100 * math.sin(a), .100 * math.cos(a), .0355), (.005 if i % 3 else .008, .012 if i % 3 else .020, .002), tron_('4a3326', .7), (0, 0, -a), M=K, bo=0)
    for a, l, w in ((R(305), .056, .008), (R(48), .084, .005)): hop((l / 2 * math.sin(a), l / 2 * math.cos(a), .039), (w, l, .002), tron_('3a2620', .5), (0, 0, -a), M=K, bo=0)
    cau((0, 0, .040), (.008, .008, .004), b, K); [cau((s * .08, 0, .018), (.018, .024, .018), b, M) for s in (-1, 1)]
def cat_dong(M):
    """đồng hồ cát"""
    g = go(G2, 'x', .35, ti=2.); [xoay([(0, z), (.074, z), (.078, z + .006), (.074, z + .020), (0, z + .020)], g, M) for z in (0, .270)]; [ong([(.060 * math.cos(R(a)), .060 * math.sin(R(a)), .02), (.060 * math.cos(R(a)), .060 * math.sin(R(a)), .27)], .0055, kim(), M, k=1) for a in (30, 150, 270)]
    s = N('kinh'); s.noi(1., 'Transmission Weight'); s.noi(.03, 'Roughness'); s.noi(1.2, 'IOR'); xoay([(.0, .021), (.044, .022), (.050, .05), (.044, .095), (.010, .140), (.007, .145), (.010, .150), (.044, .195), (.050, .24), (.044, .268), (0, .269)], s.m, M); xoay([(0, .024), (.042, .024), (.046, .045), (.030, .066), (0, .088)], tron_('e3b566', .9), M); xoay([(0, .150), (.009, .152), (.034, .185), (0, .180)], tron_('e3b566', .9), M)
def kinh_mat(M):
    m = tron_('4a2c1c', .22, ao=.6)
    for s in (-1, 1): ong([(s * .062 + .046 * math.cos(a), .0, .046 + .040 * math.sin(a)) for a in [2 * math.pi * i / 40 for i in range(40)]], .0048, m, M, True); ong([(s * .108, 0, .058), (s * .112, .05, .058), (s * .106, .16, .055), (s * .102, .20, .030)], .0042, m, M)
    ong([(-.018, 0, .056), (0, -.004, .064), (.018, 0, .056)], .0045, m, M)
THE = dict(x=.235, y=1.02, rong=.66, cao=.45, nghieng=-11, xoay=-3)
def the():
    """tấm thẻ giấy kẹp trên đế gỗ: chữ do app viết lên"""
    M = dat((THE['x'], THE['y'], MB), (0, 0, R(THE['xoay']))); hop((0, 0, .024), (.44, .125, .048), go('b07b46', 'x', .4, ti=1.6), M=M, bo=.012); hop((0, -.004, .047), (.402, .010, .006), tron_('3a2416', .9), M=M, bo=0)
    K = M @ dat((0, 0, .034), (R(THE['nghieng']), 0, 0)); w, h = THE['rong'], THE['cao']; o = luoi(lambda u, v: ((u - .5) * w, .006 * math.sin(math.pi * u) - .003 * v, v * h), 30, 10, giay(), K, .003)
    for x in (-1, 1): pass
    ong([(-w / 2 + .03, -.0022, h - .058), (w / 2 - .03, -.0022, h - .058)], .0011, tron_('c98a5a', .9), K, k=1); xoay([(0, 0), (.020, 0), (.020, .004), (.012, .012), (0, .013)], kim(), K @ dat((0, .001, h - .028), (R(90), 0, 0)))
    THE['m'] = [list(r) for r in K]
def tham_ban():
    luoi(lambda u, v: (-.92 + u * 1.86, -.62 + v * 1.02, MB + .004 + .0006 * math.sin(u * 20) * math.sin(v * 17)), 60, 40, vai('41594d', 150., .3), None, .006); z = MB + .0085
    for a, b in (((-.89, -.59), (.91, -.59)), ((.91, -.59), (.91, .37)), ((.91, .37), (-.89, .37)), ((-.89, .37), (-.89, -.59))):
        n = int(math.dist(a, b) / .034)
        for i in range(n): p, q = (i + .15) / n, (i + .72) / n; ong([(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, z) for t in (p, q)], .0022, tron_('d9c08c', .9), k=1)
KHAY = (.985, .98); SACH_XONG = [('2f6f6c', .54, .066, 3), ('d49a3c', .50, .054, -5), ('a9493a', .52, .070, 4), ('e4d3b0', .47, .050, -2), ('3c5488', .51, .062, 6), ('6b8a55', .46, .052, -6), ('c4693f', .49, .064, 2), ('74476b', .45, .052, -3)]
def khay():
    x, y = KHAY; hop((x, y, MB + .040), (.66, .46, .022), go('a87443', 'x', .38, ti=1.4), bo=.010)
    for s in (-1, 1): hop((x + s * .26, y, MB + .015), (.05, .40, .030), go(G2, 'y', .4), bo=.008); hop((x + s * .322, y, MB + .070), (.020, .44, .055), go('a87443', 'y', .38, ti=1.4), bo=.009)
def chong(n):
    x, y = KHAY; z = MB + .051; ra = []
    for i, (c, w, t, g) in enumerate(SACH_XONG):
        truoc = set(COL.objects); sach(dat((x + (-1) ** i * .012, y, z), (0, 0, R(g))), w, .36, t, c, van=2); z += t; ra.append(list(set(COL.objects) - truoc))
    return ra
def ke_con_vat():
    zz = MB
    for w, t, c, g in ((.68, .074, '3c5488', -24), (.62, .070, 'c4693f', -15)): sach(dat((-1.44, .60, zz), (0, 0, R(g))), w, .52, t, c, van=2); zz += t
    luoi(lambda u, v: (-1.44 + (u - .5) * .42 * math.cos(R(-15)) - (v - .5) * .36 * math.sin(R(-15)), .60 + (u - .5) * .42 * math.sin(R(-15)) + (v - .5) * .36 * math.cos(R(-15)), zz + .012 + .008 * math.sin(math.pi * u) * math.sin(math.pi * v)), 24, 20, vai('e0cfa6', 110.), None, .018)
    # bóng của con vật (con vật do app vẽ, ở đây chỉ để lại bóng)
    for p, q in (((-1.44, .62, zz + .20), (.155, .145, .20)), ((-1.42, .59, zz + .47), (.185, .175, .165)), ((-1.33, .44, zz + .06), (.13, .16, .055))): cau(p, q, tron_('b9a58a')).visible_camera = False
    print('đỉnh chồng sách kê', zz, flush=True)


tuong(); ke_ben(); bau(); mat_ban(); tham_ban(); den(dat((-.62, 1.0, MB))); sach_mo(dat((.02, -.12, MB + .010), (0, 0, R(3)))); the(); khay(); CH = chong(8); ke_con_vat()
coc(dat((-.68, .02, MB + .004), (0, 0, R(200)))); but_chi(dat((.52, -.36, MB + .0215), (R(90), 0, R(62))), .34)
ong_but(dat((1.72, 1.08, MB))); cat_dong(dat((1.98, .62, MB))); cay(dat((2.72, .88, MB)), .19, .46, 30, .30, .15, '3f7244', mc='e6d9bd'); kinh_mat(dat((1.36, .16, MB + .002), (0, 0, R(24)))); dong_ho(dat((-2.34, 1.05, MB), (0, 0, R(9)))); cay(dat((-2.92, .72, MB)), .13, .20, 30, .17, .11, '5a8a50', mc='5f8a86')
hop((-2.0, .12, MB + .006), (.34, .24, .010), giay(), (0, 0, .22), bo=.001); hop((-1.98, .14, MB + .013), (.30, .21, .006), tron_('d8b98a', .8), (0, 0, .02), bo=.001)
print('vật', len(COL.objects), flush=True)

# ---------- máy ảnh và đèn ----------
c = bpy.data.cameras.new('c'); cm = bpy.data.objects.new('c', c); COL.objects.link(cm); S.camera = cm; nh = Vector(MAY['nhin']); cm.location = nh + Vector((0, -MAY['xa'] * math.cos(MAY['doc']), MAY['xa'] * math.sin(MAY['doc']))); cm.rotation_euler = (nh - cm.location).to_track_quat('-Z', 'Y').to_euler()
c.sensor_fit = 'HORIZONTAL'; c.angle = 2 * math.atan(MAY['rong'] / 2 / MAY['xa']); S.render.resolution_x = round(MAY['rong'] * PX); S.render.resolution_y = round(MAY['cao'] * PX)
S.render.engine = 'CYCLES'; cy = S.cycles; cy.samples = MAU; cy.use_adaptive_sampling = True; cy.adaptive_threshold = .02; cy.use_denoising = True; cy.denoiser = 'OPENIMAGEDENOISE'; cy.max_bounces = 7; cy.transparent_max_bounces = 8; cy.sample_clamp_indirect = 4; cy.caustics_reflective = cy.caustics_refractive = False
p = bpy.context.preferences.addons['cycles'].preferences
for kd in ('OPTIX', 'CUDA'):
    try: p.compute_device_type = kd; p.get_devices()
    except Exception: continue
    if any(d.type == kd for d in p.devices):
        for d in p.devices: d.use = d.type == kd
        cy.device = 'GPU'; break
S.render.film_transparent = True; S.view_settings.view_transform = 'Raw'; S.render.image_settings.file_format = 'OPEN_EXR'; S.render.image_settings.color_depth = '16'; S.render.image_settings.color_mode = 'RGBA'
w = bpy.data.worlds.new('w'); S.world = w; w.use_nodes = True; bg = w.node_tree.nodes.get('Background') or w.node_tree.nodes.new('ShaderNodeBackground'); bg.inputs[0].default_value = (1, 1, 1, 1)
def tam(loc, huong, sx, sy, e):
    l = bpy.data.lights.new('a', 'AREA'); l.shape = 'RECTANGLE'; l.size = sx; l.size_y = sy; l.energy = e; o = bpy.data.objects.new('a', l); COL.objects.link(o); o.location = loc; o.rotation_euler = Vector(huong).to_track_quat('-Z', 'Y').to_euler(); o.visible_camera = False; return o
def diem(loc, e, sz, mau=(1, 1, 1)):
    l = bpy.data.lights.new('l', 'POINT'); l.energy = e; l.shadow_soft_size = sz; l.color = mau; o = bpy.data.objects.new('l', l); COL.objects.link(o); o.location = loc; o.visible_camera = False; return o
def nhom(k):
    bg.inputs[1].default_value = .35 if k == 'troi' else 0; ds = []
    if k == 'troi':
        l = bpy.data.lights.new('sun', 'SUN'); l.energy = 3.2; l.angle = .06; o = bpy.data.objects.new('sun', l); COL.objects.link(o); o.rotation_euler = Vector((-.55, -1, -.62)).to_track_quat('-Z', 'Y').to_euler(); ds = [o, tam((0, YW + .5, 2.6), (0, -1, -.25), 5.2, 2.4, 190)]
    if k == 'hat': ds = [tam((-1.5, -5.5, 5), (.2, 1, -.55), 7, 4, 420)]
    if k == 'den': ds = [diem((-.62, 1.0, MB + .66), 34, .045)]
    if k == 'day': ds = [diem((x, y - .02, z), .85, .02) for x, y, z in BONG]
    bong = [cau(p, (.021, .021, .032), phat('ffd9a0' if k == 'day' else '6b5a44', 9. if k == 'day' else 0.)) if k == 'day' else cau(p, (.021, .021, .032), tron_('e9d6ae', .15, ao=.8)) for p in BONG]
    return ds + bong
def chup(ten, k):
    ds = nhom(k); S.render.filepath = os.path.join(OUT, ten + '.exr'); bpy.ops.render.render(write_still=True); [bpy.data.objects.remove(o) for o in ds]; i = bpy.data.images.load(S.render.filepath); v = np.empty(i.size[0] * i.size[1] * 4, 'f'); i.pixels.foreach_get(v); np.save(os.path.join(OUT, ten + '.npy'), v.reshape(i.size[1], i.size[0], 4)[::-1].astype('f2')); bpy.data.images.remove(i); os.remove(S.render.filepath); print('XONG', ten, flush=True)
def hien(n):
    for i, os_ in enumerate(CH):
        for o in os_: o.hide_render = i >= n
# vùng chồng sách trên ảnh, theo phần của khung
from bpy_extras.object_utils import world_to_camera_view as wc
bpy.context.view_layer.update(); q = [wc(S, cm, Vector((KHAY[0] + a, KHAY[1] + b, z))) for a in (-.40, .46) for b in (-.42, .30) for z in (MB, MB + .60)]
g = 1 / 48; vung = [math.floor(min(v.x for v in q) / g) * g, math.floor(min(v.y for v in q) / g) * g, math.ceil(max(v.x for v in q) / g) * g, math.ceil(max(v.y for v in q) / g) * g]
json.dump(dict(may=MAY, the=THE, vung=vung), open(os.path.join(OUT, 'so.json'), 'w')); print('vùng', vung, flush=True)
hien(0)
for v in VIEC:
    if v == 'chong':
        S.render.use_border = S.render.use_crop_to_border = True; S.render.border_min_x, S.render.border_min_y, S.render.border_max_x, S.render.border_max_y = vung
        for n in range(1, 9):
            hien(n); [chup(f'{k}-{n}', k) for k in ('troi', 'den', 'hat')]
        S.render.use_border = S.render.use_crop_to_border = False; hien(0)
    elif v.startswith('thu'): hien(int(v[3:] or 0)); [chup('thu-' + k, k) for k in ('troi', 'den', 'hat')]; hien(0)
    else: chup(v, v)
