"""Bake the Qinghe express jacket for courierVestGeometry and the courier base mesh.

Run with Pillow, NumPy and SciPy. The default fonts are installed with macOS.
Set QINGHE_CHINESE_FONT and QINGHE_FONT_DIR for an alternative font location.
"""
import base64
import json
import math
import os
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont
from scipy.ndimage import distance_transform_edt


ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'character-assets'
FONTS = Path(os.environ.get('QINGHE_FONT_DIR', '/System/Library/Fonts/Supplemental'))
HAN = os.environ.get('QINGHE_CHINESE_FONT', '/System/Library/Fonts/STHeiti Medium.ttc')
DIN = FONTS / 'DIN Alternate Bold.ttf'
TALL = FONTS / 'DIN Condensed Bold.ttf'
W, H, SCALE = 512, 896, 3
TEAL, SHADOW, DARK = '#124748', '#112d32', '#0a1f25'
ORANGE, RUST, CREAM, TAPE = '#ff7028', '#af401b', '#fff3d7', '#e7e6d9'
THREAD, SEAM = '#7fa39b', '#256265'


def points(coords):
    return [(round(x*SCALE), round(y*SCALE)) for x, y in coords]


def offset(path, dy=0, dx=0):
    return [(x+dx, y+dy) for x, y in path]


class Fabric:
    """Draw matching albedo and roughness at sub-pixel precision."""
    def __init__(self):
        self.face = Image.new('RGB', (W*SCALE, H*SCALE), TEAL)
        self.rough = Image.new('L', self.face.size, 204)
        self.layers = [ImageDraw.Draw(self.face), ImageDraw.Draw(self.rough)]

    def line(self, path, color, width=1, rough=196):
        for layer, ink in zip(self.layers, (color, rough)):
            layer.line(points(path), fill=ink, width=round(width*SCALE), joint='curve')

    def stroke(self, path, color=THREAD, step=5, width=.84):
        for (x, y), (a, b) in zip(path, path[1:]):
            n = max(1, round(math.hypot(a-x, b-y)/step))
            for i in range(n):
                self.line([(x+(a-x)*k/n, y+(b-y)*k/n) for k in (i, i+.58)], color, width)

    def poly(self, path, color, rough=204):
        for layer, ink in zip(self.layers, (color, rough)):
            layer.polygon(points(path), fill=ink)

    def box(self, x, y, w, h, r, color, rough=204):
        for layer, ink in zip(self.layers, (color, rough)):
            layer.rounded_rectangle(points([(x, y), (x+w, y+h)]), r*SCALE, fill=ink)

    def text(self, x, y, text, size, color, font=DIN, weight=0, lean=0, rough=155):
        face = ImageFont.truetype(str(font), round(size*SCALE))
        mask = Image.new('L', (int(face.getlength(text)+size*SCALE), size*SCALE*2))
        ImageDraw.Draw(mask).text((mask.width/2, mask.height/2), text, font=face,
                                  fill=255, stroke_width=round(weight*SCALE), anchor='mm')
        if lean:
            mask = mask.transform(mask.size, Image.AFFINE,
                                  (1, lean, -lean*mask.height*.5, 0, 1, 0), Image.BICUBIC)
        mask = mask.crop(mask.getbbox())
        xy = (round(x*SCALE-mask.width/2), round(y*SCALE-mask.height/2))
        self.face.paste(color, xy, mask)
        self.rough.paste(rough, xy, mask)

    def mark(self, x, y, width, ink=CREAM, sun=ORANGE):
        # Original rice shoot in flight. Split leaves also form a pair of speed lines.
        k = width/100
        self.box(x+26*k, y-38*k, 18*k, 18*k, 9*k, sun, 115)
        for path in (
            [(-45, -23), (-20, -24), (-6, -21), (3, -11), (5, -3), (-12, -5), (-27, -9)],
            [(-55, 1), (-20, 0), (-6, 3), (0, 13), (-16, 14), (-31, 12)],
            [(-28, 32), (-4, 19), (12, -9), (24, -14), (48, -14), (30, -5),
             (17, 12), (6, 24), (-9, 31)],
            [(11, 30), (24, 12), (36, 7), (49, 6), (37, 21), (22, 29)],
        ):
            self.poly([(x+a*k, y+b*k) for a, b in path], ink, 125)


