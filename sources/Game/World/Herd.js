import * as THREE from 'three/webgpu'
import gsap from 'gsap'
import { Game } from '../Game.js'
import { Sheepmaker, IDEA_COLORS } from './Sheepmaker.js'

/**
 * Herdunherd
 * You are the shepherd. Kawaii idea sheep are shy, so you nudge them onto the studio floor.
 * Three ideas resting there ship to a client. The chrome herd chases you, hops in perfect sync,
 * and turns any idea it touches into one more chrome sheep. Mop it (or shout) and it lands
 * as an idea again, colour and hat and all. One purple sheep stands apart. Win her over.
 */
const IDEA_NAMES = [ 'the peachy one', 'a butter-yellow hunch', 'a minty plan', 'the sky-blue sketch', 'a lilac daydream', 'the bubblegum pitch', 'a coral hot take', 'a seafoam doodle', 'the apricot idea', 'a lime-soda brief' ]
const CLIENTS = [ 'pop’s diner', 'route 66 coffee', 'big sky jerky', 'lone star salsa', 'boardwalk fries', 'maple street bank', 'brooklyn bagel co.', 'gold rush denim', 'sunset surf wax', 'corn belt cola', 'liberty laundromat', 'motor city mufflers', 'grandma’s pie co.', 'neon motel' ]
const HERD_LINES = [ 'circle back', 'move the needle', 'make it pop', 'synergy', 'think outside the box', 'make the logo bigger', 'copy the competitor', 'per my last email', 'let’s touch base', 'best practices', 'value add', 'one more round', 'it’s on trend', 'add a gradient' ]

export class Herd
{
    constructor()
    {
        this.game = Game.getInstance()
        this.items = []
        this.unherded = 0
        this.shipped = 0
        this.combo = 0
        this.lastShipTime = - 100
        this.lastJoinNotice = - 100
        this.lastBubble = 0
        this.lastShout = - 10
        this.trendTimer = 0
        this.isLow = this.game.quality.level === 1
        this.center = this.game.respawns.getByName('landing').position.clone()
        this.pen = { position: this.center.clone(), radius: 4.6, timer: 0, lit: false }
        this.up = new THREE.Vector3(0, 1, 0)
        this.dummy = new THREE.Object3D()
        this.tempQuaternion = new THREE.Quaternion()
        this.tempVector = new THREE.Vector3()
        this.forward = new THREE.Vector3()
        this.shepherdGround = this.center.y

        // Shared sheep factory (also used by the loading circle)
        this.maker = Sheepmaker.get()
        this.geometries = this.maker.geometries
        this.chromeMaterial = this.maker.chromeMaterial
        this.material = (hex, kind) => this.maker.material(hex, kind)
        this.builder = () => this.maker.builder()
        this.buildLook = (style) => this.maker.buildLook(style)
        this.ideaStyle = (hex, golden) => this.maker.ideaStyle(hex, golden)

        this.setSounds()
        this.setBubbles()
        this.setPen()
        this.setShepherd()
        this.setFlock()
        this.setStar()
        this.setHud()
        this.setShout()

        this.game.ticker.events.on('tick', () =>
        {
            this.update()
        }, 7)
    }

    /**
     * Liquid glass, painted: tinted body, top sheen, bright rim
     */
    glassPill(context, x, y, w, h, tint)
    {
        const r = h / 2
        context.save()
        context.beginPath(); context.roundRect(x, y, w, h, r)
        context.fillStyle = tint
        context.fill()
        context.clip()
        const sheen = context.createLinearGradient(0, y, 0, y + h * 0.6)
        sheen.addColorStop(0, 'rgba(255,255,255,0.8)')
        sheen.addColorStop(1, 'rgba(255,255,255,0)')
        context.fillStyle = sheen
        context.beginPath(); context.roundRect(x + r * 0.45, y + 5, w - r * 0.9, h * 0.46, h * 0.23); context.fill()
        const base = context.createLinearGradient(0, y + h * 0.6, 0, y + h)
        base.addColorStop(0, 'rgba(255,255,255,0)')
        base.addColorStop(1, 'rgba(255,255,255,0.35)')
        context.fillStyle = base
        context.fillRect(x, y + h * 0.6, w, h * 0.4)
        context.restore()
        context.lineWidth = 4
        context.strokeStyle = 'rgba(255,255,255,0.92)'
        context.beginPath(); context.roundRect(x + 2, y + 2, w - 4, h - 4, r - 2); context.stroke()
    }

    setSounds()
    {
        const sound = (name, volume) => this.game.audio.register({
            path: `sounds/herd/${name}.mp3`,
            autoplay: false,
            loop: false,
            volume: volume,
            antiSpam: 0.15,
            onPlay: (item) => { item.rate = 0.92 + Math.random() * 0.16 }
        })
        this.sounds = {
            baa: sound('baa', 0.16),
            unherd: sound('unherd', 0.4),
            ship: sound('ship', 0.35),
            born: sound('born', 0.25),
            couldbe: sound('couldbe', 0.35),
            fall: sound('fall', 0.25),
            joined: sound('joined', 0.22)
        }
    }

    vibrate(pattern)
    {
        if(navigator.vibrate && this.game.inputs.mode === 3)
            navigator.vibrate(pattern)
    }

