// Captures a stageshow scene as evenly timed frames by slowing its clock.
import {chromium} from 'playwright-core'
import fs from 'node:fs'
const [,, name, secs='12', slow='8', fps='30'] = process.argv
const out=`./media-out/frames/${name}`; fs.rmSync(out,{recursive:true,force:true}); fs.mkdirSync(out,{recursive:true})
const b=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox']})
const p=await b.newPage({viewport:{width:1000,height:700},deviceScaleFactor:2})
await p.addInitScript(s=>{window.__stageshow={slow:s}},+slow)
const cdp=await p.context().newCDPSession(p); await cdp.send('Animation.enable'); await cdp.send('Animation.setPlaybackRate',{playbackRate:1/+slow})
await p.goto(`http://127.0.0.1:4099/?capture=${name}`)
const el=await p.waitForSelector('#example .ss-stage'); await p.waitForTimeout(300)
const box=await el.boundingBox(); const t0=Date.now(); const step=1000/+fps*+slow
for(let i=0;i<+secs*+fps;i++){ const wait=t0+i*step-Date.now(); if(wait>0)await p.waitForTimeout(wait); await p.screenshot({path:`${out}/${String(i).padStart(5,'0')}.png`,clip:box}) }
await b.close(); console.log(name,'done')
