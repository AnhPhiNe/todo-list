"""Sáu bạn học và tủ đồ, tách theo khớp; màu đánh dấu ff00xx để canh.js nhuộm theo bộ đồ. Chạy từ dung_canh.py. Mặt nhìn theo +X, gốc ở mặt ghế giữa người."""
def khoi(ten, at, f):
    cu = set(COL.objects); f(); ds = [o for o in COL.objects if o not in cu]; bpy.ops.object.select_all(action='DESELECT')
    for o in ds: o.select_set(True)
    bpy.context.view_layer.objects.active = ds[0]
    if len(ds) > 1: bpy.ops.object.join()
    o = bpy.context.object; o.name = ten; o['at'] = at; return o


def nan(ds, vx=.018, giu=.34, muot=10):
    """dính thành một khối đất nặn, giữ màu gần nhất"""
    from mathutils.bvhtree import BVHTree
    bpy.ops.object.select_all(action='DESELECT')
    for o in ds: o.select_set(True)
    bpy.context.view_layer.objects.active = ds[0]
    if len(ds) > 1: bpy.ops.object.join()
    o = bpy.context.object; me = o.data; cu = [tuple(me.color_attributes['Col'].data[p.loop_indices[0]].color) for p in me.polygons]; t = BVHTree.FromPolygons([v.co.copy() for v in me.vertices], [tuple(p.vertices) for p in me.polygons])
    a = o.modifiers.new('r', 'REMESH'); a.mode = 'VOXEL'; a.voxel_size = vx; b = o.modifiers.new('s', 'SMOOTH'); b.factor = .6; b.iterations = muot; d = o.modifiers.new('d', 'DECIMATE'); d.ratio = giu
    m2 = bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get())); bpy.data.objects.remove(o); r = them(m2, 'ffffff', smooth=True) if 'Col' not in m2.color_attributes else None
    if r is None: m2.color_attributes.remove(m2.color_attributes['Col']); r = them(m2, 'ffffff', smooth=True)
    c = m2.color_attributes['Col'].data; mv = [cu[t.find_nearest(v.co)[2]] for v in m2.vertices]
    for l in m2.loops: c[l.index].color = mv[l.vertex_index]
    return r


# tay dựng ở thế dang ngang rồi hòa vào thân; lúc chạy, khớp vai xoay về thế buông (NGHI) hay giơ lên nên da chỉ co giãn vừa phải
NGHI = Vector((.275, 0, -.195)).normalized()
def the_dang(s):
    """từ toạ độ riêng của tay sang chỗ trên thân"""
    return Matrix.Translation((.05, s * .175, .50)) @ NGHI.rotation_difference(Vector((.30, s * .80, -.42)).normalized()).to_matrix().to_4x4()


def trong_so(o):
    """mỗi điểm theo khớp vai bao nhiêu; làm mượt trên lưới để chỗ nối không gãy"""
    me = o.data; w = np.zeros(len(me.vertices), 'f'); P = np.empty(len(w) * 3, 'f'); me.vertices.foreach_get('co', P); P = P.reshape(-1, 3); em = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
    E = np.empty(len(me.edges) * 2, 'i'); me.edges.foreach_get('vertices', E); E = E.reshape(-1, 2); bac = np.bincount(E.ravel(), minlength=len(w)).clip(1)
    for s in (-1, 1):
        S0 = np.array((.05, s * .175, .50)); b = np.array(Vector((.30, s * .80, -.42)).normalized()); q = P - S0; u = q @ b; r = np.linalg.norm(q - u[:, None] * b, axis=1)
        v = (em(-.05, .11, u) * (1 - em(.12, .18, r)) * em(.29, .38, P[:, 2] + 3 * np.maximum(0, np.abs(P[:, 1]) - .27))).astype('f')
        for _ in range(8): t = np.zeros_like(v); np.add.at(t, E[:, 0], v[E[:, 1]]); np.add.at(t, E[:, 1], v[E[:, 0]]); v = .5 * v + .5 * t / bac
        w += s * v
    me.attributes.new('w', 'FLOAT', 'POINT').data.foreach_set('value', w.clip(-1, 1))


