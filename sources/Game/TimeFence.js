import * as THREE from 'three/webgpu'
import { Game } from './Game.js'

/**
 * Time fence
 * On the slim booking site the car drives inside a small ring around the clock.
 * Invisible walls hold it in. A thin glowing line on the floor shows the edge.
 */
export class TimeFence
{
    constructor()
    {
        this.game = Game.getInstance()

        this.setShape()
        this.setWalls()
        this.setRing()
        this.setSafety()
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

    setWalls()
    {
        const RAPIER = this.game.RAPIER
        const world = this.game.physics.world

        const body = world.createRigidBody(
            RAPIER.RigidBodyDesc.fixed().setTranslation(this.center.x, this.floorY, this.center.z)
        )

        const segments = 40
        const height = 4
        const thickness = 0.6
        const segmentLength = (2 * Math.PI * this.radius) / segments * 1.08

        for(let i = 0; i < segments; i++)
        {
            const angle = (i / segments) * Math.PI * 2
            const x = Math.cos(angle) * (this.radius + thickness)
            const z = Math.sin(angle) * (this.radius + thickness)

            const rotation = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), - angle)

            const collider = RAPIER.ColliderDesc
                .cuboid(thickness, height, segmentLength / 2)
                .setTranslation(x, height - 0.5, z)
                .setRotation({ x: rotation.x, y: rotation.y, z: rotation.z, w: rotation.w })
                .setFriction(0)
                .setRestitution(0.4)

            world.createCollider(collider, body)
        }
    }

    setRing()
    {
        const group = new THREE.Group()
        group.position.set(this.center.x, this.floorY + 0.04, this.center.z)

        // Thin line on the floor
        const line = new THREE.Mesh(
            new THREE.RingGeometry(this.radius - 0.1, this.radius + 0.1, 160),
            new THREE.MeshBasicNodeMaterial({ color: '#ffffff' })
        )
        line.rotation.x = - Math.PI * 0.5
        group.add(line)

        this.game.scene.add(group)
        this.ring = group
    }

    // Falls through or flips way out: back to the clock
    setSafety()
    {
        let cooldown = 0

        this.game.ticker.events.on('tick', () =>
        {
            if(!this.game.player || !this.game.player.position)
                return

            cooldown = Math.max(0, cooldown - 1)

            const position = this.game.player.position
            const distance = Math.hypot(position.x - this.center.x, position.z - this.center.z)

            if(distance > this.radius - 1.6 && this.game.bookTime && this.game.bookTime.eggs)
                this.game.bookTime.eggs.bump()

            if(cooldown === 0 && (distance > this.radius + 4 || position.y < this.floorY - 6))
            {
                cooldown = 180
                this.game.player.respawn('timeMachine')
            }
        }, 15)
    }
}