def reflector(c, path, width=30):
    c.line(path, DARK, width+7)
    c.line(path, '#788887', width+2, 136)
    c.line(path, TAPE, width, 67)
    c.line(offset(path, -width*.39), '#fffdea', 1.4, 60)
    c.stroke(offset(path, width*.5+5), THREAD)


def shoulders(c):
    # At u=.8 the two shoulder bridges meet the rails 52 units from the edges.
    c.box(0, 0, W, H, 0, ORANGE)
    for x in (58, 411):
        c.box(x, 0, 37, H, 0, SHADOW)
        c.stroke([(x+7, 0), (x+7, H)])
        c.stroke([(x+30, 0), (x+30, H)])
    c.line([(354, 0), (354, H)], DARK, 107)
    c.line([(354, 0), (354, H)], TAPE, 96, 68)
    c.stroke([(296, 0), (296, H)], CREAM)
    c.stroke([(413, 0), (413, H)], CREAM)
    for y in range(562, 867, 17):
        c.line([(132, y), (151, y-7), (266, y-7)], RUST, 2.6)
        c.line([(132, y+2), (151, y-5), (266, y-5)], '#ff9943', 1.6)


def torso(c):
    yoke = [(0, 248), (44, 250), (100, 224), (146, 189),
            (366, 189), (412, 224), (468, 250), (512, 248)]
    c.poly([(0, 0), (512, 0)] + yoke[::-1], ORANGE, 178)
    c.line(yoke, DARK, 10)
    c.line(offset(yoke, -3), RUST, 3)
    c.stroke(offset(yoke, -9), '#ffd085')
    c.stroke(offset(yoke, 10))
    for side in (1, -1):
        def panel(path):
            return [(x if side > 0 else W-x, y) for x, y in path]

        insert = panel([(0, 246), (33, 260), (62, 368), (59, 442),
                        (21, 590), (24, 728), (55, 797), (45, 824), (0, 824)])
        c.poly(insert, SHADOW)
        c.line(insert, DARK, 4)
        c.stroke(offset(insert, dx=side*4), SEAM)
        c.poly(panel([(0, 464), (44, 473), (9, 609), (0, 635)]), ORANGE, 178)
        c.poly(panel([(0, 700), (47, 799), (34, 815), (0, 764)]), ORANGE, 178)
        rail = panel([(52, 0), (52, 182), (57, 217), (73, 256), (75, 292), (47, 412)])
        c.line(rail, DARK, 32)
        c.line(rail, TAPE, 21, 68)
        c.line(offset(rail, dx=side*8), CREAM, 1.5, 60)
        c.stroke(offset(rail, dx=side*19))
        c.stroke(offset(rail, dx=-side*19), '#71928c')
    belt = [(0, 387), (56, 400), (126, 424), (386, 424), (456, 400), (512, 387)]
    c.line(belt, SHADOW, 78)
    c.line(offset(belt, -35), ORANGE, 8, 141)
    reflector(c, belt, 32)
    c.line(offset(belt, 28), TAPE, 6, 75)
    hem = [(0, 811), (90, 820), (256, 827), (422, 820), (512, 811)]
    c.poly(hem+[(512, H), (0, H)], SHADOW)
    c.line(hem, DARK, 6)
    c.stroke(offset(hem, -7))
    c.stroke(offset(hem, 9))
    c.line(offset(hem, 16), DARK, 4)
    c.line(offset(hem, 20), SEAM, 2)


