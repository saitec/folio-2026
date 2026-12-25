import * as THREE from 'three/webgpu'
import gsap from 'gsap'
import { Game } from '../Game.js'
import { toward } from './flight.js'

const EVERY = 0.1           // Seconds between two places of a recorded run

/**
 * In the race the bird is what you were at your best: it flies your fastest run again.
 * Before there is one, it goes ahead from gate to gate.
 */
export class Race
{
    constructor(story)
    {
        this.game = Game.getInstance()
        this.story = story
        this.active = false
        this.run = null
        this.record = []

        try
        {
            const run = JSON.parse(localStorage.getItem('hummingbirdRun'))
            if(run?.time > 0 && Array.isArray(run.places) && run.places.length > 30)
                this.run = run
        }
        catch(error) {}

        this.circuit = this.game.world.areas?.circuit
        if(!this.circuit)
            return
        this.line = this.circuit.endModal.instance.element.querySelector('.js-bird')
        this.circuit.events.on('raceReady', () => this.ready())
        this.circuit.events.on('raceGo', () => this.go())
        this.circuit.events.on('raceGate', (reached) => this.gate(reached))
        this.circuit.events.on('raceFinish', (forced) => this.finish(forced))
        this.circuit.events.on('raceLeave', () => this.leave())
    }

    ready()
    {
        const { story } = this, start = this.circuit.startPosition.position
        this.active = true
        this.going = false
        story.morning = false
        this.finished = false
        this.gateAt = null
        this.record = []
        story.focus = null
        story.caption.hide()
        story.progressTween?.kill()
        story.pilot.seat = null
        story.pilot.move = null
        const gate = this.circuit.checkpoints.items[0].position
        const forward = new THREE.Vector3(gate.x - start.x, 0, gate.z - start.z).normalize()
        story.pilot.at.set(start.x, 2.6, start.z).addScaledVector(forward, 3.2)
        story.pilot.gazeAt = this.game.player.position
        // Nothing but engines and wings until the lights change
        this.game.audio.hush.target = 0
        this.game.dayCycles.override.progress = 0.8
    }

    go()
    {
        this.going = true
        this.game.audio.hush.target = 1
        this.story.voice.dart()
    }

    /** The light climbs from dawn to day with every gate */
    gate(reached)
    {
        const { override } = this.game.dayCycles, share = reached / (this.circuit.checkpoints.count + 2)
        gsap.to(override, { progress: 0.8 + 0.13 * share, duration: 6, ease: 'sine.inOut', overwrite: 'auto' })
        if(!this.run && !this.finished)
            this.story.voice.greet()
    }

    finish(forced)
    {
        this.finished = true
        this.game.audio.hush.target = 1
        if(forced)
            return

        // Time hangs for one moment, and only here
        this.game.time.bulletTime.activate(0.9)

        const time = this.circuit.timer.elapsedTime, before = this.run?.time ?? null, seconds = (v) => Math.abs(v).toFixed(2)
        if(before === null)
            this.say('The bird has learned your line. Next time you race it.')
        else if(time < before)
        {
            this.say(`You beat the bird by ${seconds(before - time)} s. It has learned your new line.`)
            this.game.achievements.setProgress('hummingbirdRace', 1)
        }
        else
            this.say(`The bird was ${seconds(time - before)} s ahead of you.`)

        if((before === null || time < before) && this.record.length > 30)
        {
            this.run = { time, places: this.record }
            try { localStorage.setItem('hummingbirdRun', JSON.stringify(this.run)) } catch(error) {}
        }
    }

    say(text)
    {
        if(this.line)
            this.line.textContent = text
    }

    leave()
    {
        this.active = false
        this.game.view.ahead.set(0, 0, 0)
        const { story } = this, car = this.game.player.position
        story.pilot.seat = null
        story.pilot.move = null
        story.pilot.at.set(car.x + 2, 2.8, car.z + 2)
        story.resume()
    }

    update(delta)
    {
        const { story, game } = this, { pilot, motion } = story, car = game.player.position

        // One sees more of where one goes than of where one was
        const ahead = this.going && !this.finished ? 0.3 : 0
        game.view.ahead.lerp(new THREE.Vector3(motion.x, 0, motion.z).multiplyScalar(ahead).clampLength(0, 6), toward(2.5, delta))

        if(!this.going)
            return
        if(this.finished)
        {
            pilot.gazeAt = car
            if(!pilot.busy && pilot.at.distanceTo(car) > 6)
                pilot.go(new THREE.Vector3(car.x + 1.8, 3, car.z - 1.8))
            return
        }

        const time = this.circuit.timer.elapsedTime
        while(this.record.length * EVERY <= time)
            this.record.push([ car.x, car.y, car.z ].map((v) => Math.round(v * 100) / 100))

        if(this.run)
        {
            const { places } = this.run, at = Math.min(time / EVERY, places.length - 1.001), i = Math.floor(at), u = at - i, place = pilot.at
            pilot.move = null
            place.set(places[i][0] + (places[i + 1][0] - places[i][0]) * u, places[i][1] + (places[i + 1][1] - places[i][1]) * u + 1.7, places[i][2] + (places[i + 1][2] - places[i][2]) * u)
            const next = places[Math.min(i + 5, places.length - 1)]
            pilot.gazeAt = (this.next ??= new THREE.Vector3()).set(next[0], next[1] + 1.7, next[2])
            pilot.upright = 0.3
            return
        }

        // From gate to gate, always one ahead
        const gate = this.circuit.checkpoints.target
        pilot.gazeAt = car
        if(gate && gate !== this.gateAt && !pilot.busy)
        {
            this.gateAt = gate
            pilot.go(new THREE.Vector3(gate.position.x, gate.position.y + 1.9, gate.position.z))
        }
    }
}
