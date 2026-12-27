"""Mười sáu nhịp vỗ cánh của hạc (lúc bay lên trời), cùng khung hình với vat_ho.py. blender ... -P hac_bay.py -- <ra> hac <cỡ> <từ> <tới>
Hạc giấy (reports/hac-va-ca-voi) và thuyền Vân Du (reports/van-du) dưới ba lớp sáng của hồ. Tệp gốc chỉ đọc.
blender -b <tệp>.blend --disable-autoexec -P vat_ho.py -- <ra> <hac|thuyen> <cỡ>   (cần GOC)"""
import os, sys, bpy
A = sys.argv[sys.argv.index('--') + 1:]; GOC = os.environ['GOC']
src = open(os.path.join(GOC, 'vat_bl.py'), encoding='utf-8').read(); src = src[:src.index('for k in W:')].replace('os.path.dirname(os.path.abspath(__file__))', 'GOC')
exec(src)
from mathutils import Matrix, Vector
LOAI, Q = A[1], int(A[2]); s = bpy.context.scene; HAC = LOAI == 'hac'
mat_nuoc = bpy.data.objects['Mặt nước' if HAC else 'Làn nước']; z0 = mat_nuoc.matrix_world.translation.z; print('NUOC', z0, [tuple(round(x, 2) for x in mat_nuoc.matrix_world @ Vector(c)) for c in mat_nuoc.bound_box][::6])
NHOM = ('Chủ thể',) if HAC else (*(('Bạn đồng hành',) if 'vit' in A else ()), 'Cột buồm', 'Hai buồm', 'Thân thuyền', 'Đèn & la bàn')
giu = {o for c in bpy.data.collections if c.name.startswith(NHOM) for o in c.all_objects}
DEN = ('Tim đèn', 'Hắt nếp', 'Đèn đuôi thuyền')
giu |= {o for o in bpy.data.objects if o.type == 'LIGHT' and o.name in DEN}; giu -= {o for o in giu if o.type == 'LIGHT' and o.name not in DEN}
for o in list(bpy.data.objects):
    if o not in giu: bpy.data.objects.remove(o, do_unlink=True)
den = [o for o in giu if o.type == 'LIGHT']; vat = [o for o in giu if o.type != 'LIGHT']
s.render.use_compositing = False; s.compositing_node_group = None; s.render.engine = 'CYCLES'; s.render.film_transparent = True
s.render.resolution_x = s.render.resolution_y = Q; s.render.resolution_percentage = 100; s.render.image_settings.file_format = 'PNG'; s.render.image_settings.color_mode = 'RGBA'
s.view_settings.view_transform = 'Standard'; s.view_settings.look = 'None'; s.view_settings.exposure = 0; s.cycles.samples = 24; s.cycles.use_denoising = True
def hop():
    v = [o.matrix_world @ Vector(c) for o in vat if o.type in ('MESH', 'CURVE') for c in o.bound_box]; return [min(p[i] for p in v) for i in range(3)], [max(p[i] for p in v) for i in range(3)]
import math
CANH = [o for o in giu if o.name.split('.')[0] in ('Cánh lớn', 'Mép cánh', 'Viền đào', 'Chỉ', 'Nhụy', 'Vệt sao')]
def tam(o): v = [o.matrix_world @ Vector(c) for c in o.bound_box]; return sum(p.y for p in v) / 8
def ve(goc):
    for ben in (-1, 1):
        g = Vector((-.88, .24 * ben, .78)); X = Matrix.Translation(g) @ Matrix.Rotation(goc * ben, 4, Vector((1.82, -.02 * ben, .03)).normalized()) @ Matrix.Translation(-g)
        for o in CANH:
            if TAM[o] * ben > 0: o.matrix_world = NEN @ X @ G0[o]
TAM = {o: tam(o) for o in CANH}; G0 = {o: o.matrix_world.copy() for o in CANH}
rz = Matrix.Rotation(-.27, 4, 'Z')
for o in giu:
    if o.parent is None: o.matrix_world = rz @ o.matrix_world
