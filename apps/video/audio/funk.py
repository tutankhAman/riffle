"""Three original instrumental alternatives. Each step is a sixteenth note."""
from make_beat import (here, rate, spf, N, beat, shots, cue, tau, measure,
                       np, wavfile, butter, sosfilt, fftconvolve)

def time(sec):
    return np.arange(round(rate*sec))/rate

def freq(note):
    return 440*2**((note-69)/12)

def filtered(x, cutoff, kind='low'):
    return sosfilt(butter(2, cutoff, kind, fs=rate, output='sos'), x)

def render(v, name, harmony, kicks, line, stabs, hooks):
    rng=np.random.default_rng(5600+v)
    music, drums, room = [np.zeros((N,2)) for _ in range(3)]
    pump=np.ones(N)
    flip=name=='07-Flip'
    bars=shots['brand']//128
    swing=[.028,.006,.045][v]
    def put(b,x,g,pan=0,dry=music,send=.08):
        i=round(b*beat)
        n=min(N-i,len(x))
        if n<=0:return
        stereo=x[:n,None]*g*np.sqrt([1-pan,1+pan])
        dry[i:i+n]+=stereo
        room[i:i+n]+=send*stereo
    def note(b,m,d,g,kind,pan=0,slide=0):
        t=time(d+.055)
        f=freq(m)
        p=tau*f*(t+.019*(2**(slide/12)-1)*(1-np.exp(-t/.019)))
        gate=(1-np.exp(-t/.003))*np.exp(-np.maximum(0,t-d)*113)
        if kind=='bass':
            p+=.16*(1-np.exp(-85*t))
            x=np.sin(p)+.38*np.sin(2*p)*np.exp(-5*t)+.17*np.sin(3*p)
            x+=.26*np.sin(4*p+.55*np.sin(3*p))*np.exp(-17*t)
            x+=.16*np.sin(7*p)*np.exp(-34*t)
            x=np.tanh(1.33*x)*np.exp(-1.9*t)
        elif kind=='chord':
            # Damped keys, muted strings and a short electric piano.
            mod=[1.3,2.05,.72][v]*np.exp(-12*t)
            x=np.sin(p+mod*np.sin(p*[2,1,3][v]))+.29*np.sin(2.002*p)
            x+=.13*np.sin(3.005*p)*np.exp(-14*t)
            x=filtered(x,[3800,5500,2500][v])*np.exp(-[5,8,3][v]*t)
        elif kind=='lead':
            p+=.07*np.sin(32*t)
            x=np.sin(p+.65*np.sin(p*2)*np.exp(-13*t))+.21*np.sin(2*p)
            if v==1:x+=.22*np.sin(3*p)*np.exp(-6*t)
            if v==2:x+=.28*np.sin(1.007*p)
            x*=np.exp(-4*t)
        else:
            x=np.sin(p+.45*np.exp(-33*t)*np.sin(3*p))*np.exp(-24*t)
        put(b,x*gate,g,pan,send=.0 if kind=='bass' else .18)
    def hit(b,kind,g):
        t=time(.38)
        noise=rng.normal(size=len(t))
        pan=0
        if kind=='kick':
            x=np.sin(tau*(52*t+2.65*(1-np.exp(-57*t))))*np.exp(-11*t)
            x+=.16*filtered(noise,3500)*np.exp(-310*t)
            i=round(b*beat)
            pump[i:i+len(t)]=1-.42*np.exp(-t*17)
        elif kind=='snare':
            x=.64*np.sin(tau*(188*t+.8*(1-np.exp(-70*t))))*np.exp(-28*t)
            x+=.28*np.sin(tau*367*t)*np.exp(-43*t)
            x+=.48*filtered(noise,[1500,8700],'band')*np.exp(-19*t)
            for delay in [0,.009,.021]:
                n=round(delay*rate)
                x[n:]+=.41*filtered(rng.normal(size=len(t)-n),[900,3800],'band')*np.exp(-t[:len(t)-n]*54)
        elif kind=='rim':
            x=(np.sin(tau*470*t)+.43*np.sin(tau*821*t)+.34*noise)*np.exp(-49*t)
            pan=-.36
        else:
            x=filtered(noise,6700,'high')*np.exp(-t*(18 if kind=='open' else 77))
            pan=.33 if kind=='open' else -.18
        put(b,x*(1-np.exp(-1600*t)),g,pan,drums,.17 if kind=='snare' else .017)
    def chord(b,c,d,g):
        for j,key in enumerate(c[1:]):
            note(b+j*.006,key,d,g,'chord',(j-1.5)*.29)
    # Short opening call and response, then full groove on the feed.
    home=harmony[0]
    chord(0,home,.19,.085)
    for b,m in zip([.5,.83,1.5,2.5,3.25,3.5],hooks[0]):
        note(b,m,.15,.108,'lead',.21*np.cos(3*b),-2)
    hit(2,'rim',.12)
    for b in [4,4.5,4.75]:hit(b,'hat',.07)
    note(4,home[0]+12,.18,.2,'bass')
    for bar in range(1,bars):
        c=harmony[(bar-1)%4]
        low=c[0]
        def pos(j):
            return 4*bar+j/4+(swing if j%2 else 0)
        def live(j):return 5<=pos(j)<4*bars-1 and not (flip and 75.5<=pos(j)<76)
        quiet=2<=bar<shots['answer']//128
        if flip and bar==14:
            for j in [0,3,6,9,11,13,14,15]:hit(pos(j),'rim',.06+.006*j)
        if flip and bar in [7,10,12,15,16,19]:
            # Airy, detuned chord bed. Short reverse shaker before the downbeat.
            t=time(.42)
            put(4*bar-.42*rate/beat,filtered(rng.normal(size=len(t)),[2600,8100],'band')*(t/.42)**3,.091,-.2,drums)
            t=time(1.7)
            for k,m in enumerate(c[1:]):
                p=tau*freq(m)*t
                put(4*bar,(np.sin(p)+np.sin(p*1.005))*np.sin(np.pi*t/1.7)**2,.037,(-1)**k*.6)
        if flip and bar in [15,16,17]:
            for j in range(0,16,2):
                note(pos(j),c[1+(j//2+bar)%4]+12,.065,.066,'ui',.45*np.cos(j))
        if flip and bar in [9,13,18]:
            for j in [1,3,7,10,15]:hit(pos(j),'rim',.08)

        for j in kicks[bar%2]:
            if live(j) and (not quiet or j in (0,8)):
                hit(pos(j),'kick',.55 if j%4==0 else .43)
        for j in [4,12]:
            if live(j):hit(pos(j)+.009,'snare',.39 if not quiet else .21)
        for j in range(16):
            if not live(j) or (quiet and j%4!=2):continue
            if j%2 and (j+bar)%3:continue
            openhat=j==14 or (v==1 and j%4==2)
            hit(pos(j),'open' if openhat else 'hat',(.088 if openhat else [.042,.03,.071,.032][j%4])*rng.uniform(.9,1.12))
        for j,offset,length in line:
            if not live(j) or (quiet and j not in [0,6,8]):continue
            pitch=low+offset
            if j==15:pitch=harmony[bar%4][0]-1
            note(pos(j),pitch,length*.121,.32 if offset<12 else .23,'bass',slide=-2 if j in (0,8) else 0)
        for j,d in stabs:
            if live(j) and (not quiet or j==2):chord(pos(j),c,d,.075)
        if not quiet and bar<bars-1:
            if bar%2 or bar in (6,10):
                for j,m in zip([[5,7,10,12,14,15],[2,5,6,9,11,14],[4,6,7,10,13,14]][v],hooks[(bar//2)%2]):
                    if live(j):note(pos(j),m,.095 if j%2 else .173,.105,'lead',.24*np.sin(j),-2 if j==10 else 0)
            else:
                for j in [3,7,10,13]:hit(pos(j),'rim',.078 if j!=10 else .122)
        if 8<=bar<=11 and not quiet:
            for j,m in enumerate(c[1:]):
                note(4*bar+.02*j,m+12,.67,.032,'chord',.5*(-1)**j)
        if bar in [7,11,16]:
            for j in [13,15]:hit(pos(j),'snare',.105)
    end=shots['brand']*spf/beat
    hit(end,'kick',.44)
    note(end,home[0],1.14,.31,'bass')
    chord(end,home,1.2,.11)
    note(end,home[-1]+12,.72,.092,'lead')
    for k,frame in enumerate(cue['hits'].values()):
        note(frame*spf/beat,home[1+k%4]+12,.11,.054,'ui',.16*(-1)**k)
    for ch in range(2):
        t=time(.32)
        ir=rng.normal(size=len(t))*np.exp(-18*t)*(t>.012)
        room[:,ch]=fftconvolve(room[:,ch],ir/np.linalg.norm(ir))[:N]
    x=music*pump[:,None]+drums+room
    f=np.arange(N)/spf
    duck=np.interp(f,[0,shots['languages']-15,shots['languages'],shots['answer']-26,shots['answer']-10,shots['hold'],cue['frames']-4],[1,1,.34,.34,1,1,0])
    x=np.tanh(1.52*x)*duck[:,None]
    path=here/(name+'.wav')
    for _ in range(6):
        wavfile.write(path,rate,np.rint(32767*x).astype(np.int16))
        loud,peak=measure(path)
        if abs(loud+14)<.15 and peak<-1.1:break
        x*=10**((-14-loud)/20)
        x=np.sign(x)*np.where(abs(x)<.68,abs(x),.68+.15*np.tanh((abs(x)-.68)/.15))
    print(name,loud,peak,flush=True)
    assert abs(loud+14)<.25 and peak<-1

if __name__=='__main__':
    if 'flip' in __import__('sys').argv:
        render(1,'07-Flip',[[34,53,57,60,65],[38,53,60,64,69],[36,52,55,62,69],[41,52,57,60,67]],
            [[0,3,6,10,14],[0,6,8,11]],
            [(0,0,2.6),(3,12,.8),(6,7,1.5),(9,0,1.6),(11,12,.7),(13,7,1),(15,0,.74)],
            [(0,.13),(3,.068),(6,.11),(10,.16),(15,.05)],
            [[72,77,81,79,72,74],[69,76,72,67,69,65]])
        raise SystemExit
    render(0,'04-Pocket',[[38,53,60,64,69],[31,53,59,62,69],[36,52,59,62,67],[33,55,60,64,71]],
        [[0,3,7,10],[0,6,8,11,14]],
        [(0,0,2),(3,12,1),(6,7,1),(7,12,1),(8,0,2),(11,7,1),(14,12,1),(15,0,1)],
        [(2,.115),(5,.08),(9,.16),(12,.08),(14,.116)],
        [[76,74,69,72,69,67],[67,71,74,76,79,76]])
    if 'pocket' in __import__('sys').argv: raise SystemExit
    render(1,'05-Snap',[[40,55,59,62,66],[33,55,61,64,71],[38,54,57,61,64],[35,54,57,62,66]],
        [[0,4,8,12],[0,4,8,12,15]],
        [(0,0,1),(2,12,2),(6,0,1),(8,7,1),(10,12,2),(13,7,1),(15,0,1)],
        [(2,.10),(6,.135),(7,.06),(10,.12),(14,.096)],
        [[71,74,76,79,76,74],[78,76,73,69,73,76]])
    render(2,'06-Sidewalk',[[34,53,57,60,62],[33,52,55,60,64],[31,53,58,62,69],[36,52,58,62,67]],
        [[0,6,9,14],[0,3,8,10]],
        [(0,0,3),(5,7,1),(6,12,2),(9,0,2),(12,7,1),(14,12,1),(15,0,1)],
        [(0,.246),(3,.088),(6,.15),(10,.19),(13,.081)],
        [[74,72,69,65,67,69],[70,69,65,67,74,72]])
