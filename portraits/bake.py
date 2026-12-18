"""Bake the offline identity atlas. Supply the CC0 system asset zip and
hm08 base.obj. The MPFB tools used here match character-tools/bake-anatomy.py.
Example: python3 portraits/bake.py makehuman_system_assets_cc0.zip base.obj
"""
import argparse
import base64
from concurrent.futures import ThreadPoolExecutor
import gzip
import io
import json
from pathlib import Path
import runpy
import tempfile
import urllib.request
import zipfile

import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter
from scipy.spatial import cKDTree

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
helpers = runpy.run_path(str(ROOT/'character-tools/bake-anatomy.py'))
SCALE = helpers['SCALE']
TARGETS = helpers['TARGETS']
decode, b64 = helpers['decode'], helpers['b64']
styles = ['short02', 'short03', 'afro01', 'bob02', 'short04', 'bob01']

# Each channel controls an independent anatomical region.
def paired(folder, name, weight):
    return {f'{folder}/{side}-{name}':weight for side in 'lr'}


channels = {
    'age': {'head/head-age-incr': .95, **paired('eyes','eye-bag-incr',.57), 'mouth/mouth-laugh-lines-out':.53},
    'fullness': {'head/head-fat-incr': .70, **paired('cheek','cheek-volume-incr',.42)},
    'contour': {'head/head-rectangular':.27, 'chin/chin-bones-incr':.40, 'chin/chin-width-incr':.42,
                'chin/chin-cleft-incr':.38, **paired('cheek','cheek-volume-decr',.34)},
    'taper': {'head/head-triangular':.50, 'chin/chin-triangle':.65, **paired('cheek','cheek-bones-incr',.55)},
    'alae': {'nose/nose-flaring-incr':.45, 'nose/nose-scale-horiz-incr':.53,
             'nose/nose-point-down':.16, 'nose/nose-width3-incr':.44},
    'lipBow': {'mouth/mouth-cupidsbow-incr':.38, 'mouth/mouth-lowerlip-volume-incr':.54,
               'mouth/mouth-upperlip-volume-incr':.60, 'mouth/mouth-scale-horiz-incr':.51},
}


def load_targets(names, cache, count):
    def load(name):
        path = cache/(name+'.gz')
        if not path.is_file():
            path.parent.mkdir(exist_ok=True,parents=True)
            with urllib.request.urlopen(f'{TARGETS}/{name}.target.gz',timeout=30) as response:
                path.write_bytes(response.read())
        return helpers['morph'](gzip.open(path), count)
    with ThreadPoolExecutor(max_workers=5) as pool:
        return dict(zip(names,pool.map(load,names)))


def webp(im, quality):
    stream = io.BytesIO()
    im.save(stream, 'WEBP', quality=quality, method=5)
    return 'data:image/webp;base64,' + base64.b64encode(stream.getvalue()).decode()


def hair_map(path):
    im = Image.open(path).convert('RGBA')
    size = 544 if path.name.startswith('afro') else 768
    im.thumbnail((size,size),Image.Resampling.LANCZOS)
    rgba = np.array(im)
    gray = np.asarray(im.convert('L'),dtype=np.float32)
    mid = np.percentile(gray[rgba[:,:,3]>128],56)
    # Normalise the source colours for linear-space dye, leaving highlights.
    fibers = gray-gaussian_filter(gray,2.5)
    gray = (162 + 53*np.log(np.maximum(gray,1)/mid) + fibers*1.4)
    rgba[:,:,:3] = np.clip(gray[:,:,None],24,248).astype('uint8')
    return webp(Image.fromarray(rgba),78)


def mature_skin(package,frame):
    name=next(k for k in package.namelist() if k.startswith('skins/old_asian_'+frame+'/') and k.endswith('.png'))
    tex=Image.open(io.BytesIO(package.read(name))).convert('RGB')
    ratio=tex.width/1536
    rect=[int(c*ratio+.5) for c in (976,272,1536,1320)]
    return webp(tex.crop(rect).resize((732,1372),Image.Resampling.LANCZOS),87)


def trim(model,pos):
    # Move the two imported side parts off the centre of the eyes. Flow
    # around the scalp instead of flattening the fringe against the face.
    x,y,z = pos.T
    def ease(k):
        k=np.clip(k,0,1)
        return k*k*(3-2*k)
    if model=='short03':
        front=ease((-z-.044)/.049)*ease((.119-y)/.067)
        y+=front*.03
        z-=front*.004
    if model in ['bob01','bob02']:
        broad=model=='bob01'
        turn=ease((.109-y)/.099)*(.50 if not broad else 1.03)
        turn*=ease((-z-.012)/.088)
        turn*=ease((x+.089)/.071)
        cs,sn=np.cos(turn),np.sin(turn)
        x[:],z[:]=x*cs-z*sn,x*sn+z*cs
        if broad:
            x*=.949
            z*=.947
    return pos


