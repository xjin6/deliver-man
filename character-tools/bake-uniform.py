"""Bake original courier soft-shell panels, welded pockets and workwear trim."""
from pathlib import Path
import base64
import json
import os
import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageFilter

OUT = Path(__file__).resolve().parents[1] / 'character-assets'
WIDTH, HEIGHT = 512, 896
font_dir = Path(os.environ.get('QINGHE_FONT_DIR', '/System/Library/Fonts/Supplemental'))
display_face = str(font_dir / 'Arial Narrow Bold.ttf')
small = ImageFont.truetype(str(font_dir/'Arial Narrow Bold.ttf'), 15)
micro = ImageFont.truetype(str(font_dir/'Arial Narrow.ttf'), 11)
bold = ImageFont.truetype(str(font_dir/'Arial Bold.ttf'), 32)
brand = ImageFont.truetype(display_face, 45)
module = ImageFont.truetype(display_face, 23)


def stitch(draw, points, shade, line_width=1, step=6):
    for (x,y),(xx,yy) in zip(points,points[1:]):
        length = max(1, int(np.hypot(xx-x, yy-y)))
        for i in range(0, length, step):
            lo,hi=i/length,min(i+step*.48,length)/length
            draw.line((x+(xx-x)*lo,y+(yy-y)*lo,x+(xx-x)*hi,y+(yy-y)*hi),fill=shade,width=line_width)


