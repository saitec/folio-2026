import timeData from '../data/time.js'
import { Game } from './Game.js'
import { isTimeLink } from './utilities/timeLink.js'

const STEPS = [ 'when', 'what', 'pick', 'done' ]
const SVG_NS = 'http://www.w3.org/2000/svg'

/**
 * Book time with Sai
 * A modal in four beats: when we overlap, what we talk about, the real calendar, see you soon.
 * The calendar is Sai's Google appointment schedule, embedded, so the booking is real end to end.
 */
export class BookTime
{
    constructor()
    {
        this.game = Game.getInstance()

        this.modal = this.game.modals.items.get('book-time')
        if(!this.modal)
            return

        this.element = this.modal.element
        this.step = 'when'
        this.topic = null
        this.clockInterval = null

        this.setTimeZones()
        this.setRail()
        this.setDial()
        this.setTopics()
        this.setPick()
        this.setDone()
        this.setNavigation()
        this.setModalEvents()
        this.setDeepLink()
    }

    /**
     * Time zones
     */
    setTimeZones()
    {
        this.zones = {}
        this.zones.visitor = (() =>
        {
            try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC' }
            catch(error) { return 'UTC' }
        })()

        // Offset of a time zone from UTC, in minutes, at a given instant
        this.zones.offset = (timeZone, date = new Date()) =>
        {
            try
            {
                const parts = new Intl.DateTimeFormat('en-US', {
                    timeZone,
                    hourCycle: 'h23',
                    year: 'numeric', month: '2-digit', day: '2-digit',
                    hour: '2-digit', minute: '2-digit', second: '2-digit'
                }).formatToParts(date)

                const get = (type) => Number(parts.find(part => part.type === type).value)
                const asUtc = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour') % 24, get('minute'), get('second'))
                return Math.round((asUtc - date.getTime()) / 60000)
            }
            catch(error)
            {
                return 0
            }
        }

        this.zones.format = (date, timeZone, options = {}) =>
        {
            try
            {
                return new Intl.DateTimeFormat(undefined, { timeZone, hour: 'numeric', minute: '2-digit', ...options }).format(date)
            }
            catch(error)
            {
                return date.toLocaleTimeString()
            }
        }

        this.zones.hourIn = (timeZone, date = new Date()) =>
        {
            const minutes = date.getUTCHours() * 60 + date.getUTCMinutes() + this.zones.offset(timeZone, date)
            return (((minutes / 60) % 24) + 24) % 24
        }

        this.zones.city = (timeZone) =>
        {
            const city = timeZone.split('/').pop().replace(/_/g, ' ')
            return city.toLowerCase()
        }
    }

    /**
     * Step rail
     */
    setRail()
    {
        this.rail = {}
        this.rail.items = [ ...this.element.querySelectorAll('.js-bt-rail-item') ]
        this.stage = this.element.querySelector('.js-bt-stage')
        this.sections = new Map()

        for(const section of this.element.querySelectorAll('.js-bt-step'))
            this.sections.set(section.dataset.step, section)

        for(const item of this.rail.items)
        {
            item.addEventListener('click', () =>
            {
                const target = item.dataset.step
                // Only travel back, or forward to a step already reached
                if(STEPS.indexOf(target) <= STEPS.indexOf(this.furthest || 'when') && target !== 'done')
                    this.goTo(target)
            })
        }
    }

    goTo(step)
    {
        if(!this.sections.has(step))
            return

        const previousIndex = STEPS.indexOf(this.step)
        const nextIndex = STEPS.indexOf(step)

        this.step = step
        if(!this.furthest || nextIndex > STEPS.indexOf(this.furthest))
            this.furthest = step

        this.element.dataset.step = step
        this.stage.dataset.direction = nextIndex >= previousIndex ? 'forward' : 'back'

        this.sections.forEach((section, name) =>
        {
            const index = STEPS.indexOf(name)
            section.classList.toggle('is-active', name === step)
            section.classList.toggle('is-before', index < nextIndex)
            section.classList.toggle('is-after', index > nextIndex)
            section.setAttribute('aria-hidden', name === step ? 'false' : 'true')
            section.inert = name !== step
        })

        this.rail.items.forEach((item) =>
        {
            const index = STEPS.indexOf(item.dataset.step)
            item.classList.toggle('is-active', index === nextIndex)
            item.classList.toggle('is-done', index < nextIndex)
            item.classList.toggle('is-reachable', index <= STEPS.indexOf(this.furthest) && item.dataset.step !== 'done')
        })

        if(step === 'pick')
            this.pick.load()

        if(step === 'done')
            this.done.celebrate()

        const focusTarget = this.sections.get(step).querySelector('.js-bt-focus')
        if(focusTarget)
            requestAnimationFrame(() => focusTarget.focus({ preventScroll: true }))

        this.playClick(true)
    }

