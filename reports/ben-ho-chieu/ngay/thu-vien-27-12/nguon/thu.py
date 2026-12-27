GOD = '6e4026'
"""Sáu bạn học, tách theo khớp. Chạy từ dung_canh.py. Mặt nhìn theo +X, gốc ở mặt ghế giữa người."""
def khoi(ten, at, f):
    cu = set(COL.objects); f(); ds = [o for o in COL.objects if o not in cu]; bpy.ops.object.select_all(action='DESELECT')
    for o in ds: o.select_set(True)
    bpy.context.view_layer.objects.active = ds[0]
    if len(ds) > 1: bpy.ops.object.join()
    o = bpy.context.object; o.name = ten; o['at'] = at; return o


def nan(ds, vx=.018):
    """dính thành một khối đất nặn, giữ màu gần nhất"""
    from mathutils.bvhtree import BVHTree
    bpy.ops.object.select_all(action='DESELECT')
    for o in ds: o.select_set(True)
    bpy.context.view_layer.objects.active = ds[0]
    if len(ds) > 1: bpy.ops.object.join()
    o = bpy.context.object; me = o.data; cu = [tuple(me.color_attributes['Col'].data[p.loop_indices[0]].color) for p in me.polygons]; t = BVHTree.FromPolygons([v.co.copy() for v in me.vertices], [tuple(p.vertices) for p in me.polygons])
    a = o.modifiers.new('r', 'REMESH'); a.mode = 'VOXEL'; a.voxel_size = vx; b = o.modifiers.new('s', 'SMOOTH'); b.factor = .6; b.iterations = 10; d = o.modifiers.new('d', 'DECIMATE'); d.ratio = .34
    m2 = bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get())); bpy.data.objects.remove(o); r = them(m2, 'ffffff', smooth=True) if 'Col' not in m2.color_attributes else None
    if r is None: m2.color_attributes.remove(m2.color_attributes['Col']); r = them(m2, 'ffffff', smooth=True)
    c = m2.color_attributes['Col'].data; mv = [cu[t.find_nearest(v.co)[2]] for v in m2.vertices]
    for l in m2.loops: c[l.index].color = mv[l.vertex_index]
    return r


LONG = dict(vit=('f6cf5a', 'f9dc80'), meo=('93a4bd', 'f3eee6'), gau=('a56d43', 'ecd2ac'), raica=('8b6248', 'ead6b8'), tho=('f3ede6', 'fffaf2'), cao=('e58440', 'fbeedd'))
DEN, HONG, SAM, MO = '2a1c1c', 'e79a94', '4a2c22', 'ee8a3a'