def outfit(role, main, yoke, teal, brand_name):
    atlas=Image.new('RGB',(3*WIDTH,HEIGHT),main)
    rough=Image.new('L',atlas.size,208)
    for panel in [0,1,2]:
        tile=Image.new('RGB',(WIDTH,HEIGHT),main)
        mask=Image.new('L',(WIDTH,HEIGHT),208)
        p=ImageDraw.Draw(tile);r=ImageDraw.Draw(mask)
        seam=(26,46,46);light=(117,155,145);safety=(212,214,177);stripe=(168,186,172)
        if panel==1:
            p.rectangle((0,0,WIDTH,HEIGHT),fill=yoke)
            for x in range(0,WIDTH,9):p.line((x,0,x,HEIGHT),fill=tuple(int(a*.92+b*.08) for a,b in zip(yoke,teal)),width=2)
            p.rectangle((48,0,87,HEIGHT),fill=stripe);p.rectangle((WIDTH-87,0,WIDTH-48,HEIGHT),fill=stripe)
        else:
            # Dark rain yoke and piping turn over the shoulder and run into the armhole.
            yoke_edge=[(0,232),(94,267),(165,295),(346,295),(419,267),(512,232)]
            p.polygon([(0,0),(512,0)]+yoke_edge[::-1],fill=yoke)
            p.line(yoke_edge,fill=seam,width=6);stitch(p,[(x,y+5) for x,y in yoke_edge],light)
            for x,s in [(41,1),(471,-1)]:
                rail=[(x,0),(x+s*17,174),(x+s*22,299),(x+s*8,407)]
                p.line(rail,fill=seam,width=24);p.line(rail,fill=stripe,width=15);r.line(rail,fill=92,width=15)
                stitch(p,[(x+s*15,y) for x,y in rail],light)
            for y,width in [(432,23),(461,6)]:
                path=[(0,y-18),(102,y),(405,y),(512,y-18)]
                p.line(path,fill=safety,width=width);r.line(path,fill=78,width=width)
            for y,col in [(816,seam),(825,light),(832,seam)]:
                p.line([(0,y),(256,y+9),(512,y)],fill=col,width=3)
            if panel==0:
                p.rectangle((246,110,266,836),fill=seam)
                for y in range(122,829,5):
                    p.line((252,y,258,y+1),fill=(132,146,136),width=2)
                    p.line((257,y+2,262,y+3),fill=(84,103,99),width=2)
                for x in (26,305):
                    p.polygon([(x,545),(x+179,535),(x+177,705),(x+163,722),(x+12,728)],fill=yoke,outline=seam)
                    sew=[(x+6,558),(x+7,702),(x+17,721),(x+163,716),(x+172,704),(x+174,550)]
                    stitch(p,sew,light)
                    p.line((x+4,565,x+176,554),fill=seam,width=9);p.line((x+7,562,x+173,551),fill=light,width=2)
                    p.rectangle((x+25,560,x+39,587),fill=(48,58,56),outline=light)
                p.rounded_rectangle((91,319,222,381),radius=4,fill='#243938',outline='#c0cfb2',width=2)
                p.text((156,343),brand_name,fill='#e7e2bb',font=module,anchor='mm')
                p.text((156,367),'COURIER   0 7' if role=='courier' else 'EXPRESS   1 2',fill='#cad3bc',font=micro,anchor='mm')
                p.line((307,336,417,329),fill=seam,width=10);p.line((307,332,417,325),fill='#93b2a1',width=2)
                p.rounded_rectangle((315,335,327,362),2,fill=teal,outline=light,width=1)
            else:
                p.text((256,203),brand_name+' EXPRESS',fill='#e2e8cc',font=brand,anchor='mm')
                p.text((256,250),'Q I N G H E   /   C O U R I E R' if role=='courier' else 'X I N G S U   /   E X P R E S S',fill='#b8d0b9',font=small,anchor='mm')
                # Vented storm flap, side gussets, rear reflective chevrons.
                for x in (60,423):
                    p.polygon([(x,535),(x+26,548),(x+18,739),(x+6,729)],fill=yoke)
                    stitch(p,[(x,535),(x+7,729)],light)
                for x in [173,204,235,266,297]:
                    p.polygon([(x,649),(x+29,625),(x+42,625),(x+13,649)],fill=stripe)
        array=np.array(tile).astype('float32')
        yy,xx=np.mgrid[:HEIGHT,:WIDTH]
        rng=np.random.default_rng(591+panel)
        weave=np.sin(xx*np.pi*.65)*.75 + np.cos(yy*np.pi*.73)*1.1 + rng.normal(0,1.3,xx.shape)
        shade=1+.016*np.sin(xx/24+1.5*np.sin(yy/37))+.013*np.cos(yy/29+.8*np.sin(xx/42))
        array=np.uint8(np.clip(array*shade[:,:,None]+weave[:,:,None],0,255))
        atlas.paste(Image.fromarray(array),(panel*WIDTH,0))
        rough.paste(mask,(panel*WIDTH,0))
    atlas.save(OUT/(role+'-shell.webp'),quality=91,method=5)
    if role=='courier':
        rough.convert('RGB').save(OUT/'shell-rough.webp',quality=92,method=5)
    # Keep the new outer panels distinct from the soft sleeves, collar and lower hem.
    im=np.asarray(Image.open(OUT/(role+'.webp')).convert('RGB')).astype('float32')
    red,green,blue=im.transpose(2,0,1)
    dye = (green>red*1.25) & (green>blue*1.01) if role=='courier' else (red>green*1.36) & (red>blue*1.42)
    shade=np.clip(im.mean(axis=2)/85, .55,1.20)
    im[dye]=(np.array([41,68,72]) * shade[:,:,None])[dye]
    Image.fromarray(np.uint8(im)).save(OUT/(role+'-under.webp'),quality=90,method=5)


outfit('courier',(41,106,94),(35,69,67),(80,144,122),'QINGHE')
outfit('rival',(157,78,43),(83,58,46),(184,104,57),'XINGSU')


def uniform_coordinates(part, size):
    def array(key,fmt,n):
        return np.frombuffer(base64.b64decode(part[key]),fmt).reshape(-1,n)
    points=array('position','<i2',3)/10000
    uv=array('uv','<u2',2)/65535
    uv[:,1]=1-uv[:,1];uv=uv*size-.5
    xyz=np.zeros((size,size,3),dtype='float32')
    for tri in array('index','<u2',3):
        texture=uv[tri];verts=points[tri]
        lo=np.maximum([0,0],np.ceil(texture.min(axis=0)).astype(int))
        hi=np.minimum([size-1,size-1],np.floor(texture.max(axis=0)).astype(int))
        if np.any(lo>hi):continue
        yy,xx=np.mgrid[lo[1]:hi[1]+1,lo[0]:hi[0]+1];a,b,c=texture
        u=b-a;v=c-a;det=u[0]*v[1]-u[1]*v[0]
        if abs(det)<.00001:continue
        x=xx-a[0];y=yy-a[1]
        t=(x*v[1]-v[0]*y)/det;s=(u[0]*y-u[1]*x)/det
        inside=(s>=0)&(t>=0)&(s+t<=1)
        grid=xyz[lo[1]:hi[1]+1,lo[0]:hi[0]+1]
        grid[inside]=((1-t-s)[:,:,None]*verts[0]+t[:,:,None]*verts[1]+s[:,:,None]*verts[2])[inside]
    from scipy.ndimage import distance_transform_edt
    fill=distance_transform_edt(xyz[:,:,1]==0,return_distances=False,return_indices=True)
    return xyz[tuple(fill)].transpose(2,0,1)