def khuat(ds, vat, xa=.26, n=40):
    """độ khuất sáng ở từng điểm, bắn tia vào những khối trong `vat` (kèm chỗ đặt)"""
    from mathutils.bvhtree import BVHTree
    V, F = [], []
    for o, at in vat: k = len(V); V += [v.co + Vector(at) for v in o.data.vertices]; F += [tuple(k + i for i in p.vertices) for p in o.data.polygons]
    t = BVHTree.FromPolygons(V, F); tia = [Vector((math.sqrt(q) * math.cos(i * 2.39996), math.sqrt(q) * math.sin(i * 2.39996), math.sqrt(1 - q))) for i in range(n) for q in [(i + .5) / n]]
    for o, at in ds:
        a = np.ones(len(o.data.vertices), 'f'); tot = np.ones(len(a), 'f')
        for i, v in enumerate(o.data.vertices):
            m = v.normal.to_track_quat('Z', 'Y').to_matrix(); p = v.co + Vector(at) + v.normal * .008; c = 0
            for x in tia:
                h = t.ray_cast(p, m @ x, xa)
                if h[0] is not None:
                    c += (1 - h[3] / xa) ** .7
                    if h[1].dot(m @ x) > 0: tot[i] -= 1 / n
            a[i] = 1 - c / n
        E = np.empty(len(o.data.edges) * 2, 'i'); o.data.edges.foreach_get('vertices', E); E = E.reshape(-1, 2); w = (tot > .6).astype('f') + 1e-4
        for _ in range(6):
            t2 = a * w; w2 = w.copy(); np.add.at(t2, E[:, 0], (a * w)[E[:, 1]]); np.add.at(t2, E[:, 1], (a * w)[E[:, 0]]); np.add.at(w2, E[:, 0], w[E[:, 1]]); np.add.at(w2, E[:, 1], w[E[:, 0]]); a = t2 / w2; w = np.maximum(w, np.minimum(1, w2 * .5) * (w2 > .5))
        o.data.attributes.new('ao', 'FLOAT', 'POINT').data.foreach_set('value', a)


AO, LO, SA, DAM, VAI, TAYAO, THAN, VAID, AOD, QUAN = [f'ff00{i:02x}' for i in range(1, 11)]   # áo, lông, lông nhạt, lông đậm, mũ khăn, tay áo, thân, mũ khăn đậm, áo đậm
DEN, HONG, SAM, MO = '2a1c1c', 'e79a94', '4a2c22', 'ee8a3a'