def ban_hoc(L):
    lo, sa = LONG[L]; rx, ry, rz = {'gau': (.295, .315, .285), 'raica': (.285, .315, .262), 'vit': (.28, .285, .275)}.get(L, (.28, .295, .275)); V = lambda x, y, z: (x, y, z)
    def tren(y, z, day=0.): return (rx * math.sqrt(max(0, 1 - (y / ry) ** 2 - (z / rz) ** 2)) - day, y, z)
    # thân dài hơn bản cũ, vai xuôi, mặc áo len (nhuộm được: a = 0)
    def than():
        nan([cau((0, 0, .20), (.255, .275, .22), 'ffffff', a=0.), cau((.015, 0, .42), (.195, .220, .22), 'ffffff', a=0.), cau((.02, 0, .58), (.135, .150, .10), 'ffffff', a=0.)])
        ong([(.035 + .125 * math.cos(q), .138 * math.sin(q), .625) for q in [2 * math.pi * i / 14 for i in range(14)]], .040, 'ffffff', True, res=3, a=0.)
        ong([(.262 * math.cos(q), .283 * math.sin(q), .10) for q in [2 * math.pi * i / 18 for i in range(18)]], .030, 'ffffff', True, res=3, a=0.)
        for s in (-1, 1): cau((.20, s * .13, .03), (.20, .095, .09), lo); cau((.40, s * .13, -.04), (.075, .085, .10), MO if L == 'vit' else SAM if L == 'cao' else lo)
        if L == 'cao': ong([(-.20, 0, .10, .06), (-.36, .02, .12, .11), (-.50, .05, .26, .13), (-.54, .06, .42, .10)], .1, lo); cau((-.545, .062, .47), (.092, .092, .125), sa)
        elif L == 'meo': ong([(-.22, 0, .08), (-.40, .03, .06), (-.52, .06, .22), (-.48, .06, .42), (-.54, .05, .52)], .042, lo)
        elif L == 'tho': cau((-.27, 0, .12), (.10, .10, .10), sa)
        elif L == 'vit': ong([(-.22, 0, .14, .10), (-.34, 0, .24, .06), (-.38, 0, .32, .01)], .1, lo)
        else: cau((-.26, 0, .10), (.07, .07, .07), lo)
    def dau():
        cau((0, 0, 0), (rx, ry, rz), lo, sub=4)
        for s in (-1, 1):
            # mắt nhìn xuống trang sách: mí trên phẳng
            x, y, z = tren(s * .118, .005, .008); cau((x, y, z), (.020, .034, .046), DEN, sub=2); cau((x + .017, y + .010, z + .016), (.007, .010, .012), 'fffdf5', sub=1)
            x, y, z = tren(s * .185, -.075, .008); cau((x, y, z), (.018, .042, .028), HONG, (0, 0, s * R(28)), 2)
            ong([tren(s * (.118 + q), .090 + .012 * math.cos(q * 38) - .17 * q, -.004) for q in (-.04, 0, .04)], .0075, SAM if L not in ('tho', 'vit') else 'c9b08a', res=3, bev=2)
        if L == 'vit':
            cau((.285, 0, -.055), (.115, .105, .036), MO, (0, R(8), 0)); cau((.262, 0, -.092), (.085, .078, .024), 'd9702c', (0, R(-8), 0))
            for y, q in ((-.05, .30), (0, .34), (.05, .30)): ong([(0, y * .3, .24, .030), (-.02, y, q, .022), (-.09, y * 1.6, q + .02, .003)], .02, lo)
        else:
            if L == 'cao': xoay([(.15, 0), (.12, .06), (.07, .135), (.03, .165), (.001, .172)], sa, (.20, 0, -.085), (0, R(94), 0), (1, .9, 1)); cau((.372, 0, -.066), (.026, .032, .024), DEN, sub=2); [cau(tren(s * .15, -.115, .028), (.035, .105, .085), sa, (0, 0, s * R(28))) for s in (-1, 1)]
            elif L == 'gau': cau((.255, 0, -.075), (.105, .125, .088), sa); cau((.350, 0, -.036), (.028, .046, .031), DEN, sub=2)
            elif L == 'raica': [cau((.232, s * .070, -.075), (.092, .100, .078), sa) for s in (-1, 1)]; cau((.312, 0, -.028), (.028, .052, .031), DEN, sub=2)
            else: [cau((.262, s * .043, -.080), (.052, .058, .044), sa) for s in (-1, 1)]; cau((.312, 0, -.048), (.017, .025, .018), HONG, sub=2)
            if L in ('meo', 'raica'):
                for s in (-1, 1): [ong([(.28, s * .09, -.07 - k * .03), (.27, s * .20, -.055 - k * .045), (.22, s * .29, -.06 - k * .06)], .0045, 'f3eee6', res=2, bev=1) for k in (0, 1)]
        if L == 'meo': [ong([tren(y * (.8 + .4 * t), .255 - .10 * t, -.004)[:3] + (q,) for t, q in ((0, .007), (.5, .014), (1, .004))], .01, '6f7f97', res=3) for y in (-.065, 0, .065)]
        for s in (-1, 1):
            Q = lambda g, p: dat(p, (R(s * -g), 0, 0))
            if L == 'gau': cau((-.01, s * .225, .215), (.055, .098, .098), lo); cau((.028, s * .222, .208), (.030, .060, .060), sa)
            elif L == 'raica': cau((0, s * .275, .115), (.042, .060, .060), lo); cau((.025, s * .275, .112), (.022, .034, .034), sa)
            elif L in ('meo', 'cao'):
                k = 1 if L == 'meo' else 1.22; xoay([(.120, 0), (.105, .05), (.072, .13), (.035, .195), (.012, .222), (.001, .226)], lo, sc=(.5, 1, k), M=Q(20, (0, s * .160, .165))); xoay([(.075, 0), (.066, .05), (.045, .12), (.022, .172), (.001, .19)], HONG if L == 'meo' else sa, (.034, 0, .015), sc=(.35, 1, k), M=Q(20, (0, s * .160, .165)))
                if L == 'cao': xoay([(.066, .135 * k), (.037, .197 * k), (.014, .226 * k), (.001, .234 * k)], SAM, sc=(.56, 1.06, 1), M=Q(20, (0, s * .160, .165)))
            elif L == 'tho':
                g = 14 if s > 0 else 30; xoay([(.052, -.02), (.068, .05), (.086, .15), (.082, .24), (.055, .315), (.024, .35), (.001, .357)], lo, sc=(.46, 1, .92), M=Q(g, (-.02, s * .115, .205))); xoay([(.030, 0), (.044, .06), (.055, .15), (.050, .23), (.028, .29), (.001, .31)], HONG, (.026, 0, .02), sc=(.3, 1, .92), M=Q(g, (-.02, s * .115, .205)))
    # tay: gốc ở vai, buông theo +X xuống mặt bàn
    def tay(s):
        def f():
            nan([ong([(0, 0, 0, .085), (.10, s * .03, -.12, .080), (.22, -s * .01, -.185, .070)], .08, 'ffffff', a=0.)], .014)
            cau((.275, -s * .025, -.195), (.072, .062, .056), 'f3b94a' if L == 'vit' else SAM if L == 'cao' else lo)
        return f
    return [khoi(L + '.than', (0, 0, 0), than), khoi(L + '.dau', (.045, 0, .845), dau), khoi(L + '.tayp', (.05, -.175, .50), tay(-1)), khoi(L + '.tayt', (.05, .175, .50), tay(1))]


