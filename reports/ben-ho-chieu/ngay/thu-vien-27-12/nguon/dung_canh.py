"""Thư viện học nhóm. blender -b -P dung_canh.py -- <thư mục ra> [cỡ ảnh sáng]
Ra canh.bin (phòng, có uv ảnh sáng), thu.bin (sáu con, từng khớp), sang0-3.npy. Trục Blender: trước là -Y, lên là +Z."""
import bpy, bmesh, math, sys, os, json, random, struct
import numpy as np
from mathutils import Vector, Matrix
A = sys.argv[sys.argv.index('--') + 1:]; OUT = A[0]; CO = int(A[1]) if len(A) > 1 else 2048
os.makedirs(OUT, exist_ok=True); R = math.radians; rnd = random.Random(7)
bpy.ops.wm.read_factory_settings(use_empty=True); S = bpy.context.scene; COL = bpy.context.collection
hexs = lambda h: tuple(int(h[i:i + 2], 16) / 255 for i in (0, 2, 4))


def them(me, mau, ten='o', smooth=False, a=1.):
    """a = 0: phần vải, nhuộm được"""
    o = bpy.data.objects.new(ten, me); COL.objects.link(o); c = me.color_attributes.new('Col', 'FLOAT_COLOR', 'CORNER')
    v = np.tile(np.array([*hexs(mau), a], 'f'), len(me.loops)); c.data.foreach_set('color', v)
    me.polygons.foreach_set('use_smooth', [smooth] * len(me.polygons)); return o


def bm_ra(b, mau, smooth=False, M=None, a=1.):
    if M: b.transform(M)
    # pháp tuyến phải tính lại sau khi xoay, không thì vật xoay nửa vòng bị lật mặt
    b.normal_update(); bmesh.ops.recalc_face_normals(b, faces=b.faces); me = bpy.data.meshes.new('m'); b.to_mesh(me); b.free(); return them(me, mau, smooth=smooth, a=a)


def dat(loc=(0, 0, 0), rot=(0, 0, 0)): return Matrix.LocRotScale(Vector(loc), __import__('mathutils').Euler(rot), None)


def hop(loc, sc, mau, rot=(0, 0, 0), bo=.02, M=None):
    b = bmesh.new(); bmesh.ops.create_cube(b, size=1); b.transform(Matrix.Diagonal((*sc, 1)))
    if bo: bmesh.ops.bevel(b, geom=b.edges[:], offset=min(bo, min(sc) * .45), segments=2, affect='EDGES', profile=.6)
    return bm_ra(b, mau, bo > 0, (M or Matrix()) @ dat(loc, rot))


def tru(loc, r1, r2, h, mau, rot=(0, 0, 0), n=24, smooth=True, M=None):
    b = bmesh.new(); bmesh.ops.create_cone(b, cap_ends=True, segments=n, radius1=r1, radius2=r2, depth=h); o = bm_ra(b, mau, False, (M or Matrix()) @ dat(loc, rot))
    if smooth:
        for p in o.data.polygons: p.use_smooth = len(p.vertices) == 4
    return o


def cau(loc, sc, mau, rot=(0, 0, 0), sub=3, M=None, a=1.):
    b = bmesh.new(); bmesh.ops.create_icosphere(b, subdivisions=sub, radius=1); b.transform(Matrix.Diagonal((*sc, 1))); return bm_ra(b, mau, True, (M or Matrix()) @ dat(loc, rot), a)


def xoay(vong, mau, loc=(0, 0, 0), rot=(0, 0, 0), sc=(1, 1, 1), n=28, M=None, a=1., smooth=True):
    vs = [(r * math.cos(2 * math.pi * i / n) * sc[0], r * math.sin(2 * math.pi * i / n) * sc[1], z * sc[2]) for r, z in vong for i in range(n)]
    fs = [(k * n + i, k * n + (i + 1) % n, (k + 1) * n + (i + 1) % n, (k + 1) * n + i) for k in range(len(vong) - 1) for i in range(n)]
    b = bmesh.new(); vv = [b.verts.new(v) for v in vs]
    for f in fs: b.faces.new([vv[i] for i in f])
    bmesh.ops.remove_doubles(b, verts=b.verts, dist=1e-4); return bm_ra(b, mau, smooth, (M or Matrix()) @ dat(loc, rot), a)