def mask():
    # Anatomical UV axes of the original portrait section, see bake-portraits.
    y,x = np.indices((1092,2044),dtype=np.float32)
    x=x*1048/2044 - 526.1
    y=y*560/1092 - 134
    a=np.abs(x)
    rng=np.random.default_rng(4137)

    def noise(scale):
        wh = np.maximum(2,np.array(x.shape)//scale)
        field=Image.fromarray(rng.normal(size=wh).astype(np.float32))
        return np.array(field.resize(x.shape[::-1],Image.Resampling.BICUBIC))

    def smooth(k):
        k=np.clip(k,0,1)
        return k*k*(3-2*k)

    def oval(px,py,w,h):
        return np.exp(-((a-px)/w)**2-((y-py)/h)**2)

    grain=noise(2)
    patch=noise(16)
    shaft=gaussian_filter(grain,(2.1,.35))
    fiber=np.clip(.73+shaft*.31+grain*.09+patch*.035,0,1)
    whiskers=smooth((a+3)/7)*smooth((57-a)/22)*smooth((y-241-.37*a+.9*patch)/10)
    whiskers*=smooth((269+.0076*a*a-y+1.1*patch)/8)
    beard=smooth((y-215-.92*(95-a)+3*patch)/26)*smooth((137-a)/37)
    beard+=oval(115,197,14,45)+.82*oval(0,310,12,7)
    beard*=smooth((y-203)/32)*smooth((425-y)/55)*(1-smooth((1-(a/50)**2-((y-277)/31)**2)*3))
    hair=np.clip(whiskers+.93*beard,0,1)
    wrinkles=np.zeros_like(a)
    for j in [-1,0,1]:
        wrinkles+=oval(33,122+11*j+1.53*np.cos(.127*x+j)+.84*patch,61,1.25)*.48
        wrinkles+=oval(91,185+5*j+(.09+.31*j)*(a-85)+.63*patch,11+j,1.05)
    wrinkles+=oval(52,202-.007*(a-54)**2+.46*patch,22,1.43)
    wrinkles+=oval(43+.42*(y-251)-.002*(y-259)**2+.52*patch,265,2.15,30)
    wrinkles+=.35*oval(53,198,28,11)+.3*oval(45,300,19,8)
    freckles=(oval(75,213,34,24)+oval(0,214,29,17))*np.maximum(0,noise(3)-1.05)
    mask=np.stack([hair*fiber,whiskers*fiber,wrinkles+.07*oval(50,142,88,95)*patch,freckles],axis=2)
    raw=Image.fromarray(np.clip(np.rot90(mask)*255,0,255).astype('uint8'))
    # Transparent alpha would erase RGB beard data. Store freckles in a narrow
    # range above the opaque threshold and decode analytically in the shader.
    raw.putalpha(raw.getchannel('A').point(lambda k:128+.49*k))
    return webp(raw,91)


def generate(args):
    lib=json.loads((ROOT/'character-geometry.json').read_text())
    base=helpers['obj'](args.base)[0]
    head=lib['bones'].index('head')
    names=set(k for ch in channels.values() for k in ch)
    macros=['macrodetails/asian-'+k for k in ['male-young','male-old','female-young']]
    assets=load_targets(sorted(names.union(macros)),args.cache,len(base))
    man,old,woman=[assets[k] for k in macros]
    bodies={'courier':base+man*.83, 'security':base+man*.47+old*.38, 'kitchen':base+woman*.87}
    atlas={'mask':mask(),'styles':{},'sculpts':{}}
    for name,human in bodies.items():
        rig=lib['characters'][name]
        origin=np.array(rig['joints'][head])
        xyz=decode(rig['parts']['skin'],'position','<i2',3)/10000
        dist, original=cKDTree((human+[0,8.35,0])*SCALE).query(xyz)
        assert dist.max()<.0001
        px,py,pz=(xyz-origin).T
        # Keep eyelids and pupils registered and leave room under the headgear.
        ocular=np.exp(-((np.abs(px)-.031)/.026)**4-((py-(.033 if name=='kitchen' else .043))/.017)**4)
        keep=(1-ocular)*np.clip((.085-py)/.056,0,1)*np.clip((.04-pz)/.04,0,1)
        face={}
        for k,comps in channels.items():
            delta=sum(assets[c]*w for c,w in comps.items())[original]*SCALE
            face[k]=helpers['sparse'](delta*keep[:,None])
        atlas['sculpts'][round(100000*origin[1])]=face
    with tempfile.TemporaryDirectory() as work,zipfile.ZipFile(args.pack) as package:
        atlas['mature']={k:mature_skin(package,k) for k in ['male','female']}
        for model in styles:
            directory=Path(work)/model
            directory.mkdir()
            prefix='hair/'+model+'/'
            for f in package.namelist():
                if not f.startswith(prefix) or f.endswith('/'):continue
                payload=package.read(f)
                if f.endswith('.mhclo'):
                    assert b'CC0' in payload
                    payload=b'\n'.join(k for k in payload.splitlines() if not k.startswith(b'material '))
                (directory/Path(f).name).write_bytes(payload)
            paths={'map':hair_map(next(directory.glob('*_diffuse.png')))}
            for name,human in bodies.items():
                part,_,_=helpers['detail_part'](directory/model,human,head)
                origin=np.array(lib['characters'][name]['joints'][head])
                pos=decode(part,'position','<i2',3)/10000-origin
                pos=trim(model,pos)
                # Merge the three fitted heads' identical topology and UVs.
                paths.update({'uv':part['uv'],'index':part['index']})
                paths[name]=b64(np.round(pos*10000).astype('<i2'))
            atlas['styles'][model]=paths
            print(model,len(paths['map']))
    (HERE/'features.json').write_text(json.dumps(atlas,separators=(',',':')))


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('pack',type=Path)
    parser.add_argument('base',type=Path)
    parser.add_argument('--cache',type=Path,default=Path('.portrait-cache'))
    generate(parser.parse_args())
