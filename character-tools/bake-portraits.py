"""Build the game-only face and uniform maps from the existing CC0 UV islands.

The full head is one island on all three fitted characters. Reserve most of
the atlas for it and retain hands, neck, wrists and mouth at the right. Units
for facial locations below refer to the master texture, before magnification.
"""
from pathlib import Path
import numpy as np
from scipy.ndimage import gaussian_filter
from PIL import Image, ImageFilter

ROOT = Path(__file__).resolve().parents[1] / 'character-assets'
RECT = (976, 272, 1536, 1320)
SIZE = (1092, 2044)


def smooth(x):
    x = np.clip(x, 0, 1)
    return x * x * (3 - 2 * x)


def convert(data):
    return Image.fromarray(data.clip(0, 255).astype(np.uint8))


def portrait(shape, name, seed, beard):
    old, young = shape == 'security', shape == 'kitchen'
    master = Image.open(ROOT / (shape + '-skin.webp')).convert('RGB')
    # Rotate the island so x/y here point across and down the face.
    raw = master.crop(RECT).resize(SIZE, Image.Resampling.LANCZOS).transpose(Image.Transpose.ROTATE_270)
    face = np.asarray(raw).astype(np.float32)
    rng = np.random.default_rng(seed)
    yy, xx = np.indices(face.shape[:2], dtype=np.float32)
    x = xx / (SIZE[1]/1048) - (1320 - 793.9)
    y = yy / (SIZE[0]/560) - 134
    a = np.abs(x)

    def noise(scale):
        cells = (max(2, round(face.shape[1] / scale)), max(2, round(face.shape[0] / scale)))
        field = Image.fromarray(rng.normal(size=cells[::-1]).astype(np.float32))
        return np.asarray(field.resize(raw.size, Image.Resampling.BICUBIC))

    def oval(cx, cy, w, h):
        return np.exp(-((a-cx)/w)**2 - ((y-cy)/h)**2)

    def tone(mask, rgb):
        face[:] += mask[:,:,None] * np.array(rgb, dtype=np.float32)

    spread = oval(0, 211, 178, 190)
    skin = smooth(1 - (a/185)**2 - ((y-215)/211)**2)
    warm = noise(22) * .56 + noise(5) * .32 + noise(65) * .57
    pore = noise(1.85)
    cheek = oval(73, 221, 36, 29)
    tone(spread, (3, -3, -4))
    tone(cheek, (10, -6, -5))
    tone(oval(0, 229, 23, 20), (9,-4,-2))
    tone(oval(54, 183, 32, 18), (-13, -17, -16))
    tone(oval(52, 199, 34, 12), (-5, -8, -5))
    tone(oval(53, 158, 37, 8), (-17, -22, -23))
    tone(oval(21, 232, 6, 13), (-14,-20,-14))
    tone(oval(17, 243, 8, 4), (-20,-15,-15))
    tone(oval(0, 278, 30, 13), (6,-10,-8))
    tone(oval(0, 306, 23, 9), (-12,-16,-14))
    tone(oval(0, 327, 22, 13), (9,7,6))
    tone(oval(0, 270, 25, 4), (-15,-13,-12))
    tone(oval(0, 229, 44, 120) * warm, (3.6,3.9,4.2))
    tone(skin * (noise(7)*2.6 + pore*3.8 + noise(1)*2), (1,1,1))
    # Accumulated sun, small skin features, pores and fine lines follow the
    # facial surface. These maps are stable in world space and in the mirror.
    pepper = np.maximum(0, noise(3.2)-1.40) * (cheek+oval(20,213,20,14)*.65)
    tone(pepper, (-28,-30,-21))
    lines = 0
    for n in (-1,0,1):
        lines += oval(30,120+11*n+1.9*np.cos(x*.12+n)+.8*warm,62,.94)*.48
        lines += oval(88,186+5*n+(.13+.32*n)*(a-85)+.8*warm,12+n*2,1.1)
    lines += oval(51,201-.007*(a-54)**2+.48*warm,21,1.26)
    lines += oval(41+.7*(y-269)+.7*warm,269,1.25,25)
    tone(lines, (-14,-13,-12) if old else (-5,-6,-5))
    if beard:
        side = smooth((y-212-.78*(109-a)+6*warm)/25)*smooth((144-a)/24)
        side += oval(111,197,18,53)*.84
        chin = oval(0,337,45,30)
        moustache = oval(15,257+.21*a,20,7)*smooth((a-2)/6)
        beard_area = np.clip(side+chin+moustache,0,1) * (1-oval(0,279,41,26)) * beard
        follicles = np.maximum(0, noise(1.28)-.93)
        shaft = gaussian_filter(follicles, (1.42,.37))
        tone(beard_area, (-40,-30,-18))
        tone(beard_area*(shaft+follicles*.82), (-101,-89,-70))
    # Reconstruct tangents in the texture's original U,V directions. Skin
    # normal relief stays shallow enough for both sunlight and shop lamps.
    height = pore*.072*skin + noise(4)*.043*skin - (.15 if old else .065)*lines
    # The base colours already contain eyelid and lip relief.
    luma = np.asarray(raw.convert('L'), dtype=np.float32)
    height += (luma-gaussian_filter(luma, 2.1))*.007
    grad_y, grad_x = np.gradient(np.rot90(height))
    normal = np.stack([-grad_x, grad_y, np.ones_like(grad_y)],axis=2)
    normal /= np.linalg.norm(normal,axis=2,keepdims=True)
    for suffix, patch, orig, quality in [
        ('portrait',convert(np.rot90(face)),master, 90),
        ('relief',convert(normal*127.5+127.5),Image.open(ROOT/(shape+'-dermis.webp')), 86),
    ]:
        canvas = Image.new('RGB',(2048,2048),(127,127,255) if suffix=='relief' else (172,128,102))
        canvas.paste(patch)
        canvas.paste(orig.resize((944,944),Image.Resampling.LANCZOS),(1104,0))
        canvas.save(ROOT/(name+'-'+suffix+'.webp'),quality=quality,method=4)