bpy.context.view_layer.update(); lo, hi = hop(); print('HOP', lo, hi)
RONG = 1.86 if HAC else 1.98; k = RONG / (hi[0] - lo[0]); M = Matrix.Diagonal((k, k, k, 1)) @ Matrix.Translation((-(lo[0] + hi[0]) / 2, -(lo[1] + hi[1]) / 2, -z0))
for o in giu:
    if o.parent is None: o.matrix_world = M @ o.matrix_world
bpy.context.view_layer.update()
for l in den: l.data.energy *= k * k; l.data.shadow_soft_size *= k
ho = bpy.data.materials.new('nuoc'); ho.use_nodes = True; nt = ho.node_tree; nt.nodes.clear(); a = nt.nodes.new('ShaderNodeHoldout'); b = nt.nodes.new('ShaderNodeOutputMaterial'); nt.links.new(a.outputs[0], b.inputs[0])
cam(s, 2.35, 15, .56 if HAC else .60)
# lớp trời và lớp nắng: tắt mọi thứ tự phát sáng
sang = []
# trên hồ thuyền chỉ rộng 60 đến 180 điểm ảnh: buồm trắng ngà sáng hơn, gỗ ấm hơn để tách khỏi nước
for ten, he in (() if HAC else (('Lụa ngà', 1.5), ('Lụa lam', 1.7), ('Gỗ gụ', 2.6), ('Óc chó', 2.6), ('Sơn mài xanh ngọc', 1.7), ('Gỗ mật ong', 1.4), ('Lông tơ', (1.12, 1.30, 2.1)))):
    m = bpy.data.materials.get(ten)
    for n in m.node_tree.nodes if m else ():
        if n.type == 'BSDF_PRINCIPLED':
            i = n.inputs['Base Color']; nt = m.node_tree; t = nt.nodes.new('ShaderNodeVectorMath'); t.operation = 'MULTIPLY'; t.inputs[1].default_value = he if isinstance(he, tuple) else (he,) * 3
            if i.links: nt.links.new(i.links[0].from_socket, t.inputs[0])
            else: t.inputs[0].default_value = i.default_value[:3]
            c = nt.nodes.new('ShaderNodeVectorMath'); c.operation = 'MINIMUM'; c.inputs[1].default_value = (.94, .92, .86); nt.links.new(t.outputs[0], c.inputs[0]); nt.links.new(c.outputs[0], i)
for m in bpy.data.materials:
    if not m.use_nodes: continue
    for n in m.node_tree.nodes:
        if n.type == 'BSDF_PRINCIPLED':
            i = n.inputs['Emission Strength']; sang.append((m, i, i.default_value, [l.from_socket for l in i.links])); [m.node_tree.links.remove(l) for l in list(i.links)]; i.default_value = 0
for l in den: l.hide_render = True
cp = tuple(M @ rz @ Vector((0, 0, .61))) if HAC else tuple(den[0].matrix_world.translation)
NEN = M @ rz; the = s.world; den_phu = [o for o in bpy.data.objects if o.type == 'LIGHT' and o not in den]
def nen(bat):
    for m, i, v, f in sang:
        if bat:
            i.default_value = v; [m.node_tree.links.new(x, i) for x in f]
        else: [m.node_tree.links.remove(l) for l in list(i.links)]; i.default_value = 0
    for l in den: l.hide_render = not bat
for f in range(int(A[3]), int(A[4])):
    # cánh giương cao (+12 độ) tới hạ dưới thân (-62 độ); nhịp 0 là cao nhất
    ve(math.radians(-25 + 37 * math.cos(math.pi * f / 15))); bpy.context.view_layer.update()
    for o in [o for o in bpy.data.objects if o.type == 'LIGHT' and o not in den]: bpy.data.objects.remove(o)
    nen(False); render(s, f'bay{f:02d}', cp, 0); world(s, 0)
    for o in bpy.data.objects:
        if o.type == 'LIGHT' and o not in den: o.hide_render = True
    nen(True); s.render.filepath = os.path.join(OUT, f'bay{f:02d}_c.png'); bpy.ops.render.render(write_still=True)
print('XONG')
