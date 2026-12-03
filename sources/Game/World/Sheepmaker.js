import * as THREE from 'three/webgpu'
import { color, mix, normalWorld, time, float } from 'three/tsl'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { MeshDefaultMaterial } from '../Materials/MeshDefaultMaterial.js'

/**
 * Sheepmaker
 * Builds kawaii sheep out of round primitives, merged per material so each sheep stays cheap.
 * Shared by the herd and by the loading circle.
 */
export const IDEA_COLORS = [ '#ffb3a7', '#ffe08a', '#a8e6cf', '#9fd3ff', '#c9b6ff', '#ffb6d9', '#ff8a7a', '#b8f0e0', '#ffd0a1', '#d9f99d' ]
export const ACCESSORIES = [ 'beret', 'bow', 'flower', 'sprout', 'party', 'headphones', 'bulb', 'none' ]
export const HAT_COLORS = [ '#e8463d', '#2b2a3a', '#5b8cff', '#ff7eb6', '#ffc531', '#47c97a' ]

export class Sheepmaker
{
    static instances = new Map()

    static get(hasReveal = true)
    {
        if(!Sheepmaker.instances.has(hasReveal))
            Sheepmaker.instances.set(hasReveal, new Sheepmaker(hasReveal))
        return Sheepmaker.instances.get(hasReveal)
    }

    constructor(hasReveal = true)
    {
        this.dummy = new THREE.Object3D()
        this.setGeometries()
        this.setMaterials(hasReveal)
    }

    /**
     * Shared shapes: everything is round
     */
    setGeometries()
    {
        this.geometries = {
            sphere: new THREE.SphereGeometry(1, 16, 12),
            smallSphere: new THREE.SphereGeometry(1, 10, 8),
            capsule: new THREE.CapsuleGeometry(1, 1, 4, 10),
            smile: new THREE.TorusGeometry(1, 0.28, 6, 14, Math.PI),
            arc: new THREE.TorusGeometry(1, 0.07, 6, 24, Math.PI),
            cone: new THREE.ConeGeometry(1, 1, 16, 1)
        }
    }

    setMaterials(hasReveal)
    {
        this.materialCache = new Map()
        this.extra = hasReveal ? {} : { hasReveal: false, hasLightBounce: false }

        // Liquid chrome: one smooth shine, identical on every herd sheep
        const band = normalWorld.y.mul(2.6).add(normalWorld.x.mul(1.3)).add(time.mul(0.6)).sin().mul(0.5).add(0.5)
        this.chromeMaterial = new MeshDefaultMaterial({ colorNode: mix(color('#8c88b8'), color('#ffffff'), band), ...this.extra })
        this.chromeMaterial.userData.prevent = true
    }

    /**
     * kind: 'wool' (soft fluffy top light), 'flat', 'glow' (no core shadows, blooms a little)
     */
    material(hex, kind = 'flat')
    {
        const key = `${hex}-${kind}`
        if(this.materialCache.has(key))
            return this.materialCache.get(key)

        const base = color(hex)
        let material = null

        if(kind === 'wool')
            material = new MeshDefaultMaterial({ colorNode: mix(base.mul(0.9), base.mul(1.06).add(0.05), normalWorld.y.mul(0.5).add(0.5)), ...this.extra })
        else if(kind === 'glow')
            material = new MeshDefaultMaterial({ colorNode: base.mul(float(1.6)), hasCoreShadows: false, ...this.extra })
        else if(kind === 'crisp')
            material = new MeshDefaultMaterial({ colorNode: base, hasCoreShadows: false, hasDropShadows: false, ...this.extra })
        else
            material = new MeshDefaultMaterial({ colorNode: base, ...this.extra })

        material.userData.prevent = true
        this.materialCache.set(key, material)
        return material
    }

    /**
     * Mesh builder: collect transformed primitives per material, merge into one mesh each
     */
    builder()
    {
        const buckets = new Map()
        const dummy = this.dummy

        const put = (geometry, material, position, scale, rotation = [ 0, 0, 0 ], order = 'XYZ') =>
        {
            const g = geometry.clone()
            dummy.position.set(position[0], position[1], position[2])
            if(typeof scale === 'number')
                dummy.scale.setScalar(scale)
            else
                dummy.scale.set(scale[0], scale[1], scale[2])
            dummy.rotation.set(rotation[0], rotation[1], rotation[2], order)
            dummy.updateMatrix()
            g.applyMatrix4(dummy.matrix)

            if(!buckets.has(material))
                buckets.set(material, [])
            buckets.get(material).push(g)
        }

        const flush = (parent, shadows = true) =>
        {
            buckets.forEach((geometries, material) =>
            {
                const merged = mergeGeometries(geometries)
                geometries.forEach(g => g.dispose())
                const mesh = new THREE.Mesh(merged, material)
                mesh.castShadow = shadows
                mesh.receiveShadow = true
                parent.add(mesh)
            })
            buckets.clear()
        }

        return { put, flush }
    }

