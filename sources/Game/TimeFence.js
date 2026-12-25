import * as THREE from 'three/webgpu'
import { color, float, positionLocal, uniform, vec4 } from 'three/tsl'
import { Game } from './Game.js'
import { TimeDial } from './TimeDial.js'

/**
 * Time fence
 * On the slim booking site the car drives inside a small ring around the clock.
 * No walls: near the edge the car is gently steered back, like a soft magnet.
 * Nothing to crash into, nothing to get stuck on. The ring glows brighter as you get close.
 */
export class TimeFence
{
    constructor()
    {
        this.game = Game.getInstance()

        this.setShape()
        this.setFog()
        this.setRing()
        this.dial = new TimeDial(this.center, this.radius, this.floorY + 0.06)
        this.setPull()
        this.setFraming()
    }

    // A phone held upright shows a narrow strip of the world: look from the car towards the clock, so it stays in the picture
    setFraming()
    {
        const { viewport, view, player, ticker } = this.game
        const area = this.game.world.areas && this.game.world.areas.timeMachine
        if(!area)
            return
        const clock = area.references.items.get('interactivePoint')[0].position

        const target = new THREE.Vector3()
        ticker.events.on('tick', () =>
        {
            const share = Math.min(1, Math.max(0, (1.1 - viewport.ratio) / 0.5)) * 0.55
            target.set(clock.x - player.position.x, 0, clock.z - player.position.z).multiplyScalar(share).clampLength(0, 4)
            view.ahead.lerp(target, Math.min(1, ticker.delta * 2))
        }, 3)
    }

    setShape()
    {
        const respawn = this.game.respawns.getByName('timeMachine')
        const area = this.game.world.areas && this.game.world.areas.timeMachine
        const point = area ? area.references.items.get('interactivePoint')[0].position : respawn.position

        // Center between the spawn and the TV, wide enough to hold both with room to play
        this.center = new THREE.Vector3(
            (respawn.position.x + point.x) / 2,
            0,
            (respawn.position.z + point.z) / 2
        )
        const halfGap = Math.hypot(respawn.position.x - point.x, respawn.position.z - point.z) / 2
        this.radius = Math.max(10, halfGap + 8)

        // Soft zone: the last few meters before the line start easing you back
        this.softZone = 3

        // Floor height under the center
        this.floorY = 0
        try
        {
            const RAPIER = this.game.RAPIER
            const ray = new RAPIER.Ray({ x: this.center.x, y: 20, z: this.center.z }, { x: 0, y: - 1, z: 0 })
            const hit = this.game.physics.world.castRay(ray, 40, true)
            if(hit)
                this.floorY = 20 - hit.timeOfImpact
        }
        catch(error) {}
    }

    setFog()
    {
        const war = this.game.fog && this.game.fog.war
        if(!war)
            return

        war.center.value.set(this.center.x, this.center.z)
        war.start.value = this.radius + 3
        war.end.value = this.radius + 14
    }

    // Thin coral line on the floor; it only crosses the bloom threshold when you are right at it
    setRing()
    {
        this.glow = {
            color: uniform(color('#ff8a84')),
            intensity: uniform(0.85),
            near: 0
        }

        // Soft-edged band instead of a hard 0.1 line: a hair-thin line shimmers and
        // pops in and out of bloom as the camera moves, which reads as flicker
        const material = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false })
        material.polygonOffset = true
        material.polygonOffsetFactor = - 4
        material.polygonOffsetUnits = - 4
        const halfWidth = float(0.16)
        const offset = positionLocal.xy.length().sub(this.radius).abs()
        const alpha = float(1).sub(offset.div(halfWidth).smoothstep(0.15, 1))
        material.outputNode = vec4(this.glow.color.mul(this.glow.intensity), alpha)

        const line = new THREE.Mesh(new THREE.RingGeometry(this.radius - 0.16, this.radius + 0.16, 256, 1), material)
        line.rotation.x = - Math.PI * 0.5
        line.position.set(this.center.x, this.floorY + 0.08, this.center.z)
        line.renderOrder = 2
        this.game.scene.add(line)
        this.ring = line
    }

    setPull()
    {
        const direction = new THREE.Vector3()
        let respawnCooldown = 0

        this.game.ticker.events.on('tick', () =>
        {
            const vehicle = this.game.physicalVehicle
            const body = vehicle && vehicle.chassis && vehicle.chassis.physical && vehicle.chassis.physical.body
            if(!body)
                return

            const position = body.translation()
            direction.set(position.x - this.center.x, 0, position.z - this.center.z)
            const distance = direction.length()
            if(distance > 0.0001)
                direction.divideScalar(distance)

            const edgeStart = this.radius - this.softZone
            const depth = (distance - edgeStart) / this.softZone // 0 at the start of the soft zone, 1 on the line, >1 past it

            // Glow: a slow breath, brighter as you get close
            const targetNear = Math.min(1, Math.max(0, depth))
            this.glow.near += (targetNear - this.glow.near) * 0.12
            // Quiet by default (under the bloom threshold, so no halo); a soft glow only right at the edge
            const breath = 0.06 * Math.sin(performance.now() * 0.0025)
            // Always under the bloom threshold (1), so the ring never blinks into bloom
            this.glow.intensity.value = Math.min(0.95, 0.7 + breath + this.glow.near * 0.25)

            if(depth > 0)
            {
                const velocity = body.linvel()
                const outward = velocity.x * direction.x + velocity.z * direction.z

                // Bleed off outward speed, smoothly, more the deeper you go
                const brake = Math.min(1, depth * depth) * 0.22
                let vx = velocity.x
                let vz = velocity.z
                if(outward > 0)
                {
                    vx -= direction.x * outward * brake
                    vz -= direction.z * outward * brake
                }

                // Past the line: a gentle push back toward the middle
                if(depth > 1)
                {
                    const push = Math.min(6, (depth - 1) * 6 + 1.2)
                    vx -= direction.x * push * 0.12
                    vz -= direction.z * push * 0.12
                }

                body.setLinvel({ x: vx, y: velocity.y, z: vz }, true)

                // Sai panics, but only on a real push outward
                if(depth > 0.75 && outward > 2.5 && this.game.bookTime && this.game.bookTime.eggs)
                    this.game.bookTime.eggs.bump()
            }

            // Out past the line: "come back here". Back in the middle: "hola, welcome back"
            const eggs = this.game.bookTime && this.game.bookTime.eggs
            if(eggs)
            {
                if(depth > 1.15 && !this.wasOut)
                {
                    this.wasOut = true
                    eggs.leaving()
                }
                else if(depth < 0.2 && this.wasOut)
                {
                    this.wasOut = false
                    eggs.welcomeBack()
                }
            }

            // Jumped way out or fell: quietly back to the clock
            respawnCooldown = Math.max(0, respawnCooldown - 1)
            if(respawnCooldown === 0 && (distance > this.radius + 10 || position.y < this.floorY - 6))
            {
                respawnCooldown = 180
                this.game.player.respawn('timeMachine')
            }
        }, 2)
    }
}
