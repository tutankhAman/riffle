"""Run with NumPy, SciPy and FFmpeg. All timings originate in cues.json."""
from pathlib import Path
import json, subprocess, re
import numpy as np
from scipy.io import wavfile
from scipy.signal import butter, sosfilt, fftconvolve

here = Path(__file__).resolve().parent
cue = json.loads((here.parent / 'cues.json').read_text())
rate = 48000
spf = rate // cue['fps']
N = spf * cue['frames']
beat = round(60 * rate / cue['bpm'])
assert beat == 32 * spf
shots = cue['shots']
tau = 2*np.pi

def measure(path):
    s = subprocess.run(['ffmpeg','-hide_banner','-i',str(path),'-af',
        'loudnorm=I=-14:TP=-1.4:LRA=9:print_format=json','-f','null','-'],
        capture_output=True,check=True,text=True).stderr
    m = json.loads(re.search(r'\{[^{}]*"input_i"[^{}]*\}',s)[0])
    return float(m['input_i']), float(m['input_tp'])

def render(v, title, chords, motif):
    rng = np.random.default_rng(8231+v)
    bus = np.zeros((N,2))
    def place(i,x,pan=0):
        i = round(i)
        n = min(len(x),N-i)
        if n>0:
            bus[i:i+n] += x[:n,None]*np.sqrt([1-pan,1+pan])
    def tone(i,key,vol,duration,kind,pan=0):
        t = np.arange(round(duration*rate))/rate
        hz = 440*2**((key-69)/12)
        a,dec,partials = {
            'felt':(.009,2.5,[1,.32,.11,.07,.03]),
            'wood':(.004,7,[1,.13,.41,.09]),
            'air':(.085,1.3,[1,.29,.07]),
            'low':(.017,3.4,[1,.23,.06]),
            'key':(.003,18,[1,.18,.03])
        }[kind]
        x = sum(g*np.sin(tau*hz*t*k*(1+.00015*k*k))*np.exp(-dec*t*k**.6)
                for k,g in enumerate(partials,1))
        if kind=='air':
            x += .45*np.sin(tau*hz*1.004*t)*np.exp(-dec*t)
        x *= (1-np.exp(-t/a))*np.minimum(1,(duration-t)/.06)
        place(i,vol*x,pan)
    def drum(b,kind,g):
        t = np.arange(19200)/rate
        if kind=='kick':
            x = np.sin(tau*(51*t+1.9*(1-np.exp(-37*t))))*np.exp(-12*t)
        else:
            noise = sosfilt(butter(2,4100 if kind=='tick' else 1250,'high',fs=rate,output='sos'),rng.normal(size=len(t)))
            x = (.38*noise + (0 if kind=='tick' else np.sin(tau*512*t)*.63))*np.exp(-t*(105 if kind=='tick' else 61))
        place(b*beat,g*x*(1-np.exp(-t*1400)),.25 if kind=='tick' else 0)
    for bar in range(13):
        start = bar*4
        chord = chords[bar%4]
        if bar:
            for offset in [[0,2.5],[0,1.75,3],[0,2]][v]:
                b = start+offset
                if 5<=b<50:
                    drum(b,'kick',.38 if offset==0 else .24)
                    tone(b*beat,chord[0]+(12 if offset==3 else 0),.24,1.1,'low')
            for offset in [[1,3],[1,2.75,3.5],[2]][v]:
                if start+offset>=5: drum(start+offset,'rim',.115)
            for j in range([4,8,3][v]):
                b = start+.5+j*[1,.5,1.5][v]
                if 5<=b<49: drum(b,'tick',.05 if j%2==0 else .032)
        if bar>=1:
            for j,n in enumerate(chord[1:]):
                tone(max(5,start)*beat+j*1500,n,.085,2.4,['felt','wood','air'][v],(j-1)*.32)
        if 20<=start<32:
            for j,n in enumerate(chord[-2:]):
                tone(start*beat+2200*j,n+12,.044,2.5,'air',.35-j*.7)
        for j,(offset,degree) in enumerate(motif):
            if (bar==0 or 8<=bar<=9 or bar==12) and j>1: continue
            key = chord[1+degree%3]+12+(12 if degree>=3 else 0)
            tone((start+offset)*beat,key,.127*rng.uniform(.81,1.05),1.6,['felt','wood','felt'][v],.17*(-1)**j)
    for j,n in enumerate(chords[0]):
        tone(shots['brand']*spf+1250*j,n,.17,2.15,'low' if not j else 'felt',.1*(j-1))
    for c in range(2):
        t=np.arange(rate//3)/rate
        ir=rng.normal(size=len(t))*np.exp(-19*t)*(t>.012)
        ir/=np.linalg.norm(ir)
        bus[:,c]+=.115*fftconvolve(bus[:,c],ir)[:N]
    f=np.arange(N)/spf
    bus*=np.interp(f,[0,shots['languages']-18,shots['languages'],shots['recall']-10,shots['recall']+12,1800],[1,1,.36,.36,1,1])[:,None]
    for (name,frame),pitch in zip(cue['hits'].items(),[0,7,12,4,7,12]):
        tone(frame*spf,chords[0][0]+36+pitch,.045,.24,'key')
    bus*=np.clip((N-1-np.arange(N))/(rate*.22),0,1)[:,None]
    path=here/(title+'.wav')
    x=np.tanh(bus*1.7)
    for _ in range(4):
        wavfile.write(path,rate,(x*32767).round().astype(np.int16))
        loud,peak=measure(path)
        if abs(loud+14)<.18 and peak<-1: break
        gain=10**((-14-loud)/20)
        x=x*gain
        if np.max(abs(x))>.835:
            x=np.sign(x)*np.where(abs(x)<.65,abs(x),.65+.185*np.tanh((abs(x)-.65)/.185))
    print(title,loud,peak,flush=True)

if __name__ == '__main__':
    render(0,'01-Fold',[[38,54,57,64],[35,50,57,62],[31,50,55,59],[33,52,57,62]],[(0,1),(1.5,2),(2.5,0),(3.5,1)])
    render(1,'02-Skip',[[36,52,55,62],[33,48,55,59],[38,53,57,60],[31,50,57,59]],[(0,2),(.75,1),(1.5,0),(2.25,2),(2.75,1),(3.5,3)])
    render(2,'03-Harbour',[[41,53,57,64],[36,52,55,62],[38,53,57,60],[34,50,57,60]],[(.5,0),(2,1),(3.25,2)])
