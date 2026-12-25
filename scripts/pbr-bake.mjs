// Bakes everything the physically based materials read.
// Usage: node scripts/pbr-bake.mjs <folder with the HDRIs>
//
// HDRIs (Poly Haven, CC0, as served by the three.js examples):
//   quarry_01_1k.hdr, venice_sunset_1k.hdr, moonless_golf_1k.hdr, spruit_sunrise_1k.hdr
//
// static/pbr/skies.bin   four skies, prefiltered with GGX into a mip chain, RGB9E5
// static/pbr/skies.json  sizes, and the diffuse light of each sky as spherical harmonics
// static/pbr/detail.webp six tiling surfaces under each other: slope in red and green, roughness in blue
import fs from 'node:fs'
import path from 'node:path'
import sharp from 'sharp'

const from = process.argv[2], to = 'static/pbr'
fs.mkdirSync(to, { recursive: true })

/*
 * Skies
 */
const readHDR = (file) =>
{
    const bytes = fs.readFileSync(file)
    let at = bytes.indexOf('\n\n') + 2
    const end = bytes.indexOf('\n', at), [ , h, , w ] = bytes.toString('latin1', at, end).split(' ').map(Number)
    at = end + 1
    const data = new Float32Array(w * h * 3), row = new Uint8Array(w * 4)
    for(let y = 0; y < h; y++)
    {
        at += 4
        for(let c = 0; c < 4; c++)
            for(let x = 0; x < w;)
            {
                let n = bytes[at++]
                if(n > 128)
                    for(n -= 128, row.fill(bytes[at++], c * w + x, c * w + x + n); n; n = 0) x += n
                else
                    while(n--) row[c * w + x++] = bytes[at++]
            }
        for(let x = 0; x < w; x++)
        {
            const scale = 2 ** (row[3 * w + x] - 136)
            for(let c = 0; c < 3; c++)
                data[(y * w + x) * 3 + c] = row[c * w + x] * scale
        }
    }
    return { w, h, data }
}

const half = ({ w, h, data }) =>
{
    const out = new Float32Array(w * h / 4 * 3), W = w / 2
    for(let y = 0; y < h; y++)
        for(let x = 0; x < w; x++)
            for(let c = 0; c < 3; c++)
                out[((y >> 1) * W + (x >> 1)) * 3 + c] += data[(y * w + x) * 3 + c] / 4
    return { w: W, h: h / 2, data: out }
}

const luminance = (d, i) => d[i] * 0.2126 + d[i + 1] * 0.7152 + d[i + 2] * 0.0722
// u = atan(z, x) / 2pi + 0.5, v = 0 looks up. The same as in Environment.js
const direction = (u, v) => { const p = (u - 0.5) * 2 * Math.PI, t = v * Math.PI; return [ Math.cos(p) * Math.sin(t), Math.cos(t), Math.sin(p) * Math.sin(t) ] }
const read = ({ w, h, data }, [ x, y, z ]) =>
{
    const u = (Math.atan2(z, x) / (2 * Math.PI) + 0.5) * w - 0.5, v = Math.acos(Math.max(-1, Math.min(1, y))) / Math.PI * h - 0.5
    const x0 = Math.floor(u), y0 = Math.floor(v), fx = u - x0, fy = v - y0, out = [ 0, 0, 0 ]
    for(const [ dx, dy, k ] of [ [ 0, 0, (1 - fx) * (1 - fy) ], [ 1, 0, fx * (1 - fy) ], [ 0, 1, (1 - fx) * fy ], [ 1, 1, fx * fy ] ])
    {
        const i = (Math.max(0, Math.min(h - 1, y0 + dy)) * w + ((x0 + dx) % w + w) % w) * 3
        for(let c = 0; c < 3; c++) out[c] += data[i + c] * k
    }
    return out
}

