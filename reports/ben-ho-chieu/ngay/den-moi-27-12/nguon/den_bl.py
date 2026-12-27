"""Ba dáng đèn thả hồ thay cho hộp giấy vuông: h hoa đào năm cánh, t đèn giấy tròn, l lồng đèn lụa, n thuyền gỗ chở đèn ở giữa, c thuyền gỗ treo đèn trên cần tre, s hoa đăng giấy hổ phách vẽ hoa (theo ảnh người dùng gửi 27/12). Số 0 màu kem, số 1 màu hồng.
blender -b -P den_bl.py -- <thư mục ra> <h0,h1,...> <cỡ>   (cần thư mục thuyen-den-nguon qua biến GOC)"""
import os, sys
GOC = os.environ['GOC']
W = sys.argv[sys.argv.index('--') + 2].split(','); Q = int(sys.argv[sys.argv.index('--') + 3])
src = open(os.path.join(GOC, 'vat_bl.py'), encoding='utf-8').read(); src = src[:src.index('for k in W:')]
src = src.replace('os.path.dirname(os.path.abspath(__file__))', 'GOC')
exec(src)
HONG = [((1., .86, .66), (.99, .60, .42), (.72, .12, .12)), ((1., .74, .74), (.93, .34, .42), (1., .90, .80))]


def be(go, r=.52):
    """bè gỗ tròn: các khúc gỗ dài ngắn theo hình tròn"""
    Y = lambda p: tuple(Matrix.Rotation(R(33), 4, 'Z') @ Vector(p))
    for x in (-.40, -.20, 0, .20, .40):
        bpy.ops.mesh.primitive_cylinder_add(radius=.098, depth=2 * math.sqrt(max(.05, (r + .10) ** 2 - x * x)), location=Y((x, 0, .01)), rotation=(R(90), 0, R(33)), vertices=24); bpy.context.object.data.materials.append(go)


def tron(ban, m, mau, n=120, nv=90, hoa=(), canh=0, gan=0, z0=.10, z1=1.10):
    """mặt tròn xoay: ban(t) là bán kính ở độ cao t; canh: số múi; gan: số nan ngang"""
    a1, a2, bo = mau; vs, fs, cs = [], [], []
    for j in range(nv + 1):
        t = j / nv; z = lerp(z0, z1, t)
        for i in range(n):
            a = 2 * math.pi * i / n; r = ban(t)
            if canh:
                k = (a * canh / (2 * math.pi)) % 1 - .5; r *= 1 - .085 * (1 - (2 * abs(k)) ** 2) * math.sin(math.pi * t)
            sh = 1
            if gan:
                g = abs(((t * gan) % 1) - .5) * 2; r *= 1 - .022 * g ** 6; sh = 1 - .16 * g ** 10
            vs.append((r * math.cos(a), r * math.sin(a), z)); c = mix(a2, a1, .22 + .78 * t); w = 0
            for ha, hz, hr in hoa:
                x = ((a - ha + math.pi) % (2 * math.pi) - math.pi) * r; y = z - hz; d = math.hypot(x, y); an = math.atan2(y, x) + ha * 5
                ra = hr * (.62 + .38 * abs(math.cos(an * 2.5)) ** .7); w = max(w, min(1, max(0, (ra - d) / .014)) * (1 if d > hr * .17 else .15))
            cs.append(tuple(q * sh for q in mix(c, bo, w * .95)))
    for j in range(nv):
        for i in range(n): a = j * n + i; b = j * n + (i + 1) % n; fs.append((a, b, b + n, a + n))
    mesh('tron', vs, fs, cs, m)


def vong(r, z, d, m): tube([(r * math.cos(a), r * math.sin(a), z) for a in [2 * math.pi * i / 48 for i in range(49)]], d, m)


def chat():
    return (mat('giay', lambda nt: thin(nt, vcol(nt), .66)), mat('tre', lambda nt: thin(nt, rgb(nt, (.50, .27, .13)), 0)), mat('go', lambda nt: thin(nt, rgb(nt, (.60, .38, .21)), 0)))