    playClick(up = true)
    {
        const sound = this.game.audio.groups.get('click')
        if(sound)
            sound.play(up)
    }

    /**
     * Dial: the visitor's 24 hours, with the hours Sai is around glowing on top
     */
    setDial()
    {
        this.dial = {}
        this.dial.svg = this.element.querySelector('.js-bt-dial')
        this.dial.you = this.element.querySelector('.js-bt-you')
        this.dial.youZone = this.element.querySelector('.js-bt-you-zone')
        this.dial.sai = this.element.querySelector('.js-bt-sai')
        this.dial.saiState = this.element.querySelector('.js-bt-sai-state')
        this.dial.overlap = this.element.querySelector('.js-bt-overlap')
        this.dial.window = this.element.querySelector('.js-bt-window')

        const size = 240
        const center = size / 2
        const radius = 92

        const make = (name, attributes = {}, parent = this.dial.svg) =>
        {
            const node = document.createElementNS(SVG_NS, name)
            for(const key in attributes)
                node.setAttribute(key, attributes[key])
            parent.appendChild(node)
            return node
        }

        const polar = (hour, r) =>
        {
            const angle = (hour / 24) * Math.PI * 2 - Math.PI / 2
            return { x: center + Math.cos(angle) * r, y: center + Math.sin(angle) * r }
        }

        const arcPath = (fromHour, toHour, r) =>
        {
            let span = ((toHour - fromHour) % 24 + 24) % 24
            if(span === 0)
                span = 24
            const start = polar(fromHour, r)
            const end = polar(fromHour + Math.min(span, 23.999), r)
            const large = span > 12 ? 1 : 0
            return `M ${start.x.toFixed(2)} ${start.y.toFixed(2)} A ${r} ${r} 0 ${large} 1 ${end.x.toFixed(2)} ${end.y.toFixed(2)}`
        }

        this.dial.svg.setAttribute('viewBox', `0 0 ${size} ${size}`)

        // Defs: glow for the overlap arc
        const defs = make('defs')
        const filter = make('filter', { id: 'bt-glow', x: '-50%', y: '-50%', width: '200%', height: '200%' }, defs)
        make('feGaussianBlur', { stdDeviation: '4', result: 'blur' }, filter)
        const merge = make('feMerge', {}, filter)
        make('feMergeNode', { in: 'blur' }, merge)
        make('feMergeNode', { in: 'SourceGraphic' }, merge)

        const gradient = make('linearGradient', { id: 'bt-arc', x1: '0', y1: '0', x2: '1', y2: '1' }, defs)
        make('stop', { offset: '0%', 'stop-color': '#d5ff95' }, gradient)
        make('stop', { offset: '100%', 'stop-color': '#7ee0ff' }, gradient)

        // Night half (6pm to 6am, visitor time)
        make('path', { d: arcPath(18, 6, radius), class: 'bt-dial-night' })
        make('path', { d: arcPath(6, 18, radius), class: 'bt-dial-day' })

        // Hour ticks
        for(let hour = 0; hour < 24; hour++)
        {
            const isMajor = hour % 6 === 0
            const outer = polar(hour, radius + 14)
            const inner = polar(hour, radius + (isMajor ? 6 : 10))
            make('line', { x1: inner.x, y1: inner.y, x2: outer.x, y2: outer.y, class: isMajor ? 'bt-dial-tick is-major' : 'bt-dial-tick' })
        }

        // Labels
        const labels = [ [ 0, '12am' ], [ 6, '6am' ], [ 12, '12pm' ], [ 18, '6pm' ] ]
        for(const [ hour, text ] of labels)
        {
            const point = polar(hour, radius + 32)
            const label = make('text', { x: point.x, y: point.y, class: 'bt-dial-label', 'text-anchor': 'middle', 'dominant-baseline': 'central' })
            label.textContent = text
        }

        // Sun and moon
        const sun = polar(12, radius - 34)
        const moon = polar(0, radius - 34)
        make('text', { x: sun.x, y: sun.y, class: 'bt-dial-icon', 'text-anchor': 'middle', 'dominant-baseline': 'central' }).textContent = '☀'
        make('text', { x: moon.x, y: moon.y, class: 'bt-dial-icon', 'text-anchor': 'middle', 'dominant-baseline': 'central' }).textContent = '☾'

        // Overlap arc (Sai's open hours, in visitor time)
        this.dial.arc = make('path', { class: 'bt-dial-arc' })

        // Now hand
        this.dial.hand = make('line', { x1: center, y1: center, class: 'bt-dial-hand' })
        this.dial.dot = make('circle', { r: 7, class: 'bt-dial-dot' })
        make('circle', { cx: center, cy: center, r: 4, class: 'bt-dial-pin' })

        this.dial.update = () =>
        {
            const now = new Date()
            const visitorOffset = this.zones.offset(this.zones.visitor, now)
            const saiOffset = this.zones.offset(timeData.timeZone, now)
            const delta = (visitorOffset - saiOffset) / 60

            const from = ((timeData.openFrom + delta) % 24 + 24) % 24
            const to = ((timeData.openTo + delta) % 24 + 24) % 24
            this.dial.arc.setAttribute('d', arcPath(from, to, radius))

            const visitorHour = this.zones.hourIn(this.zones.visitor, now)
            const tip = polar(visitorHour, radius)
            this.dial.hand.setAttribute('x2', tip.x)
            this.dial.hand.setAttribute('y2', tip.y)
            this.dial.dot.setAttribute('cx', tip.x)
            this.dial.dot.setAttribute('cy', tip.y)

            // Clocks
            this.dial.you.textContent = this.zones.format(now, this.zones.visitor)
            this.dial.youZone.textContent = this.zones.city(this.zones.visitor)
            this.dial.sai.textContent = this.zones.format(now, timeData.timeZone)

            const saiHour = this.zones.hourIn(timeData.timeZone, now)
            const isAround = saiHour >= timeData.openFrom && saiHour < timeData.openTo
            const isEarly = saiHour >= 6 && saiHour < timeData.openFrom
            this.dial.saiState.textContent = isAround ? 'i\'m around right now.' : isEarly ? 'early morning. coffee first ☕' : 'probably asleep 😴'
            this.element.classList.toggle('is-sai-around', isAround)

            // Same zone as Sai: keep it simple
            const sameZone = Math.abs(delta) < 0.01
            const openFrom = new Date(now)
            const openTo = new Date(now)
            openFrom.setTime(now.getTime() + ((timeData.openFrom - saiHour) * 3600000))
            openTo.setTime(now.getTime() + ((timeData.openTo - saiHour) * 3600000))

            this.dial.window.textContent = sameZone
                ? `We share a clock. I'm around ${this.zones.format(openFrom, this.zones.visitor)} to ${this.zones.format(openTo, this.zones.visitor)}.`
                : `That's ${this.zones.format(openFrom, this.zones.visitor)} to ${this.zones.format(openTo, this.zones.visitor)} for you.`

            this.dial.overlap.textContent = isAround
                ? 'The red is my day. I\'m in it now.'
                : 'The red is my day, in your time.'
        }
    }

