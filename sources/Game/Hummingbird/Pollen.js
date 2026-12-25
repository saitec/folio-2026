import * as THREE from 'three/webgpu'
import { Fn, instancedDynamicBufferAttribute, mix, smoothstep, uniform, uv, vec3, vec4 } from 'three/tsl'
import { Game } from '../Game.js'
import { toward } from './flight.js'

const HANGS = 1, STUCK = 2, GIVEN = 3

/**
 * Gold in the air. The bird sheds it along its way, so there is always something to follow;
 * it sticks to the car that drives through it, and goes to the next flower.
 * A few grains belong to nobody and only show that there is air.
 */
export class Pollen
{
    constructor()
    {
        this.game = Game.getInstance()
        this.count = 150
        this.air = this.game.quality.level === 0 ? 70 : 24
        this.next = 0
        this.time = 0
        this.grains = Array.from({ length: this.count }, () => ({ state: 0, at: new THREE.Vector3(), life: 0, size: 0, seed: Math.random() * 100, target: null }))
        this.motes = Array.from({ length: this.air }, () => ({ x: Math.random() * 34, y: 0.4 + Math.random() * 4.5, z: Math.random() * 34, seed: Math.random() * 100 }))

        const total = this.count + this.air
        this.attribute = new THREE.InstancedBufferAttribute(new Float32Array(total * 4), 4)
        this.attribute.setUsage(THREE.DynamicDrawUsage)
        this.storm = uniform(0)

        const data = instancedDynamicBufferAttribute(this.attribute, 'vec4')
        const material = new THREE.SpriteNodeMaterial({ transparent: true, depthWrite: false })
        material.positionNode = data.xyz
        material.scaleNode = data.w
        material.outputNode = Fn(() =>
        {
            const distance = uv().sub(0.5).length().mul(2)
            const core = smoothstep(0.5, 0, distance)
            const color = mix(vec3(1, 0.34, 0.03), vec3(1, 0.8, 0.35), core)
            return vec4(color.mul(core.mul(4).add(0.8)), smoothstep(1, 0, distance).pow(2))
        })()

        this.mesh = new THREE.Sprite(material)
        this.mesh.count = total
        this.mesh.frustumCulled = false
        this.mesh.renderOrder = 3
        this.game.scene.add(this.mesh)
    }

    shed(position, life = 22, size = 1)
    {
        const grain = this.grains[this.next]
        this.next = (this.next + 1) % this.count
        grain.state = HANGS
        grain.at.copy(position)
        grain.at.x += (Math.random() - 0.5) * 0.5
        grain.at.y += (Math.random() - 0.5) * 0.4
        grain.at.z += (Math.random() - 0.5) * 0.5
        grain.life = life
        grain.full = size
    }

    /** All that sticks to the car goes to a flower */
    give(target)
    {
        let delay = 0
        for(const grain of this.grains)
        {
            if(grain.state !== STUCK)
                continue
            grain.state = GIVEN
            grain.target = target
            grain.wait = delay
            delay += 0.03
        }
    }

    burst(position, many = 26)
    {
        for(let i = 0; i < many; i++)
        {
            this.shed(position, 1.5 + Math.random() * 3)
            const grain = this.grains[(this.next + this.count - 1) % this.count], angle = Math.random() * Math.PI * 2, speed = 1 + Math.random() * 2.5
            grain.speed ??= new THREE.Vector3()
            grain.speed.set(Math.cos(angle) * speed, 1 + Math.random() * 2, Math.sin(angle) * speed)
            grain.flies = true
        }
    }

    clear()
    {
        for(const grain of this.grains)
            if(grain.state === HANGS)
                grain.life = Math.min(grain.life, 1)
    }

    update(delta)
    {
        this.time += delta
        const { array } = this.attribute, car = this.game.player.position, focus = this.game.view.focusPoint.smoothedPosition
        const place = new THREE.Vector3()

        this.grains.forEach((grain, i) =>
        {
            if(grain.state === HANGS)
            {
                grain.life -= delta
                if(grain.flies)
                {
                    grain.at.addScaledVector(grain.speed, delta)
                    grain.speed.multiplyScalar(1 - toward(2.2, delta))
                }
                grain.size += (Math.min(grain.life, 1) * grain.full * 0.24 - grain.size) * toward(5, delta)
                if(grain.life <= 0)
                {
                    grain.state = 0
                    grain.flies = false
                }
                else if(!grain.flies && grain.at.distanceToSquared(car) < 7)
                {
                    grain.state = STUCK
                }
            }
            else if(grain.state === STUCK)
            {
                // Around the car like the ring around the bird
                const angle = grain.seed + this.time * (0.8 + (grain.seed % 1) * 0.5), radius = 1.5 + (grain.seed % 0.7)
                place.set(car.x + Math.cos(angle) * radius, car.y + 0.5 + Math.sin(this.time * 1.7 + grain.seed) * 0.5, car.z + Math.sin(angle) * radius)
                grain.at.lerp(place, toward(6, delta))
                grain.size += (0.1 - grain.size) * toward(4, delta)
            }
            else if(grain.state === GIVEN)
            {
                grain.wait -= delta
                if(grain.wait < 0)
                    grain.at.lerp(grain.target, toward(5, delta))
                if(grain.at.distanceToSquared(grain.target) < 0.05)
                    grain.state = 0
            }
            else
            {
                grain.size = 0
            }

            const i4 = i * 4
            array[i4] = grain.at.x + Math.sin(this.time * 0.9 + grain.seed) * 0.12
            array[i4 + 1] = grain.at.y + Math.sin(this.time * 1.3 + grain.seed * 2) * 0.12
            array[i4 + 2] = grain.at.z
            array[i4 + 3] = Math.max(0, grain.size) * (0.8 + 0.3 * Math.sin(this.time * 5 + grain.seed * 9))
        })

        // The free ones live in a box that moves with the view
        this.motes.forEach((mote, i) =>
        {
            mote.x += delta * (0.25 + this.game.wind.strength.value * 1.6)
            mote.z += delta * 0.16
            const x = ((mote.x - focus.x) % 34 + 51) % 34 - 17, z = ((mote.z - focus.z) % 34 + 51) % 34 - 17
            const i4 = (this.count + i) * 4, edge = Math.min(1, (17 - Math.max(Math.abs(x), Math.abs(z))) / 3)
            array[i4] = focus.x + x + Math.sin(this.time * 0.5 + mote.seed) * 0.6
            array[i4 + 1] = mote.y + Math.sin(this.time * 0.4 + mote.seed * 3) * 0.5
            array[i4 + 2] = focus.z + z
            array[i4 + 3] = 0.055 * edge * (1 - this.storm.value) * (0.6 + 0.5 * Math.sin(this.time * 1.1 + mote.seed * 5))
        })

        this.attribute.needsUpdate = true
    }
}
