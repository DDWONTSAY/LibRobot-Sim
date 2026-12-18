"""Replay the console's synthetic motion samples for geometric self-contact."""
import itertools
import json
from pathlib import Path
import subprocess
import sys
import xml.etree.ElementTree as ET

import mujoco as mj
import numpy as np


def exclusions():
    # Adjacent moving links contain shared bearings. Fixed collars are separate
    # from the spindle so the upper arm still gets tested against each collar.
    yield from [('Head', 'Neck'), ('Neck', 'Chest'), ('Chest', 'Waist'), ('Waist', 'Pelvis')]
    for s in 'RL':
        for a, b in [('SocketSpindle', 'Socket'), ('SocketSpindle', 'UpperArm'),
                     ('UpperArm', 'Forearm'), ('Forearm', 'Palm'),
                     ('Thigh', 'Shin'), ('Shin', 'Foot')]:
            yield s+a, s+b
        for b in ['Socket', 'SocketSpindle']:
            yield 'Chest', s+b
        yield 'Pelvis', s+'Thigh'
        fingers = [s+digit+'-'+str(k) for digit in ('Index', 'Middle', 'Ring', 'Little', 'Thumb')
                   for k in range(1, 4)]
        yield from itertools.combinations([s+'Palm'] + fingers, 2)


def compile_model(source):
    root = ET.Element('mujoco')
    ET.SubElement(root, 'option', gravity='0 0 0')
    ET.SubElement(root, 'compiler', inertiafromgeom='false')
    asset = ET.SubElement(root, 'asset')
    for k, vertices in enumerate(source['assets']):
        ET.SubElement(asset, 'mesh', name=f'm{k}', vertex=vertices)
    world = ET.SubElement(root, 'worldbody')
    # The console uses Y up. Keep world coordinates unchanged for witnesses.
    ET.SubElement(world, 'geom', name='Ground', type='plane', size='0 0 .01', zaxis='0 1 0')
    for link in source['links']:
        name = link['name']
        body = ET.SubElement(world, 'body', name=name)
        ET.SubElement(body, 'freejoint')
        # Placeholders required for free joints. No time integration or forces.
        ET.SubElement(body, 'inertial', pos='0 0 0', mass='1', diaginertia='1 1 1')
        for i, shape in enumerate(link['shapes']):
            ET.SubElement(body, 'geom', type='mesh', mesh=f"m{shape['mesh']}",
                          name=f'{name}.{i}', pos=' '.join(map(str, shape['center'])))
        if name in ('RFoot', 'LFoot'):
            for i, corner in enumerate(source['sole']):
                ET.SubElement(body, 'site', name=f'{name}.{i}', pos=' '.join(map(str, corner)))
    contact = ET.SubElement(root, 'contact')
    for a, b in exclusions():
        ET.SubElement(contact, 'exclude', body1=a, body2=b)
    model = mj.MjModel.from_xml_string(ET.tostring(root, encoding='unicode'))
    if [model.body(i+1).name for i in range(model.nbody-1)] != [l['name'] for l in source['links']]:
        raise ValueError('Replay link order changed')
    return model


def scan(source, frames):
    model = compile_model(source)
    data = mj.MjData(model)
    print(f'{model.nbody-1} groups, {model.ngeom-1} robot shapes, {model.nmesh} convex meshes', flush=True)
    sites = [model.site(f'{s}Foot.{i}').id for s in 'RL' for i in range(4)]
    names = [model.geom(i).name for i in range(model.ngeom)]
    report = dict(mujoco=mj.__version__, step=source['step'], jobs=source['jobs'],
                  groups=model.nbody-1, shapes=model.ngeom-1, thresholdMm=0.1, exclusions=list(exclusions()), cases={})
    for frame in frames:
        if frame.get('complete'):
            return report
        name = frame['name']
        cases = report['cases']
        if name not in cases:
            print(name, flush=True)
            cases[name] = dict(samples=0, peakCornerErrorMm=0, hits={})
        case = cases[name]
        case['samples'] += 1
        data.qpos[:] = frame.pop('transforms')
        mj.mj_fwdPosition(model, data)
        error = np.max(np.linalg.norm(data.site_xpos[sites] - frame.pop('corners'), axis=1))*1000
        if not np.isfinite(error) or error > 1e-5 or np.any(data.warning.number):
            raise ValueError(f'{name} at {frame["t"]} invalid replay, corner error {error} mm')
        case['peakCornerErrorMm'] = max(case['peakCornerErrorMm'], float(error))
        hits = case['hits']
        for c in data.contact:
            depth = -c.dist*1000
            if not np.isfinite(depth):
                raise ValueError(f'{name} invalid contact depth')
            if depth <= report['thresholdMm']:
                continue
            shapes = sorted(names[i] for i in c.geom)
            pair = ' / '.join(x.split('.')[0] for x in shapes)
            if pair not in hits or hits[pair]['depthMm'] < depth:
                hits[pair] = dict(depthMm=round(float(depth), 6), shapes=shapes,
                                  point=c.pos.tolist(), **frame)
    raise RuntimeError('Incomplete replay stream')


def main(path):
    with subprocess.Popen(['node', str(Path(__file__).with_name('replay.cjs'))],
                          stdout=subprocess.PIPE) as proc:
        try:
            result = scan(json.loads(proc.stdout.readline()), map(json.loads, proc.stdout))
        finally:
            proc.stdout.close()
        if proc.wait():
            raise RuntimeError('Motion replay failed')
    cases = result['cases']
    controls = {'armControl': 'Chest / RUpperArm', 'legControl': 'LThigh / RThigh',
                'thumbControl': 'LThumb-3 / RThumb-2'}
    failures = []
    for name, pair in controls.items():
        if pair not in cases[name]['hits']:
            failures.append(f'{name} missed {pair}')
    expected = {job[0] for job in result['jobs']} | {'neutral', 'neckSweep'}
    if cases.get('neckSweep', {}).get('samples') != 17*9*9:
        failures.append('Incomplete neck sweep')
    if set(cases) != expected | set(controls):
        failures.append('Missing or unexpected replay case')
    for name, case in cases.items():
        if name in expected and (case['hits'] or (name != 'neutral' and case['samples'] < 2)):
            failures.append(name)
        print(name, case['samples'], {p: round(v['depthMm'], 2) for p, v in case['hits'].items()})
    count = sum(cases[job[0]]['samples'] for job in result['jobs'] if job[0] in cases)
    result.update(passed=not failures, failures=failures, controls=controls, motionSamples=count)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(result, indent=2, ensure_ascii=False, allow_nan=False), encoding='utf8')
    if failures:
        raise SystemExit('Audit failed — ' + ', '.join(failures))
    print('PASS', count, 'motion samples')


if __name__ == '__main__':
    if len(sys.argv) != 2 or Path(sys.argv[1]).suffix != '.json':
        raise SystemExit('Usage: python modeling/audit.py <report.json>')
    main(Path(sys.argv[1]))