def but(): ong([(.300, .030, -.215), (.255, .012, -.090), (.215, -.004, .020)], .0115, 'e8b04a', res=1, bev=2); cau((.303, .031, -.222), (.010, .010, .016), DEN, sub=1)
def tai_nghe():
    ong([(0, .315 * math.cos(q), .02 + .325 * math.sin(q)) for q in [math.pi * i / 12 for i in range(13)]], .026, 'ffffff', res=4, a=0.)
    for s in (-1, 1): cau((0, s * .300, .0), (.095, .045, .105), 'ffffff', a=0.); cau((0, s * .270, .0), (.080, .040, .090), '2f2a33')
def kinh():
    for s in (-1, 1): ong([(.272, s * .118 + .078 * math.cos(q), .005 + .074 * math.sin(q)) for q in [2 * math.pi * i / 18 for i in range(18)]], .0095, '3a2a2c', True, res=2); ong([(.262, s * .195, .02), (.13, s * .285, .035), (-.03, s * .295, .03)], .008, '3a2a2c', res=3)
    ong([(.276, -.042, .02), (.284, 0, .03), (.276, .042, .02)], .009, '3a2a2c', res=3)
def mu_noi(): xoay([(.215, .155), (.285, .195), (.310, .240), (.285, .290), (.20, .325), (.08, .342), (.001, .345)], 'ffffff', (-.03, .03, .03), (R(8), R(-8), 0), a=0.); ong([(-.03, .0, .36), (-.03, .0, .41)], .015, 'ffffff', a=0.)
def mu_len():
    xoay([(.262, .13), (.262, .20), (.225, .275), (.14, .335), (.05, .358), (.001, .36)], 'ffffff', a=0.); ong([(.272 * math.cos(q), .285 * math.sin(q), .145) for q in [2 * math.pi * i / 20 for i in range(20)]], .036, 'fff6e2', True, res=3); cau((0, 0, .40), (.075, .075, .075), 'fff6e2')
def khan(): ong([(.035 + .150 * math.cos(q), .165 * math.sin(q), .645) for q in [2 * math.pi * i / 14 for i in range(14)]], .055, 'ffffff', True, res=3, a=0.); cau((.18, .07, .53), (.032, .058, .13), 'ffffff', (0, R(-10), 0), a=0.)
TH = [o for L in LONG for o in ban_hoc(L)] + [khoi('do.' + n, (0, 0, 0), f) for n, f in (('but', but), ('tainghe', tai_nghe), ('kinh', kinh), ('noi', mu_noi), ('len', mu_len), ('khan', khan))]
def thuyen():
    b = bmesh.new(); n = 16; g = []
    for i in range(n + 1): u = -1 + 2 * i / n; w = .42 * (1 - abs(u) ** 2.4); d = .30 * (1 - abs(u) ** 3); q = .10 * u * u; g.append([b.verts.new((u * 1.0, w * math.sin(a) * (1 if abs(a) < 1.6 else 1), q + .28 - d * math.cos(a))) for a in [R(-90 + 180 * j / 8) for j in range(9)]])
    for p, q in zip(g, g[1:]):
        for j in range(8): b.faces.new((p[j], p[j + 1], q[j + 1], q[j]))
    bm_ra(b, 'b8553f', True); ong([tuple(r[0].co) if 0 else (-1 + 2 * i / 12, .42 * (1 - abs(-1 + 2 * i / 12) ** 2.4), .10 * (-1 + 2 * i / 12) ** 2 + .28) for i, r in enumerate([g] * 13)] if 0 else [(-1 + 2 * i / 12, .42 * (1 - abs(-1 + 2 * i / 12) ** 2.4), .10 * (-1 + 2 * i / 12) ** 2 + .28) for i in range(13)], .024, 'efe3cd', res=3); ong([(-1 + 2 * i / 12, -.42 * (1 - abs(-1 + 2 * i / 12) ** 2.4), .10 * (-1 + 2 * i / 12) ** 2 + .28) for i in range(13)], .024, 'efe3cd', res=3)
    ong([(0, 0, .05), (0, 0, 1.75)], .022, GOD, res=1)
    for s, x, h in ((1, .72, 1.55), (-1, -.52, 1.35)):
        b = bmesh.new(); G = [[b.verts.new((s * .04 + (x - s * .04) * u * (1 - v), .16 * math.sin(math.pi * u) * (1 - v), .42 + (h - .22) * v)) for u in [i / 6 for i in range(7)]] for v in [j / 8 for j in range(9)]]
        for p, q in zip(G, G[1:]):
            for j in range(6): b.faces.new((p[j], p[j + 1], q[j + 1], q[j]))
        bmesh.ops.remove_doubles(b, verts=b.verts, dist=1e-4); bm_ra(b, 'fff3dc', True)
    cau((-.8, 0, .52), (.06, .06, .08), 'ffe2a4', sub=2)
TH.append(khoi('thuyen', (0, 0, 0), thuyen)); ghi(TH, 'thu.bin')
