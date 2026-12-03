import { Game } from './Game.js'
import { isTimeOnly } from './utilities/timeLink.js'

const BASE = 'time/stickers/'
const NAMES = [ 'nose', 'smug', 'doge-eye', 'bald', 'doge', 'side-eye', 'scream', 'lime-cat' ]

export const stickerUrl = (name) => `${BASE}${name}.webp`

/**
 * Sticker eggs
 * Sai's face, in weird places.
 * Peeks from the screen edge while you drive. Screams when you honk. Panics at the fence.
 * Click the face in the pane to flip through all of them. Book, and it rains faces.
 */
export class StickerEggs
{
    constructor(bookTime)
    {
        this.game = Game.getInstance()
        this.bookTime = bookTime

        this.layer = document.createElement('div')
        this.layer.className = 'bt-stickers'
        document.body.appendChild(this.layer)

        this.lastPop = 0

        this.preload()
        this.setBadge()
        if(isTimeOnly())
            this.setPeekaboo()
        this.setHonk()
    }

    preload()
    {
        for(const name of NAMES)
        {
            const image = new Image()
            image.decoding = 'async'
            image.src = stickerUrl(name)
        }
    }

    // One face, popped somewhere on screen, with an optional speech bubble
    pop(name, { x = 50, y = 50, size = 140, rotation = 0, text = '', duration = 1600, from = 'pop', onClick = null } = {})
    {
        const element = document.createElement(onClick ? 'button' : 'div')
        element.className = `bt-sticker is-${from}`
        element.style.left = `${x}%`
        element.style.top = `${y}%`
        element.style.setProperty('--size', `${size}px`)
        element.style.setProperty('--rotation', `${rotation}deg`)
        element.innerHTML = /* html */`<img src="${stickerUrl(name)}" alt="" draggable="false">${text ? `<span class="bt-bubble">${text}</span>` : ''}`

        if(onClick)
        {
            element.type = 'button'
            element.setAttribute('aria-label', text || 'Sai')
            element.addEventListener('click', () =>
            {
                element.remove()
                onClick()
            })
        }

        this.layer.appendChild(element)
        setTimeout(() => element.classList.add('is-out'), duration)
        setTimeout(() => element.remove(), duration + 600)
        return element
    }

    // Faces fall from the sky
    rain(count = 18)
    {
        for(let i = 0; i < count; i++)
        {
            setTimeout(() =>
            {
                const element = document.createElement('div')
                element.className = 'bt-sticker is-rain'
                element.style.left = `${Math.random() * 100}%`
                element.style.setProperty('--size', `${70 + Math.random() * 90}px`)
                element.style.setProperty('--rotation', `${(Math.random() - 0.5) * 720}deg`)
                element.style.setProperty('--fall', `${1.6 + Math.random() * 1.4}s`)
                element.innerHTML = `<img src="${stickerUrl(NAMES[i % NAMES.length])}" alt="" draggable="false">`
                this.layer.appendChild(element)
                setTimeout(() => element.remove(), 3400)
            }, i * 90)
        }
    }

    /**
     * The face in the pane: changes with Sai's mood, flips through every face when clicked
     */
    setBadge()
    {
        this.badge = this.bookTime.element.querySelector('.js-bt-badge')
        if(!this.badge)
            return

        this.badge.image = this.badge.querySelector('img')
        this.badge.seen = new Set()
        this.badge.index = 0

        this.badge.addEventListener('click', () =>
        {
            this.badge.index = (this.badge.index + 1) % NAMES.length
            const name = NAMES[this.badge.index]
            this.badge.seen.add(name)
            this.badge.image.src = stickerUrl(name)
            this.badge.classList.remove('is-boing')
            void this.badge.offsetWidth
            this.badge.classList.add('is-boing')
            this.bookTime.playClick(true)

            if(this.badge.seen.size === NAMES.length)
            {
                this.badge.seen.clear()
                this.rain(24)
                this.pop('lime-cat', { x: 50, y: 18, size: 120, text: 'ok, you found all my faces.', duration: 2400 })
            }
        })
    }

    setMood(mood)
    {
        if(!this.badge || this.badge.seen.size)
            return

        const name = mood === 'around' ? 'smug' : mood === 'early' ? 'bald' : 'doge'
        if(!this.badge.image.src.endsWith(`${name}.webp`))
            this.badge.image.src = stickerUrl(name)
    }

    /**
     * Peekaboo: while you drive, a face peeks in from an edge. Click it to book.
     */
    setPeekaboo()
    {
        const peeks = [
            { name: 'nose', from: 'bottom', text: 'psst. book time.' },
            { name: 'side-eye', from: 'left', text: 'still driving?' },
            { name: 'doge-eye', from: 'right', text: 'the calendar is waiting' },
            { name: 'bald', from: 'bottom', text: 'big brain move: book it' },
        ]
        let index = 0

        const schedule = () =>
        {
            setTimeout(() =>
            {
                const filters = this.game.inputs.filters
                const isDriving = filters.has('wandering') && !filters.has('modal') && !filters.has('intro') && !filters.has('menu')

                if(isDriving && !document.hidden)
                {
                    const peek = peeks[index++ % peeks.length]
                    const position = peek.from === 'bottom'
                        ? { x: 20 + Math.random() * 60, y: 100 }
                        : { x: peek.from === 'left' ? 0 : 100, y: 30 + Math.random() * 40 }

                    this.pop(peek.name, {
                        ...position,
                        size: 150,
                        from: peek.from,
                        text: peek.text,
                        duration: 2600,
                        onClick: () => this.bookTime.open()
                    })
                }

                schedule()
            }, 18000 + Math.random() * 16000)
        }

        schedule()
    }

    /**
     * Honk: Sai screams back
     */
    setHonk()
    {
        const player = this.game.player
        if(!player || typeof player.honk !== 'function')
            return

        const honk = player.honk.bind(player)
        let count = 0

        player.honk = (...args) =>
        {
            try { honk(...args) } catch(error) {}

            const now = performance.now()
            if(now - this.lastPop < 700)
                return
            this.lastPop = now
            count++

            const lines = [ 'AAAH', 'why the honk', 'i am right here', 'HONK BACK', 'okay okay' ]
            this.pop(count % 4 === 0 ? 'lime-cat' : 'scream', {
                x: 15 + Math.random() * 70,
                y: 18 + Math.random() * 40,
                size: 110 + Math.random() * 50,
                rotation: (Math.random() - 0.5) * 40,
                text: lines[count % lines.length],
                duration: 1100
            })
        }
    }

    /**
     * Fence: bump the edge of the ring and Sai panics
     */
    bump()
    {
        const now = performance.now()
        if(now - (this.lastBump || 0) < 3500)
            return
        this.lastBump = now

        const lines = [ 'nope. stay close.', 'the edge of time', 'too far, come back' ]
        this.bumps = (this.bumps || 0) + 1

        this.pop('doge-eye', {
            x: this.bumps % 2 ? 88 : 12,
            y: 70,
            size: 160,
            rotation: this.bumps % 2 ? 12 : - 12,
            text: lines[this.bumps % lines.length],
            duration: 1500
        })
    }
}
