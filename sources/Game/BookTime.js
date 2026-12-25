import timeData from '../data/time.js'
import { Game } from './Game.js'
import { isTimeLink, isTimeOnly } from './utilities/timeLink.js'
import { StickerEggs } from './StickerEggs.js'

/**
 * Book time with Sai
 * One pane. Our clocks, the overlap, an optional topic, and Sai's real Google calendar.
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
        this.topic = null
        this.clockInterval = null

        this.setTimeZones()
        this.setClocks()
        this.setTopics()
        this.setCalendar()
        this.setDone()
        this.setCta()
        this.eggs = new StickerEggs(this)
        this.setModalEvents()
        this.setDeepLink()
    }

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

        this.zones.format = (date, timeZone) =>
        {
            try { return new Intl.DateTimeFormat(undefined, { timeZone, hour: 'numeric', minute: '2-digit' }).format(date) }
            catch(error) { return date.toLocaleTimeString() }
        }

        this.zones.hourIn = (timeZone, date = new Date()) =>
        {
            const minutes = date.getUTCHours() * 60 + date.getUTCMinutes() + this.zones.offset(timeZone, date)
            return (((minutes / 60) % 24) + 24) % 24
        }

        this.zones.city = (timeZone) => timeZone.split('/').pop().replace(/_/g, ' ').toLowerCase()
    }

    /**
     * Clocks + overlap bar
     */
    setClocks()
    {
        const $ = (selector) => this.element.querySelector(selector)

        this.clocks = {}
        this.clocks.you = $('.js-bt-you')
        this.clocks.youZone = $('.js-bt-you-zone')
        this.clocks.sai = $('.js-bt-sai')
        this.clocks.saiState = $('.js-bt-sai-state')
        this.clocks.segments = [ ...this.element.querySelectorAll('.js-bt-seg') ]
        this.clocks.now = $('.js-bt-now')
        this.clocks.window = $('.js-bt-window')
        this.clocks.mood = $('.js-bt-mood')

        this.clocks.update = () =>
        {
            const now = new Date()
            const delta = (this.zones.offset(this.zones.visitor, now) - this.zones.offset(timeData.timeZone, now)) / 60

            this.clocks.you.textContent = this.zones.format(now, this.zones.visitor)
            this.clocks.youZone.textContent = this.zones.city(this.zones.visitor)
            this.clocks.sai.textContent = this.zones.format(now, timeData.timeZone)

            const saiHour = this.zones.hourIn(timeData.timeZone, now)
            const isAround = saiHour >= timeData.openFrom && saiHour < timeData.openTo
            const isEarly = saiHour >= 6 && saiHour < timeData.openFrom
            this.clocks.saiState.textContent = isAround ? '👋 around now' : isEarly ? '☕ up early' : '😴 asleep'
            this.element.classList.toggle('is-sai-around', isAround)
            if(this.eggs)
                this.eggs.setMood(isAround ? 'around' : isEarly ? 'early' : 'asleep')
            if(this.clocks.mood && !this.clocks.mood.dataset.locked)
                this.clocks.mood.textContent = isAround ? 'i\'m up. grab a slot.' : isEarly ? 'coffee loading. book anyway.' : 'asleep. book now, i\'ll see it at breakfast.'

            // Sai's open hours on the visitor's 24 hours, split when they wrap past midnight
            const from = ((timeData.openFrom + delta) % 24 + 24) % 24
            const to = ((timeData.openTo + delta) % 24 + 24) % 24
            const ranges = from < to ? [ [ from, to ] ] : [ [ from, 24 ], [ 0, to ] ]

            this.clocks.segments.forEach((segment, index) =>
            {
                const range = ranges[index]
                segment.style.display = range && range[1] > range[0] ? 'block' : 'none'
                if(range)
                {
                    segment.style.left = `${range[0] / 24 * 100}%`
                    segment.style.width = `${(range[1] - range[0]) / 24 * 100}%`
                }
            })

            this.clocks.now.style.left = `${this.zones.hourIn(this.zones.visitor, now) / 24 * 100}%`

            const openFrom = new Date(now.getTime() + (timeData.openFrom - saiHour) * 3600000)
            const openTo = new Date(now.getTime() + (timeData.openTo - saiHour) * 3600000)
            const span = `${this.zones.format(openFrom, this.zones.visitor)} to ${this.zones.format(openTo, this.zones.visitor)}`

            this.clocks.window.textContent = Math.abs(delta) < 0.01
                ? `Same clock as me. ${span}.`
                : `That's ${span} for you.`
        }
    }

    /**
     * Topics: optional tag for the invite
     */
    setTopics()
    {
        this.topics = {}
        this.topics.element = this.element.querySelector('.js-bt-topics')
        this.topics.buttons = []
        this.topics.update = () => {}
        if(!this.topics.element)
            return

        for(const topic of timeData.topics)
        {
            const button = document.createElement('button')
            button.type = 'button'
            button.className = 'bt-chip'
            button.setAttribute('aria-pressed', 'false')
            button.innerHTML = /* html */`<span aria-hidden="true">${topic.emoji}</span> ${topic.label}`
            button.addEventListener('click', () =>
            {
                this.topic = this.topic === topic ? null : topic
                this.topics.update()
                this.playClick(!!this.topic)
            })

            this.topics.element.appendChild(button)
            this.topics.buttons.push({ button, topic })
        }

        this.topics.update = () =>
        {
            for(const { button, topic } of this.topics.buttons)
            {
                const isSelected = this.topic === topic
                button.classList.toggle('is-selected', isSelected)
                button.setAttribute('aria-pressed', isSelected ? 'true' : 'false')
            }
        }

        const copy = this.element.querySelector('.js-bt-copy')
        copy.addEventListener('click', async () =>
        {
            const note = `${this.topic ? this.topic.note : 'Open chat.'} Found you through time.5aitec.com.`
            let copied = false

            try
            {
                await navigator.clipboard.writeText(note)
                copied = true
            }
            catch(error)
            {
                const area = document.createElement('textarea')
                area.value = note
                area.style.position = 'fixed'
                area.style.opacity = '0'
                document.body.appendChild(area)
                area.select()
                try { copied = document.execCommand('copy') } catch(error2) {}
                area.remove()
            }

            copy.textContent = copied ? 'copied ✓ paste it in the notes' : note
            clearTimeout(this.topics.copyTimeout)
            this.topics.copyTimeout = setTimeout(() => { copy.textContent = 'copy a note for the invite' }, 2600)
        })
    }

    /**
     * Calendar
     */
    setCalendar()
    {
        this.calendar = {}
        this.calendar.frame = this.element.querySelector('.js-bt-frame')
        this.calendar.iframe = this.element.querySelector('.js-bt-iframe')
        this.calendar.loaded = false

        this.element.querySelector('.js-bt-external').href = timeData.scheduleUrl.replace(/[?&]gv=true/, '')

        this.calendar.iframe.addEventListener('load', () =>
        {
            if(this.calendar.iframe.src)
                this.calendar.frame.classList.add('is-loaded')
        })

        this.calendar.load = () =>
        {
            if(this.calendar.loaded)
                return

            this.calendar.loaded = true
            this.calendar.iframe.src = timeData.scheduleUrl
            setTimeout(() => this.calendar.frame.classList.add('is-loaded'), 6000)
        }
    }

    /**
     * Done
     */
    setDone()
    {
        this.done = {}
        this.done.summary = this.element.querySelector('.js-bt-summary')
        this.done.sound = this.game.audio.register({
            path: 'sounds/ding/Cash Register 03.mp3',
            autoplay: false,
            loop: false,
            volume: 0.35,
            preload: false
        })

        this.done.show = () =>
        {
            this.done.summary.textContent = `${this.topic ? this.topic.about : 'We\'ll keep it open.'} The invite is on its way.`
            this.setState('done')

            try { localStorage.setItem('bookedTime', Date.now()) } catch(error) {}

            if(this.game.world && this.game.world.confetti && this.game.player)
            {
                const position = this.game.player.position.clone()
                this.game.world.confetti.pop(position)
                setTimeout(() => this.game.world.confetti.pop(position.clone().setX(position.x + 1.5)), 180)
                setTimeout(() => this.game.world.confetti.pop(position.clone().setZ(position.z - 1.5)), 360)
            }

            if(this.eggs)
                setTimeout(() => this.eggs.rain(16), 350)

            if(this.done.sound)
                this.done.sound.play()
        }

        this.element.querySelector('.js-bt-booked').addEventListener('click', () => this.done.show())
        this.element.querySelector('.js-bt-again').addEventListener('click', () => this.setState('book'))
        this.element.querySelector('.js-bt-drive').addEventListener('click', () => this.game.modals.close())
    }

    setState(state)
    {
        this.element.dataset.state = state
        for(const view of this.element.querySelectorAll('.bt-view'))
        {
            const isActive = view.classList.contains(`is-${state}`)
            view.setAttribute('aria-hidden', isActive ? 'false' : 'true')
            view.inert = !isActive
        }
        this.playClick(true)
    }

    // Floating button on the slim site, to reopen the pane
    setCta()
    {
        const cta = document.querySelector('.js-bt-cta')
        if(cta)
            cta.addEventListener('click', () => this.open())

        // The link of the booking site works from the first second on and opens Google's page.
        // As soon as the pane can open, it starts the world and opens that instead.
        const skip = document.querySelector('.js-bt-skip')
        if(skip)
            skip.addEventListener('click', (event) =>
            {
                if(!this.game.reveal || this.game.reveal.step !== 0)
                    return
                this.game.inputs.events.trigger('introStart', [ { active: true } ])
                if(this.game.reveal.step > 0)
                    event.preventDefault()
            })
    }

    playClick(up = true)
    {
        const sound = this.game.audio.groups.get('click')
        if(sound)
            sound.play(up)
    }

    setModalEvents()
    {
        this.modal.events.on('open', () =>
        {
            if(this.element.dataset.state === 'done')
                this.setState('book')

            this.calendar.load()
            this.clocks.update()
            clearInterval(this.clockInterval)
            this.clockInterval = setInterval(() => this.clocks.update(), 1000)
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

    // Arrived to book: the car starts at the clock, the pane opens once you land
    setDeepLink()
    {
        if(!isTimeLink())
            return

        // Warm the calendar early on the slim site
        if(isTimeOnly())
            setTimeout(() => this.calendar.load(), 2500)

        let waited = 0
        const check = () =>
        {
            waited++
            const filters = this.game.inputs.filters

            if(filters.has('wandering') && !filters.has('intro'))
            {
                setTimeout(() => this.open(), 900)
                return
            }

            if(waited < 1200)
                setTimeout(check, 500)
        }

        check()
    }
}