def ban_hoc(L):
    lo, sa = LO, SA; rx, ry, rz = {'gau': (.295, .315, .285), 'raica': (.285, .315, .262), 'vit': (.28, .285, .275)}.get(L, (.28, .295, .275)); V = lambda x, y, z: (x, y, z)
    def tren(y, z, day=0.): return (rx * math.sqrt(max(0, 1 - (y / ry) ** 2 - (z / rz) ** 2)) - day, y, z)
    # thân dài hơn bản cũ, vai xuôi, mặc áo len (nhuộm được: a = 0)
    def than():
        ds = [cau((0, 0, .20), (.255, .275, .22), THAN), cau((.015, 0, .42), (.195, .220, .22), THAN), cau((.02, 0, .58), (.140, .155, .12), THAN)]
        for s in (-1, 1):
            M = the_dang(s); ds.append(cau((.025, s * .125, .515), (.110, .095, .100), THAN))
            ds.append(ong([(-.09, 0, .05, .085), (0, 0, 0, .088), (.10, s * .012, -.095, .079), (.20, -s * .004, -.160, .064), (.245, -s * .012, -.182, .058)], .08, TAYAO, M=M, res=8, bev=5))
            q = SAM if L == 'cao' else lo; ds += [cau((.292, -s * .020, -.200), (.076, .064, .056), q, (0, R(35), 0), M=M), cau((.262, -s * .072, -.176), (.036, .027, .026), q, (0, R(30), s * R(-35)), 2, M=M)]
        trong_so(nan(ds, .0125, .30, 14))
        if L == 'tho': cau((-.27, 0, .12), (.10, .10, .10), sa)
        elif L in ('gau', 'raica'): cau((-.26, 0, .10), (.07, .07, .07), lo)
    # chân: buông khi ngồi ghế, duỗi ra khi ngồi bệt trên chồng sách ở bàn mình; bàn chân cùng màu thì liền khối
    def chan(duoi):
        def f():
            for s in (-1, 1):
                d = [ong([(.02, s * .10, .07, .10), (.14, s * .13, .065, .102), (.28, s * .155, .055, .086), (.42, s * .170, .055, .070)], .09, QUAN, res=6, bev=4)] if duoi else [cau((.20, s * .13, .03), (.20, .095, .09), QUAN)]
                b = ((.452, s * .176, .088), (.058, .078, .104), (0, R(-14), 0)) if duoi else ((.40, s * .13, -.04), (.075, .085, .10), (0, 0, 0)); q = MO if L == 'vit' else SAM if L == 'cao' else None
                if q: nan(d, .0125, .16, 6); cau(b[0], b[1], q, b[2])
                else: nan(d + [cau(b[0], b[1], QUAN, b[2])], .0125, .16, 8)
        return f
    def duoi():
        if L == 'cao': ong([(0, 0, 0, .06), (-.16, .02, .02, .11), (-.30, .05, .16, .13), (-.34, .06, .32, .10)], .1, lo); cau((-.345, .062, .37), (.092, .092, .125), sa)
        elif L == 'meo': ong([(.02, 0, -.02), (-.18, .03, -.04), (-.30, .06, .12), (-.26, .06, .32), (-.32, .05, .42)], .042, lo)
        else: ong([(.02, 0, 0, .10), (-.10, 0, .10, .06), (-.14, 0, .18, .01)], .1, lo)
    def dau():
        dau0 = [cau((0, 0, 0), (rx, ry, rz), lo, sub=4)]; mom = []
        for s in (-1, 1):
            x, y, z = tren(s * .185, -.075, .008); cau((x, y, z), (.012, .040, .026), HONG, (0, 0, s * R(28)), 3)
            ong([tren(s * (.118 + q), .090 + .012 * math.cos(q * 38) - .17 * q, -.004) for q in (-.04, 0, .04)], .0075, DAM, res=3, bev=2)
        if L == 'vit':
            cau((.285, 0, -.055), (.115, .105, .036), MO, (0, R(8), 0)); cau((.262, 0, -.092), (.085, .078, .024), 'd9702c', (0, R(-8), 0))
            for y, q in ((-.05, .30), (0, .34), (.05, .30)): ong([(0, y * .3, .24, .030), (-.02, y, q, .022), (-.09, y * 1.6, q + .02, .003)], .02, lo)
        else:
            if L == 'cao': nan(dau0 + [xoay([(.112, 0), (.098, .06), (.070, .115), (.044, .150), (.022, .168), (.001, .174)], lo, (.20, 0, -.090), (0, R(90), 0), (.92, 1.05, 1))], .0125, .5, 8); cau((.368, 0, -.072), (.026, .033, .024), DEN, sub=3)   # lông trắng ở mặt tô trong nguoi.ts
            elif L == 'gau': mom = [cau((.252, 0, -.092), (.100, .108, .076), sa, sub=4)]; cau((.342, 0, -.060), (.028, .046, .031), DEN, sub=3)
            elif L == 'raica': mom = [cau((.235, s * .052, -.094), (.086, .080, .066), sa, sub=4) for s in (-1, 1)]; cau((.306, 0, -.048), (.028, .052, .031), DEN, sub=3)
            else: mom = [cau((.262, s * .040, -.080), (.052, .058, .044), sa, sub=4) for s in (-1, 1)]; cau((.312, 0, -.048), (.017, .025, .018), HONG, sub=3)
            if L in ('meo', 'raica'):
                for s in (-1, 1): [ong([(.285, s * .085, -.092 - k * .026, .0036), (.268, s * .165, -.092 - k * .036, .0032), (.215, s * .232, -.106 - k * .046, .0012)], .0045, 'f3eee6', res=2, bev=1) for k in (0, 1)]
        if L == 'meo': [ong([tren(y * (.8 + .4 * t), .255 - .10 * t, -.004)[:3] + (q,) for t, q in ((0, .007), (.5, .014), (1, .004))], .01, DAM, res=3) for y in (-.065, 0, .065)]
    def mat():
        for s in (-1, 1): x, y, z = tren(s * .118, .005, .008); cau((x, y, z - .005), (.020, .034, .046), DEN, sub=3); cau((x + .017, y + .010, z + .011), (.007, .010, .012), 'fffdf5', sub=2)
    def cuoi():
        for s in (-1, 1): ong([(lambda q: (q[0], q[1], q[2] - .005))(tren(s * .118 + .040 * math.cos(g), -.010 + .034 * math.sin(g), -.006)) for g in [math.pi * i / 6 for i in range(7)]], .011, DEN, res=3, bev=2)
    GT = {'gau': (-.01, .185, .165), 'raica': (0, .245, .105), 'meo': (0, .160, .165), 'cao': (0, .160, .165), 'tho': (-.02, .115, .205)}
    def tai(s):
        def f():
            g = GT[L]; Q = lambda a: dat((0, 0, 0), (R(s * -a), 0, 0)); e = lambda x, y, z: (x - g[0], s * (y - g[1]), z - g[2])
            if L == 'gau': cau(e(-.01, .225, .215), (.055, .098, .098), lo); cau(e(.028, .222, .208), (.030, .060, .060), sa)
            elif L == 'raica': cau(e(0, .275, .115), (.042, .060, .060), lo); cau(e(.025, .275, .112), (.022, .034, .034), sa)
            elif L in ('meo', 'cao'):
                k = 1 if L == 'meo' else 1.22; xoay([(.120, 0), (.105, .05), (.072, .13), (.035, .195), (.012, .222), (.001, .226)], lo, sc=(.5, 1, k), M=Q(20)); xoay([(.075, 0), (.066, .05), (.045, .12), (.022, .172), (.001, .19)], HONG if L == 'meo' else sa, (.034, 0, .015), sc=(.35, 1, k), M=Q(20))
                if L == 'cao': xoay([(.066, .135 * k), (.037, .197 * k), (.014, .226 * k), (.001, .234 * k)], SAM, sc=(.56, 1.06, 1), M=Q(20))
            else:
                a = 14 if s > 0 else 30; xoay([(.052, -.02), (.068, .05), (.086, .15), (.082, .24), (.055, .315), (.024, .35), (.001, .357)], lo, sc=(.46, 1, .92), M=Q(a)); xoay([(.030, 0), (.044, .06), (.055, .15), (.050, .23), (.028, .29), (.001, .31)], HONG, (.026, 0, .02), sc=(.3, 1, .92), M=Q(a))
        return f
    r = [khoi(L + '.than', (0, 0, 0), than), khoi(L + '.chan', (0, 0, 0), chan(False)), khoi(L + '.dau', (.045, 0, .845), dau)]
    r += [khoi(L + '.mat', (0, 0, .005), mat), khoi(L + '.cuoi', (0, 0, .005), cuoi)]
    if L in ('vit', 'meo', 'cao'): r.append(khoi(L + '.duoi', {'cao': (-.20, 0, .10), 'meo': (-.22, 0, .08), 'vit': (-.24, 0, .14)}[L], duoi))
    if L != 'vit': r += [khoi(L + ('.taip' if s < 0 else '.tait'), (GT[L][0], s * GT[L][1], GT[L][2]), tai(s)) for s in (-1, 1)]
    # chỗ đặt lúc ngồi, để tính bóng khuất
    cho = {o.name.split('.')[1]: o for o in r}; D = Vector(cho['dau']['at']); nga = [(o, Vector(o['at']) + (D if k in ('taip', 'tait') else Vector())) for k, o in cho.items() if k not in ('mat', 'cuoi')]; khuat(nga, nga)
    dd = khoi(L + '.chanduoi', (0, 0, 0), chan(True)); khuat([(dd, Vector())], [(dd, Vector()), (cho['than'], Vector())]); return r + [dd]