const basis = ([ x, y, z ]) => [ 0.282095, 0.488603 * y, 0.488603 * z, 0.488603 * x, 1.092548 * x * y, 1.092548 * y * z, 0.315392 * (3 * z * z - 1), 1.092548 * x * z, 0.546274 * (x * x - y * y) ]
const lobes = [ 1, 2 / 3, 2 / 3, 2 / 3, 1 / 4, 1 / 4, 1 / 4, 1 / 4, 1 / 4 ]   // Cosine lobe divided by pi

const pack = (r, g, b) =>
{
    const top = 65408, c = [ r, g, b ].map((v) => Math.max(0, Math.min(top, v))), m = Math.max(...c)
    let e = Math.max(-16, Math.floor(Math.log2(m || 1e-9))) + 16
    if(Math.floor(m / 2 ** (e - 24) + 0.5) === 512) e++
    const q = c.map((v) => Math.floor(v / 2 ** (e - 24) + 0.5))
    return ((e << 27) | (q[2] << 18) | (q[1] << 9) | q[0]) >>> 0
}

const files = [ 'quarry_01_1k', 'venice_sunset_1k', 'moonless_golf_1k', 'spruit_sunrise_1k' ]
const names = [ 'day', 'dusk', 'night', 'dawn' ], sizes = [ 256, 128, 64, 32, 16, 8 ], words = [], skies = []

files.forEach((file, index) =>
{
    const sky = half(readHDR(path.join(from, `${file}.hdr`))), { w, h, data } = sky

    // The sun turns to u = 0.5. Its disc goes: that light comes from the directional light, with shadows
    let brightest = 0
    const column = new Float32Array(w)
    for(let y = 0; y < h * 0.6; y++)
        for(let x = 0; x < w; x++)
            column[x] += Math.min(luminance(data, (y * w + x) * 3), 200)
    const wide = column.map((_, x) => { let s = 0; for(let i = -12; i <= 12; i++) s += column[(x + i + w) % w]; return s })
    wide.forEach((v, x) => { if(v > wide[brightest]) brightest = x })
    const turned = new Float32Array(data.length)
    for(let y = 0; y < h; y++)
        for(let x = 0; x < w; x++)
            for(let c = 0; c < 3; c++)
                turned[(y * w + x) * 3 + c] = data[(y * w + (x + brightest - w / 2 + w) % w) * 3 + c]

    let mean = 0, weight = 0
    for(let y = 0; y < h / 2; y++)
        for(let x = 0; x < w; x++)
        {
            const k = Math.sin((y + 0.5) / h * Math.PI)
            mean += Math.min(luminance(turned, (y * w + x) * 3), 20) * k; weight += k
        }
    mean /= weight
    for(let i = 0; i < turned.length; i += 3)
    {
        const l = luminance(turned, i), top = mean * 7, k = l > top ? (top + (l - top) / (1 + (l - top) / top)) / l : 1
        for(let c = 0; c < 3; c++) turned[i + c] *= k
    }

    // Diffuse
    const sh = Array.from({ length: 9 }, () => [ 0, 0, 0 ]), solid = 2 * Math.PI / w * Math.PI / h
    for(let y = 0; y < h; y++)
        for(let x = 0; x < w; x++)
        {
            const b = basis(direction((x + 0.5) / w, (y + 0.5) / h)), k = solid * Math.sin((y + 0.5) / h * Math.PI)
            for(let n = 0; n < 9; n++)
                for(let c = 0; c < 3; c++)
                    sh[n][c] += turned[(y * w + x) * 3 + c] * b[n] * k * lobes[n]
        }
    // An open field under this sky gets the brightness 1
    const up = basis([ 0, 1, 0 ]).reduce((sum, b, n) => sum + b * (sh[n][0] * 0.2126 + sh[n][1] * 0.7152 + sh[n][2] * 0.0722), 0)
    for(let i = 0; i < turned.length; i++) turned[i] /= up
    skies.push({ name: names[index], source: file, sh: sh.map((v) => v.map((c) => +(c / up).toFixed(5))) })

    // Specular: roughness goes up by 0.2 per level
    const chain = [ { w, h, data: turned } ]
    while(chain.at(-1).w > 32) chain.push(half(chain.at(-1)))
    sizes.forEach((W, level) =>
    {
        const H = W / 2, roughness = level * 0.2, a = roughness * roughness, samples = level ? 512 : 1, source = chain[Math.min(chain.length - 1, level ? level - 1 + (level > 1) : 1)]
        for(let y = 0; y < H; y++)
            for(let x = 0; x < W; x++)
            {
                const n = direction((x + 0.5) / W, (y + 0.5) / H), sum = [ 0, 0, 0 ]
                let total = 0
                const t = Math.abs(n[1]) < 0.99 ? [ 0, 1, 0 ] : [ 1, 0, 0 ]
                const tx = [ t[1] * n[2] - t[2] * n[1], t[2] * n[0] - t[0] * n[2], t[0] * n[1] - t[1] * n[0] ], l = Math.hypot(...tx).valueOf()
                const T = tx.map((v) => v / l), B = [ n[1] * T[2] - n[2] * T[1], n[2] * T[0] - n[0] * T[2], n[0] * T[1] - n[1] * T[0] ]
                for(let i = 0; i < samples; i++)
                {
                    let radical = 0, f = 0.5
                    for(let b = i; b; b >>= 1, f /= 2) if(b & 1) radical += f
                    const e = (i + 0.5) / samples, cos = level ? Math.sqrt((1 - e) / (1 + (a * a - 1) * e)) : 1, sin = Math.sqrt(1 - cos * cos), p = radical * 2 * Math.PI
                    const half_ = [ 0, 1, 2 ].map((c) => T[c] * Math.cos(p) * sin + B[c] * Math.sin(p) * sin + n[c] * cos)
                    const light = [ 0, 1, 2 ].map((c) => 2 * cos * half_[c] - n[c]), k = level ? 2 * cos * cos - 1 : 1
                    if(k <= 0) continue
                    read(source, light).forEach((v, c) => { sum[c] += v * k })
                    total += k
                }
                words.push(pack(...sum.map((v) => v / total)))
            }
    })
    console.log(names[index], file, 'sun column', brightest)
})
fs.writeFileSync(path.join(to, 'skies.bin'), Buffer.from(Uint32Array.from(words).buffer))
fs.writeFileSync(path.join(to, 'skies.json'), JSON.stringify({ sizes, skies }))

