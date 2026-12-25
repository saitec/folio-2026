import * as THREE from 'three/webgpu'

const kinds = { Int8Array, Uint8Array, Int16Array, Uint16Array }
const tops = { Int8Array: 127, Uint8Array: 255, Int16Array: 32767, Uint16Array: 1 }

/** What a point of the bird is made of, see `barb.w` in Bird.js */
export const MATTER = { plain: 0, eye: 0.5, feather: 1 }

/**
 * Reads the two files written by scripts/hummingbird-bake.mjs and puts bird and flower together as plain geometries
 */
export const loadModels = async () =>
{
    const [ header, buffer ] = await Promise.all([
        fetch('hummingbird/models.json').then((response) => response.json()),
        fetch('hummingbird/models.bin').then((response) => response.arrayBuffer())
    ])

    const read = ([ at, kind, count ]) => Float32Array.from(new kinds[kind](buffer, at, count), (v) => v / tops[kind])
    const { bird, flower } = header
    const at = Object.fromEntries(Object.entries(bird.at).map(([ name, value ]) => [ name, new THREE.Vector3(...value) ]))

    // Colours are stored as roots
    const squares = (values) => values.map((v) => v * v)

    const body = new Builder(), head = new Builder(), wing = new Builder()
    const solid = (builder, part, { offset, matter = MATTER.plain, pigment, spread = 0 } = {}) =>
    {
        const positions = read(part.position).map((v) => v * part.extent)
        if(spread)
            read(part.morph).forEach((v, i) => { positions[i] += v * part.morphExtent * spread })
        builder.add({
            positions, normals: read(part.normal), index: new Uint16Array(buffer, part.index[0], part.index[2]), offset, matter,
            pigment: pigment ?? squares(read(part.front)), morph: part.morph && !spread ? read(part.morph).map((v) => v * part.morphExtent) : null
        })
    }

    solid(body, bird.body)
    solid(body, bird.tail, { offset: at.tail, spread: 0.55 })
    solid(head, bird.skull)
    solid(head, bird.beak)
    solid(head, bird.eye, { offset: at.eye_R, matter: MATTER.eye, pigment: [ 0.002, 0.001, 0.001 ] })
    solid(head, bird.eye, { offset: at.eye_L, matter: MATTER.eye, pigment: [ 0.002, 0.001, 0.001 ] })
    solid(wing, bird.vane)
    solid(wing, bird.covert)

    // Every feather is a small bent card, laid out on the body here instead of in a shader
    const plumage = (builder, coat) =>
    {
        const quill = { positions: read(coat.quill.position), normals: read(coat.quill.normal), data: read(coat.quill.data), index: new Uint16Array(buffer, coat.quill.index[0], coat.quill.index[2]) }
        const places = read(coat.at), turns = read(coat.turn), scales = read(coat.scale), plumes = read(coat.plume), pigments = read(coat.pigment), bodies = read(coat.body)
        const turn = new THREE.Quaternion(), point = new THREE.Vector3(), out = new THREE.Vector3(), normal = new THREE.Vector3(), scale = new THREE.Vector3()

        for(let i = 0; i < coat.count; i++)
        {
            turn.fromArray(turns, i * 4).normalize()
            scale.fromArray(scales, i * 3)
            out.fromArray(bodies, i * 3)
            const first = builder.count

            for(let j = 0; j < quill.positions.length / 3; j++)
            {
                point.fromArray(quill.positions, j * 3).multiplyScalar(coat.quill.extent).multiply(scale).multiplyScalar(coat.size).applyQuaternion(turn)
                point.x += places[i * 3] * coat.extent
                point.y += places[i * 3 + 1] * coat.extent
                point.z += places[i * 3 + 2] * coat.extent
                // Half its own way, half the way of the body, or the coat would sparkle like scales
                normal.fromArray(quill.normals, j * 3).divide(scale.clone().max(new THREE.Vector3(0.001, 0.001, 0.001))).applyQuaternion(turn).normalize().lerp(out, 0.6).normalize()
                builder.point(
                    point, normal,
                    [ pigments[i * 4] ** 2, pigments[i * 4 + 1] ** 2, pigments[i * 4 + 2] ** 2, 1 ],
                    [ plumes[i * 4], plumes[i * 4 + 1], plumes[i * 4 + 2], plumes[i * 4 + 3] ],
                    [ quill.data[j * 2], quill.data[j * 2 + 1], pigments[i * 4 + 3], MATTER.feather ]
                )
            }
            for(const v of quill.index)
                builder.index.push(first + v)
        }
    }
    for(const coat of bird.feathers.body)
        plumage(body, coat)
    for(const coat of bird.feathers.head)
        plumage(head, coat)

    const petals = new Builder(), column = new Builder()
    solid(petals, flower.petals)
    solid(column, flower.column, { pigment: [ 1, 0.55, 0.12 ] })

    return {
        body: body.build(), head: head.build(), wing: wing.build(), neck: at.head, shoulder: at.wing_R, beak: at.anchor_beak_tip,
        petals: petals.build(), column: column.build()
    }
}

class Builder
{
    constructor()
    {
        this.position = []
        this.normal = []
        this.pigment = []
        this.plume = []
        this.barb = []
        this.morph = []
        this.index = []
        this.count = 0
    }

    point(position, normal, pigment, plume, barb)
    {
        this.position.push(position.x, position.y, position.z)
        this.normal.push(normal.x, normal.y, normal.z)
        this.pigment.push(...pigment)
        this.plume.push(...plume)
        this.barb.push(...barb)
        this.count++
    }

    add({ positions, normals, index, pigment, matter, offset = new THREE.Vector3(), morph })
    {
        const first = this.count, single = pigment.length === 3
        for(let i = 0; i < positions.length / 3; i++)
        {
            const c = single ? 0 : i * 3
            this.point(
                new THREE.Vector3().fromArray(positions, i * 3).add(offset), new THREE.Vector3().fromArray(normals, i * 3).normalize(),
                [ pigment[c], pigment[c + 1], pigment[c + 2], 1 ], [ 0, 0, 0, 0 ], [ 0, 0, 0.5, matter ]
            )
        }
        if(morph)
            this.morph.push(...morph)
        for(const v of index)
            this.index.push(first + v)
    }

    build()
    {
        const geometry = new THREE.BufferGeometry()
        geometry.setAttribute('position', new THREE.Float32BufferAttribute(this.position, 3))
        geometry.setAttribute('normal', new THREE.Float32BufferAttribute(this.normal, 3))
        for(const key of [ 'pigment', 'plume', 'barb' ])
            geometry.setAttribute(key, new THREE.BufferAttribute(Uint8Array.from(this[key], (v) => Math.round(Math.min(Math.max(v, 0), 1) * 255)), 4, true))
        if(this.morph.length)
            geometry.setAttribute('fold', new THREE.Float32BufferAttribute(this.morph, 3))
        geometry.setIndex(this.index)
        return geometry
    }
}
