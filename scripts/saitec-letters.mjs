import fs from 'node:fs'
import { NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import draco3d from 'draco3dgltf'
import { weld } from '@gltf-transform/functions'
import { FontLoader } from 'three/addons/loaders/FontLoader.js'
import { TextGeometry } from 'three/addons/geometries/TextGeometry.js'
import career, { careerStart, careerEnd } from '../sources/data/career.js'
const sizes = JSON.parse(fs.readFileSync('scripts/career-sizes.json', 'utf8'))

const WORD = 'HERDUNHERD', H = 1.4474, D = 0.46, GAP = 0.14
const font = new FontLoader().parse(JSON.parse(fs.readFileSync('scripts/fonts/helvetiker_bold.typeface.json', 'utf8')))
const make = (ch) => { const g = new TextGeometry(ch, { font, size: 1, depth: 1, curveSegments: 5, bevelEnabled: false }); g.computeBoundingBox(); return g }
const ref = make('T'); const s = H / (ref.boundingBox.max.y - ref.boundingBox.min.y)
const letters = [...WORD].map(ch =>
{
    const g = make(ch).toNonIndexed(); const b = g.boundingBox
    g.translate(-(b.max.x + b.min.x) / 2, -(ref.boundingBox.max.y + ref.boundingBox.min.y) / 2, -0.5)
    g.scale(s, s, D); g.computeVertexNormals(); g.computeBoundingBox()
    return { g, w: g.boundingBox.max.x - g.boundingBox.min.x, h: g.boundingBox.max.y - g.boundingBox.min.y }
})
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'draco3d.decoder': await draco3d.createDecoderModule(), 'draco3d.encoder': await draco3d.createEncoderModule() })
for(const [input, output] of [[process.argv[2], 'static/areas/areas.glb'], [process.argv[3], 'static/areas/areas-compressed.glb']])
{
    const doc = await io.read(input)
    const nodes = doc.getRoot().listNodes().filter(n => n.getName().startsWith('refLettersPhysicalDynamic')).sort((a, b) => a.getTranslation()[0] - b.getTranslation()[0])
    const first = nodes[0].getTranslation(), last = nodes[nodes.length - 1].getTranslation()
    const center = [(first[0] + last[0]) / 2, first[1], (first[2] + last[2]) / 2]
    const len = Math.hypot(last[0] - first[0], last[2] - first[2]), dir = [(last[0] - first[0]) / len, (last[2] - first[2]) / len]
    const total = letters.reduce((a, l) => a + l.w, 0) + GAP * (letters.length - 1)
    const buffer = doc.getRoot().listBuffers()[0]
    let cursor = -total / 2
    console.log(output, 'letters found', nodes.length, 'span', len.toFixed(2), 'word width', total.toFixed(2))
    nodes.forEach((node, i) =>
    {
        if(i >= letters.length) { node.listChildren().forEach(c => c.dispose()); node.dispose(); return }
        const l = letters[i], prim = node.getMesh().listPrimitives()[0]
        const uv = prim.getAttribute('TEXCOORD_0').getElement(0, [])
        const count = l.g.attributes.position.count
        const uvs = new Float32Array(count * 2); for(let k = 0; k < count; k++) { uvs[k * 2] = uv[0]; uvs[k * 2 + 1] = uv[1] }
        prim.setIndices(null)
        prim.setAttribute('POSITION', doc.createAccessor().setType('VEC3').setArray(new Float32Array(l.g.attributes.position.array)).setBuffer(buffer))
        prim.setAttribute('NORMAL', doc.createAccessor().setType('VEC3').setArray(new Float32Array(l.g.attributes.normal.array)).setBuffer(buffer))
        prim.setAttribute('TEXCOORD_0', doc.createAccessor().setType('VEC2').setArray(uvs).setBuffer(buffer))
        const offset = cursor + l.w / 2; cursor += l.w + GAP
        node.setTranslation([center[0] + dir[0] * offset, center[1] + (l.g.boundingBox.max.y + l.g.boundingBox.min.y) / 2 * 0, center[2] + dir[1] * offset])
        const cuboid = node.listChildren()[0]
        cuboid.setTranslation([0, (l.g.boundingBox.max.y + l.g.boundingBox.min.y) / 2, 0]).setScale([l.w, l.h, D])
    })

    // Career: rebuild the timeline from sources/data/career.js
    const all = doc.getRoot().listNodes(), byName = (n) => all.find(x => x.getName() === n)
    const careerNode = byName('career')
    const oldLines = careerNode.listChildren().filter(n => n.getName().startsWith('refLine'))
    const stoneMesh = {}, textTemplate = oldLines[0].listChildren()[0].listChildren()[0]
    for(const l of oldLines) stoneMesh[l.getExtras().color] = l.listChildren()[0].getMesh()
    const textMesh = textTemplate.getMesh(), textRotation = textTemplate.getRotation()
    const tracks = { blue: byName('Plane.035'), orange: byName('Plane.018'), purple: byName('Plane.022') }
    const originZ = byName('refLine').getTranslation()[2], y = byName('refLine').getTranslation()[1]
    const columns = [ 1.2197, 3.2100, -0.7931 ]
    for(const l of oldLines) { l.traverse(n => { if(n !== l) n.dispose() }); l.dispose() }
    const geo = { blue: { p: [], u: [] }, orange: { p: [], u: [] }, purple: { p: [], u: [] } }
    const quad = (g, x0, x1, zLo, zHi, uv) =>
    {
        // a(x0,zLo) b(x0,zHi) c(x1,zHi) d(x1,zLo), two triangles facing up
        const P = [ [x0, zLo], [x0, zHi], [x1, zHi], [x1, zLo] ]
        for(const k of [ 0, 1, 2, 0, 2, 3 ]) { g.p.push(P[k][0], 0, P[k][1]); g.u.push(uv[k][0], uv[k][1]) }
    }
    const cap = [ [0.155, 0.155], [0.155, 0.864], [0.864, 0.864], [0.864, 0.155] ]
    career.forEach((line, index) =>
    {
        const x = columns[line.column], z = originZ - (line.from - careerStart)
        const size = (line.to ?? careerEnd) - line.from, g = geo[line.color]
        quad(g, x - 0.25, x + 0.25, z - 0.25, z + 0.25, cap)
        if(line.to)
        {
            const mid = z - size / 2, end = z - size
            quad(g, x - 0.06, x + 0.06, mid, z - 0.25, [ [0.419, 0], [0.419, 0.155], [0.599, 0.155], [0.599, 0] ])
            quad(g, x - 0.06, x + 0.06, end + 0.25, mid, [ [0.419, 0.155], [0.419, 0], [0.599, 0], [0.599, 0.155] ])
            quad(g, x - 0.25, x + 0.25, end - 0.25, end + 0.25, [ cap[1], cap[0], cap[3], cap[2] ])
        }
        else
            quad(g, x - 0.06, x + 0.06, z - size - 0.15, z - 0.25, [ [0.419, 0], [0.419, 0.155], [0.599, 0.155], [0.599, 0] ])

        const [ w, h ] = sizes[line.texture], sx = w / 202 * 0.7, sz = h / 203 * 0.7
        const group = doc.createNode(`refLine.${String(index).padStart(3, '0')}`).setTranslation([ x, y, z ]).setExtras({ size, hasEnd: !!line.to, color: line.color, texture: line.texture })
        const stone = doc.createNode(`stone.${String(index).padStart(3, '0')}`).setMesh(stoneMesh[line.color])
        const text = doc.createNode(`careerText.${String(index).padStart(3, '0')}`).setMesh(textMesh).setRotation(textRotation).setScale([ sx, 1, sz ]).setTranslation([ 0.72 * sx - 0.25, h > 70 ? 0.9 : 0.68, -0.92 ])
        stone.addChild(text); group.addChild(stone); careerNode.addChild(group)
    })
    for(const color of Object.keys(tracks))
    {
        const node = tracks[color].setTranslation([ 0, y, 0 ]), prim = node.getMesh().listPrimitives()[0], g = geo[color], count = g.p.length / 3
        const normals = new Float32Array(count * 3); for(let k = 0; k < count; k++) normals[k * 3 + 1] = 1
        prim.setIndices(null)
        prim.setAttribute('POSITION', doc.createAccessor().setType('VEC3').setArray(new Float32Array(g.p)).setBuffer(buffer))
        prim.setAttribute('NORMAL', doc.createAccessor().setType('VEC3').setArray(normals).setBuffer(buffer))
        prim.setAttribute('TEXCOORD_0', doc.createAccessor().setType('VEC2').setArray(new Float32Array(g.u)).setBuffer(buffer))
    }

    // Raised frames around every line and the year track (replaces the original engraved layout)
    {
        const frame = byName('Plane.049'), prim = frame.getMesh().listPrimitives()[0], uv = prim.getAttribute('TEXCOORD_0').getElement(0, [])
        const P = [], N = [], top = 0.05, bottom = -0.041
        const face = (pts, n) => { for(const k of [ 0, 1, 2, 0, 2, 3 ]) { P.push(...pts[k]); N.push(...n) } }
        const box = (x0, x1, z0, z1) =>
        {
            if(x0 > x1) [ x0, x1 ] = [ x1, x0 ]; if(z0 > z1) [ z0, z1 ] = [ z1, z0 ]
            face([ [x0, top, z0], [x0, top, z1], [x1, top, z1], [x1, top, z0] ], [ 0, 1, 0 ])
            face([ [x0, bottom, z1], [x1, bottom, z1], [x1, top, z1], [x0, top, z1] ], [ 0, 0, 1 ])
            face([ [x1, bottom, z0], [x0, bottom, z0], [x0, top, z0], [x1, top, z0] ], [ 0, 0, -1 ])
            face([ [x1, bottom, z1], [x1, bottom, z0], [x1, top, z0], [x1, top, z1] ], [ 1, 0, 0 ])
            face([ [x0, bottom, z0], [x0, bottom, z1], [x0, top, z1], [x0, top, z0] ], [ -1, 0, 0 ])
        }
        const ring = (x, zc, dir) =>
        {
            box(x - 0.39, x + 0.39, zc - dir * 0.25, zc - dir * 0.39)
            box(x - 0.39, x - 0.25, zc - 0.25, zc + 0.25); box(x + 0.25, x + 0.39, zc - 0.25, zc + 0.25)
            box(x - 0.39, x - 0.06, zc + dir * 0.25, zc + dir * 0.39); box(x + 0.06, x + 0.39, zc + dir * 0.25, zc + dir * 0.39)
        }
        for(const line of career)
        {
            const x = columns[line.column], z = originZ - (line.from - careerStart), size = (line.to ?? careerEnd) - line.from
            ring(x, z, -1)
            const stop = line.to ? z - size + 0.39 : z - size - 0.15
            box(x - 0.15, x - 0.06, z - 0.39, stop); box(x + 0.06, x + 0.15, z - 0.39, stop)
            if(line.to) ring(x, z - size, 1)
        }
        const yearX = byName('Plane.048').getTranslation()[0], yearZ = byName('Plane.048').getTranslation()[2]
        box(yearX - 0.17, yearX - 0.06, yearZ + 0.2, yearZ - 17.29); box(yearX + 0.06, yearX + 0.17, yearZ + 0.2, yearZ - 17.29)
        box(yearX - 0.17, yearX + 0.17, yearZ + 0.2, yearZ + 0.32); box(yearX - 0.17, yearX + 0.17, yearZ - 17.29, yearZ - 17.41)
        const count = P.length / 3, uvs = new Float32Array(count * 2); for(let k = 0; k < count; k++) { uvs[k * 2] = uv[0]; uvs[k * 2 + 1] = uv[1] }
        frame.setTranslation([ 0, y, 0 ]); prim.setIndices(null)
        prim.setAttribute('POSITION', doc.createAccessor().setType('VEC3').setArray(new Float32Array(P)).setBuffer(buffer))
        prim.setAttribute('NORMAL', doc.createAccessor().setType('VEC3').setArray(new Float32Array(N)).setBuffer(buffer))
        prim.setAttribute('TEXCOORD_0', doc.createAccessor().setType('VEC2').setArray(uvs).setBuffer(buffer))
    }
    console.log(' career lines', career.length)

    await doc.transform(weld())
    const draco = doc.getRoot().listExtensionsUsed().find(e => e.extensionName === 'KHR_draco_mesh_compression')
    if(draco) draco.setEncoderOptions({ method: 1, quantizationVolume: 'mesh', quantizationBits: { POSITION: 12, NORMAL: 6, TEX_COORD: 6, COLOR: 2, GENERIC: 2 } })
    await io.write(output, doc)
    console.log(' written', fs.statSync(output).size)
}
