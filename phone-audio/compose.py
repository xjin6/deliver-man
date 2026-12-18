"""Regenerate the three original instrumental recordings with numpy, scipy and ffmpeg.
The score, drum sounds and synthesized instruments below need no external samples.
Optional argument: a directory to keep MP3 previews for listening.
"""
import base64
import json
from pathlib import Path
import subprocess
import sys

import numpy as np
from scipy import signal

RATE = 44100
TAU = np.pi * 2
ROOT = Path(__file__).resolve().parent


def filt(x, hz, mode='lowpass'):
    return signal.sosfilt(signal.butter(2, hz, btype=mode, fs=RATE, output='sos'), x, axis=0)


def ads(t, attack, end, release):
    return np.minimum(1., t / attack) * np.exp(-np.maximum(0., t-end)/release)


def render(style):
    rng = np.random.default_rng(731 + style)
    bpm, bars, swing = [(108, 40, .035), (80, 32, .067), (126, 48, .013)][style]
    beat = 60 / bpm
    duration = bars*4*beat+1.9
    length = round(duration*RATE)
    instruments = np.zeros((length, 2))
    drums = np.zeros((length, 2))
    room = np.zeros((length, 2))
    delay = np.zeros((length, 2))
    duck = np.ones(length)

    def write(target, x, start, gain, pan=0):
        i = max(0, round(start*RATE))
        j = min(length, i+len(x))
        if j <= i:
            return
        v = gain*x[:j-i]
        target[i:j, 0] += v*np.sqrt(1.-pan)
        target[i:j, 1] += v*np.sqrt(1.+pan)

    def drum(tick, kind, level=1, pan=0):
        time = tick*beat+.055
        if kind!='kick':
            time += rng.uniform(-.006, .006)
        t = np.arange(round(RATE * (.94 if kind=='open' else .5))) / RATE
        n = rng.normal(size=len(t))
        if kind=='kick':
            f, tail = [(51, .103), (49, .119), (55, .137)][style]
            x = np.sin(TAU*(f*t+2.1*(1-np.exp(-t*61))+.35*(1-np.exp(-t*310))))
            x = np.tanh(x*1.9)*np.exp(-t/tail)+.21*filt(n,4000)*np.exp(-t*420)
            x *= np.minimum(1,t*1220)
            level *= .65
            i = round(time*RATE)
            a = duck[i:i+len(t)]
            np.minimum(a, 1.-[.45,.23,.55][style]*np.exp(-t[:len(a)]/.142), out=a)
        elif kind=='snare':
            x = (.53*np.sin(TAU*(176*t+.7*(1.-np.exp(-t*60))))*np.exp(-t*25)
                 + .83*filt(n,(840,7600),'bandpass')*np.exp(-t*14))
            if style!=1:
                for dt in [.008,.018,.026]:
                    x += .49*filt(n,(800,4500),'bandpass')*np.exp(-np.maximum(t-dt,0.)*48)*(t>dt)
            level *= .43
            write(room,x,time,level*.25,pan)
        elif kind=='rim':
            x = (.55*np.sin(TAU*1518*t)+.32*np.sin(TAU*852*t)+n*.4)*np.exp(-t*115)
            level *= .29
        else:
            x = filt(n,(6040,16000),'bandpass')
            x += .15*np.sin(TAU*7123*t)*np.sin(TAU*3541*t)
            x *= np.exp(-t*(7 if kind=='open' else 32 if kind=='shake' else 63))
            x *= np.minimum(1,t*(65 if kind=='shake' else 1200))
            level *= .093 if kind=='open' else .106
        write(drums,x,time,level,pan)

    def note(tick,midi,beats,level,inst,pan=0):
        start=max(0,tick*beat+.055+rng.uniform(-.004,.004))
        end = beat*beats
        t = np.arange(round(RATE*(end + (.26 if inst=='bass' else 1.14))))/RATE
        f = 440*2**((midi-69+rng.uniform(-.025,.025))/12)
        p = TAU*f*t
        echo = 0
        reverb = .16
        if inst=='keys':
            # Tine piano, short metallic attack over a soft sustained fundamental.
            x = np.sin(p+.6*np.sin(2*p)*np.exp(-t*4.7))
            x += .29*np.sin(2.003*p)*np.exp(-2*t)+.2*np.sin(5.01*p)*np.exp(-9*t)
            x *= np.exp(-t*1.42)*ads(t,.007,end,.139)
            x *= .87+.13*np.sin(2.1*TAU*t+pan)
            reverb=.27
        elif inst=='bass':
            x = np.sin(p)+.36*np.sin(p*2)*np.exp(-t*4)+.25*np.sin(p*3)*np.exp(-t*2)
            x = np.tanh(1.55*x)*ads(t,.008,end,.052)*np.exp(-t*.75)
            reverb=.03
        elif inst=='pad':
            x = np.sin(p)+.37*np.sin(2*p)+.16*np.sin(3*p)
            x += .87*np.sin(p*1.003+.9)+.29*np.sin(p*1.995)
            x *= ads(t,min(end*.55,.22),end,.33)*.47*(1.+.13*np.sin(4*t))
            reverb=.32
        elif inst=='pluck':
            x = np.sin(p + 1.17*np.sin(2*p+.4)*np.exp(-11*t))
            x += .41*np.sin(p*2.004)+.16*np.sin(3.01*p)*np.exp(-4*t)
            x += .065*filt(rng.normal(size=len(t)),(1500,6900),'bandpass')*np.exp(-t*59)
            x *= ads(t,.003,end,.102)*np.exp(-t*4.3)
            reverb=.38
            echo=.24
        elif inst=='lead':
            p += .17*np.sin(TAU*t*5.15)*np.minimum(1,t*3.)-.075*np.exp(-t*48)
            x = np.sin(p+.36*np.sin(p)*np.exp(-t*4))
            x += .17*np.sin(2.01*p)+.16*np.sin(3*p)*np.exp(-2*t)
            x += .26*np.sin(.997*p+.5)
            x *= ads(t,.023,end,.087)*np.exp(-t*.69)
            echo=.26
            reverb=.30
        elif inst=='glass':
            x = np.sin(p)+.21*np.sin(3.006*p)*np.exp(-t*4.1)+.35*np.sin(1.997*p)*np.exp(-2.6*t)
            x *= np.exp(-t*1.88)*ads(t,.012,end,.16)
            echo=.31
            reverb=.28
        elif inst=='wave':
            wobble=.83+np.sin(TAU*1.1*t)*.1
            x = sum((np.sin(p*h)+.61*np.sin(1.004*p*h+.9))*wobble**h/h for h in range(1,9))
            x *= ads(t,.032,end,.11)*.55*np.exp(-t*.75)
            echo=.21
            reverb=.24
        else:
            raise ValueError(inst)
        write(instruments,x,start,level,pan)
        write(room,x,start,level*reverb,pan)
        if echo:
            write(delay,x,start,level*echo,pan)

    harmony = [
        # Root, inner voicing, short melody grouped by beat offset.
        [(41,[57,60,64,67]), (40,[55,59,62,67]), (38,[53,57,60,64]), (43,[53,57,59,64]),
         (41,[57,60,64,67]), (40,[56,59,62,65]), (45,[55,60,64,71]), (43,[55,59,62,69])],
        [(38,[53,57,60,64]), (43,[53,57,59,64]), (36,[52,55,59,62]), (45,[55,61,64,70]),
         (38,[53,57,60,64]), (43,[53,57,59,62]), (40,[55,59,62,67]), (45,[55,60,64,67])],
        [(34,[53,57,60,65]), (38,[53,57,62,65]), (41,[53,57,60,67]), (36,[52,55,60,64]),
         (34,[53,57,60,65]), (31,[53,58,62,67]), (38,[53,57,62,69]), (36,[52,55,60,67])]
    ][style]
    melody=[
        [[(.5,76,.55),(1.25,74,.28),(1.75,72,.61),(2.75,69,.63)],
         [(.16,67,.33),(.75,71,.5),(1.5,74,.54),(2.25,76,1.2)],
         [(0,72,.7),(1,74,.5),(1.75,76,.45),(2.5,69,.81)],
         [(.5,71,.44),(1,72,.3),(1.5,74,1.07),(3.25,67,.44)],
         [(.25,69,.37),(.75,72,.56),(1.5,76,1.06),(3,79,.52)],
         [(0,77,.6),(.75,76,.56),(1.5,74,.42),(2,71,.57),(3,68,.57)],
         [(.25,69,.5),(1,72,.44),(1.75,76,.66),(2.5,71,1.23)],
         [(0,74,.72),(1.25,72,.42),(2,71,.82),(3.25,67,.5)]],
        [[(0,69,.71),(1,72,.45),(1.65,76,1.1),(3.25,74,.33)],
         [(.16,71,.55),(.75,69,.46),(1.33,67,1.06),(3,65,.66)],
         [(0,64,1.2),(1.65,67,.27),(2,71,.85),(3,74,.44)],
         [(.67,73,.88),(1.68,70,.47),(2.32,69,1)],
         [(.16,72,.66),(1,69,.48),(1.66,65,.33),(2,64,.55),(3.25,62,.6)],
         [(.16,67,.69),(1.3,69,.35),(1.67,71,.88),(3.25,69,.5)],
         [(0,67,.33),(.34,71,.55),(1.25,74,1.15),(3,71,.67)],
         [(0,69,1.1),(1.8,64,.55),(2.66,67,.47),(3.33,69,.45)]],
        [[(0,77,1.1),(1.5,81,.95),(3,79,.61)],[(0,77,.64),(.75,76,.43),(1.5,74,1.85)],
         [(.5,72,.55),(1.25,76,.37),(1.75,77,.68),(2.75,81,.84)],
         [(0,79,1.44),(2.,76,.64),(3,72,.58)],
         [(0,74,.84),(1,77,.42),(1.5,81,1.88)],
         [(0,82,.55),(.75,81,.53),(1.5,79,.44),(2,74,1.53)],
         [(.25,77,.35),(.75,76,.42),(1.5,74,1.08),(3,69,.63)],
         [(0,72,1.24),(1.5,76,.71),(2.5,79,1.)]]
    ][style]
    for bar in range(bars):
        t=4*bar
        i=bar%8
        root,chord=harmony[i]
        intro=bar<4
        breakaway=bar>=16 and bar<20
        outro=bar>=bars-4
        low=intro or breakaway or outro
        full=not low and (bar>=8 or style==0)
        pad_level=[.044,.045,.068][style]
        keys_level=[.115,.134,.085][style]
        for j,n in enumerate(chord):
            if style!=1 or not intro:
                note(t+j*.013,n,3.68,pad_level,'pad',(-.71,.45,-.24,.78)[j])
            for offset,level in [[(0,1.),(1.75,.78),(3.25,.61)],[(0,1.),(2.68,.7)],[(0,.74)]][style]:
                if low and offset:
                    continue
                note(t+offset+j*.017,n+(-12 if style==2 else 0),1.88 if low else .78,keys_level*level,'keys',(-.33,.22,.48,-.41)[j])
        if not intro or i>=2:
            seq = [[(0,0,.64),(.83,12,.24),(1.55,7,.4),(2.33,0,.38),(3.,7,.29),(3.5,12,.32)],
                   [(0,0,1.36),(1.71,7,.51),(2.55,12,.58),(3.38,0,.41)],
                   [(0,0,.85),(1,0,.39),(1.5,12,.32),(2,0,.76),(3,7,.32),(3.5,12,.35)]][style]
            for off,delta,dur in seq:
                if not low or off==0:
                    note(t+off,root+delta,2.8 if low else dur,.31 if not delta else .21,'bass')
        if not breakaway and not (outro and i>=6):
            if not intro or i>=2:
                for off in [[0,1.65,2,3.55],[0,1.72,2.56],[0,1,2,3]][style]:
                    if not intro or off==0: drum(t+off,'kick')
                for off in [1,3]:
                    if not intro:
                        drum(t+off+.027,'snare' if style!=1 else 'rim',.92)
                        if style==1:drum(t+off+.052,'snare',.37)
            for step in range(8):
                if step%2==0 and low: continue
                off=step*.5+(swing if step%2 else 0)
                drum(t+off,'open' if step%4==3 and full and style!=1 else 'hat',.42 if not step%2 else .78,(-.26,.31)[step%2])
                if full and step%2:drum(t+off+.227,'shake',.73,.55)
            if i==7 and full:
                drum(t+3.72,'snare',.42,-.14)
                drum(t+3.88,'snare',.55,.19)
        if style==2 or (style==0 and not low):
            for j,ix in enumerate([0,2,1,3,0,3,1,2]):
                if style==0 and j%2==0:continue
                note(t+.5*j+swing*(j%2),chord[ix]+(0 if style==0 else 12),.35,.078 if full else .1,'pluck',.47*np.sin(j*1.38))
        for j,(off,n,dur) in enumerate(melody[i]):
            if bar>=bars-2 and j>1:continue
            if bar>=8 and bar<16 and style==0 and j%2==1:
                n+=5 if n%12 in (2,4,7) else -5
            if breakaway or intro or outro: inst='glass' if style!=1 else 'keys'
            else: inst=['lead','glass','wave'][style]
            note(t+off,n,dur,.152 if inst!='wave' else .181,inst,(-.09,.07,.05)[style])
            if full and bar>=20 and j%2==0:
                note(t+off+.055,n-12,dur,.087,'glass',-.47)
            if bar%8==7 and off<2 and full:note(t+off+.68,n-12,.3,.098,'pluck',.56)
    # Stereo early reflections, an exponentially decaying diffuse tail and
    # a tempo-locked ping-pong send. No per-frame DSP in the running game.
    e = filt(delay,4500)
    for i in range(1,5):
        lag=round(RATE*beat*.75*i)
        instruments[lag:] += e[:-lag,::-1 if i%2 else 1]*(.42**(i-1))
    impulse = np.arange(RATE)/RATE
    for ch in [0,1]:
        ir=filt(rng.standard_normal(RATE)*np.exp(-impulse*6),5500)*.014
        ir[:804]=0
        tail=signal.oaconvolve(room[:,ch],ir,mode="full")[:length]
        instruments[:,ch]+=tail
    mixed=(instruments*duck[:,None]+drums)
    mixed=filt(mixed,29,'highpass')
    mixed=filt(mixed,[15600,10000,16400][style])
    mixed=np.tanh(1.04*mixed)
    mixed[:2200]*=np.linspace(0,1,2200)[:,None]
    end=round(RATE*4.0)
    mixed[-end:]*=np.linspace(1,0,end)[:,None]
    mixed *= min(.935/np.abs(mixed).max(), .17/np.sqrt(np.mean(mixed**2)))
    return mixed.astype('<f4')


tracks={}
for n,key in enumerate(['canal','steps','flyover']):
    recording=render(n)
    raw=subprocess.check_output(['ffmpeg','-hide_banner','-loglevel','error','-f','f32le','-ar',str(RATE),'-ac','2','-i','pipe:0',
                                 '-c:a','libmp3lame','-b:a','112k','-f','mp3','pipe:1'],input=recording.tobytes())
    if len(sys.argv)>1:
        (Path(sys.argv[1])/(key+'.mp3')).write_bytes(raw)
    tracks[key]='data:audio/mpeg;base64,'+base64.b64encode(raw).decode('ascii')
    print(key,len(raw),'bytes',len(recording)/RATE,'seconds',flush=True)
(ROOT/'recordings.json').write_text(json.dumps(tracks,separators=(',',':'))+'\n')