def rear(c):
    c.mark(256, 267, 84)
    c.text(256, 329, '青禾快送', 68, CREAM, HAN, weight=1.1, lean=.15, rough=122)
    c.text(256, 375, 'Q I N G H E      E X P R E S S', 18, CREAM, lean=.14)
    for i in range(3):
        for x in (107+13*i, 371+13*i):
            c.poly([(x, 382), (x+7, 368), (x+15, 368), (x+8, 382)], ORANGE)
    # Ventilated storm flap, bar tacks and two side gussets.
    flap = [(43, 500), (119, 535), (393, 535), (469, 500)]
    c.line(offset(flap, 7), SHADOW, 32)
    c.line(offset(flap, 6), DARK, 18)
    c.line(offset(flap, -5), SEAM, 4)
    c.stroke(offset(flap, -12))
    for i in range(20):
        x = 128+i*13
        c.line([(x, 538), (x+5, 545)], '#224548', 2)
    for side in (1, -1):
        path = [(x if side > 0 else W-x, y) for x, y in [(61, 532), (83, 575), (97, 740), (85, 794)]]
        c.line(path, SHADOW, 21)
        c.line(path, DARK, 6)
        c.stroke(offset(path, dx=side*7))
        for y in (536, 540, 544):
            x = 75 if side > 0 else 437
            c.line([(x-5, y), (x+5, y)], ORANGE, 2)
    for i in range(7):
        x = 138+i*32
        c.poly([(x, 698), (x+21, 659), (x+44, 659), (x+23, 698)],
               ORANGE if i < 2 else TAPE, 72)
    c.text(256, 730, 'CITY   RIDER    /    QH   07', 15, THREAD)
    c.stroke([(124, 773), (388, 773)], SEAM)
    c.stroke([(124, 779), (388, 779)], SEAM)


def pocket(c, side):
    # Match the curved outer edge of both raised pocket meshes in character-workwear.
    def curve(v, lo=.18, hi=.84):
        return [(256+side*256*u, H*(.518-v*(.394+.095*math.sin(math.pi*.89*u)))/.535)
                for u in np.linspace(lo, hi, 32)]

    edge = curve(.43) + curve(.12)[::-1]
    c.line(edge+[edge[0]], DARK, 7)
    c.poly(edge, SHADOW, 218)
    c.line(curve(.129, .2, .82), SEAM, 2)
    c.stroke(curve(.137, .207, .813))
    c.stroke(curve(.345, .207, .813) + curve(.137, .207, .813)[::-1] + curve(.345, .207, .207)[:1])
    flap = curve(.462, .15, .87)+curve(.38, .15, .87)[::-1]
    c.line(offset(flap+[flap[0]], 3), DARK, 8)
    c.poly(flap, '#1c5151', 193)
    c.stroke(curve(.45, .17, .85))
    c.stroke(curve(.39, .17, .85))
    c.line(curve(.417, .2, .82), DARK, 12)
    c.line(curve(.42, .2, .82), THREAD, 1.5)
    c.stroke(curve(.417, .2, .82), '#657d77', step=4, width=1.7)
    x, y = curve(.417, .25, .25)[0]
    c.box(x-7, y-5, 14, 12, 3, '#596c6b', 88)
    c.box(x-5, y, 10, 29, 3, DARK, 132)
    c.box(x-3, y+13, 6, 12, 1, ORANGE, 159)
    if side == -1:
        c.box(60, 692, 73, 38, 2, DARK)
        c.text(96, 707, 'QH / 07', 15, CREAM, TALL)
        c.line([(68, 721), (123, 721)], ORANGE, 3)
    else:
        for x in (383, 397, 411, 425):
            c.poly([(x, 727), (x+8, 710), (x+16, 710), (x+8, 727)], TAPE, 85)


