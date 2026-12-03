import * as THREE from 'three/webgpu'
import { Game } from '../Game.js'
import { atan, float, Fn, PI, PI2, positionGeometry, texture, uniform, uv, vec2, vec3, vec4 } from 'three/tsl'
import gsap from 'gsap'
import { Inputs } from '../Inputs/Inputs.js'
import { Sheepmaker } from './Sheepmaker.js'

export class Intro
{
    constructor()
    {
        this.game = Game.getInstance()

        const respawn = this.game.respawns.getDefault()
        this.center = respawn.position.clone()

        this.setCircle()
        this.setSheep()
        this.setLabel()

        this.update = this.update.bind(this)
        this.game.ticker.events.on('tick', this.update, 8)
    }

    /**
     * A little kawaii sheep trots along the tip of the loading circle,
     * then hops into the middle and waits for you
     */
    setSheep()
    {
        const maker = Sheepmaker.get(false)
        const look = maker.buildLook({
            wool: maker.material('#9b6bff', 'glow'),
            face: maker.material('#ffe9dc'),
            accessory: 'none',
            sparkle: '#e4d4ff'
        })

        const root = new THREE.Group()
        const inner = new THREE.Group()
        root.add(inner)
        inner.add(look.group)
        root.scale.setScalar(0.9)
        this.game.scene.add(root)

        this.sheep = { root, inner, look, angle: 0, phase: 0, state: 'walking', yaw: 0, blink: 2, local: new THREE.Vector3(), tangent: new THREE.Vector3() }
    }

    updateSheep()
    {
        const sheep = this.sheep
        if(!sheep || sheep.state === 'gone')
            return

        const delta = Math.min(0.05, this.game.ticker.delta)
        const elapsed = this.game.ticker.elapsed
        const mesh = this.circle.mesh
        const look = sheep.look

        if(sheep.state === 'walking')
        {
            // Tip of the progress arc, in the ring's own space
            const progress = Math.max(0.02, this.circle.smoothedProgress.value)
            const a = (0.5 - progress) * Math.PI * 2
            const radius = 3.5 + 0.45
            sheep.local.set(Math.cos(a) * radius, Math.sin(a) * radius, 0)
            sheep.local.applyQuaternion(mesh.quaternion).add(mesh.position)
            sheep.tangent.set(Math.sin(a), - Math.cos(a), 0).applyQuaternion(mesh.quaternion)

            sheep.root.position.set(sheep.local.x, sheep.local.y + 0.45, sheep.local.z)
            sheep.yaw = Math.atan2(- sheep.tangent.z, sheep.tangent.x)
            sheep.root.rotation.y = sheep.yaw

            sheep.phase += delta * 11
            const hop = Math.abs(Math.sin(sheep.phase))
            const squash = Math.pow(1 - hop, 6) * 0.12
            sheep.inner.position.y = hop * 0.16
            sheep.inner.scale.set(1 + squash * 0.6, 1 - squash, 1 + squash * 0.6)
            look.head.rotation.z = Math.sin(sheep.phase * 2) * 0.07
        }
        else if(sheep.state === 'waiting')
        {
            // Idle: breathe, tilt, look curious
            const breathe = Math.sin(elapsed * 2) * 0.02
            sheep.inner.scale.set(1 + breathe * 0.5, 1 - breathe, 1 + breathe * 0.5)
            look.head.rotation.x = Math.sin(elapsed * 0.7) * 0.2
            look.head.rotation.z = Math.sin(elapsed * 0.9 + 1) * 0.08
        }

        // Blink
        sheep.blink -= delta
        look.eyes.scale.y = sheep.blink < 0 ? 0.12 : 1
        if(sheep.blink < - 0.12)
            sheep.blink = 1.5 + Math.random() * 3

        if(look.sparkle)
        {
            look.sparkle.rotation.y = elapsed * 1.5
            look.sparkle.position.y = 1.0 + Math.sin(elapsed * 2.4) * 0.08
        }
    }

    sheepToCenter()
    {
        const sheep = this.sheep
        if(!sheep)
            return
        sheep.state = 'jumping'
        const from = sheep.root.position.clone()
        const to = new THREE.Vector3(this.center.x + 1.6, this.circle.mesh.position.y + 0.45, this.center.z + 1.6)
        const target = Math.atan2(- (this.game.view.camera.position.z - to.z), this.game.view.camera.position.x - to.x)
        const dummy = { t: 0 }
        gsap.to(dummy, {
            t: 1,
            duration: 0.9,
            ease: 'power1.inOut',
            onUpdate: () =>
            {
                sheep.root.position.lerpVectors(from, to, dummy.t)
                sheep.root.position.y += Math.sin(dummy.t * Math.PI) * 1.4
                let diff = target - sheep.yaw
                diff = Math.atan2(Math.sin(diff), Math.cos(diff))
                sheep.root.rotation.y = sheep.yaw + diff * dummy.t
                sheep.inner.position.y = 0
            },
            onComplete: () =>
            {
                sheep.state = 'waiting'
                sheep.inner.scale.set(1.25, 0.75, 1.25)
            }
        })
    }

