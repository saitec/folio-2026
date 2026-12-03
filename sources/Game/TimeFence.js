import * as THREE from 'three/webgpu'
import { color, uniform, vec4 } from 'three/tsl'
import { Game } from './Game.js'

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
        this.setRing()
        this.setPull()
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

    // Glowing line: bright HDR color so the bloom pass gives it a soft halo, like the intro circle
    setRing()
    {
        this.glow = {
            color: uniform(color('#c4f25f')),
            intensity: uniform(2.2),
            near: 0
        }

        const material = new THREE.MeshBasicNodeMaterial()
        material.outputNode = vec4(this.glow.color.mul(this.glow.intensity), 1)

        const line = new THREE.Mesh(new THREE.RingGeometry(this.radius - 0.09, this.radius + 0.09, 192, 1), material)
        line.rotation.x = - Math.PI * 0.5
        line.position.set(this.center.x, this.floorY + 0.04, this.center.z)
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
            const breath = 0.35 * Math.sin(performance.now() * 0.0025)
            this.glow.intensity.value = 2.2 + breath + this.glow.near * 4.5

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