def chest(c):
    # Rubber crest with a golden enamel pin above, and a clipped ID opposite.
    badge = [(89, 249), (222, 249), (222, 337), (206, 365), (155, 379), (104, 365), (89, 337)]
    c.line(badge+[badge[0]], DARK, 9)
    c.poly(badge, SHADOW, 181)
    c.line(badge+[badge[0]], ORANGE, 3.4, 157)
    c.mark(156, 286, 76)
    c.text(156, 330, '青禾快送', 28, CREAM, HAN, weight=.35, lean=.14)
    c.text(156, 356, 'E X P R E S S', 13, CREAM, lean=.14)
    for size, ink in ((15, DARK), (13, '#dca75b'), (10, RUST), (9, ORANGE)):
        c.box(195-size, 215-size, 2*size, 2*size, size, ink, 70)
    star = [(195+math.sin(.2*math.pi*i)*r, 215-math.cos(.2*math.pi*i)*r)
            for i, r in enumerate([8, 4]*5)]
    c.poly(star, CREAM, 77)
    c.box(284, 264, 140, 105, 7, DARK)
    c.box(284, 259, 140, 105, 7, '#718683', 123)
    c.box(287, 262, 134, 99, 5, CREAM, 115)
    c.box(287, 262, 134, 33, 4, ORANGE, 118)
    c.mark(310, 279, 31, SHADOW, CREAM)
    c.text(373, 281, '骑 手 证', 18, DARK, HAN, weight=.5)
    c.text(354, 319, 'QH-07', 45, DARK, TALL)
    for i, width in enumerate(np.random.default_rng(7).uniform(.6, 2.05, 46)):
        x = 298+i*2.4
        c.line([(x, 343), (x, 352)], SHADOW, width, 136)
    c.box(332, 238, 45, 31, 4, SHADOW)
    c.box(336, 241, 37, 23, 3, '#94a099', 74)
    c.box(339, 244, 31, 13, 3, DARK)
    c.line([(339, 260), (369, 260)], CREAM, 1, 66)


def zip_front(c):
    c.box(236, 0, 40, 844, 0, DARK)
    c.box(239, 0, 34, 844, 0, SHADOW)
    for x in (242, 270):
        c.stroke([(x, 0), (x, 839)])
    c.box(248, 0, 16, 844, 0, DARK)
    for y in range(110, 837, 5):
        for x, dy in ((249, 0), (255, 2.5)):
            c.box(x, y+dy, 8, 2.7, 1, '#647778', 94)
            c.line([(x+1, y+dy), (x+6, y+dy)], '#b4c3b5', .8, 73)
    c.box(244, 225, 24, 32, 4, '#788d88', 79)
    c.box(248, 230, 16, 22, 3, DARK)
    c.box(251, 240, 10, 43, 3, '#9caaa0', 72)
    c.box(247, 267, 18, 48, 4, DARK)
    c.box(250, 270, 12, 41, 2, ORANGE, 153)
    for y in range(281, 303, 5):
        c.line([(251, y), (261, y)], RUST, 1)