    sheepGoodbye()
    {
        const sheep = this.sheep
        if(!sheep || sheep.state === 'gone')
            return
        sheep.state = 'leaving'
        const s = { v: 1 }
        gsap.to(s, {
            v: 0,
            duration: 0.5,
            ease: 'back.in(2.5)',
            onUpdate: () =>
            {
                sheep.root.scale.setScalar(0.9 * Math.max(0.001, s.v))
                sheep.root.position.y += 0.02
            },
            onComplete: () =>
            {
                sheep.state = 'gone'
                sheep.root.removeFromParent()
            }
        })
    }

    setLabel()
    {
        this.label = new THREE.Group()
        this.label.position.copy(this.center)
        this.label.rotation.reorder('YXZ')
        
        if(this.game.quality.level === 0)
        {
            this.label.position.x += 3.5
            this.label.position.z -= 1
            this.label.position.y = 3.3
            
            this.label.rotation.y = 0.4
        }
        else
        {
            this.label.position.x += 2.3
            this.label.position.z -= 1.8
            this.label.position.y = 3.3

            this.label.rotation.y = 0.4
            this.label.rotation.x = -0.4
        }
        
        this.label.scale.setScalar(0.01)
        this.game.scene.add(this.label)
    }

    setCircle()
    {
        this.circle = {}
        
        const radius = 3.5
        const thickness = 0.04
        this.circle.progress = 0
        this.circle.smoothedProgress = uniform(0)

        // Geometry
        const geometry = new THREE.RingGeometry(radius - thickness, radius, 128, 1)

        // Material
        const material = new THREE.MeshBasicNodeMaterial()
        material.outputNode = Fn(() =>
        {
            const angle = atan(positionGeometry.y, positionGeometry.x)
            const angleProgress = angle.div(PI2).add(0.5).oneMinus()

            this.circle.smoothedProgress.lessThan(angleProgress).discard()

            return vec4(this.game.reveal.color.mul(this.game.reveal.intensity), 1)
        })()

        // Mesh
        const mesh = new THREE.Mesh(geometry, material)
        
        mesh.position.copy(this.center)
        mesh.position.y = 0.001
        mesh.rotation.x = - Math.PI * 0.5
        mesh.rotation.z = Math.PI * 0.5
        
        this.game.scene.add(mesh)

        this.circle.mesh = mesh

        // Hide
        this.circle.hide = (callback = null) =>
        {
            this.sheepToCenter()
            const dummy = { scale: 1 }
            const speedMultiplier = this.game.debug.active ? 4 : 1
            gsap.to(
                dummy,
                {
                    scale: 0,
                    duration: 1.5 / speedMultiplier,
                    // ease: 'back.in(1.7)',
                    ease: 'power4.in',
                    overwrite: true,
                    onUpdate: () =>
                    {
                        mesh.scale.setScalar(dummy.scale)
                    },
                    onComplete: () =>
                    {
                        if(typeof callback === 'function')
                            callback()

                        mesh.removeFromParent()
                    }
                }
            )
        }
    }

    setText()
    {
        this.text = {}

        // Geometry
        const scale = 1.3
        const geometry = new THREE.PlaneGeometry(2 * scale, 1 * scale)

        // Texture
        this.text.textures = new Map()
        this.text.updateTexture = async () =>
        {
            // Define name
            let name = 'mouseKeyboard'
            
            if(this.game.inputs.mode === Inputs.MODE_GAMEPAD)
            {
                if(this.game.inputs.gamepad.type === 'xbox')
                {
                    name = 'gamepadXbox'
                }
                else
                {
                    name = 'gamepadPlaystation'
                }
            }
            else if(this.game.inputs.mode === Inputs.MODE_TOUCH)
            {
                name = 'touch'
            }

            // Load, set and save texture
            let cachedTexture = this.text.textures.get(name)
            if(!cachedTexture)
            {
                const loader = this.game.resourcesLoader.getLoader('texture')
                
                const resourcePath = `intro/${name}Label.png`
                loader.load(
                    resourcePath,
                    (loadedTexture) =>
                    {
                        loadedTexture.flipY = false
                        loadedTexture.needsUpdate = true
                        this.text.textures.set(name, loadedTexture)

                        // Update material and mesh
                        material.outputNode = Fn(() =>
                        {
                            texture(loadedTexture, vec2(uv().x, uv().y.oneMinus())).r.lessThan(0.5).discard()
                            return vec4(1)
                        })()
                        material.needsUpdate = true
                        mesh.visible = true
                    }
                )
            }
            else
            {
                // Update material and mesh
                material.outputNode = Fn(() =>
                {
                    texture(cachedTexture, vec2(uv().x, uv().y.oneMinus())).r.lessThan(0.5).discard()
                    return vec4(1)
                })()
                material.needsUpdate = true
            }

        }

        this.text.updateTexture()

        // Material
        const material = new THREE.MeshBasicNodeMaterial({
            transparent: true
        })

        this.game.inputs.gamepad.events.on('typeChange', this.text.updateTexture)
        this.game.inputs.events.on('modeChange', this.text.updateTexture)

        const mesh = new THREE.Mesh(geometry, material)
        mesh.visible = false

        this.label.add(mesh)

        this.text.mesh = mesh
    }