    /**
     * One sheep look. style: { wool, face, herd, sparkle, accessory, hatColor }
     */
    buildLook(style)
    {
        const S = this.geometries
        const { put, flush } = this.builder()

        const group = new THREE.Group()
        const body = new THREE.Group()
        const head = new THREE.Group()
        const eyes = new THREE.Group()
        group.add(body, head)
        head.add(eyes)
        head.position.set(0.5, 0.24, 0)

        const wool = style.wool
        const face = style.face
        const dark = this.material('#2a2230', 'crisp')
        const white = this.material('#ffffff', 'crisp')
        const hoof = this.material('#3b3040')

        /**
         * Body
         */
        if(style.herd)
        {
            put(S.sphere, wool, [ 0, 0.02, 0 ], [ 0.6, 0.46, 0.46 ])
            // Tiny matching tie
            const navy = this.material('#1f2a5a')
            put(S.smallSphere, navy, [ 0.5, -0.06, 0 ], 0.045)
            put(S.smallSphere, navy, [ 0.53, -0.18, 0 ], [ 0.035, 0.11, 0.06 ], [ 0, 0, 0.18 ])
        }
        else
        {
            put(S.sphere, wool, [ 0, 0.02, 0 ], [ 0.46, 0.4, 0.4 ])
            const count = 12
            for(let i = 0; i < count; i++)
            {
                const a = (i / count) * Math.PI * 2 + Math.random() * 0.3
                const y = (i % 3) * 0.1 - 0.04
                const r = 0.19 + Math.random() * 0.06
                put(S.sphere, wool, [ Math.cos(a) * 0.36, y, Math.sin(a) * 0.27 ], r)
            }
            put(S.sphere, wool, [ -0.05, 0.3, 0.05 ], 0.2)
            put(S.sphere, wool, [ 0.12, 0.28, -0.08 ], 0.18)
            put(S.sphere, wool, [ -0.2, 0.24, -0.1 ], 0.17)
            // Pom-pom tail
            put(S.sphere, wool, [ -0.52, 0.12, 0 ], 0.12)
        }

        // Stubby legs with little hooves
        for(const [ x, z ] of [ [ 0.22, 0.16 ], [ 0.22, - 0.16 ], [ - 0.22, 0.16 ], [ - 0.22, - 0.16 ] ])
        {
            put(S.capsule, face, [ x, -0.36, z ], [ 0.07, 0.1, 0.07 ])
            put(S.sphere, hoof, [ x + 0.01, -0.46, z ], [ 0.075, 0.045, 0.075 ])
        }

        flush(body)

        /**
         * Head: big, round, kawaii proportions
         */
        put(S.sphere, face, [ 0, 0, 0 ], [ 0.3, 0.28, 0.31 ])

        // Droopy ears
        for(const side of [ - 1, 1 ])
            put(S.sphere, face, [ -0.03, 0.06, side * 0.3 ], [ 0.07, 0.045, 0.15 ], [ side * 0.5, 0, side * - 0.2 ])

        const hatOnTop = [ 'beret', 'party', 'headphones' ].includes(style.accessory)

        // Fluffy tuft
        if(!style.herd && !hatOnTop)
        {
            put(S.sphere, wool, [ -0.04, 0.25, 0 ], 0.11)
            put(S.sphere, wool, [ 0.04, 0.24, 0.08 ], 0.09)
            put(S.sphere, wool, [ 0.04, 0.24, -0.08 ], 0.09)
        }

        if(style.herd)
        {
            // Flat little mouth, very on-brand
            put(S.capsule, dark, [ 0.29, -0.08, 0 ], [ 0.008, 0.05, 0.008 ], [ Math.PI / 2, 0, 0 ])
        }
        else
        {
            // Smile and blush
            put(S.smile, dark, [ 0.285, -0.065, 0 ], 0.03, [ Math.PI, Math.PI / 2, 0 ], 'YXZ')
            const blush = this.material('#ff8fb1', 'glow')
            for(const side of [ - 1, 1 ])
                put(S.sphere, blush, [ 0.22, -0.06, side * 0.18 ], [ 0.03, 0.04, 0.06 ], [ 0, side * - 0.65, 0 ])
        }

        // Accessories
        const hat = this.material(style.hatColor ?? '#e8463d')
        switch(style.accessory)
        {
            case 'beret':
                put(S.sphere, hat, [ -0.02, 0.25, 0.03 ], [ 0.22, 0.07, 0.22 ], [ 0.15, 0, 0.3 ])
                put(S.smallSphere, hat, [ -0.04, 0.32, 0.04 ], 0.03)
                break
            case 'bow':
            {
                const pink = this.material('#ff6fae')
                put(S.sphere, pink, [ 0.02, 0.22, 0.13 ], [ 0.035, 0.05, 0.065 ], [ 0.6, 0, 0 ])
                put(S.sphere, pink, [ 0.02, 0.28, 0.24 ], [ 0.035, 0.05, 0.065 ], [ - 0.4, 0, 0 ])
                put(S.smallSphere, pink, [ 0.02, 0.25, 0.185 ], 0.028)
                break
            }
            case 'flower':
            {
                const petal = this.material('#ffffff')
                const middle = this.material('#ffc531')
                const c = [ 0.04, 0.24, - 0.17 ]
                for(let i = 0; i < 5; i++)
                {
                    const a = (i / 5) * Math.PI * 2
                    put(S.smallSphere, petal, [ c[0] + Math.cos(a) * 0.045, c[1] + 0.01, c[2] + Math.sin(a) * 0.045 ], [ 0.03, 0.015, 0.03 ])
                }
                put(S.smallSphere, middle, [ c[0], c[1] + 0.02, c[2] ], 0.022)
                break
            }
            case 'sprout':
            {
                const green = this.material('#5fcf7a')
                put(S.capsule, green, [ 0, 0.35, 0 ], [ 0.012, 0.08, 0.012 ])
                put(S.sphere, green, [ 0.045, 0.42, 0 ], [ 0.06, 0.016, 0.032 ], [ 0, 0, 0.5 ])
                put(S.sphere, green, [ -0.045, 0.42, 0 ], [ 0.06, 0.016, 0.032 ], [ 0, 0, - 0.5 ])
                break
            }
            case 'party':
                put(S.cone, hat, [ -0.02, 0.38, 0 ], [ 0.1, 0.24, 0.1 ], [ 0, 0, 0.22 ])
                put(S.smallSphere, this.material('#ffffff'), [ -0.05, 0.5, 0 ], 0.035)
                break
            case 'headphones':
                put(S.arc, hat, [ -0.02, 0.02, 0 ], 0.33, [ 0, Math.PI / 2, 0 ])
                put(S.sphere, hat, [ -0.02, 0.0, 0.32 ], [ 0.07, 0.09, 0.05 ])
                put(S.sphere, hat, [ -0.02, 0.0, - 0.32 ], [ 0.07, 0.09, 0.05 ])
                break
            case 'bulb':
                put(S.capsule, this.material('#3b3040'), [ 0, 0.33, 0 ], [ 0.01, 0.07, 0.01 ])
                put(S.sphere, this.material('#ffe27a', 'glow'), [ 0, 0.43, 0 ], 0.055)
                break
        }

        flush(head)

        /**
         * Eyes: separate so they can blink
         */
        for(const side of [ - 1, 1 ])
        {
            if(style.herd)
            {
                put(S.sphere, dark, [ 0.26, 0.03, side * 0.12 ], [ 0.03, 0.012, 0.05 ])
            }
            else
            {
                put(S.sphere, dark, [ 0.255, 0.03, side * 0.12 ], [ 0.04, 0.068, 0.05 ])
                put(S.smallSphere, white, [ 0.29, 0.06, side * 0.12 - 0.015 ], 0.019)
                put(S.smallSphere, white, [ 0.29, 0.005, side * 0.12 + 0.016 ], 0.01)
            }
        }
        flush(eyes, false)

        /**
         * Sparkle (the purple one, the golden one)
         */
        let sparkle = null
        if(style.sparkle)
        {
            sparkle = new THREE.Group()
            sparkle.position.set(0.5, 1.0, 0)
            const glow = this.material(style.sparkle, 'glow')
            put(S.sphere, glow, [ 0, 0, 0 ], [ 0.03, 0.16, 0.03 ])
            put(S.sphere, glow, [ 0, 0, 0 ], [ 0.16, 0.03, 0.03 ])
            put(S.sphere, glow, [ 0, 0, 0 ], 0.04)
            flush(sparkle, false)
            group.add(sparkle)
        }

        return { group, body, head, eyes, sparkle }
    }

    ideaStyle(hex = null, golden = false)
    {
        const wool = golden ? '#ffd25e' : hex ?? IDEA_COLORS[Math.floor(Math.random() * IDEA_COLORS.length)]
        return {
            hex: wool,
            wool: this.material(wool, golden ? 'glow' : 'wool'),
            face: this.material('#ffe9dc'),
            accessory: golden ? 'bulb' : ACCESSORIES[Math.floor(Math.random() * ACCESSORIES.length)],
            hatColor: HAT_COLORS[Math.floor(Math.random() * HAT_COLORS.length)],
            sparkle: golden ? '#fff1a8' : null
        }
    }

}