def ong(pts, r, mau, cyc=False, M=None, res=6, bev=3, a=1.):
    c = bpy.data.curves.new('c', 'CURVE'); c.dimensions = '3D'; c.bevel_depth = 1; c.bevel_resolution = bev; c.use_fill_caps = True
    s = c.splines.new('NURBS'); s.points.add(len(pts) - 1); s.use_endpoint_u = not cyc; s.use_cyclic_u = cyc; s.order_u = 3; s.resolution_u = max(res, 2)
    for p, q in zip(s.points, pts): p.co = (*q[:3], 1); p.radius = q[3] if len(q) > 3 else r
    t = bpy.data.objects.new('t', c); COL.objects.link(t); me = bpy.data.meshes.new_from_object(t.evaluated_get(bpy.context.evaluated_depsgraph_get())); bpy.data.objects.remove(t)
    if M: me.transform(M)
    return them(me, mau, smooth=True, a=a)


def quat(g0, g1, r0, r1, z0, z1, mau, n=60, tren=None):
    """khối vành quạt: góc độ, bán kính trong ngoài, z dưới trên; bán kính thon dần nếu tren"""
    b = bmesh.new(); vong = []
    for i in range(n + 1):
        g = R(g0 + (g1 - g0) * i / n); c, s = math.cos(g), math.sin(g); u0, u1 = tren or (r0, r1)
        vong.append([b.verts.new((r * c, r * s, z)) for r, z in ((r0, z0), (r1, z0), (u1, z1), (u0, z1))])
    for p, q in zip(vong, vong[1:]):
        for k in range(4): b.faces.new((p[k], p[(k + 1) % 4], q[(k + 1) % 4], q[k]))
    b.faces.new(vong[0]); b.faces.new(vong[-1][::-1]); o = bm_ra(b, mau, False)
    for p in o.data.polygons: p.use_smooth = abs(p.normal.z) < .5
    return o


def san(z, day, r, mau, truoc=-1.02, dau=0):
    """sàn tròn, cắt thẳng ở mặt trước"""
    g = math.degrees(math.asin(truoc / r)); n = 48; ps = [(r * math.cos(R(g + (180 - 2 * g) * i / n)), r * math.sin(R(g + (180 - 2 * g) * i / n))) for i in range(n + 1)]
    b = bmesh.new(); t = [b.verts.new((x, y, z)) for x, y in ps]; d = [b.verts.new((x, y, z - day)) for x, y in ps]; b.faces.new(t); b.faces.new(d[::-1])
    for i in range(len(ps)): j = (i + 1) % len(ps); b.faces.new((t[i], d[i], d[j], t[j]))
    return bm_ra(b, mau)


# ---------- thư viện: cửa sổ ở +Y, người xem ở -Y ----------
RX, YS, YT, ZT = 4.6, 5.0, -7.6, 7.4           # nửa bề ngang, tường sau, mép trước, trần
GOS, GO, GOD, GOT = 'cf9f6b', 'b57b4b', '8a5633', '6a4029'
HANG = [-2.25, -.75, .75, 2.25]; GX = 1.08      # bốn hàng ghế, tâm ghế cách giữa bàn
SON = 'ffffff'                                  # sơn tường: a = 0, đổi màu theo phòng


def tuong():
    z0, r, zc = .95, 1.95, 4.45                 # bậu cửa, nửa ngang cửa, tâm vòm
    b = bmesh.new(); bmesh.ops.create_cube(b, size=1); b.transform(Matrix.Diagonal((2 * RX, .4, ZT, 1))); o = bm_ra(b, SON, False, dat((0, YS + .2, ZT / 2)), 0.)
    n = 40; ps = [(-r, z0), (r, z0)] + [(r * math.cos(math.pi * i / n), zc + r * math.sin(math.pi * i / n)) for i in range(n + 1)]
    b = bmesh.new(); f = [b.verts.new((x, YS - .5, z)) for x, z in ps]; g = [b.verts.new((x, YS + 1, z)) for x, z in ps]; b.faces.new(f); b.faces.new(g[::-1])
    for i in range(len(ps)): j = (i + 1) % len(ps); b.faces.new((f[i], g[i], g[j], f[j]))
    cu = bm_ra(b, 'efe3cd'); x = o.modifiers.new('b', 'BOOLEAN'); x.operation = 'DIFFERENCE'; x.solver = 'EXACT'; x.object = cu; bpy.context.view_layer.objects.active = o; bpy.ops.object.modifier_apply(modifier='b'); bpy.data.objects.remove(cu)
    v = [(-r, YS + .02, z0), *[(r * math.cos(math.pi * (1 - i / 16)), YS + .02, zc + r * math.sin(math.pi * (1 - i / 16))) for i in range(17)], (r, YS + .02, z0)]
    ong(v, .10, GO, res=3); hop((0, YS + .02, z0), (2 * r + .3, .5, .10), GO)
    for x in (-.65, .65): h = zc + math.sqrt(r * r - x * x); hop((x, YS + .12, (z0 + h) / 2), (.06, .07, h - z0), GO, bo=.01)
    for z in (2.35, zc): hop((0, YS + .12, z), (2 * r, .07, .06), GO, bo=.01)
    ong([(.65 * math.cos(a), YS + .12, zc + .65 * math.sin(a)) for a in [math.pi * i / 12 for i in range(13)]], .03, GO, res=3)
    for i in (1, 2, 3): a = math.pi * i / 4; ong([(.65 * math.cos(a), YS + .12, zc + .65 * math.sin(a)), (r * math.cos(a), YS + .12, zc + r * math.sin(a))], .026, GO)
    # hai tường bên, trần, sàn
    for s in (-1, 1): hop((s * (RX + .1), (YS + YT) / 2, ZT / 2), (.2, YS - YT, ZT), SON, bo=0).data.color_attributes['Col'].data.foreach_set('color', [1., 1., 1., 0.] * 24)
    b = bmesh.new(); f = [b.verts.new(p) for p in ((-RX, YT, ZT), (-RX, YS, ZT), (RX, YS, ZT), (RX, YT, ZT))]; b.faces.new(f); me = bpy.data.meshes.new('tran'); b.to_mesh(me); b.free(); them(me, 'f1e2c4')
    for y in (-6, -3.9, -1.9, .1, 2.1, 4.1): hop((0, y, ZT - .16), (2 * RX, .22, .30), GO)
    hop((0, (YS + YT - 5) / 2, -.12), (2 * RX, YS - YT + 5, .2), GOD, bo=0)
    for i in range(23):
        x = -RX + .2 + i * .4; y = YT - 5 - rnd.random() * 1.6
        while y < YS:
            l = 1.9; a, c = max(y, YT - 5), min(y + l, YS)
            if c - a > .05: hop((x, (a + c) / 2, -.012), (.392, c - a - .01, .02), rnd.choice(['c99763', 'd3a472', 'c08d5b', 'cb9c6c', 'd8ad7c']), bo=0)
            y += l


