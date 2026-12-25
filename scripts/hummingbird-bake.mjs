// Bakes the bird and the flower of the Hummingbird game into two small files for this world.
// Usage: node scripts/hummingbird-bake.mjs <folder of the Hummingbird game>
//
// The game draws every barb from a hand's width away. Here the bird is seen from the back of a toy car,
// so only every nth feather is kept (and grown to cover for the missing ones) and the far shapes are used.
import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'

const from = path.join(process.argv[2], 'assets')
const list = JSON.parse(fs.readFileSync(path.join(from, 'models.json'), 'utf8'))
const kinds = { i8: Int8Array, u8: Uint8Array, i16: Int16Array, u16: Uint16Array }
const tops = { i8: 127, u8: 255, i16: 32767, u16: 65535 }

const open = (name) =>
{
    let bytes = Buffer.from(JSON.parse(fs.readFileSync(path.join(from, `${name}.bin.json`), 'utf8')).base64, 'base64')
    if(bytes[0] === 0x1f && bytes[1] === 0x8b)
        bytes = zlib.gunzipSync(bytes)
    const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)
    return {
        model: list[name],
        read: ([ at, type, size ], n) => ({ size, values: Float32Array.from(new kinds[type](buffer, at, n * size), (v) => v / tops[type]) }),
        index: ([ at, n ]) => new Uint16Array(buffer, at, n)
    }
}

const chunks = [], header = {}
let length = 0
const write = (values, Kind) =>
{
    const top = { Int16Array: 32767, Int8Array: 127, Uint8Array: 255, Uint16Array: 1 }[Kind.name]
    const array = Kind.from(values, (v) => Math.round(v * top))
    const bytes = Buffer.from(array.buffer)
    const padding = (4 - bytes.length % 4) % 4
    const entry = [ length, Kind.name, array.length ]
    chunks.push(bytes, Buffer.alloc(padding))
    length += bytes.length + padding
    return entry
}

// A solid part: the far level when there is one, with only the points it uses
const solid = (file, geo, { streams, morph = null, near = false }) =>
{
    const index = file.index(near || geo.levels.length === 1 ? geo.levels[0] : geo.levels[1])
    const used = [ ...new Set(index) ].sort((a, b) => a - b), place = new Map(used.map((v, i) => [ v, i ]))
    const pick = ({ size, values }, take) => used.flatMap((v) => Array.from({ length: take }, (_, k) => values[v * size + k]))
    const part = { count: used.length, extent: geo.extent, index: write(Array.from(index, (v) => place.get(v)), Uint16Array) }
    for(const [ key, take ] of Object.entries(streams))
        if(geo.streams[key])
            part[key] = write(pick(file.read(geo.streams[key], geo.n), take), { position: Int16Array, normal: Int8Array }[key] ?? Uint8Array)
    if(morph)
    {
        const m = geo.morphs.find((_) => _.name === morph)
        part.morphExtent = m.extent
        part.morph = write(pick(file.read([ m.at, 'i16', 4 ], geo.n), 3), Int16Array)
    }
    return part
}

// The bird
{
    const file = open('other_bird'), { geos, nodes } = file.model
    const geo = (name, look) => geos.find((g) => g.name === name && (!look || g.look === look))
    const plain = { streams: { position: 3, normal: 3, front: 3, data: 2 } }

    const feathers = (name, every, grow) =>
    {
        const g = geo(name), { copies } = nodes.find((n) => n.name === name), quill = solid(file, g, { streams: { position: 3, normal: 3, data: 2 } })
        const streams = Object.fromEntries(Object.entries(copies.streams).map(([ k, s ]) => [ k, file.read(s, copies.n) ]))
        const kept = []
        for(let i = 0; i < copies.n; i += every)
            kept.push(Math.floor(i))
        const pick = (key, take) => kept.flatMap((i) => Array.from({ length: take }, (_, k) => streams[key].values[i * streams[key].size + k]))
        return {
            quill, count: kept.length, extent: copies.extent, size: copies.size * grow,
            at: write(pick('at', 3), Int16Array), turn: write(pick('turn', 4), Int16Array), scale: write(pick('size', 3), Uint8Array),
            plume: write(pick('plume', 4), Uint8Array), pigment: write(pick('pigment', 4), Uint8Array), body: write(pick('body', 3), Int8Array)
        }
    }

    header.bird = {
        at: Object.fromEntries(nodes.filter((n) => n.at).map((n) => [ n.name, n.at ])),
        body: solid(file, geo('body'), plain),
        skull: solid(file, geo('skull'), plain),
        beak: solid(file, geo('beak'), plain),
        eye: solid(file, geo('eye_R', 'bird_eye'), { streams: { position: 3, normal: 3 } }),
        tail: solid(file, geo('tail'), { ...plain, morph: 'spread' }),
        vane: solid(file, geo('wing', 'bird_vane'), { ...plain, morph: 'fold' }),
        covert: solid(file, geo('wing', 'bird_covert'), { ...plain, morph: 'fold' }),
        feathers: {
            head: [ feathers('head_feathers', 2, 1.15), feathers('head_gorget', 1, 0.95) ],
            body: [ feathers('body_feathers', 2.6, 1.3), feathers('body_gorget', 1, 0.95), feathers('down', 3, 1.3) ]
        }
    }
}

// The flower
{
    const file = open('red_bloom'), { geos } = file.model
    header.flower = {
        petals: solid(file, geos.find((g) => g.name === 'petals'), { streams: { position: 3, normal: 3, front: 3 } }),
        column: solid(file, geos.find((g) => g.name === 'column'), { streams: { position: 3, normal: 3 } })
    }
}

fs.mkdirSync('static/hummingbird', { recursive: true })
fs.writeFileSync('static/hummingbird/models.bin', Buffer.concat(chunks))
fs.writeFileSync('static/hummingbird/models.json', JSON.stringify(header))
console.log(`${(length / 1024).toFixed(0)} KB`)