    /**
     * Topics
     */
    setTopics()
    {
        this.topics = {}
        this.topics.element = this.element.querySelector('.js-bt-topics')
        this.topics.buttons = []

        for(const topic of timeData.topics)
        {
            const button = document.createElement('button')
            button.type = 'button'
            button.className = 'bt-topic'
            button.setAttribute('aria-pressed', 'false')
            button.innerHTML = /* html */`<span class="bt-topic-emoji" aria-hidden="true">${topic.emoji}</span><span class="bt-topic-label">${topic.label}</span>`
            button.addEventListener('click', () =>
            {
                this.topic = this.topic === topic ? null : topic
                this.topics.update()
                this.playClick(!!this.topic)

                // Picked one => glide forward after a beat
                if(this.topic)
                {
                    clearTimeout(this.topics.autoNext)
                    this.topics.autoNext = setTimeout(() =>
                    {
                        if(this.step === 'what' && this.topic === topic)
                            this.goTo('pick')
                    }, 520)
                }
            })

            this.topics.element.appendChild(button)
            this.topics.buttons.push({ button, topic })
        }

        this.topics.next = this.element.querySelector('.js-bt-topic-next')

        this.topics.update = () =>
        {
            for(const { button, topic } of this.topics.buttons)
            {
                const isSelected = this.topic === topic
                button.classList.toggle('is-selected', isSelected)
                button.setAttribute('aria-pressed', isSelected ? 'true' : 'false')
            }

            this.topics.next.textContent = this.topic ? 'see open slots →' : 'skip, see open slots →'

            const label = this.topic ? `${this.topic.emoji} ${this.topic.label}` : '✨ open chat'
            for(const element of this.element.querySelectorAll('.js-bt-topic-label'))
                element.textContent = label
        }

        this.topics.update()
    }