def gate_uniform():
    lib=json.loads((OUT.parent/'character-geometry.json').read_text())
    old=np.array(Image.open(OUT/'security.webp').convert('RGB')).astype('float32')
    x,y,z=uniform_coordinates(lib['characters']['security']['parts']['clothes'],old.shape[0])
    upper=(y>.918)&(old[:,:,2]>old[:,:,0]+4)
    brightness=old.mean(axis=2)
    luminance=np.clip(.59+brightness/165,.59,1.22)
    body=np.array([49,68,81])*luminance[:,:,None]
    rear=(z>.058)&(np.abs(x)<.225)
    front=(z<-.065)&(np.abs(x)<.23)
    yoke=(y>1.335-np.abs(x)*.13)&(rear|front)
    body[yoke]=(np.array([43,63,75])*luminance[:,:,None])[yoke]
    piping=(np.abs(y-1.335+np.abs(x)*.13)<.0017)&(rear|front)
    body[piping]=[107,131,129]
    chest=(np.abs(np.abs(x)-.098)<.039)&(y>1.187)&(y<1.253)&front
    body[chest]=(np.array([42,60,74])*luminance[:,:,None])[chest]
    hem=(np.abs(np.abs(x)-.098)<.039)&(np.abs(y-1.246-.13*np.abs(np.abs(x)-.098))<.002)&front
    body[hem]=[101,117,118]
    fastener=(np.abs(np.abs(x)-.098)<.003)&(np.abs(y-1.238)<.003)&front
    body[fastener]=[172,169,143]
    tape=(np.abs(x)<.224)&(np.abs(y-1.163)<.011)&(front|rear)
    body[tape]=(np.array([173,186,174])*luminance[:,:,None])[tape]
    cuff=(np.abs(x)>.205)&(np.abs(y-1.156)<.008)
    body[cuff]=(np.array([153,169,161])*luminance[:,:,None])[cuff]
    # A real name strip projects only onto the front right chest, not the back.
    card=Image.new('RGB',(310,82),'#283a42');d=ImageDraw.Draw(card)
    d.rectangle((3,3,306,78),outline='#a0a897',width=3)
    facefont=ImageFont.truetype(display_face,39)
    d.text((154,33),'GATE STAFF',font=facefont,fill='#ece2c0',anchor='mm')
    d.text((154,64),'C O M M U N I T Y    /   0 3 1',font=micro,fill='#c5c6ae',anchor='mm')
    def label(mask,u,v,card):
        mask=mask&(u>=0)&(u<1)&(v>=0)&(v<1)
        body[mask]=np.array(card)[(v[mask]*card.height).astype(int),(u[mask]*card.width).astype(int)]
    label(front,.5-(x-.10)/.093,.5-(y-1.287)/.028,card)
    card=Image.new('RGB',(450,120),'#304755');d=ImageDraw.Draw(card)
    d.text((225,48),'NEIGHBORHOOD',font=brand,fill='#d1d6c3',anchor='mm')
    d.text((225,94),'N E I G H B O R H O O D     S E R V I C E',font=small,fill='#bfc9be',anchor='mm')
    label(rear,.5+x/.237,.5-(y-1.30)/.06,card)
    old[upper]=body[upper]
    Image.fromarray(np.uint8(np.clip(old,0,255))).save(OUT/'gate-uniform.webp',quality=91,method=5)


gate_uniform()