def but(): ong([(.300, .030, -.215), (.255, .012, -.090), (.215, -.004, .020)], .0115, 'e8b04a', res=1, bev=2); cau((.303, .031, -.222), (.010, .010, .016), DEN, sub=1)
def tai_nghe():
    ong([(0, .315 * math.cos(q), .02 + .325 * math.sin(q)) for q in [math.pi * i / 12 for i in range(13)]], .026, VAI, res=4)
    for s in (-1, 1): cau((0, s * .300, .0), (.095, .045, .105), VAI); cau((0, s * .270, .0), (.080, .040, .090), '2f2a33')
def kinh():
    for s in (-1, 1): ong([(.272, s * .118 + .078 * math.cos(q), .005 + .074 * math.sin(q)) for q in [2 * math.pi * i / 18 for i in range(18)]], .0095, '3a2a2c', True, res=2); ong([(.262, s * .195, .02), (.13, s * .264, .035), (-.03, s * .278, .03)], .008, '3a2a2c', res=3)
    ong([(.276, -.042, .02), (.284, 0, .03), (.276, .042, .02)], .009, '3a2a2c', res=3)
def kinh_vuong():
    for s in (-1, 1): ong([(.274, s * .118 + .082 * math.copysign(abs(math.cos(q)) ** .55, math.cos(q)), .005 + .062 * math.copysign(abs(math.sin(q)) ** .55, math.sin(q))) for q in [2 * math.pi * i / 24 for i in range(24)]], .0105, '3a2a2c', True, res=2); ong([(.262, s * .198, .03), (.13, s * .264, .04), (-.03, s * .278, .03)], .008, '3a2a2c', res=3)
    ong([(.278, -.038, .03), (.286, 0, .036), (.278, .038, .03)], .009, '3a2a2c', res=3)
