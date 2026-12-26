"""Build the Flip mix with English Bulbul v4 Flash setup and question."""
from make_beat import here, rate, spf, cue, measure, np, wavfile, subprocess
from pathlib import Path
if not (here/'07-Flip.wav').exists():
    subprocess.run([__import__('sys').executable,str(here/'funk.py'),'flip'],check=True)
sr,data=wavfile.read(here/'07-Flip.wav')
assert sr==rate
x=data.astype(float)/32768
def narration(file):
    voice=np.frombuffer(subprocess.check_output(['ffmpeg','-loglevel','error','-i',str(here/file),'-ac','1','-ar',str(rate),'-f','f32le','-']),dtype='<f4')
    return .68*np.tanh(voice*.171/np.sqrt(np.mean(voice**2)))
start=cue['hits']['listen']*spf
setup=narration('holmes-setup-sarvam-en.mp3')
question=narration('holmes-sarvam-en.mp3')
gap=(cue['shots']['question']-cue['hits']['listen'])*spf-len(setup)
voice=np.concatenate([setup,np.zeros(gap),question])
assert abs(len(voice)/spf-cue['voiceFrames'])<2
x[start:start+len(voice)] += voice[:,None]
path=here.parent/'studio/public/pocket-mix.wav'
for _ in range(4):
    wavfile.write(path,rate,np.rint(np.clip(x,-.86,.86)*32767).astype(np.int16))
    loud,peak=measure(path)
    if abs(loud+14)<.12 and peak<-1.5:break
    x*=10**((-14-loud)/20)
    x=np.sign(x)*np.where(abs(x)<.64,abs(x),.64+.145*np.tanh((abs(x)-.64)/.145))
print(loud,peak)
