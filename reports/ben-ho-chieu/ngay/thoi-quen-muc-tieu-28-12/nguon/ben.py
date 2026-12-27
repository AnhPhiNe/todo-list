"""Bến của một chặng: sàn gỗ nhỏ, cọc, cột treo lồng đèn. blender -b -P ben.py -- <ra> <px> <mẫu>   ra ben-tat.png, ben-sang.png"""
import bpy, sys, os, math, random
from mathutils import Vector
RA, PX, MAU = sys.argv[sys.argv.index('--') + 1:]; random.seed(3)
bpy.ops.wm.read_factory_settings(use_empty=True); s = bpy.context.scene; s.render.engine = 'CYCLES'; s.cycles.samples = int(MAU); s.cycles.use_denoising = True
q = bpy.context.preferences.addons['cycles'].preferences; q.compute_device_type = 'OPTIX'; q.get_devices(); [setattr(d, 'use', True) for d in q.devices]; s.cycles.device = 'GPU'
s.render.film_transparent = True; s.view_settings.view_transform = 'Standard'; s.render.image_settings.color_mode = 'RGBA'; s.render.resolution_x = s.render.resolution_y = int(PX)
w = bpy.data.worlds.new('w'); s.world = w; w.use_nodes = True; bg = w.node_tree.nodes['Background']; bg.inputs[0].default_value = (.55, .62, 1, 1); bg.inputs[1].default_value = .45
def den(kind, loc, e, c, sz):
    l = bpy.data.lights.new('l', kind); l.energy = e; l.color = c
    if kind == 'AREA': l.size = sz
    else: l.shadow_soft_size = sz
    o = bpy.data.objects.new('l', l); o.location = loc
    if kind == 'AREA': o.rotation_euler = (-Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
    s.collection.objects.link(o); return o
den('AREA', (-4, -5, 6), 420, (1, .86, .74), 4); den('AREA', (4, 4, 5), 520, (.70, .76, 1), 4)
def vl(ten, c, r=.7, go=False, ph=0):
    m = bpy.data.materials.new(ten); m.use_nodes = True; nt = m.node_tree; b = nt.nodes['Principled BSDF']; b.inputs['Base Color'].default_value = (*c, 1); b.inputs['Roughness'].default_value = r
    if go:
        t = nt.nodes.new('ShaderNodeTexCoord'); mp = nt.nodes.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value = (1.2, 9, 9); n = nt.nodes.new('ShaderNodeTexNoise'); n.inputs['Scale'].default_value = 3; n.inputs['Detail'].default_value = 6
        r_ = nt.nodes.new('ShaderNodeValToRGB'); e = r_.color_ramp.elements; e[0].color = tuple(x * .45 for x in c) + (1,); e[1].color = tuple(min(1, x * 1.5) for x in c) + (1,); e[0].position = .32; e[1].position = .7
        L = nt.links.new; L(t.outputs['Object'], mp.inputs[0]); L(mp.outputs[0], n.inputs[0]); L(n.outputs[0], r_.inputs[0]); L(r_.outputs[0], b.inputs['Base Color'])
    return m
go = vl('go', (.24, .115, .055), .6, True); toi = vl('toi', (.10, .045, .03), .6, True); dong = vl('dong', (.75, .42, .12), .3); dong.node_tree.nodes['Principled BSDF'].inputs['Metallic'].default_value = 1; day = vl('day', (.55, .38, .22), .9)
def hop(loc, dim, m, rot=0):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc, rotation=(0, 0, rot)); o = bpy.context.object; o.scale = dim; bpy.ops.object.transform_apply(location=False, rotation=False, scale=True); b = o.modifiers.new('b', 'BEVEL'); b.width = .014; b.segments = 3; o.data.materials.append(m); return o
def tru(loc, r, h, m, n=24):
    bpy.ops.mesh.primitive_cylinder_add(radius=r, depth=h, location=loc, vertices=n); o = bpy.context.object; b = o.modifiers.new('b', 'BEVEL'); b.width = .012; b.segments = 2; o.data.materials.append(m); bpy.ops.object.shade_smooth_by_angle(); return o
for i in range(9): hop((-.92 + i * .23, random.uniform(-.02, .02), .30), (.205, 1.30, .055), go, random.uniform(-.012, .012))
for y in (-.46, .46): hop((0, y, .235), (2.0, .10, .09), toi)
for x in (-.86, .86):
    for y in (-.56, .56): h = 1.0 if (x, y) != (-.86, .56) else 1.0; tru((x, y, .12), .062, h, toi); tru((x, y, .635), .072, .035, go)