KHOI = []  # sách: gom số liệu, dựng một lần
def cuon(M, x, y, z, w, d, h, mau, ng=0.):
    c, s = math.cos(ng), math.sin(ng)
    for ix in (0, 1):
        for iy in (0, 1):
            for iz in (0, 1): X, Z = ix * w, iz * h; KHOI.append((tuple(M @ Vector((x + X * c + Z * s, y + (iy - .5) * d, z - X * s + Z * c))), mau))
def dung_sach():
    q = [(0, 1, 5, 4), (2, 6, 7, 3), (0, 2, 3, 1), (4, 5, 7, 6), (1, 3, 7, 5), (0, 4, 6, 2)]; n = len(KHOI) // 8
    b = bmesh.new()
    me = bpy.data.meshes.new('sach'); me.from_pydata([k[0] for k in KHOI], [], [tuple(8 * i + j for j in f) for i in range(n) for f in q]); me.update(); b.from_mesh(me); bmesh.ops.recalc_face_normals(b, faces=b.faces); b.to_mesh(me); b.free()
    o = them(me, 'ffffff'); a = np.repeat(np.array([[*hexs(KHOI[8 * i][1]), 1.] for i in range(n)], 'f'), 24, axis=0); me.color_attributes['Col'].data.foreach_set('color', a.ravel()); print('sách', n)
MAUS = ['b9563f', '3f7571', 'dfa94e', '4c6095', 'eee0c2', '84527a', '7a9c62', 'd07c55', 'c7b08a', '2f5560', 'a8442f', 'e6c27e']


def day_sach(M, w, sau=.24, cao=.36, day=.93):
    x = 0; bo = rnd.sample(MAUS, 5)
    while x < w - .05:
        if rnd.random() > day: x += rnd.uniform(.10, .32); continue
        t = rnd.uniform(.035, .075); h = cao * rnd.uniform(.66, .95); c = rnd.choice(bo)
        if rnd.random() < .05:  # chồng nằm ngang
            for j in range(rnd.randint(2, 4)): cuon(M, x, 0, j * .055, rnd.uniform(.24, .30), sau * .9, .05, rnd.choice(bo))
            x += .32; continue
        if x + t > w: break
        cuon(M, x, rnd.uniform(-.015, .015), 0, t * .94, sau * rnd.uniform(.85, 1), h, c, 0 if rnd.random() < .95 else .12); x += t


def ke(M, w, tang, cao=.46):
    """kệ: gốc ở góc trái dưới, mặt quay về -Y của M"""
    H_ = tang * cao + .16
    for a in range(tang + 1): hop((w / 2, 0, .08 + a * cao), (w, .34, .045), GO, M=M, bo=.008)
    n = max(1, round(w / 1.25))
    for i in range(n + 1): hop((w * i / n, 0, H_ / 2), (.055, .36, H_), GO, M=M, bo=.01)
    hop((w / 2, .165, H_ / 2), (w, .02, H_), GOD, M=M, bo=0); hop((w / 2, 0, .04), (w, .36, .08), GOD, M=M)
    hop((w / 2, -.01, H_ + .02), (w + .08, .42, .08), GO, M=M)
    for i in range(n):
        for a in range(tang): day_sach(M @ dat((w * i / n + .05, -.02, .105 + a * cao)), w / n - .10, .25, cao - .07)


