import * as THREE from 'three/webgpu'
import { abs, atan, color, cos, float, Fn, fwidth, length, max, min, mix, positionLocal, sin, texture, uniform, vec2, vec3, vec4 } from 'three/tsl'
import { Game } from './Game.js'
import { randomSticker, stickerUrl } from './StickerEggs.js'
import timeData from '../data/time.js'

const TAU = Math.PI * 2
const TEETH = 60, WHEELS = 10, WHEEL_TEETH = 8

// What the runner says instead of tick and tock, by second
const LINES = {
    0: 'new minute!',
    10: 'cardio.',
    15: 'on time (rare)',
    22: 'tick… tired',
    30: 'halfway!',
    37: 'why so big',
    45: 'book faster',
    52: 'almost…',
    59: 'wait for it',
}

/**
 * Time dial
 * The booking site's island sits on a watch. Everything past the ring is its face, painted on the ground: a mark for every
 * second, the hours, and Sai's own hour and minute hand, that stick out from under the island. Around it the movement,
 * one tooth further every second. The second hand is Sai, on foot.
 */
export class TimeDial
{
    constructor(center, radius, height)
    {
        this.game = Game.getInstance()
        this.radius = radius
        this.isCalm = matchMedia('(prefers-reduced-motion: reduce)').matches
        this.second = - 1

        // Paint is as bright as the light it lies in, 1 at night. day: from 0 to 1
        this.light = uniform(0.95)
        this.day = uniform(0)

        // x to the right of the screen, y away from the viewer: twelve is up
        this.group = new THREE.Group()
        this.group.rotation.set(- Math.PI * 0.5, this.game.view.spherical.theta, 0, 'YXZ')
        this.group.position.set(center.x, height, center.z)
        this.game.scene.add(this.group)

        this.setFace()
        this.setNumbers()
        this.setRunner()

        this.game.ticker.events.on('tick', () =>
        {
            this.update()
        }, 4)
    }

