// Frame-exact recorder: the game's clock only moves when we say so.
import {chromium} from 'playwright-core'
import fs from 'node:fs'
const [,, spawn, plan, W='1280', H='720'] = process.argv
const out = `./media-out/frames/${plan}`; fs.rmSync(out,{recursive:true,force:true}); fs.mkdirSync(out,{recursive:true})
const b=await chromium.launch({executablePath:'/usr/bin/google-chrome',headless:true,args:['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--autoplay-policy=no-user-gesture-required']})
const p=await b.newPage({viewport:{width:+W,height:+H},deviceScaleFactor:plan==='mobile'?2:1,isMobile:plan==='mobile',hasTouch:plan==='mobile'})
p.on('pageerror',e=>console.log('[pageerror]',String(e).slice(0,300)))
await p.addInitScript(()=>{
  const base=Date.now(); let vt=performance.now(); const rRAF=window.requestAnimationFrame.bind(window); let q=[]
  window.__auto=true
  window.requestAnimationFrame=cb=>{q.push(cb);return q.length}
  window.cancelAnimationFrame=()=>{}
  performance.now=()=>vt; Date.now=()=>base+vt
  window.__step=(ms)=>{vt+=ms;const c=q;q=[];for(const f of c){try{f(vt)}catch(e){console.error(e)}}}
  const loop=()=>{if(window.__auto)window.__step(1000/60);rRAF(loop)};rRAF(loop)
})
let n=0
const frame=async(count=1,ms=1000/30)=>{for(let i=0;i<count;i++){await p.evaluate(m=>window.__step(m),ms);await p.screenshot({path:`${out}/${String(n++).padStart(5,'0')}.jpg`,type:'jpeg',quality:92})}}
const manual=async()=>{await p.evaluate(()=>{window.__auto=false})}
const auto=async(ms)=>{await p.evaluate(()=>{window.__auto=true});await p.waitForTimeout(ms);await manual()}
const key=async(k,down,count)=>{await p.keyboard.down(k);await frame(count);await p.keyboard.up(k)}
const keys=async(ks,count)=>{for(const k of ks)await p.keyboard.down(k);await frame(count);for(const k of ks)await p.keyboard.up(k)}
const ready=async()=>{for(let i=0;i<60;i++){await p.evaluate(()=>{window.__auto=true});await p.keyboard.press('Enter');await p.waitForTimeout(3000);if(await p.evaluate(()=>window.game.world.intro===null))break}await p.waitForTimeout(6000);await manual()}
const areas=()=>p.evaluate(()=>!!window.game?.overlay)
await p.goto(`http://localhost:8123/s-${spawn}/`)
await p.addStyleTag({content:'.notifications,.js-notifications{display:none!important}'})
for(let i=0;i<40;i++){await p.waitForTimeout(3000);if(await areas())break}
const plans = {
  async intro(){ await auto(8000); await frame(60); await p.keyboard.press('Enter'); await frame(150); },
  async letters(){ await ready(); await frame(15); await keys(['ArrowUp'],50); await keys(['ArrowUp','ArrowLeft'],25); await keys(['ArrowUp'],40); await frame(45) },
  async career(){ await ready(); await frame(10); await keys(['ArrowUp'],30); await keys(['ArrowUp','ArrowRight'],18); await keys(['ArrowUp'],140); await frame(40) },
  async career2(){ await ready(); await frame(12); for(let i=0;i<8;i++){ await keys(['ArrowUp'],5); await frame(20) }; await frame(30) },
  async mobile(){ await p.evaluate(()=>{window.__auto=true}); await p.waitForTimeout(8000); await p.touchscreen.tap(195,500); for(let i=0;i<30;i++){await p.waitForTimeout(3000); if(await p.evaluate(()=>window.game.world.intro===null))break; await p.touchscreen.tap(195,500)} await p.waitForTimeout(8000); await manual(); await frame(3) },
  async projects(){ await ready(); await p.evaluate(()=>{const g=window.game.audio.groups;const get=g.get.bind(g);g.get=k=>get(k)||{play(){},playRandomNext(){}}}); await frame(15); await p.evaluate(()=>window.game.world.areas.projects.open()); await frame(75); for(const k of [1,2]){await p.evaluate(()=>window.game.world.areas.projects.next()); await frame(60)}; await p.evaluate(()=>window.game.world.areas.projects.changeProject(1)); await frame(80) },
  async lab(){ await ready(); await p.evaluate(()=>{const g=window.game.audio.groups;const get=g.get.bind(g);g.get=k=>get(k)||{play(){},playRandomNext(){}}}); await frame(15); await p.evaluate(()=>window.game.world.areas.lab.open()); await frame(75); for(const i of [1,2,3]){await p.evaluate(()=>window.game.world.areas.lab.next()); await frame(55)} },
}
const t0=Date.now(); await plans[plan](); console.log(plan,'frames',n,'secs',Math.round((Date.now()-t0)/1000))
await b.close()