def den_ban(M):
    tru((0, 0, .015), .09, .08, .03, 'c79a4b', M=M); ong([(0, 0, .02), (0, 0, .20), (0, 0, .38)], .013, 'c79a4b', M=M)
    xoay([(.165, .27), (.158, .275), (.090, .43), (.084, .435)], 'ffdf9e', M=M, a=.7)


def cay(M, r=.2, cao=.9, la=16):
    xoay([(.001, 0), (r * .72, 0), (r, r * 1.5), (r * 1.06, r * 1.55), (r * .9, r * 1.55), (r * .86, r * 1.35), (.001, r * 1.35)], rnd.choice(['d07a55', 'e6d6b8', '6d938c']), M=M, n=20)
    for i in range(la):
        a = i * 2.4 + rnd.random() * .4; u = r * (1.1 + 1.5 * rnd.random()); h = r * 1.4 + cao * (.35 + .65 * rnd.random()); ong([(0, 0, r * 1.3, .014), (u * .4 * math.cos(a), u * .4 * math.sin(a), h * .75, .05 * r / .2), (u * .85 * math.cos(a), u * .85 * math.sin(a), h, .045 * r / .2), (u * 1.3 * math.cos(a), u * 1.3 * math.sin(a), h * .93, .003)], .02, rnd.choice(['5f9150', '7fae62', '4b7d53', '94bd6c']), M=M, res=3, bev=2)


def ghe_ban():
    hop((0, 0, .70), (1.62, 6.5, .06), GO, bo=.025); hop((0, 0, .63), (1.44, 6.3, .09), GOD)
    for y in (-3.0, 0, 3.0):
        for x in (-.58, .58): tru((x, y, .30), .05, .075, .60, GOD); cau((x, y, .30), (.095, .095, .06), GOD, sub=2)
        hop((0, y, .16), (1.16, .06, .06), GOD)
    ong([(0, -3, .16), (0, 0, .16), (0, 3, .16)], .032, GOD)
    hop((0, 0, .733), (.05, 6.1, .008), 'c79a4b', bo=0)
    xoay([(.001, .012), (1, .012), (1.02, .004)], 'b95f49', sc=(2.45, 4.15, 1), n=72); xoay([(.93, .016), (.90, .0165), (.955, .0165)], 'f0d4a4', sc=(2.45, 4.15, 1), n=72); xoay([(.001, .017), (.80, .017)], 'c97a5c', sc=(2.45, 4.15, 1), n=72)
GOC = []
def cho_ngoi(k, s):
    B = Matrix.Translation((s * GX, HANG[k], 0)) @ Matrix.Rotation(math.pi + R(10) if s > 0 else R(-10), 4, 'Z'); q = -s; bia = MAUS[(k * 2 + (s > 0)) * 3 % 11]
    for t in (-1, 1):
        b = bmesh.new(); g = [[b.verts.new((.50 + u * .24 - .12, t * v * .19, .744 + .022 * math.sin(math.pi * min(1, v * 1.25)) + .004)) for v in [j / 6 for j in range(7)]] for u in (0, 1)]
        for j in range(6): b.faces.new((g[0][j], g[1][j], g[1][j + 1], g[0][j + 1]) if t > 0 else (g[0][j + 1], g[1][j + 1], g[1][j], g[0][j]))
        me = bpy.data.meshes.new('t'); b.normal_update()
        if g and b.faces[:][0].normal.z < 0: bmesh.ops.reverse_faces(b, faces=b.faces[:])
        b.to_mesh(me); b.free(); me.transform(B); them(me, 'fff6e2', smooth=True)
        for j in range(5): hop((.41 + j * .042, t * .105, .772), (.006, .12, .002), 'b9a88c', bo=0, M=B)
    hop((.50, 0, .740), (.27, .41, .014), bia, M=B, bo=.005); den_ban(B @ dat((.72, q * .42, .73)))
    # ghế gỗ lưng tròn, nệm vải
    tru((0, 0, .41), .27, .25, .07, ['d98a63', '6f9a92', 'dba955', '7d8fb8'][k], M=B); tru((0, 0, .36), .28, .28, .04, GO, M=B)
    for a in range(4): t = R(45 + 90 * a); ong([(.18 * math.cos(t), .18 * math.sin(t), .36), (.27 * math.cos(t), .27 * math.sin(t), .0)], .025, GO, M=B)
    ong([(-.12, -.27, .38), (-.27, -.24, .62), (-.35, -.12, .74), (-.37, 0, .76), (-.35, .12, .74), (-.27, .24, .62), (-.12, .27, .38)], .028, GO, M=B)
    for y in (-.13, 0, .13): ong([(-.24, y * .8, .38), (-.35, y, .74)], .015, GO, M=B)
    c = B @ dat((.66, -q * .36, .73))
    if (k + (s > 0)) % 3 < 2: xoay([(.001, 0), (.05, 0), (.058, .02), (.058, .115), (.050, .115), (.048, .02)], ['f0e4ca', 'd9774f', '8fb3ae', 'e0ad45'][(k + (s > 0) * 2) % 4], M=c); ong([(-.05, 0, .09), (-.095, 0, .085), (-.09, 0, .035), (-.05, 0, .03)], .010, 'f0e4ca', M=c)
    else: [cuon(c, -.13, 0, j * .045, .24 - j * .02, .19, .042, rnd.choice(MAUS)) for j in range(3)]
    GOC.append(dict(m=[list(r) for r in B], den=list(B @ Vector((.72, q * .42, 1.0)))))