def t_(v):
    gi, tr, go = chat(); ban = lambda t: .60 * math.sqrt(max(0, 1 - ((t - .49) / .545) ** 2))
    g = lambda d: R(-90 + d)
    tron(ban, gi, HONG[v], hoa=[(g(-22), .70, .19), (g(34), .50, .14), (g(18), .93, .09), (g(-52), .42, .11), (g(2), .34, .08), (g(66), .80, .10), (g(150), .7, .15)], gan=9, n=160, nv=132, z1=1.0)
    vong(ban(0), .10, .028, tr); vong(ban(1), 1.0, .030, tr); be(go); return (0, 0, .36)


def l_(v):
    gi, tr, go = chat(); ban = lambda t: .17 + .40 * math.sin(math.pi * t ** .86) ** .80
    a1, a2, bo = [((1., .90, .66), (1., .74, .44), (0, 0, 0)), ((1., .56, .50), (.88, .20, .27), (0, 0, 0))][v]
    tron(ban, gi, (a1, a2, bo), canh=10, n=200, z0=.14, z1=1.04)
    for i in range(10):
        a = 2 * math.pi * i / 10; tube([(ban(j / 40) * 1.005 * math.cos(a), ban(j / 40) * 1.005 * math.sin(a), lerp(.14, 1.04, j / 40)) for j in range(41)], .011, tr)
    for z, r in ((.12, .19), (1.06, .19), (1.11, .13)):
        bpy.ops.mesh.primitive_cylinder_add(radius=r, depth=.07, location=(0, 0, z), vertices=40); bpy.context.object.data.materials.append(tr)
    be(go, .44); return (0, 0, .40)


def h_(v):
    """hoa đào: năm cánh rộng, đầu cánh khuyết hình tim, chụm thành chén quanh ngọn nến; một lớp cánh để không giống sen"""
    gi, tr, go = chat()
    lot, giua, goc = [((1., .88, .74), (1., .68, .50), (.90, .28, .20)), ((1., .76, .78), (.97, .48, .56), (.82, .12, .28))][v]
    def canh(ang, L, Wd, e0, e1, cup, sang):
        nu, nv = 41, 44; vs, fs, cs = [], [], []; ca, sa = math.cos(ang), math.sin(ang)
        duong = [(.13, .10)]
        for j in range(nv): e = R(lerp(e0, e1, (j / nv) ** 1.2)); duong.append((duong[-1][0] + math.cos(e) * L / nv, duong[-1][1] + math.sin(e) * L / nv))
        for j in range(nv + 1):
            for i in range(nu):
                u = i / (nu - 1) * 2 - 1; khuyet = 1 - .20 * math.exp(-(u / .17) ** 2) - .30 * abs(u) ** 3.2; v = j / nv * khuyet
                q = v * nv; k = min(nv - 1, int(q)); f = q - k; r = lerp(duong[k][0], duong[k + 1][0], f); z = lerp(duong[k][1], duong[k + 1][1], f); e = R(lerp(e0, e1, v ** 1.2))
                w = Wd * (.16 + .84 * math.sin(math.pi / 2 * min(1, v / .66)) ** .9) * (1 if v < .66 else 1 - .10 * ((v - .66) / .34) ** 2)
                c = cup * w * u * u; pr, pz, pt = r - math.sin(e) * c, z + math.cos(e) * c + .012 * math.sin(v * 8 + u * 4), u * w
                vs.append((pr * ca - pt * sa, pr * sa + pt * ca, pz))
                m = mix(goc, giua, min(1, v / .34)) if v < .34 else mix(giua, lot, min(1, (v - .34) / .5))
                gan = 1 - .10 * (.5 + .5 * math.cos(u * 30)) * (1 - v); cs.append(tuple(min(1, x * gan * sang) for x in m))
        for j in range(nv):
            for i in range(nu - 1): a = j * nu + i; fs.append((a, a + 1, a + nu + 1, a + nu))
        mesh('canh', vs, fs, cs, gi)
    for i in range(5): canh(R(-90 + 72 * i), .92, .56, 20, 62, .30, 1)
    nen = mat('nen', lambda nt: thin(nt, rgb(nt, (1., .90, .70)), .7))
    bpy.ops.mesh.primitive_cylinder_add(radius=.10, depth=.34, location=(0, 0, .28), vertices=32); bpy.context.object.data.materials.append(nen)
    nh = mat('nhuy', lambda nt: thin(nt, rgb(nt, (1., .72, .26)), .5))
    for i in range(14):
        a = 2 * math.pi * i / 14 + .1; r = .22 + .05 * (i % 2); h = .50 + .07 * (i % 3); tube([(.11 * math.cos(a), .11 * math.sin(a), .14), (r * math.cos(a), r * math.sin(a), h)], .008, nh)
        bpy.ops.mesh.primitive_uv_sphere_add(radius=.028, location=(r * math.cos(a), r * math.sin(a), h)); bpy.context.object.data.materials.append(nh)
    bpy.ops.mesh.primitive_cylinder_add(radius=.40, depth=.08, location=(0, 0, .04), vertices=48); bpy.context.object.data.materials.append(go)
    return (0, 0, .62)


