import * as THREE from 'three/webgpu'
import { abs, exp, Fn, instanceIndex, length, positionLocal, texture, uniform, vec3, vec4 } from 'three/tsl'
import { Game } from './Game.js'
import { MeshDefaultMaterial } from './Materials/MeshDefaultMaterial.js'
import { randomSticker, stickerUrl } from './StickerEggs.js'
import timeData from '../data/time.js'

const TAU = Math.PI * 2

// What the runner says, by second
const LINES = {
    0: 'new minute!',
    15: 'on time (rare)',
    30: 'halfway!',
    45: 'book faster',
}

/**
 * Time dial
 * The booking site's island is the middle of a watch: three circles of small lamps in the ground around it.
 * Seconds, minutes and hours, in Sai's time, each lit from the top up to now. The lamps are those of the lanterns.
 * Sai runs along with the seconds.
 */
export class TimeDial
{
    constructor(center, radius, height)
    {
        this.game = Game.getInstance()
        this.radius = radius
        this.isCalm = matchMedia('(prefers-reduced-motion: reduce)').matches
        this.second = - 1

        // Cardboard is as bright as the light it stands in
        this.light = uniform(0.95)

        // x to the right of the screen, y away from the viewer: twelve is up
        this.group = new THREE.Group()
        this.group.rotation.set(- Math.PI * 0.5, this.game.view.spherical.theta, 0, 'YXZ')
        this.group.position.set(center.x, height, center.z)
        this.game.scene.add(this.group)

        this.setCircles()
        this.setRunner()

        this.game.ticker.events.on('tick', () =>
        {
            this.update()
        }, 4)
    }

    setCircles()
    {
        const lens = new THREE.CircleGeometry(1, 20).translate(0, 0, 0.032)
        const socket = new THREE.CylinderGeometry(1.3, 1.5, 0.03, 20).rotateX(Math.PI * 0.5).translate(0, 0, 0.015)
        const metal = new MeshDefaultMaterial({ colorNode: vec3(0.05, 0.045, 0.06), surface: 'metal', hasWater: false, hasLightBounce: false })

        const create = (count, distance, size, emissive) =>
        {
            // How many are on
            const value = uniform(0), pop = uniform(0)

            const material = new THREE.MeshBasicNodeMaterial()
            material.fog = false
            material.outputNode = Fn(() =>
            {
                const lamp = this.game.materials.getFromName(emissive).outputNode.rgb.toVar()
                const behind = value.sub(instanceIndex.toFloat()).toVar()
                const on = behind.clamp(0, 1).mul(0.75)
                // The last one flashes when it comes on
                const last = exp(abs(behind.sub(1)).mul(- 3)).mul(pop)
                return vec4(lamp.mul(on.add(last).add(0.012)), 1)
            })()

            const lenses = new THREE.InstancedMesh(lens, material, count), sockets = new THREE.InstancedMesh(socket, metal, count)
            const matrix = new THREE.Matrix4()
            for(let i = 0; i < count; i++)
            {
                const angle = i / count * TAU
                const scale = size * (count === 60 && i % 5 === 0 ? 1.45 : 1)
                matrix.makeScale(scale, scale, 1).setPosition(Math.sin(angle) * distance, Math.cos(angle) * distance, 0)
                lenses.setMatrixAt(i, matrix)
                sockets.setMatrixAt(i, matrix)
            }
            sockets.receiveShadow = true
            this.group.add(sockets, lenses)
            return { value, pop }
        }

        this.circles = {
            seconds: create(60, this.radius + 1.1, 0.085, 'emissiveOrangeRadialGradient'),
            minutes: create(60, this.radius + 2.5, 0.1, 'emissivePurpleRadialGradient'),
            hours: create(12, this.radius + 4, 0.2, 'emissiveWhiteRadialGradient'),
        }
    }

