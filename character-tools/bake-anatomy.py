"""Fit the optional CC0 MakeHuman detail parts and MPFB sculpt targets to our existing actors.

Offline authoring tool. Inputs are hm08 base OBJ, the extracted MakeHuman CC0
system asset pack, the three Asian macro targets and Faceunits 01. The game
only needs the exported JSON and WebP files. Run with --help for the paths.
"""
import argparse
import base64
import gzip
import io
import json
from pathlib import Path
import urllib.request
import zipfile

import numpy as np
from PIL import Image, ImageFilter, ImageOps
from scipy.spatial import cKDTree


ROOT = Path(__file__).resolve().parents[1]
PIN = 'd9648f3257a0b9712281d466245f30d656250154'
TARGETS = f'https://raw.githubusercontent.com/makehumancommunity/mpfb2/{PIN}/src/mpfb/data/targets'
SCALE = np.array([-.105, .105, -.105])
FACE_PROFILES = {
    'angular': {'chin/chin-width-incr': .52, 'chin/chin-prominent-incr': .42,
                'cheek/l-cheek-bones-incr': .32, 'cheek/r-cheek-bones-incr': .32,
                'nose/nose-curve-convex': .28},
    'soft': {'chin/chin-width-decr': .38, 'cheek/l-cheek-volume-incr': .59,
             'cheek/r-cheek-volume-incr': .55, 'nose/nose-point-up': .24,
             'mouth/mouth-lowerlip-volume-incr': .30},
}


def decode(part, field, dtype, n):
    return np.frombuffer(base64.b64decode(part[field]), dtype).reshape(-1, n)


def b64(a):
    return base64.b64encode(np.ascontiguousarray(a).tobytes()).decode('ascii')


def obj(path):
    vertices, uv, faces = [], [], []
    for line in path.read_text().splitlines():
        tokens = line.split()
        if not tokens:
            continue
        if tokens[0] == 'v':
            vertices.append([float(c) for c in tokens[1:4]])
        elif tokens[0] == 'vt':
            uv.append([float(c) for c in tokens[1:3]])
        elif tokens[0] == 'f':
            corners = [tuple(int(c) - 1 for c in t.split('/')[:2]) for t in tokens[1:]]
            faces.extend([[corners[0], corners[i], corners[i + 1]] for i in range(1, len(corners) - 1)])
    return np.array(vertices), np.array(uv), np.array(faces)


def morph(stream, n):
    data = np.loadtxt(stream)
    offsets = np.zeros((n, 3))
    offsets[data[:, 0].astype(int)] = data[:, 1:]
    return offsets


def sparse(values):
    quantized = np.round(values * 10000).astype('<i2')
    ids = np.flatnonzero(np.any(quantized, axis=1))
    return {'vertex': b64(ids.astype('<u2')), 'delta': b64(quantized[ids])}


def garment_map(path):
    ids, factors, offsets, scales = [], [], [], {}
    with path.open() as stream:
        reading = False
        for line in stream:
            words = line.split()
            if not words or words[0].startswith('#'):
                continue
            if words[0] in ('x_scale','y_scale','z_scale'):
                scales['xyz'.index(words[0][0])] = (int(words[1]), int(words[2]), float(words[3]))
            if words[0] == 'verts':
                reading = True
            elif reading and not words[0].isdigit():
                break
            elif reading:
                if len(words) == 1:
                    ids.append([int(words[0])] * 3); factors.append([1., 0, 0]); offsets.append([0., 0, 0])
                else:
                    ids.append(list(map(int, words[:3])))
                    factors.append(list(map(float, words[3:6])))
                    offsets.append(list(map(float, words[6:9])))
    return np.array(ids), np.array(factors), np.array(offsets), scales


def detail_part(path, human, head_index, jaw_index=None):
    v, uv, faces = obj(path.with_suffix('.obj'))
    ids, fac, offsets, scales = garment_map(path.with_suffix('.mhclo'))
    multipliers = np.ones(3)
    for axis, (a, b, d) in scales.items():
        multipliers[axis] = abs(human[a, axis] - human[b, axis]) / d
    fitted = (human[ids] * fac[:, :, None]).sum(axis=1) + offsets * multipliers
    assert len(v) == len(fitted)
    xyz = (fitted + [0,8.35,0]) * SCALE
    vi = faces[:, :, 0]
    cross = np.cross(xyz[vi[:,1]] - xyz[vi[:,0]], xyz[vi[:,2]] - xyz[vi[:,0]])
    normals = np.zeros_like(xyz)
    for corner in range(3):
        np.add.at(normals, vi[:,corner], cross)
    normals /= np.maximum(np.linalg.norm(normals, axis=1)[:,None], 1e-10)
    seams, index = np.unique(faces.reshape(-1,2), axis=0, return_inverse=True)
    vertex, tex = seams.T
    joints = np.zeros((len(vertex),4),dtype='u1'); joints[:,0] = head_index
    if jaw_index is not None:
        # Two disconnected dental arches. Follow their own pivots at the bite plane.
        n = len(v); parent = list(range(n))
        def find(i):
            while parent[i] != i:
                parent[i] = parent[parent[i]]; i = parent[i]
            return i
        for a,b,c in vi:
            parent[find(b)] = find(a); parent[find(c)] = find(a)
        components = np.array([find(i) for i in range(n)])
        mid = (xyz[:,1].min() + xyz[:,1].max()) * .5
        for component in np.unique(components):
            members = components == component
            if np.mean(xyz[members,1]) < mid:
                joints[members[vertex],0] = jaw_index
    weights = np.zeros_like(joints); weights[:,0] = 255
    result = dict(position=b64(np.round(xyz[vertex]*10000).astype('<i2')),
        normal=b64(np.round(normals[vertex]*127).astype('i1')),
        uv=b64(np.round(np.clip(uv[tex],0,1)*65535).astype('<u2')),
        joint=b64(joints),weight=b64(weights),index=b64(index.astype('<u2')))
    return result, ids[vertex], fac[vertex]