    /**
     * The studio floor: a soft disc ringed with pastel flower puffs and a little sign
     */
    setPen()
    {
        const group = new THREE.Group()
        group.position.copy(this.pen.position)
        group.position.y += 0.05

        const floor = new THREE.Mesh(
            new THREE.CircleGeometry(this.pen.radius, 64),
            new THREE.MeshBasicNodeMaterial({ color: '#7fe6d2', transparent: true, opacity: 0.14, depthWrite: false })
        )
        floor.rotation.x = - Math.PI / 2
        group.add(floor)

        const flowers = new THREE.Group()
        group.add(flowers)

        // Sign
        const canvas = document.createElement('canvas')
        canvas.width = 512
        canvas.height = 128
        const context = canvas.getContext('2d')
        const draw = () =>
        {
            context.clearRect(0, 0, 512, 128)
            this.glassPill(context, 10, 14, 492, 100, 'rgba(95,242,212,0.5)')
            context.fillStyle = '#0f3a33'
            context.font = '900 52px Nunito, sans-serif'
            context.textAlign = 'center'
            context.textBaseline = 'middle'
            context.fillText('the studio floor', 256, 66)
        }
        draw()
        const texture = new THREE.CanvasTexture(canvas)
        texture.colorSpace = THREE.SRGBColorSpace
        const sign = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 0.6), new THREE.MeshBasicNodeMaterial({ map: texture, transparent: true, depthWrite: false }))
        sign.renderOrder = 9
        this.game.scene.add(sign)
        document.fonts?.ready.then(() => { draw(); texture.needsUpdate = true })

        group.visible = false
        sign.visible = false
        this.pen.group = group
        this.pen.floor = floor
        this.pen.flowers = flowers
        this.pen.sign = sign
        this.game.scene.add(group)
    }

    /**
     * Find flat open ground near the landing spot, then hug the terrain with the flower ring
     */
    fitPen()
    {
        const RAPIER = this.game.RAPIER
        const world = this.game.physics?.world
        if(!RAPIER || !world)
            return false

        const skip = new Set(this.items.map(sheep => sheep.object.physical.body.handle))
        const chassis = this.game.physicalVehicle?.chassis?.physical?.body
        if(chassis)
            skip.add(chassis.handle)
        const predicate = (collider) =>
        {
            const parent = collider.parent()
            return !parent || !skip.has(parent.handle)
        }
        const ray = new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: - 1, z: 0 })
        const ground = (x, z) =>
        {
            ray.origin = { x, y: this.center.y + 15, z }
            const hit = world.castRay(ray, 40, true, undefined, undefined, undefined, undefined, predicate)
            return hit ? this.center.y + 15 - hit.timeOfImpact : null
        }

        const radius = this.pen.radius
        let best = null
        for(let ox = - 8; ox <= 8; ox += 2)
        {
            for(let oz = - 8; oz <= 8; oz += 2)
            {
                const x = this.center.x + ox
                const z = this.center.z + oz
                const y = ground(x, z)
                if(y === null)
                    continue
                let deviation = 0
                for(let i = 0; i < 16; i++)
                {
                    const a = (i / 16) * Math.PI * 2
                    for(const r of [ radius * 0.5, radius + 0.3 ])
                    {
                        const h = ground(x + Math.cos(a) * r, z + Math.sin(a) * r)
                        deviation = Math.max(deviation, h === null ? 9 : Math.abs(h - y))
                    }
                }
                const score = deviation + Math.hypot(ox, oz) * 0.03
                if(deviation < 0.35 && (!best || score < best.score))
                    best = { x, y, z, score }
            }
        }

        if(!best)
        {
            const y = ground(this.center.x, this.center.z)
            best = { x: this.center.x, y: y ?? this.center.y - 1, z: this.center.z }
        }

        this.pen.position.set(best.x, best.y, best.z)
        this.pen.group.position.set(best.x, best.y + 0.04, best.z)

        // Flower puffs on the real ground
        const { put, flush } = this.builder()
        const count = this.isLow ? 26 : 40
        const petals = [ '#ffb6d9', '#ffe08a', '#a8e6cf', '#c9b6ff', '#ffffff' ].map(hex => this.material(hex, 'wool'))
        const leaf = this.material('#5fcf7a', 'wool')
        for(let i = 0; i < count; i++)
        {
            const a = (i / count) * Math.PI * 2
            const r = radius + (i % 2) * 0.2
            const x = Math.cos(a) * r
            const z = Math.sin(a) * r
            const h = (ground(best.x + x, best.z + z) ?? best.y) - best.y
            const size = 0.12 + (i % 3) * 0.03
            put(this.geometries.smallSphere, leaf, [ x, h + 0.04, z ], [ size * 1.3, size * 0.5, size * 1.3 ])
            put(this.geometries.smallSphere, petals[i % petals.length], [ x, h + size * 0.9, z ], size)
        }
        flush(this.pen.flowers)
        return true
    }

    /**
     * The shepherd rides the invisible vehicle body, so zones, map and camera still follow
     */
    setShepherd()
    {
        const root = new THREE.Group()
        const body = new THREE.Group()
        root.add(body)

        const S = this.geometries
        const { put, flush } = this.builder()
        const jacket = this.material('#ff5b4a')
        const skin = this.material('#ffd9bf')
        const cap = this.material('#3e5aa8')
        const dark = this.material('#2a2230', 'crisp')
        const white = this.material('#ffffff', 'crisp')
        const wood = this.material('#c98b5a')
        const strands = this.material('#fbf1dc', 'wool')
        const blush = this.material('#ff8fb1', 'glow')

        put(S.capsule, jacket, [ 0, 0.95, 0 ], [ 0.36, 0.4, 0.36 ])
        put(S.sphere, this.material('#ffc531'), [ 0.3, 1.18, 0 ], [ 0.06, 0.12, 0.14 ])
        put(S.sphere, skin, [ 0, 1.62, 0 ], 0.33)
        put(S.sphere, cap, [ 0, 1.7, 0 ], [ 0.34, 0.22, 0.34 ])
        put(S.sphere, cap, [ 0.3, 1.72, 0 ], [ 0.2, 0.03, 0.22 ])
        put(S.smallSphere, this.material('#ffffff'), [ 0, 1.92, 0 ], 0.05)
        for(const side of [ - 1, 1 ])
        {
            put(S.sphere, dark, [ 0.3, 1.62, side * 0.11 ], [ 0.04, 0.06, 0.045 ])
            put(S.smallSphere, white, [ 0.335, 1.645, side * 0.11 - 0.012 ], 0.016)
            put(S.sphere, blush, [ 0.26, 1.53, side * 0.19 ], [ 0.03, 0.04, 0.06 ], [ 0, side * - 0.65, 0 ])
        }
        put(S.smile, dark, [ 0.32, 1.52, 0 ], 0.035, [ Math.PI, Math.PI / 2, 0 ], 'YXZ')
        flush(body)

        const legs = []
        for(const side of [ - 1, 1 ])
        {
            const pivot = new THREE.Group()
            pivot.position.set(0, 0.62, side * 0.15)
            put(S.capsule, this.material('#2b3a66'), [ 0, - 0.3, 0 ], [ 0.1, 0.32, 0.1 ])
            put(S.sphere, this.material('#3b3040'), [ 0.05, - 0.56, 0 ], [ 0.13, 0.07, 0.1 ])
            flush(pivot)
            body.add(pivot)
            legs.push(pivot)
        }

        // The mop: the founder holds it
        const mop = new THREE.Group()
        mop.position.set(0.15, 1.05, - 0.42)
        put(S.capsule, wood, [ 0, 0.1, 0 ], [ 0.035, 1.8, 0.035 ])
        for(let i = 0; i < 9; i++)
            put(S.capsule, strands, [ Math.cos(i * 0.7) * 0.09, - 0.95, Math.sin(i * 0.7) * 0.09 ], [ 0.045, 0.3, 0.045 ], [ 0, 0, Math.cos(i) * 0.25 ])
        flush(mop)
        mop.rotation.z = - 0.35
        body.add(mop)

        this.game.scene.add(root)

        this.shepherd = { root, body, legs, mop, phase: 0, groundOffset: null, swing: 0 }

        // No tire marks behind a shepherd
        const visualVehicle = this.game.world.visualVehicle
        if(visualVehicle?.wheels?.items)
            for(const wheel of visualVehicle.wheels.items)
                if(wheel.groundTrack)
                    wheel.groundTrack.update = () => {}
    }

    randomSpot(minRadius, maxRadius)
    {
        const angle = Math.random() * Math.PI * 2
        const radius = minRadius + Math.random() * (maxRadius - minRadius)
        return new THREE.Vector3(this.center.x + Math.cos(angle) * radius, this.center.y + 2 + Math.random(), this.center.z + Math.sin(angle) * radius)
    }

    addSheep(kind, position, options = {})
    {
        const root = new THREE.Group()
        const inner = new THREE.Group()
        root.add(inner)

        const looks = {}

        if(kind === 'star')
        {
            looks.idea = this.buildLook({ wool: this.material('#9b6bff', 'glow'), face: this.material('#ffe9dc'), accessory: 'none', sparkle: '#e4d4ff' })
        }
        else
        {
            const style = this.ideaStyle(null, options.golden)
            looks.idea = this.buildLook(style)
            looks.idea.hex = style.hex
            looks.herd = this.buildLook({ wool: this.chromeMaterial, face: this.chromeMaterial, herd: true, accessory: 'none' })
        }

        for(const look of Object.values(looks))
        {
            look.group.visible = false
            inner.add(look.group)
        }

        const scale = kind === 'star' ? 1.25 : options.golden ? 1.15 : 0.85 + Math.random() * 0.3
        root.scale.setScalar(scale)

        const object = this.game.objects.add(
            { model: root, updateMaterials: false },
            {
                type: 'dynamic',
                position: position,
                friction: 0.5,
                mass: 0.1,
                linearDamping: 0.6,
                angularDamping: 1.5,
                canSleep: false,
                colliders: [ { shape: 'cuboid', parameters: [ 0.6 * scale, 0.5 * scale, 0.42 * scale ], category: 'object' } ]
            }
        )

        const sheep = {
            kind, looks, object, inner, scale,
            golden: !!options.golden,
            look: null,
            tumble: 0,
            restoreOnLand: false,
            phase: Math.random() * 10,
            seed: Math.random() * 100,
            blink: 1 + Math.random() * 4,
            wander: Math.random() * Math.PI * 2,
            wanderTime: 0,
            wanderSpeed: 0.8,
            yaw: Math.random() * Math.PI * 2,
            scared: 0,
            shipping: false
        }
        this.setLook(sheep, kind === 'herd' ? 'herd' : 'idea')
        this.items.push(sheep)
        return sheep
    }

    setLook(sheep, name)
    {
        if(sheep.look)
            sheep.look.group.visible = false
        sheep.look = sheep.looks[name]
        sheep.look.group.visible = true
        sheep.kind = sheep.kind === 'star' ? 'star' : name
    }

    setFlock()
    {
        const ideas = this.isLow ? 12 : 17
        const herd = this.isLow ? 5 : 7
        this.herdTarget = herd

        for(let i = 0; i < ideas; i++)
            this.addSheep('idea', this.randomSpot(7, 18), { golden: i === 0 })

        for(let i = 0; i < herd; i++)
            this.addSheep('herd', this.randomSpot(22, 30))
    }

    setStar()
    {
        this.star = this.addSheep('star', this.randomSpot(11, 12))
        this.star.near = 0
        this.star.follow = false

        const draw = (context, canvas) =>
        {
            context.clearRect(0, 0, canvas.width, canvas.height)
            this.glassPill(context, 8, 10, 612, 118, 'rgba(214,196,255,0.55)')
            context.fillStyle = '#4b2596'
            context.font = '900 64px Nunito, sans-serif'
            context.textAlign = 'center'
            context.textBaseline = 'middle'
            context.fillText('this could be you.', 314, 72)
        }

        const canvas = document.createElement('canvas')
        canvas.width = 640
        canvas.height = 160
        const context = canvas.getContext('2d')
        draw(context, canvas)
        const labelTexture = new THREE.CanvasTexture(canvas)
        labelTexture.colorSpace = THREE.SRGBColorSpace

        this.label = new THREE.Mesh(
            new THREE.PlaneGeometry(2.6, 0.65),
            new THREE.MeshBasicNodeMaterial({ map: labelTexture, transparent: true, depthWrite: false })
        )
        this.label.renderOrder = 10
        this.label.visible = false
        this.game.scene.add(this.label)

        document.fonts?.ready.then(() => { draw(context, canvas); labelTexture.needsUpdate = true })
    }

    /**
     * Speech bubbles and emotes: pooled camera-facing planes
     */
    setBubbles()
    {
        this.bubbleMaterials = new Map()
        this.bubbles = []
        const geometry = new THREE.PlaneGeometry(1, 1)

        for(let i = 0; i < 6; i++)
        {
            const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicNodeMaterial())
            mesh.visible = false
            mesh.renderOrder = 11
            this.game.scene.add(mesh)
            this.bubbles.push({ mesh, sheep: null, offset: 1.4, busy: false, size: 1 })
        }
    }

    bubbleMaterial(text, emote)
    {
        if(this.bubbleMaterials.has(text))
            return this.bubbleMaterials.get(text)

        const canvas = document.createElement('canvas')
        const context = canvas.getContext('2d')
        const height = 160
        const font = emote ? '96px sans-serif' : '900 64px Nunito, sans-serif'
        context.font = font
        const width = emote ? 170 : Math.ceil(context.measureText(text).width + 90)
        canvas.width = width
        canvas.height = height + 30

        if(!emote)
        {
            this.glassPill(context, 4, 4, width - 8, height - 8, 'rgba(255,255,255,0.5)')
            context.fillStyle = 'rgba(255,255,255,0.75)'
            context.beginPath(); context.arc(width * 0.38, height + 8, 12, 0, Math.PI * 2); context.fill()
            context.beginPath(); context.arc(width * 0.32, height + 23, 6, 0, Math.PI * 2); context.fill()
        }
        context.font = font
        context.fillStyle = '#4a4260'
        context.textAlign = 'center'
        context.textBaseline = 'middle'
        context.fillText(text, width / 2, height / 2 + 4)

        const texture = new THREE.CanvasTexture(canvas)
        texture.colorSpace = THREE.SRGBColorSpace
        const material = new THREE.MeshBasicNodeMaterial({ map: texture, transparent: true, depthWrite: false, depthTest: false })
        material.userData.aspect = canvas.width / canvas.height
        this.bubbleMaterials.set(text, material)
        return material
    }

    say(sheep, text, emote = false, duration = 2)
    {
        const bubble = this.bubbles.find(b => !b.busy)
        if(!bubble || sheep.saying)
            return

        const material = this.bubbleMaterial(text, emote)
        bubble.busy = true
        bubble.sheep = sheep
        bubble.size = emote ? 0.7 : 0.62
        bubble.offset = (emote ? 1.25 : 1.45) * sheep.scale
        bubble.aspect = material.userData.aspect
        bubble.mesh.material = material
        bubble.mesh.visible = true
        sheep.saying = true

        const s = { v: 0 }
        bubble.tween?.kill()
        bubble.tween = gsap.timeline()
            .to(s, { v: 1, duration: 0.35, ease: 'back.out(2.5)', onUpdate: () => { bubble.grow = s.v } })
            .to(s, { v: 0, duration: 0.25, ease: 'power2.in', delay: duration, onUpdate: () => { bubble.grow = s.v }, onComplete: () =>
            {
                bubble.busy = false
                bubble.mesh.visible = false
                sheep.saying = false
            } })
    }

    updateBubbles()
    {
        const cameraQuaternion = this.game.view.camera.quaternion
        for(const bubble of this.bubbles)
        {
            if(!bubble.busy)
                continue
            const p = bubble.sheep.object.visual.object3D.position
            bubble.mesh.position.set(p.x, p.y + bubble.offset, p.z)
            bubble.mesh.quaternion.copy(cameraQuaternion)
            const g = Math.max(0.001, bubble.grow ?? 0)
            bubble.mesh.scale.set(bubble.size * bubble.aspect * g, bubble.size * g, 1)
        }
    }

    /**
     * HUD: a tiny score chip and, on touch, a round shout button
     */
    setHud()
    {
        const style = document.createElement('style')
        style.textContent = `
            .herd-chip{position:fixed;left:calc(14px + env(safe-area-inset-left));bottom:calc(14px + env(safe-area-inset-bottom));z-index:5;padding:9px 16px 10px;border-radius:999px;font:800 15px Nunito,sans-serif;letter-spacing:.02em;white-space:nowrap;pointer-events:none;text-shadow:0 1px 2px rgba(20,10,30,.35);opacity:0;transform:translateY(10px);transition:opacity .6s,transform .6s cubic-bezier(.3,1.6,.6,1)}
            .herd-chip.is-on{opacity:1;transform:none}
            .herd-chip.is-pop{animation:herd-pop .5s cubic-bezier(.3,1.8,.6,1)}
            .herd-shout{display:none;position:fixed;right:calc(18px + env(safe-area-inset-right));bottom:calc(18px + env(safe-area-inset-bottom));z-index:6;width:68px;height:68px;border-radius:50%;font-size:30px;line-height:68px;text-align:center;touch-action:manipulation;-webkit-tap-highlight-color:transparent;transition:transform .15s,opacity .3s;opacity:0;pointer-events:none}
            .herd-shout:active{transform:scale(.88)}
            .herd-shout{background:var(--glass-sheen),rgba(255,91,74,.5)!important}
            .herd-shout.is-cooling{opacity:.45!important}
            html.is-mode-touch .herd-shout{display:block}
            @media (pointer:coarse){.herd-shout{display:block}.herd-shout.is-on{opacity:1;pointer-events:auto}}
            html.is-mode-touch .herd-shout.is-on{opacity:1;pointer-events:auto}
            @media (max-width:520px){.herd-chip{font-size:13px;padding:7px 12px 8px}}
            @keyframes herd-pop{0%{transform:scale(1)}40%{transform:scale(1.18)}100%{transform:scale(1)}}
        `
        document.head.appendChild(style)

        this.chip = document.createElement('div')
        this.chip.className = 'herd-chip'
        document.body.appendChild(this.chip)

        this.shoutButton = document.createElement('button')
        this.shoutButton.className = 'herd-shout'
        this.shoutButton.setAttribute('aria-label', 'Shout')
        this.shoutButton.textContent = '📣'
        this.shoutButton.addEventListener('pointerdown', (event) =>
        {
            event.preventDefault()
            event.stopPropagation()
            this.shout()
        })
        document.body.appendChild(this.shoutButton)

        this.renderScore(false)
    }

    renderScore(pop = true)
    {
        this.chip.textContent = `✨ ${this.shipped} shipped · 🐑 ${this.unherded} unherded`
        if(pop)
        {
            this.chip.classList.remove('is-pop')
            void this.chip.offsetWidth
            this.chip.classList.add('is-pop')
        }
    }

    /**
     * H (the old horn) or the touch button is a shout. The herd within reach flies
     */
    setShout()
    {
        this.shoutRing = new THREE.Mesh(
            new THREE.RingGeometry(0.8, 1, 64),
            new THREE.MeshBasicNodeMaterial({ color: '#ff5b4a', transparent: true, opacity: 0, depthWrite: false })
        )
        this.shoutRing.rotation.x = - Math.PI / 2
        this.game.scene.add(this.shoutRing)

        this.game.inputs.events.on('honk', (action) =>
        {
            if(action.active)
                this.shout()
        })
    }

    shout()
    {
        if(this.game.reveal.step < 1)
            return

        const now = this.game.ticker.elapsed
        if(now - this.lastShout < 0.7)
            return
        this.lastShout = now

        const car = this.game.physicalVehicle.position
        this.sounds.unherd.play()
        this.shepherd.swing = 1
        this.vibrate(25)

        this.shoutButton.classList.add('is-cooling')
        setTimeout(() => this.shoutButton.classList.remove('is-cooling'), 700)

        this.shoutRing.position.set(car.x, this.shepherdGround + 0.08, car.z)
        this.shoutRing.scale.setScalar(1)
        this.shoutRing.material.opacity = 0.9
        gsap.to(this.shoutRing.scale, { x: 8, y: 8, z: 8, duration: 0.5, ease: 'power2.out', overwrite: true })
        gsap.to(this.shoutRing.material, { opacity: 0, duration: 0.5, ease: 'power2.out', overwrite: true })

        for(const sheep of this.items)
        {
            if(sheep.shipping || sheep.kind === 'star')
                continue
            const p = sheep.object.physical.body.translation()
            const distance = Math.hypot(p.x - car.x, p.z - car.z)
            if(distance < 7.5)
            {
                if(sheep.kind === 'herd')
                    this.unherd(sheep, car, 6 + (7.5 - distance) * 2)
                else
                    this.nudge(sheep, car, 1.5)
            }
        }
    }

    nudge(sheep, from, strength)
    {
        const body = sheep.object.physical.body
        const p = body.translation()
        const away = this.tempVector.set(p.x - from.x, 0, p.z - from.z).normalize()
        const mass = body.mass()
        body.applyImpulse({ x: away.x * mass * strength, y: mass * 1.5, z: away.z * mass * strength }, true)
        sheep.tumble = 0.6
        if(Math.random() < 0.5)
            this.say(sheep, '!', true, 0.7)
    }

    unherd(sheep, from, strength)
    {
        const body = sheep.object.physical.body
        const p = body.translation()
        const away = this.tempVector.set(p.x - from.x, 0, p.z - from.z).normalize()
        const mass = body.mass()
        body.applyImpulse({ x: away.x * mass * strength, y: mass * (5 + strength * 0.4), z: away.z * mass * strength }, true)
        body.applyTorqueImpulse({ x: (Math.random() - 0.5) * mass * 0.6, y: (Math.random() - 0.5) * mass * 0.6, z: (Math.random() - 0.5) * mass * 0.6 }, true)
        sheep.tumble = 1.6
        sheep.restoreOnLand = true
        this.sounds.fall.play()
        this.vibrate(15)

        this.unherded++
        this.renderScore()
        const line = HERD_LINES[Math.floor(Math.random() * HERD_LINES.length)]
        const html = this.unherded % 5 === 0
            ? `${this.unherded} unherded. <strong>the studio thanks you.</strong>`
            : `“${line}” <strong>unherded.</strong>`
        this.game.notifications.show(html, '', 2, null, 'herd')
    }

    /**
     * After the tumble, the chrome falls off and the idea underneath comes back
     */
    restore(sheep)
    {
        sheep.restoreOnLand = false
        this.setLook(sheep, 'idea')
        this.sounds.born.play()
        const p = sheep.object.visual.object3D.position
        this.game.world.confetti?.pop(new THREE.Vector3(p.x, p.y - 0.3, p.z), 1.2, 3)
        this.say(sheep, '✨', true, 0.9)

        const s = { v: 0.4 }
        gsap.to(s, { v: 1, duration: 0.5, ease: 'back.out(3)', onUpdate: () => { sheep.pop = s.v }, onComplete: () => { sheep.pop = 1 } })
    }

    /**
     * The herd touched an idea: it goes chrome
     */
    convert(sheep, notice = true)
    {
        if(sheep.kind !== 'idea' || sheep.shipping)
            return
        this.setLook(sheep, 'herd')
        sheep.tumble = 0.5
        this.sounds.joined.play()

        const now = this.game.ticker.elapsed
        if(notice && now - this.lastJoinNotice > 8)
        {
            this.lastJoinNotice = now
            this.game.notifications.show('an idea <strong>joined the herd.</strong>', '', 2, null, 'joined')
        }
    }

    ship(ideas)
    {
        const now = this.game.ticker.elapsed
        this.combo = now - this.lastShipTime < 25 ? this.combo + 1 : 1
        this.lastShipTime = now

        const golden = ideas.some(sheep => sheep.golden)
        this.shipped += golden ? 3 : 1
        this.renderScore()

        const client = CLIENTS[Math.floor(Math.random() * CLIENTS.length)]
        const idx = Math.max(0, IDEA_COLORS.indexOf(ideas[0].looks.idea.hex))
        let html = `${IDEA_NAMES[idx]} shipped to <strong>${client}</strong>.`
        if(golden)
            html = `the big idea shipped. <strong>${client}</strong> cried.`
        else if(this.combo >= 2)
            html = `<strong>${this.combo}x streak.</strong> ${client} wants more.`
        else if(this.shipped === 3)
            html = `you’re starting to <strong>stand out.</strong>`
        else if(this.shipped >= 10 && this.shipped < 13)
            html = `the herd is <strong>getting nervous.</strong>`

        this.game.notifications.show(html, '', 3, null, 'ship')
        this.sounds.ship.play()
        this.vibrate([ 20, 40, 30 ])
        this.game.world.confetti?.pop(this.pen.position.clone().add(new THREE.Vector3(0, 0.5, 0)), golden ? 5 : 3, golden ? 9 : 6)

        for(const sheep of ideas)
        {
            sheep.shipping = true
            this.say(sheep, '♥', true, 0.8)
            const body = sheep.object.physical.body
            body.setLinvel({ x: 0, y: 0, z: 0 }, true)
            body.setGravityScale(0, true)

            // Float up and away with a little twirl
            const inner = sheep.inner
            gsap.to(inner.position, { y: 6, duration: 1.5, ease: 'power2.in', delay: 0.3 })
            gsap.to(inner.rotation, { y: Math.PI * 2, duration: 1.5, ease: 'power1.in', delay: 0.3 })
            gsap.to(inner.scale, { x: 0.01, y: 0.01, z: 0.01, duration: 1.5, ease: 'power2.in', delay: 0.3, onComplete: () =>
            {
                // A fresh idea wanders in a little later
                gsap.delayedCall(4 + Math.random() * 4, () =>
                {
                    const spot = this.randomSpot(14, 22)
                    body.setTranslation(spot, true)
                    body.setLinvel({ x: 0, y: 0, z: 0 }, true)
                    body.setGravityScale(1, true)
                    inner.position.y = 0
                    inner.rotation.y = 0

                    // Sometimes the next one is the big idea
                    if(!sheep.golden && Math.random() < 0.12)
                    {
                        sheep.looks.idea.group.removeFromParent()
                        sheep.looks.idea = this.buildLook(this.ideaStyle(null, true))
                        sheep.looks.idea.hex = '#ffd25e'
                        sheep.looks.idea.group.visible = false
                        inner.add(sheep.looks.idea.group)
                        sheep.golden = true
                        sheep.look = null
                        this.setLook(sheep, 'idea')
                        this.game.notifications.show('a <strong>big idea</strong> just showed up.', '', 2.5, null, 'golden')
                    }
                    else if(sheep.golden)
                    {
                        sheep.golden = false
                        sheep.looks.idea.group.removeFromParent()
                        const style = this.ideaStyle()
                        sheep.looks.idea = this.buildLook(style)
                        sheep.looks.idea.hex = style.hex
                        sheep.looks.idea.group.visible = false
                        inner.add(sheep.looks.idea.group)
                        sheep.look = null
                        this.setLook(sheep, 'idea')
                    }

                    gsap.to(inner.scale, { x: 1, y: 1, z: 1, duration: 0.6, ease: 'back.out(2)', onComplete: () =>
                    {
                        sheep.shipping = false
                        sheep.tumble = 0.3
                    } })
                    this.sounds.born.play()
                })
            } })
        }
    }

    animateSheep(sheep, delta, speed, elapsed)
    {
        const look = sheep.look
        const herdSync = sheep.kind === 'herd'

        // The herd hops in perfect sync. Ideas do their own thing
        sheep.phase += delta * (4 + speed * 3)
        const phase = herdSync ? elapsed * 9 : sheep.phase
        const moving = speed > 0.3
        const hop = moving ? Math.abs(Math.sin(phase)) : 0
        const squash = moving ? Math.pow(1 - hop, 6) * 0.1 : Math.sin(elapsed * 2 + sheep.seed) * 0.015
        const pop = sheep.pop ?? 1

        sheep.inner.position.y = hop * 0.12
        sheep.inner.scale.set((1 + squash * 0.6) * pop, (1 - squash) * pop, (1 + squash * 0.6) * pop)

        // Head: nods while walking, curious tilt while idle
        look.head.rotation.z = moving ? Math.sin(phase * 2) * 0.06 : Math.sin(elapsed * 0.8 + sheep.seed) * 0.08
        look.head.rotation.x = moving ? 0 : Math.sin(elapsed * 0.5 + sheep.seed * 2) * 0.18

        // Blink
        sheep.blink -= delta
        if(sheep.blink < 0)
        {
            look.eyes.scale.y = 0.12
            if(sheep.blink < - 0.12)
            {
                sheep.blink = 1.5 + Math.random() * 4
                look.eyes.scale.y = 1
            }
        }

        if(look.sparkle)
        {
            look.sparkle.rotation.y = elapsed * 1.5
            look.sparkle.rotation.z = Math.sin(elapsed * 2) * 0.3
            look.sparkle.position.y = 1.0 + Math.sin(elapsed * 2.4 + sheep.seed) * 0.08
            const s = 1 + Math.sin(elapsed * 5 + sheep.seed) * 0.15
            look.sparkle.scale.setScalar(s)
        }
    }

    update()
    {
        const vehicle = this.game.physicalVehicle
        if(!vehicle)
            return

        const delta = Math.min(0.05, this.game.ticker.deltaScaled)
        const elapsed = this.game.ticker.elapsed
        const car = vehicle.position

        if(!this.pen.fitted)
        {
            this.pen.fitTicks = (this.pen.fitTicks ?? 0) + 1
            if(this.pen.fitTicks > 20)
                this.pen.fitted = this.fitPen()
        }
        const walkSpeed = vehicle.xzSpeed ?? vehicle.speed ?? 0
        const started = this.game.reveal.step >= 1

        // Hide the car, keep its body
        const visualVehicle = this.game.world.visualVehicle
        if(visualVehicle?.parts?.chassis)
            visualVehicle.parts.chassis.visible = false

        // Shepherd on the ground, facing where the body faces
        const wheels = vehicle.wheels?.items ?? []
        const contacts = wheels.filter(wheel => wheel.inContact && wheel.contactPoint)
        if(contacts.length)
        {
            const groundY = contacts.reduce((sum, wheel) => sum + wheel.contactPoint.y, 0) / contacts.length
            const offset = car.y - groundY
            this.shepherd.groundOffset = this.shepherd.groundOffset === null ? offset : this.shepherd.groundOffset + (offset - this.shepherd.groundOffset) * 0.1
        }
        this.shepherdGround = car.y - (this.shepherd.groundOffset ?? 0.6)
        this.forward.set(1, 0, 0).applyQuaternion(vehicle.quaternion)
        const yaw = Math.atan2(- this.forward.z, this.forward.x)

        const shepherd = this.shepherd
        shepherd.root.position.set(car.x, this.shepherdGround, car.z)
        shepherd.root.rotation.y = yaw
        shepherd.phase += delta * Math.min(14, 3 + walkSpeed * 1.6)
        const stride = Math.min(0.7, walkSpeed * 0.12)
        shepherd.legs[0].rotation.z = Math.sin(shepherd.phase) * stride
        shepherd.legs[1].rotation.z = - Math.sin(shepherd.phase) * stride
        shepherd.body.position.y = Math.abs(Math.sin(shepherd.phase)) * stride * 0.18 + (stride < 0.05 ? Math.sin(elapsed * 2) * 0.015 : 0)
        shepherd.body.rotation.z = - Math.min(0.15, walkSpeed * 0.02)
        shepherd.swing = Math.max(0, shepherd.swing - delta * 3)
        shepherd.mop.rotation.z = - 0.35 - Math.sin(shepherd.swing * Math.PI) * 1.2

        const inPen = []
        const ideas = []
        const herd = []
        for(const sheep of this.items)
        {
            if(sheep.shipping)
                continue
            if(sheep.kind === 'idea')
                ideas.push(sheep)
            else if(sheep.kind === 'herd')
                herd.push(sheep)
        }

        const fearScale = this.star.follow ? 0.6 : 1
        const starPosition = this.star.object.physical.body.translation()

        for(const sheep of this.items)
        {
            if(sheep.shipping)
                continue

            const body = sheep.object.physical.body
            const p = body.translation()
            const v = body.linvel()
            const dx = p.x - car.x
            const dz = p.z - car.z
            const toShepherd = Math.max(0.001, Math.hypot(dx, dz))
            const px = p.x - this.pen.position.x
            const pz = p.z - this.pen.position.z
            const toPen = Math.max(0.001, Math.hypot(px, pz))

            // Fell off the world: come back
            if(p.y < this.center.y - 20)
            {
                body.setTranslation(this.randomSpot(10, 20), true)
                body.setLinvel({ x: 0, y: 0, z: 0 }, true)
                continue
            }

            // The mop: walk into the herd and it flies
            if(started && sheep.kind === 'herd' && sheep.tumble <= 0 && toShepherd < 1.9 * sheep.scale + 0.4 && walkSpeed > 1.2)
            {
                this.shepherd.swing = 1
                this.unherd(sheep, car, 4 + walkSpeed)
            }

            if(sheep.tumble > 0)
            {
                sheep.tumble -= delta
                sheep.inner.position.y = 0
                if(sheep.tumble <= 0 && sheep.restoreOnLand)
                    this.restore(sheep)
                continue
            }

            if(sheep.kind === 'idea' && toPen < this.pen.radius - 0.3)
                inPen.push(sheep)

            // Wander
            sheep.wanderTime -= delta
            if(sheep.wanderTime <= 0)
            {
                sheep.wanderTime = 2 + Math.random() * 4
                sheep.wander = Math.random() * Math.PI * 2
                sheep.wanderSpeed = Math.random() < 0.35 ? 0 : 0.8
                if(sheep.kind === 'idea' && started && toShepherd < 15 && Math.random() < 0.08)
                    this.sounds.baa.play()
            }

            let wantX = Math.cos(sheep.wander) * sheep.wanderSpeed
            let wantZ = Math.sin(sheep.wander) * sheep.wanderSpeed
            const cx = this.center.x - p.x
            const cz = this.center.z - p.z
            const toCenter = Math.max(0.001, Math.hypot(cx, cz))

            if(sheep.kind === 'idea')
            {
                // Shy: run from the shepherd (less so once the purple one vouches for you)
                const fear = (toPen < this.pen.radius ? 3.5 : 6.5) * fearScale
                if(started && toShepherd < fear)
                {
                    const k = (fear - toShepherd) * 1.1
                    wantX += dx / toShepherd * k
                    wantZ += dz / toShepherd * k
                    if(sheep.scared <= 0 && walkSpeed > 2 && Math.random() < 0.4)
                        this.say(sheep, '!', true, 0.6)
                    sheep.scared = 4
                }
                sheep.scared -= delta

                // Ideas also dodge the herd a little
                for(const other of herd)
                {
                    const o = other.object.physical.body.translation()
                    const hx = p.x - o.x
                    const hz = p.z - o.z
                    const d = Math.max(0.001, Math.hypot(hx, hz))
                    if(d < 3)
                    {
                        wantX += hx / d * (3 - d) * 0.6
                        wantZ += hz / d * (3 - d) * 0.6
                    }
                }

                // Once on the studio floor, ideas like it there
                if(toPen < this.pen.radius)
                {
                    wantX *= 0.5
                    wantZ *= 0.5
                    if(toPen > this.pen.radius - 1.4)
                    {
                        wantX -= px / toPen * 1.6
                        wantZ -= pz / toPen * 1.6
                    }
                }

                if(toCenter > 26)
                {
                    wantX += cx / toCenter * 1.5
                    wantZ += cz / toCenter * 1.5
                }
            }
            else if(sheep.kind === 'herd')
            {
                // The herd wants engagement: it follows you, and when you're away it goes after ideas
                let target = null
                if(started && toShepherd < 10)
                    target = { x: car.x, z: car.z }
                else
                {
                    let best = 15
                    for(const idea of ideas)
                    {
                        const o = idea.object.physical.body.translation()
                        const d = Math.hypot(o.x - p.x, o.z - p.z)
                        const ox = o.x - this.pen.position.x
                        const oz = o.z - this.pen.position.z
                        if(d < best && Math.hypot(ox, oz) > this.pen.radius + 0.5)
                        {
                            best = d
                            target = { x: o.x, z: o.z, idea }
                        }
                    }
                    if(!target && started && toShepherd < 26)
                        target = { x: car.x, z: car.z }
                }

                if(target)
                {
                    const tx = target.x - p.x
                    const tz = target.z - p.z
                    const d = Math.max(0.001, Math.hypot(tx, tz))
                    wantX = tx / d * 2.1
                    wantZ = tz / d * 2.1

                    if(started && target.idea && d < 1.25 * sheep.scale + 0.3)
                        this.convert(target.idea)
                }
                else if(toCenter > 32)
                {
                    wantX += cx / toCenter * 1.5
                    wantZ += cz / toCenter * 1.5
                }

                // Keeps off the studio floor
                if(toPen < this.pen.radius + 1)
                {
                    wantX += px / toPen * 3
                    wantZ += pz / toPen * 3
                }

                // and away from the purple one
                const sx = p.x - starPosition.x
                const sz = p.z - starPosition.z
                const toStar = Math.max(0.001, Math.hypot(sx, sz))
                if(toStar < 5)
                {
                    wantX += sx / toStar * (5 - toStar) * 1.5
                    wantZ += sz / toStar * (5 - toStar) * 1.5
                }

                // Buzzwords
                if(started && toShepherd < 14 && elapsed - this.lastBubble > 1.6 && Math.random() < delta * 0.25)
                {
                    this.lastBubble = elapsed
                    this.say(sheep, HERD_LINES[Math.floor(Math.random() * HERD_LINES.length)], false, 1.8)
                }
            }
            else if(sheep.kind === 'star')
            {
                wantX = 0
                wantZ = 0

                if(!sheep.follow)
                {
                    if(started && toShepherd < 4)
                    {
                        if(sheep.near === 0)
                            this.sounds.couldbe.play()
                        sheep.near += delta
                        if(sheep.near > 2.5)
                        {
                            sheep.follow = true
                            this.say(sheep, '♥', true, 1.2)
                            this.vibrate([ 15, 30, 15 ])
                            this.game.notifications.show('she left the herd. <strong>ideas trust you now.</strong>', '', 3, null, 'star')
                        }
                    }
                    else
                        sheep.near = 0
                }
                else if(toShepherd > 2.6)
                {
                    const k = Math.min(6, (toShepherd - 2.6) * 1.4)
                    wantX = - dx / toShepherd * k
                    wantZ = - dz / toShepherd * k
                }
            }

            // Steer: keep gravity, blend the walk, stay upright, face where we go
            const blend = Math.min(1, delta * 4)
            body.setLinvel({ x: v.x + (wantX - v.x) * blend, y: v.y, z: v.z + (wantZ - v.z) * blend }, true)
            const speed = Math.hypot(wantX, wantZ)
            if(speed > 0.2)
            {
                const targetYaw = Math.atan2(- wantZ, wantX)
                let diff = targetYaw - sheep.yaw
                diff = Math.atan2(Math.sin(diff), Math.cos(diff))
                sheep.yaw += diff * Math.min(1, delta * 6)
            }
            this.tempQuaternion.setFromAxisAngle(this.up, sheep.yaw)
            body.setRotation(this.tempQuaternion, true)
            body.setAngvel({ x: 0, y: 0, z: 0 }, true)

            if(toShepherd < 40)
                this.animateSheep(sheep, delta, speed, elapsed)
            sheep.object.needsUpdate = true
        }

        // Keep the herd alive: a new trend shows up when it gets thin
        this.trendTimer += delta
        if(started && this.trendTimer > 20)
        {
            this.trendTimer = 0
            if(herd.length < this.herdTarget)
            {
                let far = null
                let best = 0
                for(const idea of ideas)
                {
                    if(idea.golden)
                        continue
                    const o = idea.object.physical.body.translation()
                    const d = Math.hypot(o.x - car.x, o.z - car.z)
                    const ox = o.x - this.pen.position.x
                    const oz = o.z - this.pen.position.z
                    if(d > best && Math.hypot(ox, oz) > this.pen.radius + 1)
                    {
                        best = d
                        far = idea
                    }
                }
                if(far && best > 12)
                    this.convert(far, false)
            }
        }

        // Ship when three ideas rest on the studio floor
        if(inPen.length >= 3)
        {
            if(!this.pen.lit)
            {
                this.pen.lit = true
                for(const sheep of inPen.slice(0, 3))
                    this.say(sheep, '💡', true, 2.2)
            }
            this.pen.timer += delta
            if(this.pen.timer > 2.5)
            {
                this.pen.timer = 0
                this.pen.lit = false
                this.ship(inPen.slice(0, 3))
            }
        }
        else
        {
            this.pen.lit = false
            this.pen.timer = Math.max(0, this.pen.timer - delta)
        }

        // Pen breathes, glows brighter with ideas inside
        const beat = inPen.length >= 3 ? 7 : 2
        this.pen.floor.material.opacity = Math.min(0.55, 0.1 + inPen.length * 0.06 + this.pen.timer * 0.06 + Math.sin(elapsed * beat) * 0.03)
        this.pen.flowers.scale.setScalar(1 + Math.sin(elapsed * beat) * 0.02 + this.pen.timer * 0.02)
        const reveal = this.game.reveal
        const revealCenter = reveal.position2Uniform?.value
        const revealed = !revealCenter || reveal.distance.value > Math.hypot(this.pen.position.x - revealCenter.x, this.pen.position.z - revealCenter.y) + this.pen.radius
        this.pen.group.visible = started && revealed

        const toPen = Math.hypot(car.x - this.pen.position.x, car.z - this.pen.position.z)
        this.pen.sign.visible = started && revealed && toPen < 26
        this.pen.sign.position.set(this.pen.position.x, this.pen.position.y + 3.6 + Math.sin(elapsed * 1.5) * 0.08, this.pen.position.z)
        this.pen.sign.quaternion.copy(this.game.view.camera.quaternion)

        this.chip.classList.toggle('is-on', started)
        this.shoutButton.classList.toggle('is-on', started)

        if(this.label)
        {
            const s = this.star.object.visual.object3D.position
            this.label.position.set(s.x, s.y + 2.2, s.z)
            this.label.quaternion.copy(this.game.view.camera.quaternion)
            this.label.visible = started && !this.star.follow && !this.star.saying && Math.hypot(s.x - car.x, s.z - car.z) < 22
        }

        this.updateBubbles()
    }
}
