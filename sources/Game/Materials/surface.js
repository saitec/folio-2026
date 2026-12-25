import * as THREE from 'three/webgpu'
import { abs, cross, dFdx, dFdy, dot, float, Fn, max, mix, normalGeometry, positionGeometry, positionWorld, select, sign, texture, uniform, vec2, vec3, vec4 } from 'three/tsl'
import { Game } from '../Game.js'

/** Layers of static/pbr/detail.webp, and how many meters one tile covers */
export const DETAIL = { paint: 0, wood: 1, stone: 2, metal: 3, sand: 4, slabs: 5 }

/** What things are made of: how rough, how metallic, and which of the baked details lies on them */
export const SURFACES = {
    plaster: { roughness: 0.82, metalness: 0,    detail: DETAIL.paint, detailStrength: 0.8 },
    paint:   { roughness: 0.42, metalness: 0,    detail: DETAIL.paint, detailStrength: 0.35 },
    wood:    { roughness: 0.68, metalness: 0,    detail: DETAIL.wood,  detailStrength: 0.7 },
    stone:   { roughness: 0.8,  metalness: 0,    detail: DETAIL.stone, detailStrength: 0.8 },
    metal:   { roughness: 0.4,  metalness: 0.85, detail: DETAIL.metal, detailStrength: 0.5 },
    enamel:  { roughness: 0.34, metalness: 0,    detail: DETAIL.metal, detailStrength: 0.3 },
    rubber:  { roughness: 0.7,  metalness: 0,    detail: DETAIL.paint, detailStrength: 0.9 },
    glass:   { roughness: 0.05, metalness: 0 },
    lacquer: { roughness: 0.4,  metalness: 0,    clearcoat: 1, detail: DETAIL.metal, detailStrength: 0.12 },
    leaf:    { roughness: 0.6,  metalness: 0, translucency: 0.7 },
}

/** The colours of static/palette.png from left to right */
export const PALETTE = [
    'stone', 'wood', 'rubber', 'paint', 'metal', 'metal', 'metal', 'plaster',
    'enamel', 'paint', 'wood', 'wood', 'paint', 'stone', 'wood', 'enamel',
    'enamel', 'stone', 'wood', 'enamel', 'paint', 'paint', 'rubber', 'plaster',
    'plaster', 'plaster', 'plaster', 'plaster', 'plaster', 'plaster', 'plaster', 'plaster'
]

const frames = new WeakMap()
const _size = new THREE.Vector3()
const _instance = new THREE.Matrix4()

const lengthOfColumn = (elements, column) => Math.hypot(elements[column * 4], elements[column * 4 + 1], elements[column * 4 + 2])

/**
 * From the raw positions of a geometry to meters, with the longest side upwards: planks have their grain along them.
 * Compressed models are quantized, so their raw positions mean nothing without the scale.
 */
const detailFrame = uniform(new THREE.Matrix3()).onObjectUpdate(({ object }) =>
{
    const world = object.matrixWorld.elements
    const scale = [ 0, 1, 2 ].map((column) => lengthOfColumn(world, column))
    let frame = frames.get(object)

    if(!frame || Math.abs(frame.scale - scale[0]) > frame.scale * 0.1)
    {
        frame = { scale: scale[0], matrix: new THREE.Matrix3() }

        if(object.isInstancedMesh && object.count)
        {
            object.getMatrixAt(0, _instance)
            for(let column = 0; column < 3; column++)
                scale[column] *= lengthOfColumn(_instance.elements, column) || 1
        }

        if(object.geometry.boundingBox === null)
            object.geometry.computeBoundingBox()
        object.geometry.boundingBox.getSize(_size)

        const size = _size.toArray().map((value, axis) => value * scale[axis])
        const long = size.indexOf(Math.max(...size)), next = (long + 1) % 3, last = (long + 2) % 3
        const elements = frame.matrix.elements.fill(0)
        elements[last * 3] = scale[last]
        elements[long * 3 + 1] = scale[long]
        elements[next * 3 + 2] = scale[next]
        frames.set(object, frame)
    }

    return frame.matrix
})

/** Turns the normal by the slope of a height field. The slope is a gradient along `position`, both in meters */
export const bend = Fn(([ normal, position, slope ]) =>
{
    const dx = dFdx(positionWorld).toVar(), dy = dFdy(positionWorld).toVar()
    const r1 = cross(dy, normal), r2 = cross(normal, dx)
    const determinant = dot(dx, r1).toVar()
    const gradient = r1.mul(dot(slope, dFdx(position))).add(r2.mul(dot(slope, dFdy(position)))).mul(sign(determinant))
    return abs(determinant).mul(normal).sub(gradient).add(normal.mul(1e-12)).normalize()
})

/** Slope (xyz) and roughness (w, 0.5 is neutral) of a detail layer, seen from the side that a face looks to */
export const detailNode = (layer, tile = 1.3) =>
{
    const game = Game.getInstance()
    const position = detailFrame.mul(positionGeometry).toVar()
    const facing = abs(detailFrame.mul(normalGeometry)).toVar()

    const node = Fn(() =>
    {
        const alongX = facing.x.greaterThan(max(facing.y, facing.z)), alongY = facing.y.greaterThan(facing.z)
        const project = (p) => select(alongX, p.zy, select(alongY, p.xz, p.xy)).div(tile)
        const uv = project(position), dx = project(dFdx(position)), dy = project(dFdy(position))
        const data = texture(game.environment.detailTexture, uv).depth(layer).grad(dx, dy)
        const slope = data.xy.sub(0.5).mul(2)
        return vec4(select(alongX, vec3(0, slope.y, slope.x), select(alongY, vec3(slope.x, 0, slope.y), vec3(slope, 0))), data.z)
    })
    return { node, position }
}

/** Slope and roughness of a layer that lies on the ground */
export const groundDetail = (layer, frequency) => texture(Game.getInstance().environment.detailTexture, positionWorld.xz.mul(frequency)).depth(layer).xyz.sub(vec3(0.5, 0.5, 0)).mul(vec3(2, 2, 1))

/** Karis' fit of the split sum: how much of the sky a surface reflects, all angles of its microfacets included */
export const environmentBRDF = (f0, roughness, nDotV) =>
{
    const r = float(roughness).mul(vec4(-1, -0.0275, -0.572, 0.022)).add(vec4(1, 0.0425, 1.04, -0.04)).toVar()
    const a = r.x.mul(r.x).min(nDotV.mul(-9.28).exp2()).mul(r.x).add(r.y)
    const ab = vec2(-1.04, 1.04).mul(a).add(r.zw)
    return f0.mul(ab.x).add(ab.y)
}

/** Sun on microfacets, GGX with the visibility of Smith. Times pi, as the light of the sun is counted per pi */
export const sunBRDF = (nDotL, nDotV, nDotH, roughness) =>
{
    const a = float(roughness).mul(roughness).max(0.0035), a2 = a.mul(a).toVar()
    const d = nDotH.mul(nDotH).mul(a2.sub(1)).add(1)
    const k = a.mul(0.5)
    const visibility = float(0.25).div(mix(nDotL, 1, k).mul(mix(nDotV, 1, k)).max(0.001))
    return a2.div(d.mul(d)).mul(visibility).min(60)
}

export const schlick = (f0, cosine) =>
{
    const m = float(1).sub(cosine).clamp(0, 1).toVar(), m2 = m.mul(m)
    return f0.add(float(1).sub(f0).mul(m2.mul(m2).mul(m)))
}
