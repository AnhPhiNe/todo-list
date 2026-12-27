"""Ba dáng đèn thả hồ thay cho hộp giấy vuông: h hoa đào năm cánh, t đèn giấy tròn, l lồng đèn lụa. Số 0 màu kem, số 1 màu hồng.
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


for k in W:
    s = clear(); s.cycles.samples = 16 if Q < 500 else 36
    cp = {'h': h_, 't': t_, 'l': l_}[k[0]](int(k[1])); cam(s, 2.35, 34 if k[0] == 'h' else 16, .44); render(s, k, cp, {'h': 80, 't': 14, 'l': 18}[k[0]])
print('XONG')
