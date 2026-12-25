import * as THREE from 'three/webgpu'
import { attribute, cameraPosition, Fn, mix, normalWorld, positionGeometry, positionWorld, texture, uniform, vec2, vec3, vec4 } from 'three/tsl'
import { Game } from '../Game.js'
import { MeshDefaultMaterial } from '../Materials/MeshDefaultMaterial.js'
import { clamp, lerp, TAU, toward, wrap } from './flight.js'

// Colour of light by its wave length, from 390 to 690 nm, as in the Hummingbird game
const RAMP = [ [ 0.385, 0.12, 0.96 ], [ 0.371, 0.12, 0.96 ], [ 0.351, 0.12, 0.96 ], [ 0.284, 0.109, 0.966 ], [ 0.159, 0.091, 0.983 ], [ 0.071, 0.146, 0.997 ], [ 0.055, 0.278, 1 ], [ 0.055, 0.522, 1 ], [ 0.055, 0.982, 1 ], [ 0.055, 1, 0.532 ], [ 0.055, 1, 0.269 ], [ 0.055, 1, 0.122 ], [ 0.273, 1, 0.055 ], [ 0.652, 1, 0.055 ], [ 1, 0.841, 0.055 ], [ 1, 0.515, 0.055 ], [ 1, 0.334, 0.067 ], [ 1, 0.224, 0.091 ], [ 1, 0.153, 0.116 ], [ 1, 0.103, 0.13 ], [ 1, 0.067, 0.13 ], [ 1, 0.065, 0.13 ], [ 1, 0.065, 0.13 ], [ 1, 0.065, 0.13 ] ]
const RAD = Math.PI / 180

/**
 * The bird itself: its shape, its colours and its wings. Where it goes and what it wants is up to others.
 * It faces - z, like a camera.
 */
export class Bird
{
    constructor(models)
    {
        this.game = Game.getInstance()
        this.models = models

        this.position = new THREE.Vector3()     // Between its shoulders
        this.yaw = 0
        this.pitch = 0.6
        this.bank = 0
        this.look = new THREE.Vector2(0, 0)     // Yaw and pitch of the head in the world
        this.wings = 1                          // 0 folded, 1 in the air
        this.load = 0                           // How hard it brakes or climbs
        this.beat = 0
        this.fanDensity = 2.3
        this.scale = 0.12

        this.setMaterials()
        this.setMeshes()
    }

    setMaterials()
    {
        const data = new Uint8Array(RAMP.flatMap(([ r, g, b ]) => [ r * 255, g * 255, b * 255, 255 ]))
        const ramp = new THREE.DataTexture(data, RAMP.length, 1)
        ramp.magFilter = THREE.LinearFilter
        ramp.minFilter = THREE.LinearFilter
        ramp.needsUpdate = true

        this.fire = uniform(0.25)       // How much its throat glows
        this.fold = uniform(0)
        this.fanOpacity = uniform(0.2)

        const pigment = attribute('pigment', 'vec4'), plume = attribute('plume', 'vec4'), barb = attribute('barb', 'vec4')
        const view = cameraPosition.sub(positionWorld).normalize()
        const facing = normalWorld.dot(view).abs()

        // Thin plates in the feathers: seen at a slant, the colour moves to shorter waves
        const shine = Fn(() =>
        {
            const wave = plume.x.mul(320).add(380).add(barb.z.sub(0.5).mul(16))
            const slanted = wave.mul(facing.mul(facing).oneMinus().div(6.5).oneMinus().sqrt())
            return texture(ramp, vec2(slanted.sub(390).div(300).mul(23 / 24).add(0.5 / 24), 0.5)).rgb
        })()
        const face = facing.smoothstep(0.2, 0.9)

        const color = Fn(() =>
        {
            const tone = mix(0.62, 1.2, barb.z).mul(barb.x.smoothstep(0.6, 1).mul(0.45).oneMinus())
            const shiny = shine.mul(plume.z.mul(1.5)).mul(tone).mul(face.mul(0.75).add(0.25))
            const feather = mix(pigment.rgb.mul(tone).mul(1.3), shiny, plume.y.mul(face.mul(0.6).add(0.4)))
            return mix(pigment.rgb, feather, barb.w.greaterThan(0.75).select(1, 0))
        })()

        this.coat = new MeshDefaultMaterial({ colorNode: color, side: THREE.DoubleSide, hasWater: false, hasLightBounce: false, shadowSide: THREE.DoubleSide })
        const coatOutput = this.coat.outputNode
        this.coat.outputNode = Fn(() =>
        {
            const isEye = barb.w.sub(0.5).abs().lessThan(0.1).select(1, 0)
            // Its throat burns only when it looks at you
            const burning = shine.mul(plume.w).mul(face.pow(3)).mul(this.fire).mul(4)
            // The sun gets caught in the loose ends of its barbs
            const rim = facing.oneMinus().pow(4).mul(this.game.lighting.colorUniform).mul(vec3(1, 0.72, 0.36)).mul(0.5).mul(isEye.oneMinus())
            const glint = normalWorld.dot(view.add(vec3(0.1, 0.9, 0.1)).normalize()).smoothstep(0.93, 0.97).mul(isEye).mul(1.2)
            return vec4(coatOutput.rgb.add(burning).add(rim).add(glint), 1)
        })()

        const wing = (options) => new MeshDefaultMaterial({ colorNode: pigment.rgb.mul(2.2).add(vec3(0.03, 0.045, 0.02)), side: THREE.DoubleSide, hasWater: false, hasLightBounce: false, ...options })
        this.wing = wing({ shadowSide: THREE.DoubleSide })
        this.wing.positionNode = positionGeometry.add(attribute('fold', 'vec3').mul(this.fold))
        // Too fast to have a colour of its own: a blur takes the light of the day
        this.fan = wing({ colorNode: pigment.rgb.mul(1.6).add(vec3(0.34, 0.36, 0.3)), transparent: true, depthWrite: false, alphaNode: this.fanOpacity, alphaTest: 0, hasCoreShadows: false, hasDropShadows: false })
    }