def kinh_ram():
    for s in (-1, 1): cau((.268, s * .118, -.002), (.026, .090, .062), '231d2b', (0, 0, s * R(16)), 3); cau((.291, s * .118 - .03, .022), (.006, .022, .010), '6f6a86', (0, 0, s * R(16)), 1); ong([(.252, s * .200, .02), (.13, s * .264, .035), (-.03, s * .278, .03)], .010, '231d2b', res=3)
    ong([(.282, -.045, .02), (.290, 0, .026), (.282, .045, .02)], .012, '231d2b', res=3)
def vien(z, a, b, r, mau, x=0., n=20): return ong([(x + a * math.cos(q), b * math.sin(q), z) for q in [2 * math.pi * i / n for i in range(n)]], r, mau, True, res=3)
def no_hoa(M, k=1.):
    for s in (-1, 1): cau((0, s * .085 * k, .012 * k), (.030 * k, .078 * k, .058 * k), VAI, (R(s * 14), 0, 0), M=M)
    cau((.012 * k, 0, 0), (.030 * k, .030 * k, .034 * k), VAID, M=M)
def mu_noi(): xoay([(.215, .155), (.285, .195), (.310, .240), (.285, .290), (.20, .325), (.08, .342), (.001, .345)], VAI, (-.03, .03, .03), (R(8), R(-8), 0)); ong([(-.03, .0, .36), (-.03, .0, .41)], .015, VAI)
def mu_len():
    xoay([(.262, .13), (.262, .20), (.225, .275), (.14, .335), (.05, .358), (.001, .36)], VAI); vien(.145, .272, .285, .036, 'fff6e2'); cau((0, 0, .40), (.075, .075, .075), 'fff6e2')