def do_dac():
    w = YS - YT - .5
    for s in (-1, 1):
        K = Matrix.Translation((s * (RX - .20), YT + .1 if s > 0 else YS - .4, 0)) @ Matrix.Rotation(R(90 if s > 0 else -90), 4, 'Z')
        # hệ của kệ: +X chạy dọc tường, -Y quay vào phòng
        K = Matrix.Translation((s * (RX - .20), (YS - .4) if s > 0 else (YT + .1), 0)) @ Matrix.Rotation(R(-90 if s > 0 else 90), 4, 'Z')
        ke(K, w, 6); ke(K @ dat((0, 0, 3.32)), w, 5)
        # ban công gỗ
        x0 = s * (RX - .85); hop((x0, (YS + YT) / 2, 3.24), (1.3, YS - YT, .14), GO); hop((s * (RX - 1.52), (YS + YT) / 2, 3.20), (.08, YS - YT, .26), GOD)
        xr = s * (RX - 1.48); hop((xr, (YS + YT) / 2, 4.02), (.075, YS - YT, .06), GO)
        for i in range(44): y = YT + .15 + i * (YS - YT - .3) / 43; ong([(xr, y, 3.3), (xr, y, 3.62), (xr, y, 4.0)], .017 if i % 6 else .038, GO, bev=2)
        for y in (-7.4, -4.5, -1.5, 1.5, 4.6): tru((xr, y, 1.6), .07, .09, 3.1, GO); cau((xr, y, 3.02), (.13, .13, .10), GO, sub=2)
        for y in (-3.0, 0, 3.05):  # đèn tường ở gầm ban công
            ong([(xr, y, 3.12), (xr, y, 2.95), (xr, y, 2.82)], .010, 'c79a4b'); cau((xr, y, 2.72), (.11, .11, .13), 'ffe2a0', sub=2, a=.6)
        # kệ sau, hai bên cửa sổ
        ke(Matrix.Translation(((2.42 if s > 0 else -RX + .40), YS - .20, 0)), RX - 2.82, 6); ke(Matrix.Translation(((2.42 if s > 0 else -RX + .40), YS - .20, 3.32)), RX - 2.82, 5)
    # thang gỗ dựa kệ trái
    for y in (.75, 1.25): ong([(-RX + 1.02, y, .02), (-RX + .72, y, 1.6), (-RX + .44, y, 3.1)], .032, GOS)
    for i in range(9): u = (i + .7) / 9.6; ong([(-RX + 1.02 - .58 * u, .75, 3.1 * u), (-RX + 1.02 - .58 * u, 1.0, 3.1 * u), (-RX + 1.02 - .58 * u, 1.25, 3.1 * u)], .022, GOS)
    # ghế dài dưới cửa sổ
    hop((0, YS - .42, .24), (3.7, .74, .46), GO); hop((0, YS - .42, .53), (3.6, .70, .14), '6f9a92', bo=.06)
    for x, c, a in ((-1.45, 'e0ad45', 12), (-1.05, 'd98a63', -8), (1.35, 'f0e4ca', -14)): hop((x, YS - .24, .80), (.46, .17, .42), c, (R(-14), R(a), 0), .08)
    for j in range(4): cuon(dat((.75, YS - .45, .60)), -.17 + j * .012, 0, j * .055, .32 - j * .02, .24, .05, MAUS[j * 2])
    # quả địa cầu, cây, chồng sách dưới sàn
    g = dat((-2.62, 4.0, 0)); tru((0, 0, .03), .22, .20, .06, GOD, M=g); ong([(0, 0, .05), (0, 0, .3), (0, 0, .52)], .03, GOD, M=g); cau((0, 0, .86), (.31, .31, .31), '6fa3b0', sub=4, M=g); ong([(.36 * math.cos(a), 0, .86 + .36 * math.sin(a)) for a in [2 * math.pi * i / 20 for i in range(20)]], .016, 'c79a4b', True, g)
    for p, t in (((.18, -.22, .98), .13), ((-.10, -.28, .82), .11), ((.02, -.24, 1.06), .09), ((.24, -.16, .74), .10)): v = Vector(p) - Vector((0, 0, .86)); v = v.normalized() * .285; cau((v.x, v.y, .86 + v.z), (t, .05, t * .8), 'b9c97a', (0, 0, math.atan2(v.y, v.x) + math.pi / 2), 2, M=g)
    cay(dat((2.62, 4.05, 0)), .30, 1.45, 26); cay(dat((-2.72, -3.9, 0)), .24, .85, 18); cay(dat((0, 0, .73)), .075, .20, 14)
    for M, n in ((dat((2.55, 2.5, 0), (0, 0, .5)), 7), (dat((-2.72, 1.9, 0), (0, 0, -.3)), 5), (dat((2.6, -3.7, 0), (0, 0, .2)), 6)):
        for j in range(n): cuon(M @ dat((0, 0, j * .068), (0, 0, rnd.uniform(-.2, .2))), -.2, 0, 0, rnd.uniform(.34, .42), .30, .062, rnd.choice(MAUS))
    # đồng hồ quả lắc ở mặt tường trên cửa? đặt giữa vòm và trần
    tru((0, YS - .06, 6.78), .33, .33, .10, GO, (R(90), 0, 0), 40); tru((0, YS - .12, 6.78), .27, .27, .02, 'fff6e2', (R(90), 0, 0), 40); hop((.0, YS - .14, 6.86), (.022, .012, .17), GOT, bo=0); hop((.055, YS - .14, 6.78), (.12, .012, .022), GOT, bo=0)
    # đèn chùm: vòng đồng, tám quả cầu
    c = dat((0, .6, 5.15)); ong([(0, 0, 0), (0, 0, 1.0), (0, 0, 2.2)], .018, 'c79a4b', M=c)
    ong([(1.05 * math.cos(a), 1.05 * math.sin(a), 0) for a in [2 * math.pi * i / 32 for i in range(32)]], .035, 'c79a4b', True, c)
    for i in range(8):
        a = 2 * math.pi * (i + .5) / 8; x, y = 1.05 * math.cos(a), 1.05 * math.sin(a); ong([(x, y, 0), (x * .5, y * .5, .55), (0, 0, 1.0)], .010, 'c79a4b', M=c); cau((x, y, -.14), (.13, .13, .13), 'ffe6ae', sub=3, M=c, a=.6)
    # cây hoa ngoài cửa sổ
    cx, cy = -2.7, 7.6; ong([(cx - 1, cy, -2.4, .2), (cx - .6, cy, .4, .15), (cx + .1, cy - .1, 2.2, .10), (cx + 1.0, cy - .2, 3.7, .045)], .1, '6d4b40'); ong([(cx - .1, cy, 1.8, .09), (cx + .9, cy, 2.5, .05), (cx + 1.7, cy, 2.75, .02)], .1, '6d4b40'); ong([(cx, cy, 2.0, .09), (cx - .3, cy, 3.6, .05), (cx - .1, cy, 4.9, .03)], .1, '6d4b40')
    for (x, z), q in (((1.05, 3.8), .62), ((1.75, 2.85), .40), ((.45, 4.6), .62), ((-.1, 5.2), .62), ((-.6, 3.9), .6), ((.95, 5.3), .42)):
        for i in range(60): v = Vector((rnd.gauss(0, 1), rnd.gauss(0, 1), rnd.gauss(0, .8))).normalized() * q * rnd.uniform(.5, 1); cau((cx + x + v.x, cy + v.y, z + v.z), (.12, .12, .09), rnd.choice(['f3a9bb', 'f7c3cf', 'e98fa8', 'fbdbe2']), (rnd.random() * 3, rnd.random() * 3, 0), 1)


