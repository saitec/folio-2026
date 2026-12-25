import * as THREE from 'three/webgpu'
import { float, Fn, If, Loop, uniform, uniformArray, vec3 } from 'three/tsl'
import { Game } from './Game.js'
import { smoothstep } from './utilities/maths.js'

const RANGE = 7
const _offset = new THREE.Vector3()

/**
 * Lamps, lanterns and the headlights of the car.
 * Only the few nearest ones count, without shadows: a loop in the material instead of real lights, which would each be paid for by every object.
 */
export class LocalLights
{
    constructor()
    {
        this.game = Game.getInstance()

        this.count = uniform(0, 'int')
        this.max = this.game.quality.level === 0 ? 6 : 3
        this.points = Array.from({ length: this.max }, () => new THREE.Vector4())
        this.sources = []

        this.setNodes()

        this.game.ticker.events.on('tick', () =>
        {
            this.update()
        }, 10)

        // Debug
        if(this.game.debug.active)
        {
            const debugPanel = this.game.debug.panel.addFolder({
                title: '🔦 Local lights',
                expanded: false,
            })
            this.game.debug.addThreeColorBinding(debugPanel, this.color.value, 'color')
            debugPanel.addBinding(this.intensity, 'value', { label: 'intensity', min: 0, max: 10, step: 0.01 })
            debugPanel.addBinding(this.beamIntensity, 'value', { label: 'beamIntensity', min: 0, max: 20, step: 0.01 })
        }
    }

    setNodes()
    {
        const points = uniformArray(this.points, 'vec4')
        this.color = uniform(new THREE.Color('#ff9440'))
        this.intensity = uniform(2.2)
        this.beamColor = uniform(new THREE.Color('#ffdcae'))
        this.beamIntensity = uniform(2.4)
        this.beam = uniform(0)
        this.beamPosition = uniform(new THREE.Vector3())
        this.beamDirection = uniform(new THREE.Vector3(1, 0, 0))

        /** Light that arrives at a point with this normal */
        this.node = (position, normal) => Fn(() =>
        {
            const light = vec3(0).toVar()

            Loop(this.count, ({ i }) =>
            {
                const point = points.element(i)
                const towards = point.xyz.sub(position).toVar(), distance2 = towards.dot(towards).toVar()
                const fade = distance2.div(RANGE * RANGE).oneMinus().max(0)
                const facing = normal.dot(towards.div(distance2.sqrt().max(0.01))).add(0.25).div(1.25).max(0)
                light.addAssign(this.color.mul(this.intensity).mul(point.w).mul(facing).mul(fade.mul(fade)).div(distance2.mul(0.6).add(0.5)))
            })

            If(this.beam.greaterThan(0), () =>
            {
                const from = position.sub(this.beamPosition).toVar(), distance = from.length().max(0.01).toVar()
                const direction = from.div(distance).toVar()
                const cone = direction.dot(this.beamDirection).smoothstep(0.8, 0.97)
                const fade = distance.div(17).oneMinus().max(0)
                const facing = normal.dot(direction).negate().mul(0.8).add(0.2).max(0)
                light.addAssign(this.beamColor.mul(this.beamIntensity).mul(this.beam).mul(cone).mul(facing).mul(fade).mul(distance.smoothstep(0, 1.2)))
            })

            return light
        })()
    }

    /** `position` is followed while it moves, `strength` is asked every frame */
    add(position, strength)
    {
        this.sources.push({ position, strength, distance: 0, power: 0 })
    }

    update()
    {
        const { view, dayCycles, physicalVehicle } = this.game
        const dark = Math.min(1, dayCycles.properties.skyNight.value + dayCycles.properties.skyDusk.value * 0.5 + dayCycles.properties.skyDawn.value * 0.25)
        const focus = view.focusPoint.smoothedPosition

        // The nearest ones, faded out before another one takes their place
        const near = []
        for(const source of this.sources)
        {
            source.distance = Math.hypot(source.position.x - focus.x, source.position.z - focus.z)
            source.power = source.distance < 40 ? source.strength() * dark : 0
            if(source.power > 0.001)
                near.push(source)
        }
        near.sort((a, b) => a.distance - b.distance)

        const limit = near.length > this.max ? near[this.max].distance : 40
        const count = Math.min(this.max, near.length)
        for(let i = 0; i < count; i++)
        {
            const { position, distance, power } = near[i]
            this.points[i].set(position.x, position.y, position.z, power * smoothstep(distance, limit, limit * 0.8))
        }
        this.count.value = count

        // Headlights
        this.beam.value = physicalVehicle ? dark : 0
        if(this.beam.value > 0)
        {
            this.beamDirection.value.copy(physicalVehicle.forward).add(_offset.set(0, -0.09, 0)).normalize()
            this.beamPosition.value.copy(physicalVehicle.position).addScaledVector(physicalVehicle.forward, 1).add(_offset.set(0, 0.35, 0))
        }
    }
}
