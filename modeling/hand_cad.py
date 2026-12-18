"""Run using FreeCAD's python.exe after export-hand.cjs. All coordinates in mm."""
import FreeCAD as App
import Part
import json
from pathlib import Path
import sys

out = Path(sys.argv[1]).resolve()
spec = json.loads((out / 'hand.json').read_text())
V = App.Vector

def solid(p):
    center, radius = V(*p['at']), p['r']
    if p.get('axis') == 'ball':
        return Part.makeSphere(radius, center)
    if 'depth' in p:
        def ring(y,r):
            ellipse = Part.Ellipse(V(0,0,0), r, r*p['depth']).toShape()
            ellipse.rotate(V(), V(1,0,0), -90)
            ellipse.translate(center + V(0,y,0))
            return Part.Wire([ellipse])
        h = p['size']/2
        return Part.makeLoft([ring(h,radius), ring(-h,p['endRadius'])], True, True)
    if 'endRadius' in p:
        return Part.makeCone(radius, p['endRadius'], p['size'],
                             center + V(0,p['size']/2,0), V(0,-1,0))
    if 'axis' in p:
        normal = V(*(int(axis == p['axis']) for axis in 'xyz'))
        return Part.makeCylinder(radius, p['size'], center - normal * (p['size']/2), normal)
    size = V(*p['size'])
    shape = Part.makeBox(*p['size'], center - size * 0.5)
    return shape.makeFillet(radius, shape.Edges) if radius else shape

# Write a STEP compound per pose for CAD review. Also provide link-local
# tessellation for Blender so each hinge keeps its own pivot.
for pose in spec.get('poses', ('open', 'grasp')):
    frames, bodies, mesh = {}, [], []
    gaps = {}
    for link in spec[pose]:
        transform = App.Placement(V(*link['position']), App.Rotation(*link['rotation']))
        if link['parent']:
            transform = frames[link['parent']].multiply(transform)
        frames[link['name']] = transform
    sphere = None if 'Palm' not in frames else Part.makeSphere(29, frames['Palm'].multVec(V(0,-125,0)))
    for link in spec[pose]:
        transform = frames[link['name']]
        group = []
        for p in link['parts']:
            shape = solid(p)
            assert shape.isValid() and shape.Volume > 0
            vertices, triangles = shape.tessellate(0.12)
            group.append([p['paint'], [list(v) for v in vertices], triangles])
            shape.Placement = transform.multiply(shape.Placement)
            bodies.append(shape)
            if sphere is None:
                continue
            digit = link['name'].split('-')[0]
            gap = shape.distToShape(sphere)[0]
            if gap < 1e-6:
                raise ValueError(f"{pose} {link['name']} touches or intersects the grip reference")
            gaps[digit] = min(gaps.get(digit, 1000), gap)
        mesh.append(dict(link, parts=group))
    dest = str(out / (pose + '.step'))
    Part.makeCompound(bodies).exportStep(dest)
    restored = Part.read(dest)
    assert restored.isValid() and len(restored.Solids) == len(bodies)
    print(pose, len(bodies), 'solids', 'minimum sphere gaps (mm) '+str({k:round(v,3) for k,v in gaps.items()}) if gaps else '')
    (out / (pose+'.json')).write_text(json.dumps(mesh, separators=(',',':')))