    getMaterial(parameters = {})
    {
        const material = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, ...parameters })
        material.polygonOffset = true
        material.polygonOffsetFactor = - 4
        material.polygonOffsetUnits = - 4
        return material
    }

    setFace()
    {
        const { radius } = this
        this.uniforms = {
            second: uniform(0),
            pop: uniform(0),
            turn: uniform(0),
            hour: uniform(vec2(0, 1)),
            minute: uniform(vec2(0, 1)),
        }
        const { second, pop, turn, hour, minute } = this.uniforms

        const material = this.getMaterial()
        material.outputNode = Fn(() =>
        {
            const p = positionLocal.xy
            const far = length(p).toVar()
            const around = atan(p.x, p.y).toVar()
            const pixel = max(fwidth(p.x), fwidth(p.y)).mul(0.75).toVar()
            const inside = (distance) => distance.smoothstep(pixel, pixel.negate())

            const cream = vec3(color('#ffe3cf')).mul(0.92), coral = vec3(color('#ff7a72')), violet = vec3(color('#8f7bff'))
            // Lines that glow at night are ink by day
            const ink = mix(violet, vec3(color('#3a2470')).mul(0.4), this.day).toVar(), rust = mix(coral, vec3(color('#a8263f')).mul(0.5), this.day).toVar()
            const paint = vec4(0).toVar()
            const add = (tint, amount) => paint.assign(vec4(mix(paint.rgb, tint, amount), max(paint.a, amount)))

            // The movement: a big wheel, and small ones that it turns
            const wheelRadius = radius * 1.5
            const smallRadius = wheelRadius * WHEEL_TEETH / TEETH
            const tooth = (wave) => wave.mul(2.2).clamp(- 1, 1).mul(0.24)
            const drive = turn.mul(TEETH)
            const rim = far.sub(wheelRadius).sub(tooth(cos(around.mul(TEETH).sub(drive)))).toVar()
            const big = max(rim, float(wheelRadius - 0.95).sub(far)).toVar()
            const holes = length(vec2(around.sub(turn).mul(30 / TAU).fract().sub(0.5).mul(TAU / 30).mul(far), far.sub(wheelRadius - 0.6))).sub(0.16)
            add(ink, inside(big).mul(0.22))
            add(ink, inside(abs(big).sub(0.04)).mul(0.75))
            add(ink, inside(abs(holes).sub(0.03)).mul(0.6))

            const sector = around.mul(WHEELS / TAU)
            const beside = sector.sub(sector.add(0.5).floor()).mul(TAU / WHEELS).toVar()
            const q = vec2(sin(beside).mul(far), float(wheelRadius + smallRadius).sub(cos(beside).mul(far))).toVar()
            const reach = length(q).toVar(), heading = atan(q.x, q.y).toVar()
            const small = reach.sub(smallRadius).add(tooth(cos(heading.mul(WHEEL_TEETH).sub(drive)))).toVar()
            const spin = heading.sub(drive.div(WHEEL_TEETH))
            const spokes = max(abs(sin(spin.mul(2))).mul(reach).mul(0.5).sub(0.1), reach.sub(smallRadius - 0.6))
            const wheel = min(max(small, float(smallRadius - 0.6).sub(reach)), min(spokes, reach.sub(0.42)))
            add(rust, inside(wheel).mul(0.2))
            add(rust, inside(abs(wheel).sub(0.035)).mul(0.7))

            // Seconds. The one that is on jumps
            const place = around.div(TAU).fract().mul(60).toVar()
            const nearest = place.add(0.5).floor().toVar()
            const index = nearest.mod(60).toVar()
            const across = abs(place.sub(nearest)).mul(TAU / 60).mul(far)
            const isFive = index.mod(5).lessThan(0.5).select(1, 0)
            const isOn = abs(index.sub(second)).lessThan(0.5).select(1, 0).toVar()
            const start = radius + 0.4, long = isFive.mul(0.35).add(0.45).add(isOn.mul(pop).mul(0.75))
            const mark = max(across.sub(isFive.mul(0.05).add(0.045).add(isOn.mul(0.05))), max(float(start).sub(far), far.sub(long.add(start)))).toVar()
            const passed = index.lessThan(second.add(0.5)).select(1, 0)
            add(mix(ink, cream, passed), inside(mark).mul(passed.mul(0.4).add(0.5)))
            add(coral, inside(mark).mul(isOn))

            // Hands from under the island
            const hand = (direction, end, width) =>
            {
                const along = p.x.mul(direction.x).add(p.y.mul(direction.y)), side = abs(p.x.mul(direction.y).sub(p.y.mul(direction.x)))
                const head = float(radius + end).sub(along)
                return max(side.sub(min(float(width), head.mul(0.42))), max(head.negate(), float(radius + 0.22).sub(along)))
            }
            const hourHand = hand(hour, 2.1, 0.34).toVar(), minuteHand = hand(minute, 3.9, 0.2).toVar()
            add(vec3(color('#1d1230')), min(hourHand, minuteHand).smoothstep(0.35, 0).mul(0.55))
            add(cream, inside(hourHand))
            add(coral, inside(minuteHand))

            return vec4(paint.rgb.mul(this.light), paint.a.mul(far.smoothstep(radius * 2.1, radius * 1.65)))
        })()

        const mesh = new THREE.Mesh(new THREE.RingGeometry(radius + 0.2, radius * 2.1, 128, 1), material)
        mesh.renderOrder = 2
        this.group.add(mesh)
    }

    setNumbers()
    {
        const cell = 192
        const canvas = Object.assign(document.createElement('canvas'), { width: cell * 4, height: cell * 3 })
        const context = canvas.getContext('2d')
        const map = new THREE.CanvasTexture(canvas)
        map.colorSpace = THREE.SRGBColorSpace
        map.generateMipmaps = true
        map.minFilter = THREE.LinearMipmapLinearFilter
        map.anisotropy = 4

        const draw = () =>
        {
            context.clearRect(0, 0, canvas.width, canvas.height)
            context.font = '900 132px Nunito, "Arial Rounded MT Bold", system-ui, sans-serif'
            context.textAlign = 'center'
            context.textBaseline = 'middle'
            context.lineJoin = 'round'
            context.lineWidth = 22
            for(let i = 0; i < 12; i++)
            {
                const x = (i % 4 + 0.5) * cell, y = (Math.floor(i / 4) + 0.54) * cell
                context.strokeStyle = 'rgba(29, 18, 48, 0.75)'
                context.strokeText(i + 1, x, y)
                context.fillStyle = i % 3 === 2 ? '#ff8a84' : '#ffe3cf'
                context.fillText(i + 1, x, y)
            }
            map.needsUpdate = true
        }
        draw()
        if(document.fonts)
            document.fonts.load('900 132px Nunito').then(draw, () => {})

        const material = this.getMaterial()
        const texel = texture(map)
        material.outputNode = vec4(texel.rgb.mul(this.light), texel.a)

        this.numbers = []
        for(let i = 0; i < 12; i++)
        {
            const geometry = new THREE.PlaneGeometry(2.5, 2.5), uv = geometry.attributes.uv
            for(let j = 0; j < 4; j++)
                uv.setXY(j, (uv.getX(j) + i % 4) / 4, (uv.getY(j) + 2 - Math.floor(i / 4)) / 3)

            const angle = (i + 1) / 12 * TAU, distance = this.radius + 2.75
            const mesh = new THREE.Mesh(geometry, material)
            mesh.position.set(Math.sin(angle) * distance, Math.cos(angle) * distance, 0.02)
            mesh.renderOrder = 3
            this.group.add(mesh)
            this.numbers.push({ mesh, hop: 0 })
        }
    }

    setRunner()
    {
        // Sai, cut out of cardboard. A new face every minute
        this.runner = { group: new THREE.Group(), hop: 0, dizzy: 0 }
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
        const shade = this.getMaterial()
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
        runner.bubble = new THREE.Mesh(new THREE.PlaneGeometry(4.8, 0.9), bubble)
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

    /** Sai's hours and minutes, as angles */
    setHands()
    {
        let hours = 0, minutes = 0
        try
        {
            const parts = new Intl.DateTimeFormat('en-US', { timeZone: timeData.timeZone, hour: 'numeric', minute: 'numeric', hourCycle: 'h23' }).formatToParts(new Date())
            hours = Number(parts.find((part) => part.type === 'hour').value)
            minutes = Number(parts.find((part) => part.type === 'minute').value)
        }
        catch(error)
        {
            hours = new Date().getHours()
            minutes = new Date().getMinutes()
        }
        const minute = minutes / 60 * TAU, hour = (hours % 12 + minutes / 60) / 12 * TAU
        this.uniforms.minute.value.set(Math.sin(minute), Math.cos(minute))
        this.uniforms.hour.value.set(Math.sin(hour), Math.cos(hour))
    }

    tick(second)
    {
        const { runner } = this
        if(second === 0 || this.second < 0)
            this.setHands()
        if(second === 0)
            runner.change()

        this.second = second
        this.uniforms.second.value = second
        runner.hop = 1
        if(second % 5 === 0)
            this.numbers[(second / 5 + 11) % 12].hop = 1

        if(runner.dizzy <= 0)
            runner.say(LINES[second] || (second % 2 ? 'tock' : 'tick'))
    }

    update()
    {
        const { runner, radius, isCalm } = this
        const now = Date.now() / 1000 % 60, second = Math.floor(now), part = now - second
        const delta = Math.min(this.game.ticker.delta, 0.1)
        if(second !== this.second)
            this.tick(second)

        const intensity = this.game.lighting.intensityUniform.value
        this.day.value = Math.min(1, Math.max(0, (intensity - 1) / 1.5))
        this.light.value = 0.95 + this.day.value * 1.15

        // As in a watch: a jump, a little too far, and back
        const step = isCalm ? Math.min(1, part * 2) : 1 - Math.exp(- part * 13) * Math.cos(part * 26)
        this.uniforms.turn.value = (second - 1 + step) / TEETH * TAU
        this.uniforms.pop.value = isCalm ? 0.4 : Math.exp(- part * 4) * (1 - Math.exp(- part * 40))

        // The hours jump when Sai runs past
        for(const number of this.numbers)
        {
            if(number.hop <= 0)
                continue
            number.hop = Math.max(0, number.hop - delta * 1.1)
            const wave = isCalm ? 0 : Math.sin((1 - number.hop) * Math.PI * 4) * number.hop
            number.mesh.scale.setScalar(1 + wave * 0.4)
            number.mesh.rotation.z = wave * 0.25
        }

        // The second hand
        const stride = Math.min(1, part / 0.42), eased = 1 - Math.pow(1 - stride, 3)
        const angle = (second - 1 + eased) / 60 * TAU, distance = radius + 1.45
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
            runner.say('hey! i\'m on the clock')
        }
        const isDizzy = runner.dizzy > 0 && !isCalm
        const air = isCalm ? 0 : Math.sin(stride * Math.PI)
        runner.face.position.y = air * (isDizzy ? 1.6 : 0.7)
        runner.shadow.scale.setScalar(1 - air * 0.35)
        // Leaning from one foot to the other, flat for a moment where it lands
        const squash = isCalm ? 0 : Math.exp(- Math.max(0, part - 0.42) * 9) * (stride === 1 ? 1 : 0) * Math.cos((part - 0.42) * 24)
        runner.face.scale.set(1 + squash * 0.18, 1 - squash * 0.22, 1)
        runner.face.rotation.z = isDizzy ? runner.dizzy * 10 : (second % 2 ? 1 : - 1) * (isCalm ? 0 : 0.17) * eased
        runner.bubble.position.y = 2.35 + (isCalm ? 0 : air * 0.5 + part * 0.25)
        runner.fade.value = runner.dizzy > 0 ? 1 : Math.min(1, part * 10) * Math.min(1, Math.max(0, (0.95 - part) * 5))
    }
}