tuong(); ghe_ban(); [cho_ngoi(k, s) for k in range(4) for s in (-1, 1)]; do_dac(); dung_sach()
bpy.ops.object.select_all(action='SELECT'); bpy.context.view_layer.objects.active = COL.objects[0]; bpy.ops.object.join(); T = bpy.context.object; T.name = 'phong'
print('PHÒNG mặt', len(T.data.polygons), flush=True)
bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.smart_project(angle_limit=R(66), island_margin=0, area_weight=0); bpy.ops.object.mode_set(mode='OBJECT')
# bàn, ghế, sách đang đọc được nhiều điểm sáng hơn; đồ ngoài trời ít hơn
nl = len(T.data.loops); uv = np.empty(nl * 2, 'f'); T.data.uv_layers.active.data.foreach_get('uv', uv); uv = uv.reshape(-1, 2)
for p in T.data.polygons:
    c = p.center; k = 2.4 if abs(c.x) < 1.7 and abs(c.y) < 3.4 and .05 < c.z < 1.3 else .35 if c.y > 5.5 else 1
    if k != 1: uv[p.loop_start:p.loop_start + p.loop_total] *= k
T.data.uv_layers.active.data.foreach_set('uv', uv.ravel())
bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.uv.select_all(action='SELECT'); bpy.ops.uv.pack_islands(margin=.0009, rotate=True, shape_method='AABB'); bpy.ops.object.mode_set(mode='OBJECT'); print('uv xong', flush=True)