def than(Y):
    """thân thuyền như thuyền buồm ban ngày, bỏ buồm, hai đầu cong lên hơn"""
    hu = mat('hull', lambda nt: thin(nt, vcol(nt), 0)); rim = mat('rim', lambda nt: thin(nt, rgb(nt, (.93, .80, .58)), 0))
    L = 1.02; wid = lambda u: .40 * max(0, 1 - abs(u) ** 2.2) ** .80; top = lambda u: .24 + .30 * abs(u) ** 2.6; kl = lambda u: -.16 + .58 * abs(u) ** 3.2
    nu, nv = 70, 28; vs, fs, cs = [], [], []
    for i in range(nu + 1):
        u = i / nu * 2 - 1
        for j in range(nv + 1):
            a = math.pi * j / nv; y = wid(u) * math.copysign(abs(math.cos(a)) ** .62, math.cos(a)); z = lerp(top(u), min(kl(u), top(u) - .02), math.sin(a) ** .8)
            vs.append(Y((u * L, y, z))); e = top(u) - z; c = (.96, .84, .62) if e < .07 else mix((.72, .25, .12), (.50, .13, .07), min(1, e / .4))
            pl = abs(((e - .07) / .095) % 1 - .5) if e > .09 else 0; cs.append(tuple(x * (1 - .22 * max(0, pl * 2 - .74) / .26) for x in c))
    for i in range(nu):
        for j in range(nv): a = i * (nv + 1) + j; fs.append((a, a + 1, a + nv + 2, a + nv + 1))
    mesh('hull', vs, fs, cs, hu); vs, fs, cs = [], [], []
    for i in range(nu + 1):
        u = i / nu * 2 - 1
        for q in (-1, 1): vs.append(Y((u * L * .97, q * wid(u) * .93, top(u) - .08))); cs.append((.74, .48, .27))
    for i in range(nu): fs.append((2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2))
    mesh('deck', vs, fs, cs, hu, False)
    for q in (-1, 1): tube([Y((i / 40 * 2 * L - L, q * wid(i / 20 - 1), top(i / 20 - 1))) for i in range(41)], .026, rim)


def lua(v, o, co):
    """lồng đèn lụa đặt đáy ở o, cao co"""
    gi, tr, go = chat(); ban = lambda t: co * (.19 + .37 * math.sin(math.pi * t ** .9) ** .80); truoc = set(bpy.data.objects)
    a1, a2 = [((1., .88, .62), (1., .68, .36)), ((1., .54, .48), (.90, .20, .26))][v]; z1 = co * .92
    tron(ban, gi, (a1, a2, (0, 0, 0)), canh=8, n=160, nv=70, z0=.03, z1=z1)
    for i in range(8):
        a = 2 * math.pi * (i + .5) / 8; tube([(ban(j / 40) * math.cos(a), ban(j / 40) * math.sin(a), lerp(.03, z1, j / 40)) for j in range(41)], .012, tr)
    for z, r in ((.01, .20), (z1 + .02, .20), (z1 + .07, .13)):
        bpy.ops.mesh.primitive_cylinder_add(radius=r * co, depth=.06, location=(0, 0, z), vertices=40); bpy.context.object.data.materials.append(tr)
    for ob in set(bpy.data.objects) - truoc: ob.location = Vector(ob.location) + Vector(o)
    return (o[0], o[1], o[2] + co * .36)


