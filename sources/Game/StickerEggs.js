import { Game } from './Game.js'
import { isTimeOnly } from './utilities/timeLink.js'

const BASE = 'time/stickers/'

// Every face in the pack
const range = (prefix, from, to) => Array.from({ length: to - from + 1 }, (_, i) => `${prefix}-${from + i}`)
const NAMES = [
    'nose', 'smug', 'doge-eye', 'bald', 'doge', 'side-eye', 'scream', 'lime-cat',
    ...range('dog', 2, 9),
    ...range('retro', 1, 9),
    ...range('scifi', 1, 9),
    ...range('emoji', 1, 9),
    ...range('expr', 1, 9),
    ...range('vr', 1, 9),
]

// Faces that come with their own line
const LINES = {
    'nose': 'psst. book time.',
    'side-eye': 'still driving?',
    'doge-eye': 'the calendar is waiting',
    'bald': 'big brain move: book it',
    'doge': 'much time. very slot.',
    'dog-5': 'my dog says book it',
    'dog-6': 'cozy. now book.',
    'dog-8': 'no booking? sad ears.',
    'retro-1': 'my calendar crashed. kidding.',
    'retro-2': 'low battery. book fast.',
    'retro-3': 'on camera. say hi.',
    'retro-4': 'still loading your booking…',
    'retro-5': 'tangled? one tap fixes it.',
    'retro-6': 'save the date. literally.',
    'retro-7': 'servers are warm. slots are open.',
    'retro-8': 'you cracked me. book me.',
    'retro-9': 'click me. go on.',
    'scifi-1': 'my calendar is on fire',
    'scifi-2': 'bubble of free time',
    'scifi-3': 'glitching. book before i vanish.',
    'scifi-4': 'broadcasting from the past',
    'scifi-5': 'hologram sai says hi',
    'scifi-6': 'neurons firing. book.',
    'scifi-7': 'target locked: your slot',
    'scifi-8': 'charged up for a call',
    'scifi-9': 'compute is ready',
    'emoji-1': 'i see you',
    'emoji-2': 'idea: grab a slot',
    'emoji-3': 'thinking about booking?',
    'emoji-4': 'dead serious. book.',
    'emoji-5': 'melting. book me.',
    'emoji-6': 'hot slots right now',
    'emoji-7': 'wake me with an invite',
    'emoji-8': 'awkward. you have not booked.',
    'emoji-9': 'shiny new slot',
    'expr-1': 'wait, you came back?',
    'expr-2': 'hmm, interesting driving',
    'expr-3': 'ha. you found me.',
    'expr-6': 'okay, serious face. book.',
    'expr-8': 'heh. the calendar.',
    'vr-1': 'whoa, real life',
    'vr-2': 'in a meeting. kidding.',
    'vr-3': 'i saw that drift',
    'vr-7': 'scanning for free slots',
}
const FALLBACK_LINES = [ 'hi.', 'book time?', 'over here 👋', 'one slot. one tap.', 'the pane opens if you tap me' ]

// Shuffle bag: every face shows once before any repeats
class Bag
{
    constructor(items) { this.items = items; this.pile = [] }
    next(avoid = null)
    {
        if(!this.pile.length)
        {
            this.pile = [ ...this.items ]
            for(let i = this.pile.length - 1; i > 0; i--)
            {
                const j = Math.floor(Math.random() * (i + 1))
                ;[ this.pile[i], this.pile[j] ] = [ this.pile[j], this.pile[i] ]
            }
            if(avoid && this.pile.length > 1 && this.pile[this.pile.length - 1] === avoid)
                this.pile.unshift(this.pile.pop())
        }
        return this.pile.pop()
    }
}