def shell():
    size = (W*SCALE//2, H*SCALE//2)
    atlas = Image.new('RGB', (size[0]*3, size[1]))
    rough = Image.new('L', atlas.size)
    rng = np.random.default_rng(73189)
    yy, xx = np.mgrid[:size[1], :size[0]].astype('float32')
    x, y = xx*2/SCALE, yy*2/SCALE
    for panel in range(3):
        c = Fabric()
        if panel == 1:
            shoulders(c)
        else:
            torso(c)
            if panel == 0:
                pocket(c, -1)
                pocket(c, 1)
                chest(c)
                zip_front(c)
            else:
                rear(c)
        # Ripstop reinforcement grid, twill texture and localized folds near the seams.
        mask = np.asarray(c.rough.resize(size, Image.LANCZOS)).astype('float32')
        albedo = np.asarray(c.face.resize(size, Image.LANCZOS)).astype('float32')
        weave = np.sin((xx+yy)*2.1)*2.2 + np.cos((xx-yy)*1.58)*1.45
        weave += np.where((xx % 17 < 1) | (yy % 17 < 1), 4.6, -.44)
        weave += rng.normal(0, 1.24, mask.shape)
        fabric = np.clip((mask-90)/100, .14, 1)
        shade = 1 + .026*np.sin(x/19+np.cos(y/39)) + .015*np.sin(y/21+np.sin(x/34))
        creases = .11*np.cos((x+11*np.sin(y/23))/8) * np.exp(-((y-804)/94)**2)
        creases += .094*np.sin(y/8+.16*x)*np.exp(-((np.abs(x-256)-220)/36)**2)
        if panel != 1:
            # Tension fans out from each side panel, especially below the armhole.
            side = np.abs(x-256)
            for height, slope in [(283, .44), (344, .63), (527, -.18), (755, -.3)]:
                t = (y-height-slope*(245-side)+9*np.sin(x/39))/10
                creases += .29*t*np.exp(-t*t-((side-208)/69)**2)
            if panel == 0:
                # Soft occlusion along the placket, bellows and overhanging pocket flap.
                creases -= .30*np.exp(-((side-21)/6)**2)
                flap_y = H*(.518-.38*(.394+.095*np.sin(math.pi*.89*side/256)))/.535
                creases -= .49*np.exp(-((y-flap_y-7)/11)**2-((side-130)/89)**8)
                creases -= .32*np.exp(-((side-217)/7)**2-((y-657)/119)**6)
        albedo *= (shade+creases*fabric)[:, :, None]
        albedo += (weave*fabric)[:, :, None]
        xy = panel*size[0], 0
        atlas.paste(Image.fromarray(np.uint8(np.clip(albedo, 0, 255))), xy)
        rough.paste(Image.fromarray(np.uint8(np.clip(mask+weave, 0, 255))), xy)
    atlas.save(OUT/'express-shell.webp', quality=91, method=5)
    rough.convert('RGB').save(OUT/'express-rough.webp', quality=83, method=5)


def coordinates(part, size):
    """Rasterize rest pose XYZ at UV texel centers, leaving the gaps empty."""
    def decode(key, dtype, count):
        return np.frombuffer(base64.b64decode(part[key]), dtype).reshape(-1, count)

    vertices = decode('position', '<i2', 3)/10000
    uv = decode('uv', '<u2', 2)/65535
    uv[:, 1] = 1-uv[:, 1]
    uv = uv*size-.5
    result = np.zeros((size, size, 3), dtype='float32')
    for tri in decode('index', '<u2', 3):
        tex = uv[tri]
        x0, y0 = np.maximum(0, np.ceil(tex.min(axis=0)).astype(int))
        x1, y1 = np.minimum(size, np.floor(tex.max(axis=0)).astype(int)+1)
        if x0 >= x1 or y0 >= y1:
            continue
        a, b, c = tex
        u, v = b-a, c-a
        det = u[0]*v[1]-u[1]*v[0]
        if abs(det) < 1e-7:
            continue
        y, x = np.ogrid[y0:y1, x0:x1]
        x = x-a[0]
        y = y-a[1]
        s, t = (x*v[1]-y*v[0])/det, (y*u[0]-x*u[1])/det
        valid = (s >= 0) & (t >= 0) & (s+t <= 1)
        p, q, r = vertices[tri]
        result[y0:y1, x0:x1][valid] = p + s[valid, None]*(q-p) + t[valid, None]*(r-p)
    return result


def underlayer():
    actor = json.loads((ROOT/'character-geometry.json').read_text())['characters']['courier']
    size = 2048
    xyz = coordinates(actor['parts']['clothes'], size)
    covered = xyz[:, :, 1] > 0
    row, col = np.where(covered)
    pos = xyz[covered]
    x, y, z = pos.T
    side = np.sign(x)
    x[:] = np.abs(x)
    # UV islands on the courier atlas. Regions on the model touch at the armpits.
    u, v = col/size, row/size
    pants = (v > .56) & (u < .59)
    sleeves = (u > .305) & (u < .825) & (v > .295) & (v < .54)
    body = ~(sleeves | pants)
    fabric = np.empty_like(pos)

    def dye(mask, color):
        fabric[mask] = tuple(bytes.fromhex(color[1:]))

    # The bands run perpendicular to the upper arm and forearm, not flat across UV.
    shoulder, elbow, wrist = np.array(actor['joints'][27:30], dtype='float32')

    def along(a, b):
        return ((pos-a) @ (b-a))/np.dot(b-a, b-a)

    upper, lower = along(shoulder, elbow), along(elbow, wrist)
    dye(body, SHADOW)
    dye(body & (y > 1.328) & (x > .093), ORANGE)
    dye(body & (y > 1.419) & (x < .092), DARK)
    dye(body & (abs(y-1.479) < .004), ORANGE)
    dye(body & (abs(y-1.255) < .011), TAPE)
    dye(body & (abs(y-1.238) < .002), TAPE)
    dye(body & (y < .925), DARK)
    dye(body & (abs(y-.939) < .002), SEAM)
    dye(sleeves, TEAL)
    dye(sleeves & (upper < .64), ORANGE)
    dye(sleeves & (abs(upper-.63) < .053), RUST)
    dye(sleeves & (abs(upper-.63) < .038), DARK)
    dye(sleeves & (abs(upper-.46) < .058), TAPE)
    dye(sleeves & (abs(upper-.56) < .014), TAPE)
    dye(sleeves & (abs(upper-.389) < .006), RUST)
    dye(sleeves & (upper > .83) & (lower < .36), SHADOW)
    dye(sleeves & (abs(lower-.34) < .013), DARK)
    dye(sleeves & (abs(lower-.39) < .006), SEAM)
    dye(sleeves & (lower > .81), DARK)
    dye(sleeves & (abs(lower-.72) < .045), TAPE)
    dye(sleeves & (abs(lower-.80) < .014), ORANGE)
    dye(sleeves & (abs(lower-.93) < .015), '#2c4647')
    dye(sleeves & (abs(lower-.96) < .005), THREAD)

    # Small rubber wing badge on each deltoid, with the artwork facing forward.
    patch = Fabric()
    patch.box(0, 0, 180, 180, 90, DARK)
    patch.box(5, 5, 170, 170, 85, CREAM)
    patch.box(9, 9, 162, 162, 81, TEAL)
    patch.mark(91, 91, 133)
    a = side*(-.012-z)/.053
    b = (upper-.171)/.205
    on_badge = sleeves & (a*a+b*b < 1) & ((x-.183)*.75+(y-1.377)*.66 > .029)
    px, py = [np.int32((1+t[on_badge])*90*SCALE) for t in (a, b)]
    fabric[on_badge] = np.asarray(patch.face)[py, px]

    # Keep the original cloth wear on the trousers, tint and panel only that island.
    source = Image.open(OUT/'courier.webp').convert('RGB').resize((size, size), Image.LANCZOS)
    wear = np.asarray(source)[row[pants], col[pants]].mean(axis=1)
    dye(pants, '#2a3e44')
    dye(pants & (y < .181), SHADOW)
    knee = abs(y-.493)-.18*z
    dye(pants & (knee < .090) & (z < -.01), '#25343c')
    dye(pants & (abs(knee-.09) < .002) & (z < -.02), DARK)
    dye(pants & (abs(knee-.097) < .0015) & (z < -.02), '#53686b')
    piping = pants & (x > .151) & (abs(z+.006) < .008) & (y > .194)
    dye(piping, DARK)
    dye(piping & (abs(z+.006) < .0026), ORANGE)
    dye(pants & (abs(y-.176) < .009), TAPE)
    dye(pants & (abs(y-.156) < .003), ORANGE)
    fabric[pants] *= np.clip(.44+wear[:, None]/109, .65, 1.22)
    rng = np.random.default_rng(45809)
    folds = .033*np.sin((x+z)*123+np.sin(y*80)) + .024*np.cos(y*108+np.sin(x*92))
    crimp = np.cos(upper*69+z*86+np.sin(z*28+y*94))
    folds += .14*crimp*np.exp(-((upper-1)/.23)**2)*sleeves
    folds += .09*np.cos(lower*88+x*64+z*33)*np.exp(-((lower-.61)/.18)**2)*sleeves
    fabric *= (1+folds)[:, None]
    fabric += rng.normal(0, 1.7, y.size)[:, None]
    # Dilate each island to prevent sampling a different fabric at low mip levels.
    color = np.array(Image.new('RGB', (size, size), SHADOW))
    color[covered] = np.uint8(np.clip(fabric, 0, 255))
    distance, nearest = distance_transform_edt(~covered, return_indices=True)
    rim = (~covered) & (distance < 13)
    color[rim] = color[tuple(nearest[:, rim])]
    Image.fromarray(color).save(OUT/'express-under.webp', quality=91, method=5)


if __name__ == '__main__':
    shell()
    underlayer()