def n_(v):
    Y = lambda p: tuple(Matrix.Rotation(R(-22), 4, 'Z') @ Vector(p)); than(Y); return lua(v, Y((0, 0, .20)), .98)


def c_(v):
    Y = lambda p: tuple(Matrix.Rotation(R(-22), 4, 'Z') @ Vector(p)); than(Y); tr = chat()[1]
    pt = [Y((-.62 + .74 * math.sin(math.pi / 2 * t) ** 1.6 * .84, 0, .20 + 1.14 * math.sin(math.pi / 2 * min(1, t * 1.12)) - .05 * max(0, t - .8) * 5)) for t in [i / 40 for i in range(41)]]
    tube(pt, .026, tr); q = pt[-1]; tube([q, (q[0], q[1], q[2] - .09)], .010, tr); return lua(v, (q[0], q[1], q[2] - .09 - .80), .78)


def s_(v):
    """hoa đăng: hai lớp cánh giấy cứng đầu nhọn, viền sáng, vẽ hoa đào và lá, ngọn nến thấy rõ (lửa chỉ có ở lớp nến)"""
    gi = mat('giay', lambda nt: thin(nt, vcol(nt), .70)); go = chat()[2]
    goc, giua, dau = [((1., .70, .18), (1., .42, .07), (.82, .15, .02)), ((1., .60, .20), (.95, .27, .09), (.68, .06, .04))][v]
    kem, la, vien = (1., .82, .50), (.42, .13, .02), (1., .80, .36)
    HOA = [(-.02, .64, .15), (.17, .44, .085)]; LA = [(-.19, .60, 2.5), (.15, .70, .7), (-.09, .80, 2.0), (-.15, .42, 2.6), (.05, .47, -.9), (.27, .52, .5)]
    def canh(ang, L, Wd, e0, e1, r0, cup, z0=-.10):
        nu, nv = 81, 110; vs, fs, cs = [], [], []; ca, sa = math.cos(ang), math.sin(ang); dg = [(r0, z0)]
        for j in range(nv): e = R(lerp(e0, e1, j / nv)); dg.append((dg[-1][0] + math.cos(e) * L / nv, dg[-1][1] + math.sin(e) * L / nv))
        for j in range(nv + 1):
            v_ = j / nv; e = R(lerp(e0, e1, v_)); w = Wd * (lerp(.50, 1, math.sin(math.pi / 2 * v_ / .42)) if v_ < .42 else max(.004, max(0, 1 - ((v_ - .42) / .58) ** 1.75) ** .92))
            for i in range(nu):
                u = i / (nu - 1) * 2 - 1; c = cup * w * u * u; pr, pz, pt = dg[j][0] - math.sin(e) * c, dg[j][1] + math.cos(e) * c, u * w
                vs.append((pr * ca - pt * sa, pr * sa + pt * ca, pz)); k = mix(goc, giua, v_ / .45) if v_ < .45 else mix(giua, dau, (v_ - .45) / .55)
                X, Y = u * w, v_ * L; k = mix(k, la, .55 * max(0, 1 - abs(X) / .008) * (1 if v_ < .9 else 0))
                for lx, ly, an in LA:
                    x, y = X - lx * Wd / .42, Y - ly * L; a, b = x * math.cos(an) + y * math.sin(an), -x * math.sin(an) + y * math.cos(an); k = mix(k, la, .75 * min(1, max(0, 1.25 - (a / .062) ** 2 - (b / .022) ** 2) * 3))
                for hx, hy, hr in HOA:
                    x, y = X - hx * Wd / .42, Y - hy * L; q = math.hypot(x, y); an = math.atan2(y, x) + hx * 9; ra = hr * (.60 + .40 * abs(math.cos(an * 2.5)) ** .7)
                    m = min(1, max(0, (ra - q) / .010)); k = mix(k, kem if q > hr * .20 else (.95, .50, .10), m * .95)
                mep = min((1 - abs(u)) * w, (1 - v_) * L * .5); k = mix(k, vien, max(0, 1 - mep / .022)); cs.append(k)
        for j in range(nv):
            for i in range(nu - 1): a = j * nu + i; fs.append((a, a + 1, a + nu + 1, a + nu))
        mesh('canh', vs, fs, cs, gi)
    # lớp ngoài nằm sát mặt nước, lớp trong dựng quanh nến; hai cánh trong phía trước ngắn để thấy lửa
    for i in range(6): canh(R(-90 + 30 + 60 * i), 1.0, .47, 17, 50, .20, .20, -.03)
    for i in range(6): canh(R(-90 + 60 * i), {0: .60, 1: .84, 5: .84}.get(i, 1.02), .43, 46 if i else 38, 80 if i else 74, .24, .32, -.03)
    nen = mat('nen', lambda nt: thin(nt, rgb(nt, (1., .66, .26)), .7))
    bpy.ops.mesh.primitive_cylinder_add(radius=.10, depth=.40, location=(0, 0, .20), vertices=40); bpy.context.object.data.materials.append(nen)
    # mặt nước khoét phần chìm: đường nước cong đúng theo thân hoa
    ho = mat('nuoc', lambda nt: nt.nodes.new('ShaderNodeHoldout').outputs[0]); bpy.ops.mesh.primitive_plane_add(size=8, location=(0, 0, 0)); mn = bpy.context.object; mn.data.materials.append(ho); mn.visible_shadow = False; mn.visible_diffuse = False; mn.visible_transmission = False
    def lua_(nt):
        e = nt.nodes.new('ShaderNodeEmission'); e.inputs[0].default_value = (1, .90, .62, 1); e.inputs[1].default_value = 3; return e.outputs[0]
    ml = mat('lua', lua_); vs, fs = [], []
    for j in range(25):
        t = j / 24; r = .085 * max(0, math.sin(math.pi * t ** .62)) ** .9 if 0 < t < 1 else .001
        for i in range(20): a = 2 * math.pi * i / 20; vs.append((r * math.cos(a) + .012 * math.sin(t * 4), r * math.sin(a), .40 + .44 * t))
    for j in range(24):
        for i in range(20): a, b = j * 20 + i, j * 20 + (i + 1) % 20; fs.append((a, b, b + 20, a + 20))
    mesh('LUA', vs, fs, None, ml).visible_shadow = False
    return (0, 0, .60)


render0 = render


def render(s, k, cp, en):
    """ngọn lửa chỉ hiện ở lớp nến: hai lớp đầu dựng khi đã giấu nó"""
    f = bpy.data.objects.get('LUA')
    if not f: return render0(s, k, cp, en)
    f.hide_render = True; render0(s, k, cp, en); f.hide_render = False
    world(s, 0); a = light('POINT', en, cp, size=.10); s.render.filepath = os.path.join(OUT, k + '_c.png'); bpy.ops.render.render(write_still=True); bpy.data.objects.remove(a)


for k in W:
    s = clear(); s.cycles.samples = 16 if Q < 500 else 36
    cp = {'h': h_, 't': t_, 'l': l_, 'n': n_, 'c': c_, 's': s_}[k[0]](int(k[1])); cam(s, 2.35, {'h': 34, 's': 24}.get(k[0], 16), .44); render(s, k, cp, {'h': 80, 't': 14, 'l': 18, 'n': 16, 'c': 12, 's': 13}[k[0]])
print('XONG')