    setSoundButton()
    {
        this.soundButton = {}

        // Texture
        const texture = this.game.resources.soundTexture
        
        if(this.game.audio.mute.active)
            texture.offset.x = 0.5

        // Geometry
        const scale = 0.5
        const geometry = new THREE.PlaneGeometry(50 / 38 * scale, 1 * scale)

        // Material
        const intensity = uniform(1)
        const material = new THREE.MeshBasicNodeMaterial({
            alphaTest: 0.5,
            alphaMap: texture,
            transparent: true,
            outputNode: vec4(vec3(1).mul(intensity), 1)
        })

        // Mesh
        const mesh = new THREE.Mesh(geometry, material)
        mesh.position.x = 0.38
        mesh.position.y = - 1
        this.label.add(mesh)

        // Intersect
        const position = this.label.position.clone()
        position.x += 0.38
        position.y += - 1

        this.soundButton.intersect = this.game.rayCursor.addIntersect({
            active: true,
            shape: new THREE.Sphere(position, 0.5),
            onClick: () =>
            {
                this.game.audio.mute.toggle()
            },
            onEnter: () =>
            {
                gsap.to(intensity, { value: 1.5, duration: 0.3, overwrite: true })
            },
            onLeave: () =>
            {
                gsap.to(intensity, { value: 1, duration: 0.3, overwrite: true })
            }
        })

        this.game.audio.events.on('muteChange', (active) =>
        {
            texture.offset.x = active ? 0.5 : 0
        })

        this.soundButton.mesh = mesh
    }

    showLabel()
    {
        const dummy = { scale: 0 }
        const speedMultiplier = this.game.debug.active ? 4 : 1
        gsap.to(
            dummy,
            {
                scale: 1,
                duration: 2 / speedMultiplier,
                delay: 1 / speedMultiplier,
                ease: 'elastic.out(0.5)',
                overwrite: true,
                onUpdate: () =>
                {
                    this.label.scale.setScalar(dummy.scale)
                }
            }
        )
    }

    hideLabel()
    {
        this.sheepGoodbye()
        const speedMultiplier = this.game.debug.active ? 4 : 1
        const dummy = { scale: 1 }
        gsap.to(
            dummy,
            {
                scale: 0,
                duration: 0.3 / speedMultiplier,
                ease: 'power2.in',
                overwrite: true,
                onUpdate: () =>
                {
                    this.label.scale.setScalar(dummy.scale)
                },
                onComplete: () =>
                {
                    this.text.mesh.removeFromParent()
                    this.soundButton.mesh.removeFromParent()
                    this.game.rayCursor.removeIntersect(this.soundButton.intersect)
                }
            }
        )
    }

    updateProgress(progress)
    {
        this.circle.progress = progress
    }

    update()
    {
        this.circle.smoothedProgress.value += (this.circle.progress - this.circle.smoothedProgress.value) * this.game.ticker.delta * 10
        this.updateSheep()
    }

    destroy()
    {
        this.sheepGoodbye()
        this.label.removeFromParent()

        // Geometries
        this.circle.mesh.geometry.dispose()
        this.soundButton.mesh.geometry.dispose()
        this.text.mesh.geometry.dispose()

        // Materials
        this.circle.mesh.material.dispose()
        this.soundButton.mesh.material.dispose()
        this.text.mesh.material.dispose()

        // Textures
        this.game.resources.soundTexture.dispose()

        this.text.textures.forEach((value, key) =>
        {
            value.dispose()
        })
        
        // Events
        this.game.ticker.events.off('tick', this.update)
        this.game.inputs.gamepad.events.off('typeChange', this.text.updateTexture)
        this.game.inputs.events.off('modeChange', this.text.updateTexture)
    }
}