export const stickerUrl = (name) => `${BASE}${name}.webp`
export const randomSticker = () => NAMES[Math.floor(Math.random() * NAMES.length)]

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
        this.bags = {
            all: new Bag(NAMES),
            peek: new Bag(NAMES.filter(name => name !== 'lime-cat')),
            honk: new Bag([ 'scream', 'expr-1', 'expr-7', 'vr-1', 'vr-8', 'vr-9', 'dog-7', 'retro-8', 'expr-4', 'emoji-8' ]),
            bump: new Bag([ 'doge-eye', 'retro-1', 'retro-4', 'scifi-7', 'emoji-4', 'expr-9', 'vr-4', 'scifi-3' ]),
        }

        // Warm the next few faces so they pop without a blank frame
        this.warm = (name) =>
        {
            const image = new Image()
            image.decoding = 'async'
            image.src = stickerUrl(name)
        }
        for(const name of [ 'smug', 'emoji-7', 'retro-2', 'doge-eye', 'scream' ])
            this.warm(name)
    }

    // One face, popped somewhere on screen, with an optional speech bubble
    pop(name, { x = 50, y = 50, size = 140, rotation = 0, text = '', duration = 1600, from = 'pop', onClick = null } = {})
    {
        const isSmall = window.innerWidth < 600
        if(isSmall)
        {
            size = Math.round(size * 0.68)
            if(from !== 'left' && from !== 'right' && from !== 'bottom')
                x = Math.min(78, Math.max(22, x))
        }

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
        if(window.innerWidth < 600)
            count = Math.min(count, 12)

        for(let i = 0; i < count; i++)
        {
            setTimeout(() =>
            {
                const element = document.createElement('div')
                element.className = 'bt-sticker is-rain'
                element.style.left = `${Math.random() * 100}%`
                element.style.setProperty('--size', `${(window.innerWidth < 600 ? 50 : 70) + Math.random() * (window.innerWidth < 600 ? 50 : 90)}px`)
                element.style.setProperty('--rotation', `${(Math.random() - 0.5) * 720}deg`)
                element.style.setProperty('--fall', `${1.6 + Math.random() * 1.4}s`)
                element.innerHTML = `<img src="${stickerUrl(this.bags.all.next())}" alt="" draggable="false">`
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
        this.badges = new Bag(NAMES)

        this.badge.addEventListener('click', () =>
        {
            const name = this.badges.next(this.badge.current)
            this.badge.current = name
            const mood = this.bookTime.element.querySelector('.js-bt-mood')
            if(mood)
            {
                mood.dataset.locked = '1'
                mood.textContent = LINES[name] || FALLBACK_LINES[Math.floor(Math.random() * FALLBACK_LINES.length)]
            }
            this.warm(this.badges.pile[this.badges.pile.length - 1] || 'smug')
            this.badge.seen.add(name)
            this.badge.image.src = stickerUrl(name)
            this.badge.classList.remove('is-boing')
            void this.badge.offsetWidth
            this.badge.classList.add('is-boing')
            this.bookTime.playClick(true)

            const seen = this.badge.seen.size
            if(seen === NAMES.length)
            {
                this.badge.seen.clear()
                this.rain(30)
                this.pop('lime-cat', { x: 50, y: 18, size: 130, text: `you found all ${NAMES.length} of my faces. legend.`, duration: 3000 })
            }
            else if(seen % 12 === 0)
            {
                this.rain(10)
                this.pop('lime-cat', { x: 50, y: 18, size: 110, text: `${seen} faces down. ${NAMES.length - seen} to go.`, duration: 2200 })
            }
        })
    }

    setMood(mood)
    {
        if(!this.badge || this.badge.seen.size)
            return

        const name = mood === 'around' ? 'expr-3' : mood === 'early' ? 'retro-2' : 'emoji-7'
        if(!this.badge.image.src.endsWith(`${name}.webp`))
            this.badge.image.src = stickerUrl(name)
    }

    /**
     * Peekaboo: while you drive, a face peeks in from an edge. Click it to book.
     */
    setPeekaboo()
    {
        const edges = [ 'bottom', 'left', 'right', 'bottom' ]
        let index = 0
        let upcoming = this.bags.peek.next()
        this.warm(upcoming)

        const schedule = () =>
        {
            setTimeout(() =>
            {
                const filters = this.game.inputs.filters
                const isDriving = filters.has('wandering') && !filters.has('modal') && !filters.has('intro') && !filters.has('menu')

                if(isDriving && !document.hidden)
                {
                    const name = upcoming
                    upcoming = this.bags.peek.next(name)
                    this.warm(upcoming)
                    const peek = {
                        name,
                        from: edges[index++ % edges.length],
                        text: LINES[name] || FALLBACK_LINES[Math.floor(Math.random() * FALLBACK_LINES.length)]
                    }
                    const position = peek.from === 'bottom'
                        ? { x: Math.random() < 0.5 ? 14 + Math.random() * 16 : 70 + Math.random() * 16, y: 100 } // Clear of the book button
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
            this.pop(this.bags.honk.next(), {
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
     * Left the ring: a big face from the side, begging. Back in: a hello.
     */
    leaving()
    {
        const now = performance.now()
        if(now - (this.lastLeave || 0) < 2500)
            return
        this.lastLeave = now
        this.lastBump = now

        const lines = [ 'oi. come back here.', 'where are you going', 'nothing out there but fog', 'the slots are THIS way', 'come baaack' ]
        const faces = [ 'expr-1', 'scream', 'vr-1', 'doge-eye', 'expr-9' ]
        this.leaves = (this.leaves || 0) + 1
        const side = this.leaves % 2 ? 'left' : 'right'
        this.pop(faces[this.leaves % faces.length], { x: side === 'left' ? 0 : 100, y: 52, size: 240, from: side, text: lines[this.leaves % lines.length], duration: 2200 })
    }

    welcomeBack()
    {
        const now = performance.now()
        if(now - (this.lastWelcome || 0) < 2500)
            return
        this.lastWelcome = now

        const lines = [ 'hola, welcome back 👋', 'missed you. book a slot?', 'ah, you came back', 'see? the ring is cozy' ]
        const faces = [ 'expr-3', 'expr-8', 'dog-6', 'emoji-9' ]
        this.welcomes = (this.welcomes || 0) + 1
        this.pop(faces[this.welcomes % faces.length], { x: 50, y: 100, size: 210, from: 'bottom', text: lines[this.welcomes % lines.length], duration: 2200, onClick: () => this.bookTime.open() })
    }

    /**
     * Fence: bump the edge of the ring and Sai panics
     */
    bump()
    {
        const now = performance.now()
        if(now - (this.lastBump || 0) < 6000)
            return
        this.lastBump = now

        const lines = [ 'nope. stay close.', 'the edge of time', 'too far, come back' ]
        this.bumps = (this.bumps || 0) + 1

        this.pop(this.bags.bump.next(), {
            x: this.bumps % 2 ? 88 : 12,
            y: 70,
            size: 160,
            rotation: this.bumps % 2 ? 12 : - 12,
            text: lines[this.bumps % lines.length],
            duration: 1500
        })
    }
}