def surface_maps(role):
    assets = ROOT / 'character-assets'
    color = np.asarray(Image.open(assets / f'{role}-skin.webp').convert('RGB')).astype('float32')
    gray = color @ np.array([.30,.53,.17],dtype='float32')
    blurred = np.asarray(Image.fromarray(gray.astype('uint8')).filter(ImageFilter.GaussianBlur(2.4))).astype('float32')
    grain = np.random.default_rng(42).normal(0, .38, gray.shape).astype('float32')
    detail = gray-blurred
    # Atlas padding has flat skin colour; keep this padding compressible.
    active = np.max(np.abs(color - np.array([164,117,95])),axis=2) > 10
    dy, dx = np.gradient((detail*.25 + grain)*active)
    rgb=np.zeros(color.shape,dtype='uint8')
    rgb[:,:,0] = np.clip(128-dx*5,98,158).astype('uint8')
    rgb[:,:,1] = np.clip(128+dy*5,98,158).astype('uint8')
    rgb[:,:,2] = 253
    Image.fromarray(rgb).save(assets / f'{role}-dermis.webp',quality=84,method=5)


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--assets',type=Path,required=True)
    parser.add_argument('--base',type=Path,required=True)
    parser.add_argument('--macros',type=Path,nargs=3,required=True,metavar=('MALE','FEMALE','OLD'))
    parser.add_argument('--faceunits',type=Path,required=True)
    args=parser.parse_args()
    geometry=ROOT/'character-geometry.json'
    lib=json.loads(geometry.read_text())
    base=obj(args.base)[0]; n=len(base)
    macros=[morph(gzip.open(p),n) for p in args.macros]
    bodies={'courier':base+macros[0]*.83,'security':base+macros[0]*.47+macros[2]*.38,'kitchen':base+macros[1]*.87}
    profiles={}
    for label,components in FACE_PROFILES.items():
        total=np.zeros_like(base)
        for name,amount in components.items():
            with urllib.request.urlopen(f'{TARGETS}/{name}.target.gz',timeout=30) as res:
                total+=amount*morph(io.BytesIO(gzip.decompress(res.read())),n)
        profiles[label]=total
    with zipfile.ZipFile(args.faceunits) as z:
        blink=sum(morph(z.open(f'targets/faceunits/eyeBlink{side}.target'),n) for side in ['Left','Right'])
        profiles['roundedMouth']=morph(z.open('targets/faceunits/mouthFunnel.target'),n)
        profiles['browLift']=sum(.6*morph(z.open(f'targets/faceunits/browOuterUp{side}.target'),n) for side in ['Left','Right'])
    for name,human in bodies.items():
        parts=lib['characters'][name]['parts']
        actual=decode(parts['skin'],'position','<i2',3)/10000
        d,original=cKDTree((human+[0,8.35,0])*SCALE).query(actual)
        assert d.max()<.0001, f'{name} requires matching hm08 bind mesh'
        for label,offset in profiles.items():
            parts['skin']['morphs'][label]=sparse(offset[original]*SCALE)
        head=lib['bones'].index('head'); jaw=lib['bones'].index('jaw')
        eyes,_,_=detail_part(args.assets/'eyes/high-poly/high-poly',human,head)
        lashes,ids,fac=detail_part(args.assets/'eyelashes/eyelashes01/eyelashes01',human,head)
        lashes['morphs']={'blink':sparse((blink[ids]*fac[:,:,None]).sum(axis=1)*SCALE)}
        teeth,_,_=detail_part(args.assets/'teeth/teeth_shape01/teeth_shape01',human,head,jaw)
        parts.update(eyes=eyes,lashes=lashes,teeth=teeth)
        surface_maps(name)
    geometry.write_text(json.dumps(lib,separators=(',',':')))
    for file,target,res in [('eyelashes/eyelashes01/eyelashes01.png','lashes',512),('teeth/teeth_shape01/teeth.png','teeth',384)]:
        image=Image.open(args.assets/file); image.thumbnail((res,res),getattr(Image,'Resampling',Image).LANCZOS)
        image.save(ROOT/'character-assets'/(target+'.webp'),quality=87,method=5)


if __name__ == '__main__':
    main()