def mu_ngu():
    xoay([(.262, .13), (.262, .19), (.235, .26), (.18, .33), (.13, .385), (.10, .42)], VAI); ong([(0, 0, .30, .185), (0, .03, .40, .128), (-.01, .12, .475, .088), (-.02, .24, .455, .052), (-.02, .33, .385, .030)], .1, VAI); vien(.145, .272, .285, .036, 'fff6e2'); cau((-.02, .345, .345), (.062, .062, .062), 'fff6e2')
def non_la():
    # một vỏ kín để mặt trong không bị khuyết khi ngửa đầu
    o = xoay([(.001, .455), (.15, .378), (.30, .278), (.470, .158), (.485, .160), (.30, .300), (.15, .400), (.03, .470), (.001, .478)], 'e8cb8c', n=36); me = o.data; c = me.color_attributes['Col'].data
    for q in me.polygons:
        if q.normal.z < 0:
            for l in q.loop_indices: c[l].color = (*hexs('c9a563'), 1)
    for r, z in ((.482, .163), (.39, .234), (.30, .302), (.21, .362), (.12, .421)): vien(z, r, r, .006 if r < .48 else .010, 'b98f4c', n=24)
def no_cai(): no_hoa(dat((.10, .135, .262), (R(-24), R(18), R(8))), 1.05)
def vong_hoa():
    vien(.155, .262, .278, .016, '5f8f55')
    for i in range(16):
        q = 2 * math.pi * i / 16; x, y, z = .275 * math.cos(q), .290 * math.sin(q), .160 + .010 * (i % 2); m = ('f3a0b4', 'fff3dc', 'f0a24a')[i % 3]
        for j in range(5): g = 2 * math.pi * j / 5; cau((x + .012 * math.cos(q) - .024 * math.cos(g) * math.sin(q), y + .012 * math.sin(q) + .024 * math.cos(g) * math.cos(q), z + .024 * math.sin(g)), (.019, .019, .019), m, sub=1)
        cau((x + .028 * math.cos(q), y + .028 * math.sin(q), z), (.012, .012, .012), 'e8b04a', sub=1)
def qua_quyt(): cau((.02, 0, .335), (.092, .092, .078), 'ef8f33'); ong([(.02, 0, .40), (.022, .004, .435)], .008, '6b4a2a', res=2); cau((.022, .040, .425), (.020, .045, .010), '5f8f55', (R(18), 0, 0), 2)
def khan(): ong([(.035 + .150 * math.cos(q), .165 * math.sin(q), .645) for q in [2 * math.pi * i / 14 for i in range(14)]], .055, VAI, True, res=3); cau((.18, .07, .53), (.032, .058, .13), VAI, (0, R(-10), 0)); cau((.205, .07, .43), (.033, .059, .022), VAID, (0, R(-10), 0), 2)
def matT(y, z):
    """mặt trước của thân ở (y, z)"""
    r = [c + a * math.sqrt(k) for c, a, b, h, z0 in ((0, .255, .275, .22, .20), (.015, .195, .220, .22, .42), (.02, .135, .150, .10, .58)) for k in [1 - (y / b) ** 2 - ((z - z0) / h) ** 2] if k > 0]; return max(r) if r else .1
def no_co(): no_hoa(dat((.205, 0, .590), (0, R(-14), 0)), .95)
def day_trang(): ong([(.205, 0, .520), (.17, .10, .600), (.03, .155, .655), (-.10, .08, .665), (-.10, -.08, .665), (.03, -.155, .655), (.17, -.10, .600)], .008, '6b4a2a', True, res=3); x = matT(0, .48) + .020; ong([(x, .040 * math.cos(g), .485 + .040 * math.sin(g), .017 * math.sin((g - R(110)) / R(250) * math.pi) + .003) for g in [R(110 + 250 * i / 10) for i in range(11)]], .012, 'f4cd62', res=3)
def ao_len(): vien(.625, .125, .138, .040, AO, .035, 14); vien(.105, .250, .270, .024, AO, n=22)
def ao_mua():
    vien(.612, .140, .155, .062, AO, .030, 16); vien(.095, .252, .272, .024, AO, n=22); ong([(matT(0, z) + .004, 0, z) for z in [.12 + .05 * i for i in range(9)]], .009, AOD, res=3)
    for z in (.20, .32, .44): cau((matT(.035, z) + .010, .035, z), (.012, .022, .022), 'fff3dc', sub=2)
