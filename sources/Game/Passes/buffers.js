import * as THREE from 'three/webgpu'
import { abs, Fn, max, mix, mrt, output, positionWorld, sign, uniform, vec2, vec3, vec4 } from 'three/tsl'

/**
 * What a frame leaves behind next to its colours, for the passes that come after.
 *
 * motion   xy: how far this point moved since the last frame (NDC), z: share of the sun in its light, w: reflectance seen straight on
 * surface  xy: normal (octahedron, world), z: roughness, 0 for things that glow, w: how much of it to write
 */

/** Matrices without the jitter of the anti-aliasing */
export const matrices = {
    current: uniform(new THREE.Matrix4()),
    previous: uniform(new THREE.Matrix4()),
}

const IDENTITY = new THREE.Matrix4()
const states = new WeakMap()
let frame = 0

/** Where a moving object was, seen from where it is. Also right for materials that move their vertices */
const back = uniform(new THREE.Matrix4()).onObjectUpdate(({ object }) =>
{
    const elements = object.matrixWorld.elements
    let state = states.get(object)

    if(!state)
    {
        state = { frame, matrix: object.matrixWorld.clone(), back: new THREE.Matrix4(), moved: false }
        states.set(object, state)
    }
    else if(state.frame !== frame)
    {
        const last = state.matrix.elements
        let moved = false
        for(let i = 0; i < 16 && !moved; i++)
            moved = elements[i] !== last[i]

        // Things that come back after a while, or land somewhere else, have not flown there
        const jumped = state.frame !== frame - 1 || Math.hypot(elements[12] - last[12], elements[13] - last[13], elements[14] - last[14]) > 4 || object.matrixWorld.determinant() === 0
        state.moved = moved && !jumped
        if(state.moved)
            state.back.copy(object.matrixWorld).invert().premultiply(state.matrix)
        if(moved)
            state.matrix.copy(object.matrixWorld)
        state.frame = frame
    }

    return state.moved ? state.back : IDENTITY
})

export const motionNode = Fn(() =>
{
    const now = matrices.current.mul(vec4(positionWorld, 1))
    const before = matrices.previous.mul(back.mul(vec4(positionWorld, 1)))
    return now.xy.div(now.w).sub(before.xy.div(before.w))
})()

const _matrix = new THREE.Matrix4()
const _position = new THREE.Vector3()
let started = false

/** Once per frame, before the scene is drawn */
export const updateMatrices = (camera) =>
{
    _matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)

    // A cut is no movement
    const cut = !started || camera.position.distanceTo(_position) > 5
    matrices.previous.value.copy(cut ? _matrix : matrices.current.value)
    matrices.current.value.copy(_matrix)
    _position.copy(camera.position)
    started = true
    frame++
}

/** Normals in two numbers from 0 to 1 */
export const packNormal = (normal) =>
{
    const n = normal.div(abs(normal.x).add(abs(normal.y)).add(abs(normal.z))).toVar()
    const signs = vec2(n.x.greaterThanEqual(0).select(1, -1), n.z.greaterThanEqual(0).select(1, -1))
    return mix(n.xz, abs(n.zx).oneMinus().mul(signs), n.y.lessThan(0).select(1, 0)).mul(0.5).add(0.5)
}

export const unpackNormal = (packed) =>
{
    const p = packed.mul(2).sub(1).toVar()
    const y = abs(p.x).add(abs(p.y)).oneMinus().toVar()
    const t = max(y.negate(), 0)
    return vec3(p.x.sub(sign(p.x).mul(t)), y, p.y.sub(sign(p.y).mul(t))).normalize()
}

/** Things that glow by themselves. Transparent ones keep the surface that lies behind them */
const glow = Fn((_, { material }) => vec4(0.5, 0.5, 0, material.transparent ? 0 : 1))()

/**
 * What a material leaves for the passes instead of the default below. Only when they ask for it:
 * three.js would otherwise also use it for a target without them (low quality) and draw nothing.
 */
export const leave = (material, outputs) =>
{
    const node = mrt(outputs), { setup } = Object.getPrototypeOf(material)
    material.setup = function(builder)
    {
        this.mrtNode = builder.renderer.getMRT() === null ? null : node
        return setup.call(this, builder)
    }
}

/** For things that are fixed to the screen */
export const leaveStill = (material) => leave(material, { motion: vec4(0) })

export const sceneMRT = () => mrt({ output, motion: vec4(motionNode, 0, 0), surface: glow })
    .setBlendMode('surface', new THREE.BlendMode(THREE.NormalBlending))
    .setBlendMode('motion', new THREE.BlendMode(THREE.NoBlending))
    .setClearColor('motion', 0x000000, 0)
    .setClearColor('surface', 0x000000, 0)
