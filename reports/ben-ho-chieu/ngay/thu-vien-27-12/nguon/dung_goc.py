"""Góc bàn mình, nhìn thẳng ra cửa sổ. blender -b -P dung_goc.py -- <thư mục ra> [cỡ ảnh sáng]
Dùng lại đồ nghề của dung_canh.py. Ra goc.bin và sang4.npy (đỏ: trời và nắng, lục: đèn bàn, lam: hắt từ phía người xem)."""
import os
_s = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'dung_canh.py'), encoding='utf8').read()
_doan = lambda a, b: _s[_s.index(a):_s.index(b)]
exec(_s[:_s.index('# ---------- thư viện')])
exec("GOS, GO, GOD, GOT = 'cf9f6b', 'b57b4b', '8a5633', '6a4029'\n" + _doan('KHOI = []', 'def ghe_ban'))
rnd.seed(11); YW, MB, GOC = 3.0, .78, []   # tường cửa sổ, mặt bàn
r, z0, zc, rz = 2.75, 1.34, 2.95, .62
cung = [(r * math.cos(math.pi * i / 40), zc + rz * math.sin(math.pi * i / 40)) for i in range(41)]


def tuong():
    b = bmesh.new(); bmesh.ops.create_cube(b, size=1); b.transform(Matrix.Diagonal((13, .4, 6.4, 1))); o = bm_ra(b, 'ffffff', False, dat((0, YW + .2, 2.4)), 0.)
    ps = [(-r, z0), (r, z0)] + cung; b = bmesh.new(); f = [b.verts.new((x, YW - .5, z)) for x, z in ps]; g = [b.verts.new((x, YW + 1, z)) for x, z in ps]; b.faces.new(f); b.faces.new(g[::-1])
    for i in range(len(ps)): j = (i + 1) % len(ps); b.faces.new((f[i], g[i], g[j], f[j]))
    cu = bm_ra(b, 'efe3cd'); x = o.modifiers.new('b', 'BOOLEAN'); x.operation = 'DIFFERENCE'; x.solver = 'EXACT'; x.object = cu; bpy.context.view_layer.objects.active = o; bpy.ops.object.modifier_apply(modifier='b'); bpy.data.objects.remove(cu)
    ong([(-r, YW + .0, z0), *[(x, YW + .0, z) for x, z in cung[::-1]], (r, YW + .0, z0)], .085, GO, res=3)
    for x in (-1.38, 0, 1.38): h = zc + rz * math.sqrt(1 - (x / r) ** 2); hop((x, YW + .12, (z0 + h) / 2), (.065, .08, h - z0), GO, bo=.012)
    hop((0, YW + .12, zc - .10), (2 * r, .08, .06), GO, bo=.012); hop((0, YW - .10, z0 - .03), (2 * r + .5, .62, .10), GO, bo=.03)
    hop((0, YW - .03, .65), (13, .08, 1.2), GO); [hop((-6 + i * .42, YW - .08, .65), (.36, .04, 1.05), 'c08a57', bo=.03) for i in range(29)]
    for s in (-1, 1): ke(Matrix.Translation(((3.15 if s > 0 else -6.2), YW - .22, 1.26)), 3.05, 6)


def ban():
    hop((0, .15, MB - .045), (9.6, 2.9, .09), GO, bo=.03); hop((0, -1.18, MB - .25), (9.2, .08, .34), GOD)
    for i in range(1, 5): hop((0, -1.28 + i * .58, MB + .0008), (9.55, .010, .002), GOD, bo=0)
    M = dat((-.62, .92, MB)) @ Matrix.Diagonal((1.75, 1.75, 1.75, 1)); den_ban(M)
    # sách mở đúng tầm tay
    B = dat((.14, .10, MB), (0, 0, R(-4))) @ Matrix.Diagonal((1.7, 1.7, 1.5, 1)) @ Matrix.Rotation(R(90), 4, 'Z')
    hop((0, 0, .010), (.30, .43, .014), 'b9563f', M=B, bo=.005)
    for t in (-1, 1):
        for q in range(3):
            b = bmesh.new(); g = [[b.verts.new((u * (.28 - q * .004) - .14, t * v * (.200 - q * .003), .014 + q * .005 + .028 * math.sin(math.pi * min(1, v * 1.2)))) for v in [j / 10 for j in range(11)]] for u in (0, 1)]
            for j in range(10): b.faces.new((g[0][j], g[1][j], g[1][j + 1], g[0][j + 1]))
            b.normal_update()
            if b.faces[:][0].normal.z < 0: bmesh.ops.reverse_faces(b, faces=b.faces[:])
            me = bpy.data.meshes.new('t'); b.to_mesh(me); b.free(); me.transform(B); them(me, 'fff6e2' if q == 2 else 'eadfc6', smooth=True)
        for j in range(8): v = .30; w = .13 if j % 4 != 3 else .08; hop((.10 - j * .027, t * .112, .0525), (.0055, w, .0012), 'a8977c', bo=0, M=B)
    ong([(.62, -.02, MB + .022), (.80, -.17, MB + .022), (.98, -.32, MB + .022)], .017, 'e0913f', res=2); cau((.995, -.333, MB + .022), (.016, .016, .012), '3a2a2c', sub=2)
    c = dat((1.12, .72, MB)) @ Matrix.Diagonal((1.9, 1.9, 1.9, 1)); xoay([(.001, 0), (.05, 0), (.058, .02), (.058, .115), (.050, .115), (.048, .02)], '7fb0a8', M=c, n=40); tru((0, 0, .098), .049, .049, .004, '6b3d22', M=c, n=32); ong([(.05, 0, .09), (.095, 0, .085), (.09, 0, .035), (.05, 0, .03)], .010, '7fb0a8', M=c); tru((1.12, .72, MB + .006), .17, .17, .012, 'e8d3a6')
    for j, (w, m) in enumerate(((.62, '3f7571'), (.56, 'dfa94e'), (.58, 'eee0c2'), (.50, 'b9563f'))): cuon(dat((1.98, 1.02, MB + j * .098), (0, 0, rnd.uniform(-.13, .13))), -w / 2, 0, 0, w, .42, .092, m)
    # sách kê cho bạn nhỏ ngồi
    for j, (w, m) in enumerate(((.62, '4c6095'), (.56, 'd07c55'))): cuon(dat((-1.62, .62, MB + j * .072), (0, 0, R(-28 + j * 9))), -w / 2, 0, 0, w, .50, .068, m)
    cay(dat((2.95, .72, MB)), .16, .55, 16)