def ong(p, r, m):
    c = bpy.data.curves.new('d', 'CURVE'); c.dimensions = '3D'; c.bevel_depth = r; c.bevel_resolution = 4; sp = c.splines.new('POLY'); sp.points.add(len(p) - 1)
    for a, b in zip(sp.points, p): a.co = (*b, 1)
    o = bpy.data.objects.new('d', c); s.collection.objects.link(o); c.materials.append(m)
def vong(a, b, k): return [tuple(Vector(a).lerp(Vector(b), t / 16) - Vector((0, 0, k * math.sin(math.pi * t / 16)))) for t in range(17)]
ong(vong((-.86, .56, .58), (.86, .56, .58), .13), .016, day); ong(vong((.86, -.56, .58), (.86, .56, .58), .11), .016, day)
X, Y = -.62, .40; tru((X, Y, 1.22), .048, 1.85, toi); ong([(X, Y, 2.02), (X + .18, Y - .04, 2.16), (X + .42, Y - .09, 2.18), (X + .56, Y - .12, 2.10)], .030, toi); ong([(X + .54, Y - .115, 2.12), (X + .54, Y - .115, 1.96)], .008, dong)
C = Vector((X + .54, Y - .115, 1.64)); V, F = [], []; nu, nv = 96, 40
for j in range(nv + 1):
    t = j / nv; r = .14 + .19 * math.sin(math.pi * t) ** .75
    for i in range(nu): a = 2 * math.pi * i / nu; k = r * (1 - .06 * (1 - abs(math.sin(a * 6)))); V.append((C.x + k * math.cos(a), C.y + k * math.sin(a), C.z - .27 + .54 * t))
for j in range(nv):
    for i in range(nu): a = j * nu + i; b = j * nu + (i + 1) % nu; F.append((a, b, b + nu, a + nu))
me = bpy.data.meshes.new('den'); me.from_pydata(V, [], F); [setattr(p, 'use_smooth', True) for p in me.polygons]; lo = bpy.data.objects.new('den', me); s.collection.objects.link(lo)
g = bpy.data.materials.new('giay'); g.use_nodes = True; nt = g.node_tree; b = nt.nodes['Principled BSDF']; b.inputs['Base Color'].default_value = (.86, .20, .10, 1); b.inputs['Roughness'].default_value = .6; tr = nt.nodes.new('ShaderNodeBsdfTranslucent'); tr.inputs[0].default_value = (1, .42, .16, 1); mx = nt.nodes.new('ShaderNodeMixShader'); mx.inputs[0].default_value = .6
nt.links.new(b.outputs[0], mx.inputs[1]); nt.links.new(tr.outputs[0], mx.inputs[2]); nt.links.new(mx.outputs[0], nt.nodes['Material Output'].inputs[0]); me.materials.append(g)
tru(C + Vector((0, 0, .285)), .15, .05, dong); tru(C - Vector((0, 0, .285)), .15, .05, dong); ong([tuple(C - Vector((0, 0, .31))), tuple(C - Vector((0, 0, .52)))], .020, day)
c = bpy.data.cameras.new('c'); c.type = 'ORTHO'; c.ortho_scale = 2.75; o = bpy.data.objects.new('c', c); e = math.radians(17); d = Vector((.42, -math.cos(e), math.sin(e))).normalized(); t = Vector((0, 0, 1.02)); o.location = t + d * 9; o.rotation_euler = (-d).to_track_quat('-Z', 'Y').to_euler(); s.collection.objects.link(o); s.camera = o
h = bpy.data.materials.new('nuoc'); h.use_nodes = True; nt = h.node_tree; nt.nodes.clear(); a = nt.nodes.new('ShaderNodeHoldout'); b = nt.nodes.new('ShaderNodeOutputMaterial'); nt.links.new(a.outputs[0], b.inputs[0]); bpy.ops.mesh.primitive_plane_add(size=12); p = bpy.context.object; p.data.materials.append(h); p.visible_shadow = False
for ten in ('ben-tat', 'ben-sang'):
    if ten == 'ben-sang': den('POINT', tuple(C), 5.5, (1, .60, .26), .09); den('POINT', tuple(C + Vector((.05, -.45, -.35))), 9, (1, .56, .24), .2)
    s.render.filepath = os.path.join(RA, ten + '.png'); bpy.ops.render.render(write_still=True); print('XONG', ten)
