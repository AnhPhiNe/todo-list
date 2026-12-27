"""Hạc giấy (reports/hac-va-ca-voi) và thuyền Vân Du (reports/van-du) dưới ba lớp sáng của hồ. Tệp gốc chỉ đọc.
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
s.view_settings.view_transform = 'Standard'; s.view_settings.look = 'None'; s.view_settings.exposure = 0; s.cycles.samples = 48; s.cycles.use_denoising = True
def hop():
    v = [o.matrix_world @ Vector(c) for o in vat if o.type in ('MESH', 'CURVE') for c in o.bound_box]; return [min(p[i] for p in v) for i in range(3)], [max(p[i] for p in v) for i in range(3)]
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
bpy.ops.mesh.primitive_plane_add(size=9); p = bpy.context.object; p.data.materials.append(ho); p.visible_shadow = False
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
render(s, LOAI, cp, 0)
# lớp nến: ánh đèn trong lòng vật như bản gốc
world(s, 0)
for o in bpy.data.objects:
    if o.type == 'LIGHT' and o not in den: o.hide_render = True
for m, i, v, f in sang:
    i.default_value = v; [m.node_tree.links.new(x, i) for x in f]
for l in den: l.hide_render = False
s.render.filepath = os.path.join(OUT, LOAI + '_c.png'); bpy.ops.render.render(write_still=True); print('XONG', LOAI, k)
