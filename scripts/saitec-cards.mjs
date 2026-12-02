// Paints every Saitec image the world needs: career labels, project cards (What / How / Why) and lab cards.
// Run: node scripts/saitec-cards.mjs   (needs playwright-core, @fontsource/nunito and a local Chrome)
import fs from 'node:fs'
import { chromium } from 'playwright-core'
import career from '../sources/data/career.js'
import projects from '../sources/data/projects.js'
import lab from '../sources/data/lab.js'

const font = (w) => `data:font/woff2;base64,${fs.readFileSync(`node_modules/@fontsource/nunito/files/nunito-latin-${w}-normal.woff2`).toString('base64')}`
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;')
const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: [ '--no-sandbox' ] })
const shot = async (html, width, height, file, selector) =>
{
    const page = await browser.newPage({ viewport: { width, height } })
    await page.setContent(html); await page.evaluate(() => document.fonts.ready)
    const target = selector ? page.locator(selector) : page
    await target.screenshot({ path: file })
    const box = selector ? await page.locator(selector).boundingBox() : { width, height }
    await page.close()
    return box
}

// Career labels: red = text, green = plate behind it (the shader reads those two channels)
const sizes = {}
for(const line of career)
{
    const html = `<style>body{margin:0;background:#000}#l{display:inline-flex;flex-direction:column;align-items:flex-start;background:#000}
    .r{background:#0f0;color:#f00;font:300 39px/30px Inter,sans-serif;height:30px;padding:0 3px 0 1px;white-space:nowrap;overflow:hidden}.r:first-child{font-weight:800}.r+.r{margin-top:1px}</style>
    <div id="l">${line.rows.map(r => `<div class="r">${esc(r)}</div>`).join('')}</div>`
    const box = await shot(html, 900, 200, `static/career/${line.texture}.png`, '#l')
    sizes[line.texture] = [ Math.round(box.width), Math.round(box.height) ]
}
fs.writeFileSync('scripts/career-sizes.json', JSON.stringify(sizes, null, 1))

// Cards
const base = `@font-face{font-family:N;font-weight:900;src:url(${font(900)})}@font-face{font-family:N;font-weight:700;src:url(${font(700)})}
*{box-sizing:border-box}body{margin:0;font-family:N,'Noto Color Emoji',sans-serif;font-weight:900;color:#17131c;overflow:hidden}`
const card = (p, kind, i) =>
{
    const big = kind === 'how'
        ? `<div class="flow">${p.cards.how.map((s, k) => `<span class="chip">${esc(s)}</span>${k < p.cards.how.length - 1 ? '<span class="ar">→</span>' : ''}`).join('')}</div>`
        : `<div class="big">${esc(p.cards[kind])}</div>`
    return `<style>${base}
    .c{width:960px;height:540px;background:${p.color};padding:44px 52px;display:grid;grid-template-columns:1fr 250px;gap:28px;align-items:center}
    .k{display:inline-block;background:#17131c;color:${p.color};font-size:30px;letter-spacing:.06em;padding:6px 22px 4px;border-radius:99px;margin-bottom:26px}
    .big{font-size:${p.cards[kind].length > 52 ? 50 : 60}px;line-height:1.06;text-wrap:balance}
    .flow{display:flex;flex-wrap:wrap;gap:12px 10px;align-items:center}.chip{background:#fff;border:5px solid #17131c;border-radius:26px;padding:10px 20px 8px;font-size:36px;line-height:1.1}.ar{font-size:40px}
    .n{position:absolute;left:52px;bottom:30px;font-size:26px;font-weight:700;opacity:.75}
    .o{width:250px;height:250px;border-radius:50%;background:#fff;border:8px solid #17131c;display:grid;place-items:center;font-size:130px}</style>
    <div class="c"><div><div class="k">${kind.toUpperCase()}</div>${big}</div><div class="o">${p.emoji[i]}</div><div class="n">${esc(p.title)}</div></div>`
}
for(const p of projects)
    for(const [ i, kind ] of [ 'what', 'how', 'why' ].entries())
        await shot(card(p, kind, i), 960, 540, `static/projects/images/${p.slug}-${i + 1}.png`)

for(const l of lab)
{
    await shot(`<style>${base}.c{width:960px;height:540px;background:${l.color};padding:48px 56px;display:grid;grid-template-columns:260px 1fr;gap:40px;align-items:center}
    .o{width:260px;height:260px;border-radius:50%;background:#fff;border:8px solid #17131c;display:grid;place-items:center;font-size:136px}
    .t{font-size:76px;line-height:1}.l{font-size:38px;font-weight:700;line-height:1.15;margin-top:18px;text-wrap:balance}</style>
    <div class="c"><div class="o">${l.emoji}</div><div><div class="t">${esc(l.title)}</div><div class="l">${esc(l.line)}</div></div></div>`, 960, 540, `static/lab/images/${l.slug}.png`)
    await shot(`<style>${base}.c{width:240px;height:136px;background:${l.color};display:grid;place-items:center;align-content:center;gap:2px;text-align:center}
    .e{font-size:54px;line-height:1.1}.t{font-size:23px;line-height:1}</style><div class="c"><div class="e">${l.emoji}</div><div class="t">${esc(l.title)}</div></div>`, 240, 136, `static/lab/images/${l.slug}-mini.png`)
}
await browser.close()
console.log(sizes)
