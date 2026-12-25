import * as THREE from 'three/webgpu'
import gsap from 'gsap'
import { attribute, cos, float, Fn, mix, normalWorld, cameraPosition, positionGeometry, positionWorld, sin, uniform, vec3, vec4, atan, length } from 'three/tsl'
import { Game } from '../Game.js'
import { smooth } from './flight.js'
import { MeshDefaultMaterial } from '../Materials/MeshDefaultMaterial.js'

/**
 * The red flower of the Hummingbird game on a stem as tall as a car. Shut, it is a bud one drives past;
 * once the bird has drunk, it stays open and glows, so that it can show the way back in the dark.
 */
export class Flower
{
    constructor(models, position, yaw)
    {
        this.game = Game.getInstance()
        this.position = position
        this.opened = false

        this.open = uniform(0)
        this.glow = uniform(0)

        this.group = new THREE.Group()
        this.group.position.copy(position)
        this.group.rotation.y = yaw
        this.game.scene.add(this.group)

        this.setStem()
        this.setHead(models)

        // Where the nectar is, where the body of a bird hangs while its beak is in there, and where it hangs before
        this.group.updateMatrixWorld(true)
        this.mouth = this.head.localToWorld(new THREE.Vector3(0, 4.4, 0))
        this.nectar = this.head.localToWorld(new THREE.Vector3(0, 2.6, 0))
        const out = new THREE.Vector3(0, 1, 0).applyQuaternion(this.head.getWorldQuaternion(new THREE.Quaternion()))
        this.face = Math.atan2(out.x, out.z)
        this.drink = this.nectar.clone().addScaledVector(out, 0.62)
        this.drink.y -= 0.12
        this.hover = this.nectar.clone().addScaledVector(out, 1.75)
        this.lean = 0
        this.axis = new THREE.Vector3()
        this.rest = this.group.quaternion.clone()
    }

    /** It bends out of the way of a car, and swings back */
    update(delta, car)
    {
        const x = this.position.x - car.x, z = this.position.z - car.z, distance = Math.hypot(x, z)
        const lean = smooth(2.6, 0.9, distance) * 1.15
        this.speed = (this.speed ?? 0) + ((lean - this.lean) * 90 - (this.speed ?? 0) * 7) * delta
        this.lean += this.speed * delta
        if(lean > 0)
            this.axis.set(z, 0, - x).normalize()
        if(Math.abs(this.lean) + Math.abs(this.speed) > 0.001)
            this.group.quaternion.setFromAxisAngle(this.axis, this.lean).multiply(this.rest)
    }

    setStem()
    {
        const curve = new THREE.CatmullRomCurve3([ new THREE.Vector3(0, - 0.2, 0), new THREE.Vector3(- 0.12, 0.7, 0.02), new THREE.Vector3(- 0.05, 1.45, - 0.03), new THREE.Vector3(0.24, 1.98, 0) ])
        const material = new MeshDefaultMaterial({ colorNode: vec3(0.07, 0.17, 0.05), side: THREE.DoubleSide, hasWater: false })
        const add = (geometry) =>
        {
            const mesh = new THREE.Mesh(geometry, material)
            mesh.castShadow = true
            mesh.receiveShadow = true
            this.group.add(mesh)
            return mesh
        }
        add(new THREE.TubeGeometry(curve, 14, 0.045, 6))

        // Three leaves, each bent along its middle
        for(const [ height, turn, size ] of [ [ 0.35, 0.4, 0.85 ], [ 0.6, 2.7, 0.7 ], [ 1.05, 4.4, 0.5 ] ])
        {
            const geometry = new THREE.PlaneGeometry(1, 1, 2, 8), points = geometry.attributes.position
            for(let i = 0; i < points.count; i++)
            {
                const x = points.getX(i) * 2, t = points.getY(i) + 0.5
                points.setXYZ(i, t, Math.sin(t * 2.6) * 0.42 - Math.abs(x) * - 0.1, x * 0.24 * Math.sin(Math.PI * Math.pow(t, 0.7)))
            }
            geometry.computeVertexNormals()
            const leaf = add(geometry)
            const at = curve.getPoint(height / 2)
            leaf.position.copy(at)
            leaf.rotation.y = turn
            leaf.scale.setScalar(size)
        }
    }

    setHead(models)
    {
        this.head = new THREE.Group()
        this.head.position.set(0.24, 1.95, 0)
        this.head.rotation.z = - 0.75
        this.head.scale.setScalar(0.11)
        this.group.add(this.head)

        // A bud is the open flower with every petal swung up around the axis
        const shut = (point) =>
        {
            const radius = length(point.xz), angle = atan(radius, point.y), reach = length(point)
            const closed = angle.mul(mix(float(0.2), float(1), this.open)), wide = sin(closed).mul(reach).div(radius.max(0.001))
            return vec3(point.x.mul(wide), cos(closed).mul(reach), point.z.mul(wide))
        }
        const petals = new MeshDefaultMaterial({ colorNode: mix(vec3(0.42, 0.03, 0.09), attribute('pigment', 'vec4').rgb.mul(vec3(3, 0.8, 1.9)).add(vec3(0.12, 0.01, 0.05)), this.open), side: THREE.DoubleSide, hasWater: false, hasLightBounce: false, hasCoreShadows: false, shadowSide: THREE.DoubleSide })
        petals.positionNode = shut(positionGeometry)
        const lit = petals.outputNode
        const facing = normalWorld.dot(cameraPosition.sub(positionWorld).normalize()).abs()
        petals.outputNode = Fn(() =>
        {
            // Light comes through the petals, most of all near the throat
            const throat = length(positionGeometry).smoothstep(7, 1.5)
            const through = mix(vec3(1, 0.06, 0.16), vec3(1, 0.42, 0.08), throat).mul(throat.mul(1.4).add(0.35)).mul(facing.oneMinus().mul(0.6).add(0.6))
            return vec4(lit.rgb.add(through.mul(this.glow)), 1)
        })()

        const column = new MeshDefaultMaterial({ colorNode: vec3(1, 0.5, 0.08), hasWater: false, hasLightBounce: false })
        column.positionNode = positionGeometry.mul(mix(vec3(0.5, 0.75, 0.5), vec3(1), this.open))
        const columnLit = column.outputNode
        column.outputNode = Fn(() => vec4(columnLit.rgb.add(vec3(1, 0.42, 0.06).mul(this.glow).mul(1.2)), 1))()

        for(const [ geometry, material ] of [ [ models.petals, petals ], [ models.column, column ] ])
        {
            const mesh = new THREE.Mesh(geometry, material)
            mesh.castShadow = true
            mesh.receiveShadow = true
            this.head.add(mesh)
        }
    }

    /** gsap runs at double pace in this world */
    bloom(instant = false)
    {
        this.opened = true
        gsap.to(this.open, { value: 1, duration: instant ? 0 : 3.2, ease: 'back.out(1.6)', overwrite: true })
        gsap.to(this.glow, { value: 0.5, duration: instant ? 0 : 5, ease: 'power2.out', overwrite: true })
    }

    shut()
    {
        this.opened = false
        gsap.to(this.open, { value: 0, duration: 2, ease: 'power2.inOut', overwrite: true })
        gsap.to(this.glow, { value: 0, duration: 2, overwrite: true })
    }
}