    /**
     * Pick: the real calendar
     */
    setPick()
    {
        this.pick = {}
        this.pick.frame = this.element.querySelector('.js-bt-frame')
        this.pick.iframe = this.element.querySelector('.js-bt-iframe')
        this.pick.copy = this.element.querySelector('.js-bt-copy')
        this.pick.external = this.element.querySelector('.js-bt-external')
        this.pick.loaded = false

        this.pick.external.href = timeData.scheduleUrl.replace(/[?&]gv=true/, '')

        this.pick.iframe.addEventListener('load', () =>
        {
            if(this.pick.iframe.src)
                this.pick.frame.classList.add('is-loaded')
        })

        this.pick.load = () =>
        {
            if(this.pick.loaded)
                return

            this.pick.loaded = true
            this.pick.iframe.src = timeData.scheduleUrl

            // Slow network: still reveal after a while, the calendar paints itself
            setTimeout(() => this.pick.frame.classList.add('is-loaded'), 6000)
        }

        this.pick.copy.addEventListener('click', async () =>
        {
            const note = `${this.topic ? this.topic.note : 'Open chat.'} Found you through the folio.`
            let copied = false

            try
            {
                await navigator.clipboard.writeText(note)
                copied = true
            }
            catch(error)
            {
                // Old browsers: fall back to a hidden textarea
                const area = document.createElement('textarea')
                area.value = note
                area.setAttribute('readonly', '')
                area.style.position = 'fixed'
                area.style.opacity = '0'
                document.body.appendChild(area)
                area.select()
                try { copied = document.execCommand('copy') } catch(error2) {}
                area.remove()
            }

            this.pick.copy.textContent = copied ? 'copied ✓ paste it in the notes' : note
            clearTimeout(this.pick.copyTimeout)
            this.pick.copyTimeout = setTimeout(() =>
            {
                this.pick.copy.textContent = 'copy a note for the invite'
            }, 2600)
        })
    }

    /**
     * Done
     */
    setDone()
    {
        this.done = {}
        this.done.summary = this.element.querySelector('.js-bt-summary')

        this.done.celebrate = () =>
        {
            const topicLine = this.topic ? this.topic.about : 'We\'ll keep it open.'
            this.done.summary.textContent = `${topicLine} The invite lands in your inbox.`

            try { localStorage.setItem('bookedTime', Date.now()) } catch(error) {}

            // Confetti around the car
            if(this.game.world && this.game.world.confetti && this.game.player)
            {
                const position = this.game.player.position.clone()
                this.game.world.confetti.pop(position)
                setTimeout(() => this.game.world.confetti.pop(position.clone().setX(position.x + 1.5)), 180)
                setTimeout(() => this.game.world.confetti.pop(position.clone().setZ(position.z - 1.5)), 360)
            }

            if(this.done.sound)
                this.done.sound.play()
        }

        this.done.sound = this.game.audio.register({
            path: 'sounds/ding/Cash Register 03.mp3',
            autoplay: false,
            loop: false,
            volume: 0.35,
            preload: false
        })
    }

    /**
     * Buttons
     */
    setNavigation()
    {
        for(const button of this.element.querySelectorAll('[data-go]'))
        {
            button.addEventListener('click', () =>
            {
                this.goTo(button.dataset.go)
            })
        }

        for(const button of this.element.querySelectorAll('.js-bt-drive'))
        {
            button.addEventListener('click', () =>
            {
                this.game.modals.close()
            })
        }
    }

    /**
     * Modal lifecycle: tick the clock only while open
     */
    setModalEvents()
    {
        this.modal.events.on('open', () =>
        {
            if(this.step === 'done')
            {
                this.furthest = null
                this.goTo('when')
            }
            else
            {
                this.goTo(this.step)
            }

            this.dial.update()
            clearInterval(this.clockInterval)
            this.clockInterval = setInterval(() => this.dial.update(), 1000)
        })

        this.modal.events.on('closed', () =>
        {
            clearInterval(this.clockInterval)
            this.clockInterval = null
        })
    }

    open()
    {
        this.game.inputs.interactiveButtons.clearItems()
        this.game.modals.open('book-time')
    }

    /**
     * Arrived through time.5aitec.com or #time: the car starts at the time zone, the modal opens once you land
     */
    setDeepLink()
    {
        if(!isTimeLink())
            return

        let waited = 0
        const check = () =>
        {
            waited++

            const filters = this.game.inputs.filters
            const landed = filters.has('wandering') && !filters.has('intro')

            if(landed)
            {
                setTimeout(() => this.open(), 1400)
                return
            }

            // Give up quietly after ten minutes on the intro
            if(waited < 1200)
                setTimeout(check, 500)
        }

        check()
    }
}
