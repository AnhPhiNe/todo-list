"""Nguyệt Liên (mô hình của Codex, reports/hoa-dang/Nguyet-Lien.blend) dưới ba lớp sáng của hồ.
blender -b Nguyet-Lien.blend --disable-autoexec -P nguyet_bl.py -- <ra> k0 <cỡ> <góc ngẩng> <nghiêng cánh>   (cần GOC như den_bl.py)"""
import os, sys, bpy
A = sys.argv[sys.argv.index('--') + 1:]
GOC = os.environ['GOC']
src = open(os.path.join(GOC, 'vat_bl.py'), encoding='utf-8').read(); src = src[:src.index('for k in W:')]
src = src.replace('os.path.dirname(os.path.abspath(__file__))', 'GOC'); W = [A[1]]; Q = int(A[2])
exec(src)
from mathutils import Matrix, Vector
s = bpy.context.scene
GIU = ('01   Phù dung', '02   Lưu ly', '03   Hoàng tâm', 'Tim sen', 'Đế men ngọc')
giu = [o for c in bpy.data.collections if c.name.startswith(GIU) for o in c.all_objects if o.type != 'LIGHT']
for o in list(bpy.data.objects):
    if o not in giu: bpy.data.objects.remove(o, do_unlink=True)
s.use_nodes = False if hasattr(s, 'use_nodes') else None
s.render.use_compositing = False; s.compositing_node_group = None
s.render.engine = 'CYCLES'; s.render.film_transparent = True; s.render.resolution_x = s.render.resolution_y = Q; s.render.resolution_percentage = 100
s.render.image_settings.file_format = 'PNG'; s.render.image_settings.color_mode = 'RGBA'; s.view_settings.view_transform = 'Standard'; s.view_settings.look = 'None'; s.view_settings.exposure = 0
s.cycles.samples = 40; s.cycles.use_denoising = True
# trên hồ đèn chỉ rộng 60 đến 180 điểm ảnh: bỏ hạt, nhị và gân li ti kẻo thành nhiễu; nến và lửa to hơn cho dễ thấy
for o in list(giu):
    if o.name.startswith(('Tơ nhị', 'Phấn hoa', 'Gân lá', 'Viền hạt', 'Ngọc mắt', 'Khảm', 'Đinh tán', 'Chén nến', 'Bấc', 'Gờ nổi.0')): giu.remove(o); bpy.data.objects.remove(o, do_unlink=True)
R0 = max((o.matrix_world @ Vector(c)).xy.length for o in giu for c in o.bound_box if o.type == 'MESH' and o.name.startswith('Cánh'))
k = 1.12 / R0; M = Matrix.Translation((0, 0, float(A[4]))) @ Matrix.Diagonal((k, k, k * float(A[5]), 1))
for o in giu:
    if o.parent is None: o.matrix_world = M @ o.matrix_world
bpy.context.view_layer.update()
chan = (M @ Vector((0, 0, 1.36))).z
to = Matrix.Translation((0, 0, chan)) @ Matrix.Diagonal((1.75, 1.75, .92, 1)) @ Matrix.Translation((0, 0, -chan))
sang = bpy.data.materials.new('lua'); sang.use_nodes = True; nt = sang.node_tree; nt.nodes.clear(); a = nt.nodes.new('ShaderNodeEmission'); a.inputs[0].default_value = (1, .90, .62, 1); a.inputs[1].default_value = 3
b = nt.nodes.new('ShaderNodeOutputMaterial'); nt.links.new(a.outputs[0], b.inputs[0])
for o in giu:
    if o.name.startswith('Ánh lửa'): o.matrix_world = to @ o.matrix_world; o.data.materials.clear(); o.data.materials.append(sang)
ho = bpy.data.materials.new('nuoc'); ho.use_nodes = True; nt = ho.node_tree; nt.nodes.clear(); a = nt.nodes.new('ShaderNodeHoldout'); b = nt.nodes.new('ShaderNodeOutputMaterial'); nt.links.new(a.outputs[0], b.inputs[0])
bpy.ops.mesh.primitive_plane_add(size=9); p = bpy.context.object; p.data.materials.append(ho); p.visible_shadow = False
for m in bpy.data.materials:
    # vật liệu gốc tự phát sáng cho ảnh đêm; ở hồ ánh sáng do ba lớp trời, nắng, nến quyết định
    if m.use_nodes and not m.name.startswith('Lửa'):
        for n in m.node_tree.nodes:
            if n.type == 'BSDF_PRINCIPLED':
                for l in list(n.inputs['Emission Strength'].links): m.node_tree.links.remove(l)
                n.inputs['Emission Strength'].default_value = 0
lua = [o for o in giu if o.name.startswith('Ánh lửa')]
cam(s, 2.35, float(A[3]), .44)
cp = tuple(M @ Vector((0, 0, 1.85)))
for o in lua: o.hide_render = True
render(s, W[0], cp, 60)
for o in lua: o.hide_render = False; o.visible_shadow = False
world(s, 0); l = light('POINT', 48, cp, size=.12); s.render.filepath = os.path.join(OUT, W[0] + '_c.png'); bpy.ops.render.render(write_still=True)
print('XONG')