def streetwear():
    for name in ['casual','shirt','kitchen']:
        original = Image.open(ROOT/(name+'.webp')).convert('L')
        pixels = np.asarray(original, dtype=np.float32)
        texture = np.asarray(original.filter(ImageFilter.GaussianBlur(11)),dtype=np.float32)
        cloth = np.clip(210+1.58*(pixels-texture)+.33*(pixels-100), 68,253)
        if name == 'kitchen':
            # Remove the clerk's printed name tag and use a plain cotton T.
            cloth[76:310,362:598]=235
        convert(cloth).save(ROOT/(name+'-cloth.webp'),quality=87)


def ripstop():
    # High-frequency nylon warp and weft, seam relief and softer tension
    # creases growing from the armholes and waist. Both colourways share it.
    old = Image.open(ROOT/'courier-shell.webp').convert('L')
    mask = np.asarray(old,dtype=np.float32)/255
    y,x=np.indices(mask.shape,dtype=np.float32)
    u=x%512-256
    h=.030*np.sin(x*2.1)+.04*np.sin(y*1.5)*np.cos((x+y)*.76)
    h+=.58*gaussian_filter(mask,1.1)+.18*gaussian_filter(mask,3.8)
    for k in range(7):
        line=y-787+82*k+np.abs(u)*(-1)**k*.46+29*np.cos(x*.009+k)
        strength=np.clip((np.abs(u)-64)/144,0,1)
        h+=(2.6*np.exp(-(line/22)**2)-1.55*np.exp(-((line-15)/9)**2))*strength
    h+=1.5*np.cos(y*.034+np.sin(x*.024)*1.6+u*.055)*np.clip((y-365)/422,0,1)
    h+=2.6*np.sin(u*.092+.95*np.sin(y*.025))*np.exp(-((y-763)/110)**2)
    dy,dx=np.gradient(h)
    normal=np.stack([-dx,dy,np.ones_like(dx)],axis=2)
    normal/=np.linalg.norm(normal,axis=2,keepdims=True)
    convert(normal*127.5+127.5).save(ROOT/'ripstop.webp',quality=86)


if __name__ == '__main__':
    ripstop()
    portrait('courier','courier',73,.48)
    portrait('security','security',71,.42)
    portrait('security','rival',44,1.18)
    portrait('kitchen','kitchen',38,0)
    streetwear()