    setRunner()
    {
        // Sai, cut out of cardboard. A new face every minute
        this.runner = { group: new THREE.Group(), dizzy: 0, speaks: false }
        const { runner } = this
        runner.group.rotation.set(0, this.game.view.spherical.theta, 0)
        this.game.scene.add(runner.group)

        const canvas = Object.assign(document.createElement('canvas'), { width: 256, height: 256 })
        const context = canvas.getContext('2d')
        const map = new THREE.CanvasTexture(canvas)
        map.colorSpace = THREE.SRGBColorSpace
        const material = new THREE.MeshBasicNodeMaterial({ transparent: true, alphaTest: 0.5, side: THREE.DoubleSide })
        const texel = texture(map)
        material.outputNode = Fn(() =>
        {
            texel.a.lessThan(0.5).discard()
            return vec4(texel.rgb.mul(this.light), 1)
        })()
        runner.face = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 1.9).translate(0, 0.95, 0), material)
        runner.group.add(runner.face)

        const image = new Image()
        image.onload = () =>
        {
            const scale = 250 / Math.max(image.naturalWidth, image.naturalHeight)
            const width = image.naturalWidth * scale, height = image.naturalHeight * scale
            context.clearRect(0, 0, 256, 256)
            context.drawImage(image, 128 - width / 2, 256 - height, width, height)
            map.needsUpdate = true
        }
        runner.change = () => { image.src = stickerUrl(randomSticker()) }
        runner.change()

        // Its shadow
        const shade = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false })
        shade.outputNode = vec4(vec3(0.03, 0.015, 0.06), length(positionLocal.xy).smoothstep(0.75, 0.1).mul(0.6))
        runner.shadow = new THREE.Mesh(new THREE.CircleGeometry(0.75, 24), shade)
        runner.shadow.renderOrder = 4
        this.group.add(runner.shadow)

        // What it says
        const paper = Object.assign(document.createElement('canvas'), { width: 512, height: 96 }), pen = paper.getContext('2d')
        const words = new THREE.CanvasTexture(paper)
        words.colorSpace = THREE.SRGBColorSpace
        runner.fade = uniform(0)
        const bubble = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false })
        const letter = texture(words)
        bubble.outputNode = vec4(letter.rgb.mul(this.light), letter.a.mul(runner.fade))
        runner.bubble = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 0.6), bubble)
        runner.bubble.renderOrder = 5
        runner.group.add(runner.bubble)

        runner.say = (text) =>
        {
            pen.clearRect(0, 0, 512, 96)
            pen.font = '900 60px Nunito, "Arial Rounded MT Bold", system-ui, sans-serif'
            pen.textAlign = 'center'
            pen.textBaseline = 'middle'
            pen.lineJoin = 'round'
            pen.lineWidth = 16
            pen.strokeStyle = '#1d1230'
            pen.strokeText(text, 256, 50, 490)
            pen.fillStyle = '#ffe3cf'
            pen.fillText(text, 256, 50, 490)
            words.needsUpdate = true
        }
    }

    /** Sai's hours and minutes */
    setTime()
    {
        const date = new Date()
        this.hours = date.getHours()
        this.minutes = date.getMinutes()
        try
        {
            const parts = new Intl.DateTimeFormat('en-US', { timeZone: timeData.timeZone, hour: 'numeric', minute: 'numeric', hourCycle: 'h23' }).formatToParts(date)
            this.hours = Number(parts.find((part) => part.type === 'hour').value)
            this.minutes = Number(parts.find((part) => part.type === 'minute').value)
        }
        catch(error) {}
    }

    tick(second)
    {
        const { runner } = this
        if(second === 0 || this.second < 0)
            this.setTime()
        if(second === 0)
            runner.change()
        this.second = second

        if(runner.dizzy <= 0)
        {
            runner.speaks = second in LINES
            if(runner.speaks)
                runner.say(LINES[second])
        }
    }

    update()
    {
        const { runner, radius, isCalm, circles } = this
        const now = Date.now() / 1000 % 60, second = Math.floor(now), part = now - second
        const delta = Math.min(this.game.ticker.delta, 0.1)
        if(second !== this.second)
            this.tick(second)

        this.light.value = 0.95 + Math.min(1, Math.max(0, (this.game.lighting.intensityUniform.value - 1) / 1.5)) * 1.15

        // Lamps come on up to now, the one at the top is number 0. A full circle empties quickly
        const ease = 1 - Math.exp(- delta * 9)
        for(const [ circle, count ] of [ [ circles.seconds, second + 1 ], [ circles.minutes, this.minutes + 1 ], [ circles.hours, this.hours % 12 + 1 ] ])
            circle.value.value += (count - circle.value.value) * ease
        circles.seconds.pop.value = isCalm ? 0.4 : Math.exp(- part * 4)
        circles.minutes.pop.value = circles.hours.pop.value = 0.35

        // The second hand
        const stride = Math.min(1, part / 0.42), eased = 1 - Math.pow(1 - stride, 3)
        const angle = (second - 1 + eased) / 60 * TAU, distance = radius + 1.1
        const x = Math.sin(angle) * distance, y = Math.cos(angle) * distance
        runner.shadow.position.set(x, y, 0.03)
        runner.group.position.set(x, y, 0)
        this.group.updateMatrixWorld()
        this.group.localToWorld(runner.group.position)

        // Better not get in its way
        const { position } = this.game.player
        runner.dizzy = Math.max(0, runner.dizzy - delta)
        if(runner.dizzy === 0 && Math.hypot(position.x - runner.group.position.x, position.z - runner.group.position.z) < 2.6)
        {
            runner.dizzy = 2.5
            runner.speaks = false
            runner.say('hey! on the clock')
        }
        const isDizzy = runner.dizzy > 0 && !isCalm
        const air = isCalm ? 0 : Math.sin(stride * Math.PI)
        runner.face.position.y = air * (isDizzy ? 1.6 : 0.7)
        runner.shadow.scale.setScalar(1 - air * 0.35)
        // Leaning from one foot to the other, flat for a moment where it lands
        const squash = isCalm ? 0 : Math.exp(- Math.max(0, part - 0.42) * 9) * (stride === 1 ? 1 : 0) * Math.cos((part - 0.42) * 24)
        runner.face.scale.set(1 + squash * 0.18, 1 - squash * 0.22, 1)
        runner.face.rotation.z = isDizzy ? Math.sin(runner.dizzy * 22) * 0.45 : (second % 2 ? 1 : - 1) * (isCalm ? 0 : 0.17) * eased
        runner.bubble.position.y = 2.2 + (isCalm ? 0 : air * 0.5 + part * 0.25)
        runner.fade.value = runner.dizzy > 0 ? 1 : runner.speaks ? Math.min(1, part * 10) * Math.min(1, Math.max(0, (0.95 - part) * 5)) : 0
    }
}