def bau():
    cay(dat((-2.25, YW - .12, z0 + .02)), .15, .42, 15); cay(dat((2.30, YW - .12, z0 + .02)), .13, .34, 13)
    for j in range(3): cuon(dat((1.42, YW - .12, z0 + .02 + j * .062), (0, 0, rnd.uniform(-.12, .12))), -.20, 0, 0, .40 - j * .03, .26, .058, MAUS[j * 3 + 1])
    # thuyền gỗ nhỏ trên bậu
    c = dat((-1.02, YW - .14, z0 + .03)); ong([(-.17, 0, .07, .020), (-.08, 0, .035, .050), (.05, 0, .035, .052), (.17, 0, .075, .018)], .05, 'b9563f', M=c); ong([(0, 0, .05), (0, 0, .20), (0, 0, .36)], .008, GOD, M=c)
    for s, x in ((1, .15), (-1, -.11)):
        b = bmesh.new(); v = [b.verts.new(p) for p in ((s * .012, 0, .10), (x, 0, .11), (s * .012, 0, .35), (s * .012, -.012, .10), (x, -.012, .11), (s * .012, -.012, .35))]; b.faces.new(v[:3]); b.faces.new(v[3:][::-1]); [b.faces.new((v[i], v[(i + 1) % 3], v[3 + (i + 1) % 3], v[3 + i])) for i in range(3)]; bm_ra(b, 'fff3dc', M=c)
    # dây đèn theo vòm
    day = [(x, YW - .10, z - .10 - .05 * abs(math.sin(i * math.pi / 4))) for i, (x, z) in enumerate(cung)]; ong(day, .007, GOT, res=2, bev=1)
    for i in range(2, 39, 3): x, y, z = day[i]; cau((x, y - .01, z - .045), (.034, .034, .045), 'ffe6ae', sub=2, a=.6)


tuong(); ban(); bau(); dung_sach()
bpy.ops.object.select_all(action='SELECT'); bpy.context.view_layer.objects.active = COL.objects[0]; bpy.ops.object.join(); T = bpy.context.object; T.name = 'goc'; print('mặt', len(T.data.polygons), flush=True)
bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.smart_project(angle_limit=R(66), island_margin=0, area_weight=0); bpy.ops.object.mode_set(mode='OBJECT')
nl = len(T.data.loops); uv = np.empty(nl * 2, 'f'); T.data.uv_layers.active.data.foreach_get('uv', uv); uv = uv.reshape(-1, 2)
for p in T.data.polygons:
    c = p.center; k = 1.9 if c.y < 1.7 and abs(c.x) < 3.3 else .5 if abs(c.x) > 3.1 else 1
    uv[p.loop_start:p.loop_start + p.loop_total] *= k
T.data.uv_layers.active.data.foreach_set('uv', uv.ravel())
bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.uv.select_all(action='SELECT'); bpy.ops.uv.pack_islands(margin=.0012, rotate=True, shape_method='AABB'); bpy.ops.object.mode_set(mode='OBJECT')
exec(_doan("S.render.engine = 'CYCLES'", '# kênh 0:')); exec(_doan('def tam(', 'ds = [su'))
bg.inputs[0].default_value = (1, 0, 0, 1); bg.inputs[1].default_value = .5
l = bpy.data.lights.new('sun', 'SUN'); l.energy = 5; l.angle = .05; l.color = (1, 0, 0); su = bpy.data.objects.new('sun', l); COL.objects.link(su); su.rotation_euler = Vector((-.55, -1, -.62)).to_track_quat('-Z', 'Y').to_euler()
nuong(4, [su, tam((0, YW + .5, 2.5), (0, -1, -.25), 5.2, 2.4, 170, 0), tam((0, -5, 4.2), (0, 1, -.35), 9, 5, 420, 2), den((-.62, .92, MB + .46), 46, 1, .10), den((-.62, .92, MB + 1.0), 10, 1, .12)])
exec(_s[_s.index('# ---------- ghi tệp'):_s.index("ghi([T], 'canh.bin'")]); ghi([T], 'goc.bin', True)