# ---------- nướng: mỗi lượt ba nhóm đèn, mỗi nhóm một màu đỏ, lục, lam trên nền xám ----------
S.render.engine = 'CYCLES'; S.cycles.samples = 900; S.cycles.sample_clamp_indirect = 2; S.cycles.max_bounces = 5; S.cycles.device = 'CPU'
try:
    p = bpy.context.preferences.addons['cycles'].preferences
    for kd in ('OPTIX', 'CUDA'):
        try: p.compute_device_type = kd; p.get_devices()
        except Exception: continue
        if any(d.type == kd for d in p.devices):
            for d in p.devices: d.use = d.type == kd
            S.cycles.device = 'GPU'; break
except Exception as e: print(e)
m = bpy.data.materials.new('m'); m.use_nodes = True; nt = m.node_tree; bs = nt.nodes['Principled BSDF']; bs.inputs['Roughness'].default_value = 1; bs.inputs['Specular IOR Level'].default_value = 0
vc = nt.nodes.new('ShaderNodeVertexColor'); vc.layer_name = 'Col'; gm = nt.nodes.new('ShaderNodeGamma'); gm.inputs[1].default_value = 2.2; nt.links.new(vc.outputs[0], gm.inputs[0]); bw = nt.nodes.new('ShaderNodeRGBToBW'); nt.links.new(gm.outputs[0], bw.inputs[0]); nt.links.new(bw.outputs[0], bs.inputs['Base Color'])  # xám để ba nhóm đèn không lẫn
T.data.materials.clear(); T.data.materials.append(m); im = nt.nodes.new('ShaderNodeTexImage'); nt.nodes.active = im
w = bpy.data.worlds.new('w'); S.world = w; w.use_nodes = True; bg = w.node_tree.nodes.get('Background') or w.node_tree.nodes.new('ShaderNodeBackground')
S.render.bake.use_pass_color = False; S.render.bake.use_pass_direct = S.render.bake.use_pass_indirect = True; S.render.bake.margin = 6
l3 = lambda i: tuple(float(j == i) for j in range(3))
def den(loc, e, c, sz=.05):
    l = bpy.data.lights.new('l', 'POINT'); l.energy = e; l.shadow_soft_size = sz; l.color = l3(c); o = bpy.data.objects.new('l', l); COL.objects.link(o); o.location = loc; return o
def nuong(i, ds):
    if os.environ.get('CHI_THU'): return  # chỉ xuất lại nhân vật
    im_ = bpy.data.images.new(f'sang{i}', CO, CO, float_buffer=True); im_.colorspace_settings.name = 'Non-Color'; im.image = im_; bpy.ops.object.select_all(action='DESELECT'); T.select_set(True); bpy.context.view_layer.objects.active = T
    bpy.ops.object.bake(type='DIFFUSE'); a = np.empty(CO * CO * 4, 'f'); im_.pixels.foreach_get(a); a = a.reshape(CO, CO, 4)[..., :3]; np.save(os.path.join(OUT, f'sang{i}.npy'), a.astype('f2')); print('sáng', i, np.percentile(a, 99, axis=(0, 1)), flush=True)
    for o in ds: bpy.data.objects.remove(o)
# kênh 0: trời và nắng qua cửa sổ; kênh 1: đèn chùm, đèn tường; kênh 2: trời hắt từ phía người xem
bg.inputs[0].default_value = (1, 0, 0, 1); bg.inputs[1].default_value = .55
l = bpy.data.lights.new('sun', 'SUN'); l.energy = 7; l.angle = .06; l.color = (1, 0, 0); su = bpy.data.objects.new('sun', l); COL.objects.link(su); su.rotation_euler = Vector((-.30, -1, -.62)).to_track_quat('-Z', 'Y').to_euler()
def tam(loc, huong, sx, sy, e, c):
    l = bpy.data.lights.new('a', 'AREA'); l.shape = 'RECTANGLE'; l.size = sx; l.size_y = sy; l.energy = e; l.color = l3(c); o = bpy.data.objects.new('a', l); COL.objects.link(o); o.location = loc; o.rotation_euler = Vector(huong).to_track_quat('-Z', 'Y').to_euler(); return o