/*
 * Surfaces. Everything repeats after one tile.
 */
const S = 512
const random = (x, y, seed) => { let n = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(seed, 1274126177); n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967296 }
const ease = (t) => t * t * t * (t * (t * 6 - 15) + 10)
const noise = (u, v, px, py, seed) =>
{
    const x = u * px, y = v * py, x0 = Math.floor(x), y0 = Math.floor(y), fx = ease(x - x0), fy = ease(y - y0)
    const at = (i, j) => random(((x0 + i) % px + px) % px, ((y0 + j) % py + py) % py, seed)
    return (at(0, 0) * (1 - fx) + at(1, 0) * fx) * (1 - fy) + (at(0, 1) * (1 - fx) + at(1, 1) * fx) * fy
}
const fbm = (u, v, px, py, seed, octaves = 4) => { let s = 0, k = 0.5, t = 0; for(let o = 0; o < octaves; o++, k /= 2) { s += noise(u, v, px << o, py << o, seed + o) * k; t += k } return s / t }
const cells = (u, v, p, seed) =>
{
    const x = u * p, y = v * p, x0 = Math.floor(x), y0 = Math.floor(y)
    let a = 9, b = 9, id = 0
    for(let j = -1; j <= 1; j++)
        for(let i = -1; i <= 1; i++)
        {
            const cx = ((x0 + i) % p + p) % p, cy = ((y0 + j) % p + p) % p, d = Math.hypot(x0 + i + random(cx, cy, seed) - x, y0 + j + random(cx, cy, seed + 1) - y)
            if(d < a) { b = a; a = d; id = random(cx, cy, seed + 2) } else if(d < b) b = d
        }
    return { near: a, edge: b - a, id }
}
const step = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t) }

const slabs = await sharp('static/floor/slabs.png').resize(S, S).greyscale().blur(1.2).raw().toBuffer()

