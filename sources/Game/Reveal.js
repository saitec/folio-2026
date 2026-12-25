import gsap from 'gsap'
import { Game } from './Game.js'
import { Inputs } from './Inputs/Inputs.js'

/**
 * From the loading picture into the world. The picture (sources/loader/) shows the floor from where the game's camera
 * is, so its ring opens around the car: one move, no second screen, nothing to click.
 */
export class Reveal
{
    constructor()
    {
        this.game = Game.getInstance()

        this.step = -1
        this.position = this.game.respawns.getDefault().position.clone()
        this.sound = this.game.audio.register({
            path: 'sounds/reveal/reveal-1.mp3',
            autoplay: false,
            loop: false,
            volume: 0.5,
            preload: true
        })

        this.game.view.zoom.baseRatio = this.game.view.zoom.smoothedRatio = 0.45
        this.setSound()
    }

    /** Browsers keep quiet until one touches the page */
    setSound()
    {
        const names = [ 'pointerup', 'touchend', 'keydown' ]
        this.startSound = () =>
        {
            for(const name of names)
                removeEventListener(name, this.startSound, true)
            if(!this.game.audio.initiated)
                this.game.audio.init()
        }
        this.listen = () =>
        {
            for(const name of names)
                addEventListener(name, this.startSound, true)
        }
    }

    open()
    {
        const { game } = this, { view } = game
        this.step = 1

        // The loading picture looks from the same place
        const sendCamera = () =>
        {
            const x = view.gaze.x - this.position.x, z = view.gaze.z - this.position.z
            window.__loader?.camera({ radius: view.spherical.radius.current, phi: view.spherical.phi, x: (x - z) * Math.SQRT1_2, y: - (x + z) * Math.SQRT1_2 })
        }
        sendCamera()

        // The car comes down as the ring opens
        const respawn = game.respawns.getDefault()
        game.physicalVehicle.moveTo(respawn.position, respawn.rotation)

        window.__loader?.open()
        document.documentElement.classList.add('is-preloaded')

        // Drive at once
        game.inputs.filters.clear()
        game.inputs.filters.add('wandering')
        view.focusPoint.isTracking = true
        view.focusPoint.magnet.active = false
        this.setHint()

        // Sound: right now if the visitor has already touched the page
        if(navigator.userActivation?.hasBeenActive)
        {
            this.startSound()
            this.sound.play()
        }
        else
            this.listen()

        game.ticker.events.on('tick', sendCamera, 8)
        gsap.to(view.zoom, { baseRatio: 0, duration: 2.4, delay: 0.3, ease: 'power2.inOut', overwrite: true })
        gsap.delayedCall(1.7, () =>
        {
            this.step = 2
            game.ticker.events.off('tick', sendCamera)
            game.interactivePoints.recover()
            game.overlay.moveOnTop()
            game.menu.preopen()
        })

        // Then what one meets on the way: the other sounds, and the materials that have not been in sight
        setTimeout(() => game.audio.loadDeferred(), 3000)
        if(game.quality.level === 0)
            setTimeout(() => game.rendering.compile(true), 4000)
    }

    setHint()
    {
        const element = document.querySelector('.js-drive-hint')
        const from = this.position.clone()
        element.textContent = this.game.inputs.mode === Inputs.MODE_TOUCH || matchMedia('(pointer: coarse)').matches ? 'drag anywhere to drive' : 'drive with the arrow keys or WASD'

        gsap.delayedCall(2.2, () => element.classList.add('is-visible'))
        const update = () =>
        {
            if(this.step < 2 || Math.hypot(this.game.player.position.x - from.x, this.game.player.position.z - from.z) < 3)
                return
            element.classList.remove('is-visible')
            this.game.ticker.events.off('tick', update)
        }
        this.game.ticker.events.on('tick', update, 12)
    }
}
