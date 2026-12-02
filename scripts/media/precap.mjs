import {chromium} from 'playwright-core'
import fs from 'node:fs'
const out='./media-out/frames/preload'; fs.rmSync(out,{recursive:true,force:true}); fs.mkdirSync(out,{recursive:true})
const b=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox']})
const p=await b.newPage({viewport:{width:960,height:540}})
await p.route('**/assets/**',r=>r.abort())
const cdp=await p.context().newCDPSession(p); await cdp.send('Animation.enable'); await cdp.send('Animation.setPlaybackRate',{playbackRate:0.08})
await p.goto('http://localhost:8123/sub/s-landing/',{waitUntil:'commit'})
const t0=Date.now(); const list=[]; let i=0
while((Date.now()-t0)*0.08<5600){ const f=`${out}/${String(i++).padStart(5,'0')}.jpg`; await p.screenshot({path:f,type:'jpeg',quality:92}); list.push([f,(Date.now()-t0)*0.08]) }
fs.writeFileSync(out+'/times.json',JSON.stringify(list)); await b.close(); console.log(i,'frames')
