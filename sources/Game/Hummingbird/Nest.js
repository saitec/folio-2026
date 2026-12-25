import * as THREE from 'three/webgpu'
import { mix, positionGeometry, vec3 } from 'three/tsl'
import { Game } from '../Game.js'
import { MeshDefaultMaterial } from '../Materials/MeshDefaultMaterial.js'

/** A cup of moss and twigs on a post. The first place and the last one. */
export class Nest
{
    constructor(position)
    {
        this.game = Game.getInstance()
        this.position = position
        this.height = 1.75
        this.seat = new THREE.Vector3(position.x, position.y + this.height + 0.5, position.z)

        const group = new THREE.Group()
        group.position.copy(position)
        this.game.scene.add(group)

        const material = (colorNode) => new MeshDefaultMaterial({ colorNode, side: THREE.DoubleSide, hasWater: false })
        const add = (geometry, _material, y = 0) =>
        {
            const mesh = new THREE.Mesh(geometry, _material)
            mesh.castShadow = true
            mesh.receiveShadow = true
            mesh.position.y = y
            group.add(mesh)
            return mesh
        }

        const wood = material(vec3(0.33, 0.13, 0.055))
        const post = add(new THREE.CylinderGeometry(0.1, 0.15, this.height + 0.2, 6), wood, this.height * 0.5 - 0.1)
        post.rotation.z = 0.05
        add(new THREE.SphereGeometry(0.5, 14, 6, 0, Math.PI * 2, Math.PI * 0.5, Math.PI * 0.5).scale(1, 0.72, 1), material(mix(vec3(0.1, 0.12, 0.025), vec3(0.3, 0.22, 0.06), positionGeometry.y.mul(2.5).add(1))), this.height + 0.34)

        // Twigs, laid round the rim like a bird does
        const count = 64, twigs = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.018, 0.012, 0.62, 4), material(vec3(0.42, 0.22, 0.08)), count)
        const dummy = new THREE.Object3D()
        dummy.rotation.order = 'YXZ'
        for(let i = 0; i < count; i++)
        {
            const angle = i * 2.399963, row = i / count, radius = 0.34 + row * 0.18
            dummy.position.set(Math.cos(angle) * radius, this.height + 0.08 + row * 0.32, Math.sin(angle) * radius)
            dummy.rotation.set(Math.PI * 0.5 + Math.sin(i * 7.3) * 0.22, - angle + Math.sin(i * 3.1) * 0.3, 0)
            dummy.updateMatrix()
            twigs.setMatrixAt(i, dummy.matrix)
        }
        twigs.castShadow = true
        twigs.frustumCulled = false
        group.add(twigs)

        if(this.game.RAPIER)
            this.game.objects.add(null, { type: 'fixed', position, colliders: [ { shape: 'cuboid', parameters: [ 0.15, 1, 0.15 ], position: { x: 0, y: 1, z: 0 }, category: 'object' } ] })
    }
}
