import json, os, subprocess, sys
from PIL import Image, ImageStat
M='./media-out'; F=M+'/frames'; C=M+'/clips'
def run(cmd): subprocess.run(cmd, shell=True, check=True)
def seq(name, start=0, end=None, out=None):
    files=sorted(f for f in os.listdir(f'{F}/{name}') if f.endswith(('.jpg','.png')))[start:end]
    d=f'{C}/{out or name}_seq'; run(f'rm -rf {d} && mkdir -p {d}')
    for i,f in enumerate(files): os.symlink(f'{F}/{name}/{f}', f'{d}/{i:05d}{os.path.splitext(f)[1]}')
    return d, os.path.splitext(files[0])[1]
def mp4(seqdir, ext, out, w=960):
    run(f'ffmpeg -y -loglevel error -framerate 30 -i {seqdir}/%05d{ext} -vf "scale={w}:-2:flags=lanczos,format=yuv420p" -c:v libx264 -crf 18 -preset slow -movflags +faststart {C}/{out}.mp4')
def first_bright(name, thr=70):
    fs=sorted(os.listdir(f'{F}/{name}'))
    for i,f in enumerate(fs):
        if ImageStat.Stat(Image.open(f'{F}/{name}/{f}').convert('L')).mean[0]>thr: return i
    return 0
which=sys.argv[1:]
if 'wake' in which:
    # preload: resample CSS capture to 30fps
    t=json.load(open(f'{F}/preload/times.json')); d=f'{C}/preload_seq'; run(f'rm -rf {d} && mkdir -p {d}')
    t=[x for x in t if x[1]<3500]; n=int(t[-1][1]/1000*30); j=0
    for i in range(n):
        ms=i*1000/30
        while j+1<len(t) and abs(t[j+1][1]-ms)<=abs(t[j][1]-ms): j+=1
        os.symlink(t[j][0], f'{d}/{i:05d}.jpg')
    mp4(d,'.jpg','preload'); d2,e=seq('intro',0,185); mp4(d2,e,'intro')
    run(f'ffmpeg -y -loglevel error -i {C}/preload.mp4 -i {C}/intro.mp4 -filter_complex "[0][1]xfade=transition=fade:duration=0.5:offset={n/30-0.5:.2f},format=yuv420p" -c:v libx264 -crf 18 -preset slow -movflags +faststart {C}/wake.mp4')
for name in [w for w in which if w!='wake']:
    if name in ('career2','projects','lab'):
        d,e=seq(name,0); mp4(d,e,name); continue
    s=first_bright(name); print(name,'starts at',s)
    d,e=seq(name,s); mp4(d,e,name)