    setMeshes()
    {
        this.group = new THREE.Group()
        this.group.rotation.order = 'YXZ'
        this.group.scale.setScalar(this.scale)
        this.game.scene.add(this.group)

        const mesh = (geometry, material, parent) =>
        {
            const _mesh = new THREE.Mesh(geometry, material)
            _mesh.castShadow = true
            _mesh.receiveShadow = true
            _mesh.frustumCulled = false
            parent.add(_mesh)
            return _mesh
        }

        mesh(this.models.body, this.coat, this.group)
        this.head = new THREE.Group()
        this.head.rotation.order = 'YXZ'
        this.head.position.copy(this.models.neck)
        this.group.add(this.head)
        mesh(this.models.head, this.coat, this.head)

        // Two wings one can see, and a fan of them for when they are too fast
        this.solidWings = new THREE.InstancedMesh(this.models.wing, this.wing, 2)
        this.solidWings.castShadow = true
        this.fanSteps = this.game.quality.level === 0 ? 11 : 6
        this.fanWings = new THREE.InstancedMesh(this.models.wing, this.fan, this.fanSteps * 2)
        this.fanWings.renderOrder = 2
        this.fanOpacity.value = this.fanDensity / this.fanSteps
        for(const wings of [ this.solidWings, this.fanWings ])
        {
            wings.frustumCulled = false
            wings.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
            this.group.add(wings)
        }
    }

    set visible(value)
    {
        this.group.visible = value
    }

    get visible()
    {
        return this.group.visible
    }

    /** Where a wing is at a moment of its beat: a flat figure of eight, and at each end the blade turns over */
    stroke(target, side, phase, open)
    {
        const a = TAU * phase, c = Math.cos(a), v = - Math.sin(a), amplitude = 1 + 0.25 * this.load
        const flap = lerp(20 + 6 * c + 3 * Math.cos(2 * a), 0, 1 - open)
        const twist = lerp(81 - 19 * c - 26 * Math.sign(v) * Math.pow(Math.abs(v), 0.7), 0, 1 - open)
        const sweep = lerp(- 6 + 48 * c * amplitude, 0, 1 - open)
        this.turn ??= new THREE.Euler(0, 0, 0, 'YZX')
        this.turn.set(twist * RAD, sweep * RAD, flap * RAD)
        target.makeRotationFromEuler(this.turn)
        this.side ??= new THREE.Matrix4()
        this.side.makeScale(side, 1, 1).setPosition(this.models.shoulder.x * side, this.models.shoulder.y, this.models.shoulder.z)
        return target.premultiply(this.side)
    }

    update(delta)
    {
        if(!this.group.visible)
            return

        this.beat = (this.beat + delta * 21) % 1000
        this.group.position.copy(this.position)
        this.group.rotation.set(this.pitch, this.yaw, this.bank)

        // The head turns by way of the breast, never by way of the back, and stays level while the body does not
        const quick = toward(22, delta)
        const yaw = clamp(wrap(this.look.x - this.yaw), - 1.9, 1.9)
        const pitch = clamp(this.look.y - this.pitch, - 1.35, 0.7)
        this.head.rotation.y += (yaw - this.head.rotation.y) * quick
        this.head.rotation.x += (pitch - this.head.rotation.x) * quick
        this.head.rotation.z += (- this.bank * 0.7 - this.head.rotation.z) * quick

        const matrix = new THREE.Matrix4(), open = this.wings
        this.fold.value = 1 - open
        this.solidWings.visible = open < 0.98
        this.fanWings.visible = open > 0.4
        this.fanOpacity.value = (open - 0.4) / 0.6 * this.fanDensity / this.fanSteps
        if(this.solidWings.visible)
        {
            this.solidWings.setMatrixAt(0, this.stroke(matrix, 1, this.beat, open))
            this.solidWings.setMatrixAt(1, this.stroke(matrix, - 1, this.beat, open))
            this.solidWings.instanceMatrix.needsUpdate = true
        }
        if(this.fanWings.visible)
        {
            // More of them near the turning points, where a wing spends its time
            const drift = 0.012 * Math.sin(this.beat * 0.6)
            for(let i = 0; i < this.fanSteps; i++)
            {
                const phase = (i + 0.5) / this.fanSteps + drift
                this.fanWings.setMatrixAt(i * 2, this.stroke(matrix, 1, phase, 1))
                this.fanWings.setMatrixAt(i * 2 + 1, this.stroke(matrix, - 1, phase, 1))
            }
            this.fanWings.instanceMatrix.needsUpdate = true
        }
    }
}