ds = [su, tam((0, YS + .45, 3.6), (0, -1, -.12), 3.6, 5, 420, 0), tam((0, YT - 2, 5), (0, 1, -.3), 9, 6, 760, 2)]
ds += [den((1.05 * math.cos(2 * math.pi * (i + .5) / 8), .6 + 1.05 * math.sin(2 * math.pi * (i + .5) / 8), 4.82), 26, 1, .1) for i in range(8)] + [den((s * (RX - 1.48), y, 2.50), 12, 1, .08) for s in (-1, 1) for y in (-3.0, 0, 3.05)]
nuong(0, ds); bg.inputs[1].default_value = 0
for i in range(3): nuong(i + 1, [den(GOC[j]['den'], 34, j % 3, .07) for j in range(i * 3, min(8, i * 3 + 3))])


# ---------- ghi tệp ----------
def ghi(ds, tep, uv=False):
    """đầu tệp: độ dài JSON; mỗi khối: vị trí i16, pháp i8, màu u8, uv u16, chỉ số u32"""
    dau, than = [], b''
    for o in ds:
        me = o.data; me.calc_loop_triangles(); n = len(me.loops); g = lambda c, t, k: (lambda a: (c.foreach_get(*k, a), a)[1])(np.empty(n * t, 'f'))
        vi = np.empty(n, 'i'); me.loops.foreach_get('vertex_index', vi); P = np.empty(len(me.vertices) * 3, 'f'); me.vertices.foreach_get('co', P); P = P.reshape(-1, 3)[vi]
        N = np.empty(n * 3, 'f'); me.corner_normals.foreach_get('vector', N); N = N.reshape(-1, 3); C = np.empty(n * 4, 'f'); me.color_attributes['Col'].data.foreach_get('color', C); C = C.reshape(-1, 4)
        U = np.zeros(n * 2, 'f')
        if uv: me.uv_layers.active.data.foreach_get('uv', U)
        U = U.reshape(-1, 2); lo, hi = P.min(0), P.max(0); k = float(max(hi - lo)) or 1
        them4 = []  # kênh thứ tư: trọng số theo tay (dấu là bên nào) và độ khuất sáng
        for t, d in (('w', 0.), ('ao', 1.)):
            a = np.full(len(me.vertices), d, 'f')
            if t in me.attributes: me.attributes[t].data.foreach_get('value', a)
            them4.append(np.round(a[vi] * (32767 if t == 'w' else 127)).astype('i4')[:, None])
        q = np.concatenate([np.round((P - lo) / k * 32767).astype('i4'), np.round(N * 127).astype('i4'), np.round(C.clip(0, 1) * 255).astype('i4'), np.round(U.clip(0, 1) * 65535).astype('i4'), *them4], 1)
        u, inv = np.unique(q, axis=0, return_inverse=True); inv = inv.ravel(); t = np.empty(len(me.loop_triangles) * 3, 'i'); me.loop_triangles.foreach_get('loops', t); ix = inv[t].astype('<u4')
        p4 = np.zeros((len(u), 4), '<i2'); p4[:, :3] = u[:, :3]; p4[:, 3] = u[:, 12]; n4 = np.zeros((len(u), 4), 'i1'); n4[:, :3] = u[:, 3:6]; n4[:, 3] = u[:, 13]
        cuc = p4.tobytes() + n4.tobytes() + u[:, 6:10].astype('u1').tobytes() + (u[:, 10:12].astype('<u2').tobytes() if uv else b'') + ix.tobytes()
        dau.append(dict(ten=o.name, v=len(u), i=len(ix), o=len(than), lo=lo.tolist(), k=k, uv=uv, at=list(o.get('at', (0, 0, 0))))); than += cuc
    j = json.dumps(dict(khoi=dau, goc=GOC)).encode(); j += b' ' * (-len(j) % 4)
    open(os.path.join(OUT, tep), 'wb').write(struct.pack('<I', len(j)) + j + than); print(tep, sum(d['v'] for d in dau), 'đỉnh', sum(d['i'] for d in dau) // 3, 'tam giác', len(than) // 1024, 'KB', flush=True)
ghi([T], 'canh.bin', True); T.hide_render = True
exec(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'thu.py'), encoding='utf8').read())
