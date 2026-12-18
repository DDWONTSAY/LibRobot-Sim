"""Import FreeCAD tessellation in an isolated Blender background process."""
import bpy, bmesh, json, sys
from pathlib import Path
from math import radians
from mathutils import Vector

assert bpy.app.background
out = Path(sys.argv[-1]).resolve()
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.engine = 'CYCLES'
scene.cycles.samples = 12
scene.cycles.use_denoising = True
scene.render.resolution_x, scene.render.resolution_y = 1280, 880
scene.render.resolution_percentage = 100
scene.world = bpy.data.worlds.new('Softbox')
scene.world.color = (.38,.42,.55)

def material(name, color):
    mat = bpy.data.materials.new(name)
    if not mat.node_tree:
        mat.use_nodes = True
    bsdf = next(n for n in mat.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    rgb = tuple((((color >> i) & 255)/255)**2.2 for i in (16,8,0))
    mat.diffuse_color = (*rgb,1)
    bsdf.inputs['Base Color'].default_value = (*rgb,1)
    bsdf.inputs['Roughness'].default_value = .32
    bsdf.inputs['Metallic'].default_value = .65 if name in ('steel','joint') else .15
    return mat

spec = json.loads((out/'hand.json').read_text())
palette = spec['palette']
arm = spec.get('withArm')
mats = {k:material(k,v) for k,v in palette.items()}

def create(name, data, parent=None):
    obj = bpy.data.objects.new(name, data)
    scene.collection.objects.link(obj)
    obj.parent = parent
    return obj

poses = [('open',-.119,46),('grasp',.119,62)] if arm else [('open',-.093,-17),('grasp',.093,74)]
if arm:
    scene.render.resolution_x, scene.render.resolution_y = 1120, 1280
full = spec.get('full')
if full:
    poses = [('open',-.296,46),('grasp',.329,-64)]
    scene.render.resolution_x, scene.render.resolution_y = 1400, 1450
torso = spec.get('torso')
if torso:
    poses = [('neutral',-.262,22),('turn',.262,185)]
    scene.render.resolution_x, scene.render.resolution_y = 1600, 1040
legs = spec.get('legs')
if legs:
    poses = [('stand',-.322,32),('squat',.26,66)]
    scene.render.resolution_x, scene.render.resolution_y = 1640, 1340
head = spec.get('head')
if head:
    poses = [('front',-.161,24),('rear',.151,185)]
    scene.render.resolution_x, scene.render.resolution_y = 1440, 850
for pose, x, yaw in poses:
    base = create(pose, None)
    base.location = (x,0,0)
    base.rotation_euler = (radians(90),0,radians(yaw))
    links = {}
    for link in json.loads((out/(pose+'.json')).read_text()):
        name = pose + '.' + link['name']
        obj = create(name,None,links.get(link['parent'],base))
        links[link['name']] = obj
        obj.empty_display_size = .006
        obj.location = Vector(link['position'])*.001
        a,b,c,d = link['rotation']
        obj.rotation_mode = 'QUATERNION'
        obj.rotation_quaternion = (d,a,b,c)
        for color, vertices, triangles in link['parts']:
            data = bpy.data.meshes.new(color)
            data.from_pydata([Vector(v)*.001 for v in vertices],[],triangles)
            bm = bmesh.new()
            bm.from_mesh(data)
            bmesh.ops.remove_doubles(bm,verts=list(bm.verts),dist=1e-7)
            for f in bm.faces:
                f.smooth=True
            bm.normal_update()
            for edge in bm.edges:
                edge.smooth = edge.calc_face_angle(3.14)<.52
            bm.to_mesh(data)
            bm.free()
            data.materials.append(mats[color])
            create(name+'.'+color,data,obj)
    if pose=='grasp':
        bpy.ops.mesh.primitive_uv_sphere_add(segments=64,ring_count=32,radius=.029)
        ball=bpy.context.object
        ball.name='Grip reference 58 mm'
        ball.parent=links['Palm']
        ball.location=(0,-.125,0)
        ball.data.materials.append(material('Grip',0xf8b332))
        bpy.ops.object.shade_smooth()

target=Vector((0,0,-.203 if arm else -.082))
if full:
    target=Vector((.017,0,-.32))
if torso:
    target=Vector((0,0,.204))
if legs:
    target=Vector((0,0,.48))
if head:
    target=Vector((0,0,.107))
def aim(obj,point):
    obj.location=point
    obj.rotation_euler=(target-obj.location).to_track_quat('-Z','Y').to_euler()

camera=create('Inspection',bpy.data.cameras.new('Orthographic'))
camera.data.type='ORTHO'
camera.data.ortho_scale=.62 if arm else .38
camera.data.clip_start=.01
if head:
    camera.data.ortho_scale=.69
    aim(camera,(0,-1.2,.235))
elif legs:
    camera.data.ortho_scale=1.46
    aim(camera,(0,-2,.74))
elif torso:
    camera.data.ortho_scale=1.12
    aim(camera,(0,-1.6,.33))
elif full:
    camera.data.ortho_scale=1.03
    aim(camera,(.017,-1.4,-.32))
else:
    aim(camera,(0,-.85,-.25))
scene.camera=camera
for i,(loc,power,color) in enumerate([
    ((-.32,-.35,.30),5,(1,.94,.88)),((.34,-.25,-.18),3,(.66,.84,1)),
    ((.07,.13,.24 if arm else .12),7,(.55,.75,1))]):
    light=create('Studio',bpy.data.lights.new(str(i),'AREA'))
    if legs:
        loc=tuple(c*1.8+(.5 if i==2 else 0) for i,c in enumerate(loc))
    if head:
        loc=(loc[0],loc[1],loc[2]+.18)
    light.data.energy=power*(4 if legs else 1.55 if torso else 1)
    light.data.color=color
    light.data.size=.35
    aim(light,loc)
bpy.ops.mesh.primitive_plane_add(size=2.5, location=(0,.56 if legs else .34 if torso or head else .16,.45 if legs else -.10),rotation=(radians(90),0,0))
bpy.context.object.data.materials.append(material('Backdrop',0x1f3248))
if legs:
    bpy.ops.mesh.primitive_plane_add(size=4, location=(0,0,-.0001))
    bpy.context.object.data.materials.append(material('Floor',0x233446))
for area in bpy.context.screen.areas:
    if area.type=='VIEW_3D':
        area.spaces.active.region_3d.view_perspective='CAMERA'
        area.spaces.active.overlay.show_overlays=False
        area.spaces.active.shading.color_type='MATERIAL'
label='head' if head else 'leg' if legs else 'torso' if torso else 'arm' if full else 'forearm' if arm else 'hand'
scene.render.filepath=str(out/(label+'.png'))
bpy.ops.wm.save_as_mainfile(filepath=str(out/('LibRobot-'+label+'s.blend')))
bpy.ops.render.render(write_still=True)