def ao_yem():
    b = bmesh.new(); n = 10; ds = []
    for day in (.020, -.010): ds.append([[b.verts.new((matT(y, z) + day, y, z)) for y in [-.115 + .23 * i / n for i in range(n + 1)]] for z in [.24 + .235 * j / n for j in range(n + 1)]])
    for g in ds:
        for j in range(n):
            for i in range(n): b.faces.new((g[j][i], g[j][i + 1], g[j + 1][i + 1], g[j + 1][i]))
    vien0 = [(0, i) for i in range(n)] + [(j, n) for j in range(n)] + [(n, i) for i in range(n, 0, -1)] + [(j, 0) for j in range(n, 0, -1)]
    for a, c in zip(vien0, vien0[1:] + vien0[:1]): b.faces.new((ds[0][a[0]][a[1]], ds[0][c[0]][c[1]], ds[1][c[0]][c[1]], ds[1][a[0]][a[1]]))
    bm_ra(b, AO, True); vien(.258, .232, .252, .016, AOD, n=18)
    ong([(matT(q, .30) + .022, q, .30 + .10 * (1 if abs(q) < .05 else .92)) for q in (-.055, -.03, 0, .03, .055)], .006, AOD, res=2)
    for s in (-1, 1): ong([(matT(s * .095, .455) + .018, s * .095, .455), (.165, s * .108, .580), (.05, s * .112, .668), (-.10, s * .105, .600), (-.20, s * .09, .44), (-.245, s * .08, .27)], .021, AO, res=5); cau((matT(s * .093, .445) + .030, s * .093, .445), (.012, .022, .022), 'f2c14e', sub=2)


def co_tay(s, day, r):
    """cổ tay áo, theo toạ độ riêng của tay"""
    def f(): c, h = Vector((.232, -s * .010, -.176)), Vector((.80, -s * .10, -.45)).normalized(); a = h.orthogonal().normalized(); b = h.cross(a); ong([tuple(c + r * (a * math.cos(q) + b * math.sin(q))) for q in [2 * math.pi * i / 14 for i in range(14)]], day, AO, True, res=3)
    return f


def sach_nho():
    """sách mở đặt trên lòng, mặt giấy ngửa lên phía mặt"""
    M = dat((.405, 0, .235), (0, R(-50), 0))
    for t in (-1, 1):
        N = M @ dat((0, 0, 0), (R(t * 13), 0, 0)); hop((0, t * .092, 0), (.215, .184, .012), 'b9563f', M=N, bo=.004); hop((0, t * .088, .015), (.196, .168, .018), 'fff6e2', M=N, bo=.005)
        for j in range(5): hop((.062 - j * .031, t * .090, .0248), (.006, .115 if j < 4 else .07, .001), 'b9ab8f', bo=0, M=N)


BO = dict(but=but, sachnho=sach_nho, tayplen=co_tay(-1, .021, .056), taytlen=co_tay(1, .021, .056), taypmua=co_tay(-1, .015, .064), taytmua=co_tay(1, .015, .064), tai=tai_nghe, tron=kinh, vuong=kinh_vuong, ram=kinh_ram, noi=mu_noi, len=mu_len, ngu=mu_ngu, la=non_la, no=no_cai, hoa=vong_hoa, quyt=qua_quyt, khan=khan, nocol=no_co, trang=day_trang, aolen=ao_len, aomua=ao_mua, aoyem=ao_yem)
TH = [o for L in ('vit', 'meo', 'gau', 'raica', 'tho', 'cao') for o in ban_hoc(L)] + [khoi('do.' + n, (0, 0, 0), f) for n, f in BO.items()]
ghi(TH, 'thu.bin')