// Height in texels, and how much rougher (above 0.5) or smoother it is there
const surfaces = [
    // 0 paint and plaster: a skin with a few knocks
    (u, v) => { const f = fbm(u, v, 48, 48, 1, 3), d = step(0.68, 0.82, fbm(u, v, 9, 9, 5)); return [ f * 1.6 - d * 1.1, 0.38 + f * 0.2 + d * 0.3 ] },
    // 1 wood: long fibres, bent by rings, with pores
    (u, v) => { const bend = fbm(u, v, 3, 2, 11) * 0.16, r = Math.sin((u + bend) * Math.PI * 2 * 14) * 0.5 + 0.5, f = fbm(u + bend * 0.4, v, 90, 4, 13, 3), p = step(0.7, 0.85, noise(u, v, 170, 12, 17)); return [ r * 2.2 + f * 3.4 - p * 2, 0.36 + f * 0.24 + p * 0.25 ] },
    // 2 stone: lumps, pits and a crack here and there
    (u, v) => { const w = fbm(u, v, 6, 6, 21) * 0.08, c = cells(u + w, v + w, 5, 23), f = fbm(u, v, 14, 14, 27, 5), pit = step(0.3, 0.1, cells(u, v, 40, 29).near); return [ f * 9 - step(0.06, 0, c.edge) * 3.2 - pit * 1.6, 0.4 + f * 0.25 ] },
    // 3 metal: brushed one way, scratched the other
    (u, v) => { const b = noise(u, v, 6, 256, 31), s = step(0.965, 1, 1 - Math.abs(fbm(u, v, 5, 5, 35) - 0.5) * 9) + step(0.97, 1, 1 - Math.abs(fbm(u, v, 7, 4, 41) - 0.47) * 12); return [ b * 0.7 - s * 0.8, 0.36 + b * 0.2 + fbm(u, v, 7, 7, 45) * 0.2 ] },
    // 4 sand: ripples of the wind, grains and pebbles
    (u, v) => { const w = fbm(u, v, 4, 4, 51), r = Math.sin((v * 9 + w * 1.7) * Math.PI * 2) * 0.5 + 0.5, g = noise(u, v, 220, 220, 55), c = cells(u, v, 22, 57), p = c.id > 0.72 ? step(0.34, 0.05, c.near) : 0; return [ r * 2.6 * (0.4 + w) + fbm(u, v, 20, 20, 59) * 4 + g * 0.9 + p * 4, 0.55 + g * 0.12 - p * 0.3 ] },
    // 5 slabs: the paving of this world, as stone with worn edges
    (u, v) => { const s = slabs[(Math.floor(v * S) % S) * S + Math.floor(u * S) % S] / 255, f = fbm(u, v, 26, 26, 61, 4); return [ s * 7 + f * 3.4, 0.62 - s * 0.3 + f * 0.22 ] },
]
const pixels = Buffer.alloc(S * S * surfaces.length * 3)
surfaces.forEach((surface, layer) =>
{
    const height = new Float32Array(S * S), rough = new Float32Array(S * S)
    for(let y = 0; y < S; y++)
        for(let x = 0; x < S; x++)
            [ height[y * S + x], rough[y * S + x] ] = surface(x / S, y / S)
    const at = (x, y) => height[((y + S) % S) * S + (x + S) % S], byte = (v) => Math.max(0, Math.min(255, Math.round(v * 255)))
    for(let y = 0; y < S; y++)
        for(let x = 0; x < S; x++)
        {
            const i = ((layer * S + y) * S + x) * 3
            pixels[i] = byte((at(x + 1, y) - at(x - 1, y)) / 4 + 0.5)
            pixels[i + 1] = byte((at(x, y + 1) - at(x, y - 1)) / 4 + 0.5)
            pixels[i + 2] = byte(rough[y * S + x])
        }
})
await sharp(pixels, { raw: { width: S, height: S * surfaces.length, channels: 3 } }).webp({ quality: 88, smartSubsample: true, effort: 6 }).toFile(path.join(to, 'detail.webp'))
