import * as THREE from 'three/webgpu'
import { InteractivePoints } from '../../InteractivePoints.js'
import { Area } from './Area.js'
import { Fn, texture, uv, vec2, vec4 } from 'three/tsl'
import gsap from 'gsap'
import timeData from '../../../data/time.js'

/**
 * Book time
 * The old time machine, rewired. The TV shows my clock live. Bump it to see yours. Interact to book.
 */
export class TimeMachineArea extends Area
{
    constructor(model)
    {
        super(model)

        this.setInteractivePoint()
        this.setTV()
        this.setAchievement()
    }

    setInteractivePoint()
    {
        this.interactivePoint = this.game.interactivePoints.create(
            this.references.items.get('interactivePoint')[0].position,
            'Book time',
            InteractivePoints.ALIGN_RIGHT,
            InteractivePoints.STATE_CONCEALED,
            () =>
            {
                if(this.game.bookTime)
                    this.game.bookTime.open()
            },
            () =>
            {
                this.game.inputs.interactiveButtons.addItems(['interact'])
            },
            () =>
            {
                this.game.inputs.interactiveButtons.removeItems(['interact'])
            },
            () =>
            {
                this.game.inputs.interactiveButtons.removeItems(['interact'])
            }
        )
    }

    setTV()
    {
        // Canvas screen, redrawn once a second
        const width = 280
        const height = 248
        const canvas = document.createElement('canvas')
        canvas.width = width
        canvas.height = height
        const context = canvas.getContext('2d')

        const screenTexture = new THREE.CanvasTexture(canvas)
        screenTexture.flipY = false
        screenTexture.colorSpace = THREE.SRGBColorSpace
        screenTexture.minFilter = THREE.NearestFilter
        screenTexture.magFilter = THREE.NearestFilter
        screenTexture.generateMipmaps = false
        screenTexture.wrapS = THREE.ClampToEdgeWrapping
        screenTexture.wrapT = THREE.ClampToEdgeWrapping

        let mode = 0 // 0 = my time, 1 = your time
        let blink = false

        const visitorZone = (() =>
        {
            try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC' }
            catch(error) { return 'UTC' }
        })()

        const clockParts = (timeZone) =>
        {
            try
            {
                const parts = new Intl.DateTimeFormat('en-US', { timeZone, hour: 'numeric', minute: '2-digit', hourCycle: 'h12' }).formatToParts(new Date())
                const get = (type) => (parts.find(part => part.type === type) || {}).value || ''
                return { hour: get('hour'), minute: get('minute'), period: get('dayPeriod').toLowerCase() }
            }
            catch(error)
            {
                const date = new Date()
                return { hour: String(date.getHours() % 12 || 12), minute: String(date.getMinutes()).padStart(2, '0'), period: date.getHours() < 12 ? 'am' : 'pm' }
            }
        }

        const hourIn = (timeZone) =>
        {
            try
            {
                return Number(new Intl.DateTimeFormat('en-US', { timeZone, hour: 'numeric', hourCycle: 'h23' }).format(new Date())) % 24
            }
            catch(error)
            {
                return new Date().getHours()
            }
        }

        const draw = () =>
        {
            blink = !blink

            const isMine = mode === 0
            const zone = isMine ? timeData.timeZone : visitorZone
            const { hour, minute, period } = clockParts(zone)
            const saiHour = hourIn(timeData.timeZone)
            const isAround = saiHour >= timeData.openFrom && saiHour < timeData.openTo

            // Background
            const gradient = context.createLinearGradient(0, 0, width, height)
            gradient.addColorStop(0, isMine ? '#2b1640' : '#10283a')
            gradient.addColorStop(1, isMine ? '#120a1c' : '#081521')
            context.fillStyle = gradient
            context.fillRect(0, 0, width, height)

            // Scanlines
            context.fillStyle = 'rgba(0, 0, 0, 0.18)'
            for(let y = 0; y < height; y += 4)
                context.fillRect(0, y, width, 2)

            context.textAlign = 'center'
            context.textBaseline = 'middle'

            // Label
            context.fillStyle = 'rgba(255, 255, 255, 0.7)'
            context.font = '700 20px Nunito, sans-serif'
            const city = isMine ? timeData.city : zone.split('/').pop().replace(/_/g, ' ').toLowerCase()
            context.fillText(isMine ? `sai · ${city}` : `you · ${city}`, width / 2, 40)

            // Big clock
            context.fillStyle = '#ffffff'
            context.shadowColor = isMine ? '#d5ff95' : '#7ee0ff'
            context.shadowBlur = 16
            context.font = '900 78px Nunito, sans-serif'
            const colon = blink ? ':' : ' '
            context.fillText(`${hour}${colon}${minute}`, width / 2, 112)
            context.shadowBlur = 0

            context.fillStyle = isMine ? '#d5ff95' : '#7ee0ff'
            context.font = '900 24px Nunito, sans-serif'
            context.fillText(period, width / 2, 162)

            // Status pill
            const status = isMine ? (isAround ? '● around' : '○ off the clock') : 'bump me again'
            context.font = '800 18px Nunito, sans-serif'
            const statusWidth = context.measureText(status).width + 28
            context.fillStyle = 'rgba(255, 255, 255, 0.12)'
            context.beginPath()
            context.roundRect((width - statusWidth) / 2, 186, statusWidth, 32, 16)
            context.fill()
            context.fillStyle = isMine && isAround ? '#d5ff95' : 'rgba(255, 255, 255, 0.85)'
            context.fillText(status, width / 2, 203)

            // Bottom prompt
            context.fillStyle = 'rgba(255, 255, 255, 0.45)'
            context.font = '700 14px Nunito, sans-serif'
            context.fillText('book time →', width / 2, 234)

            screenTexture.needsUpdate = true
        }

        draw()
        setInterval(draw, 1000)

        // Fonts land late: redraw once they do
        if(document.fonts && document.fonts.ready)
            document.fonts.ready.then(draw)

        // Bump the TV => flip between my clock and yours
        let canCollide = true

        const alertSound = this.game.audio.register({
            path: 'sounds/tv/alert.mp3',
            autoplay: false,
            loop: false,
            volume: 0.3,
            preload: true
        })

        const tv = this.references.items.get('tv')[0]
        let bumps = 0
        tv.userData.object.physical.onCollision = () =>
        {
            if(!canCollide)
                return

            canCollide = false
            bumps++
            mode = (mode + 1) % 2
            blink = false
            draw()

            const clickSound = this.game.audio.groups.get('click')
            if(clickSound)
                clickSound.play(true)

            if(bumps === 1)
                alertSound.play()

            gsap.delayedCall(1, () =>
            {
                canCollide = true
            })
        }

        // Screen material: canvas + rolling CRT band
        const screenMesh = this.references.items.get('screen')[0]
        const material = new THREE.MeshBasicNodeMaterial()
        material.outputNode = Fn(() =>
        {
            const baseUv = vec2(uv().x, uv().y)
            const textureColor = texture(screenTexture, baseUv)

            const stripes = texture(
                this.game.noises.perlin,
                vec2(
                    baseUv.y.add(this.game.ticker.elapsedScaledUniform.mul(0.1)),
                    0
                )
            ).r.smoothstep(0, 1)

            return vec4(textureColor.rgb.mul(stripes.mul(0.6).add(1)), 1)
        })()

        screenMesh.material = material
    }

    setAchievement()
    {
        this.events.on('boundingIn', () =>
        {
            this.game.achievements.setProgress('areas', 'timeMachine')
        })
    }
}
