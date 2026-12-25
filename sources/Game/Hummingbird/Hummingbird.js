import * as THREE from 'three/webgpu'
import gsap from 'gsap'
import { Game } from '../Game.js'
import data from '../../data/hummingbird.js'
import { Bird } from './Bird.js'
import { Caption } from './Caption.js'
import { Flower } from './Flower.js'
import { clamp, toward } from './flight.js'
import { loadModels } from './models.js'
import { Nest } from './Nest.js'
import { Pilot } from './Pilot.js'
import { Player } from '../Player.js'
import { Pollen } from './Pollen.js'
import { Race } from './Race.js'
import { Voice } from './Voice.js'

const HEIGHT = 2.7          // How high it flies in front of the car
const STILL = 1.4           // A car slower than this is no threat
const PACE = 2              // gsap runs at double speed in this world

/**
 * A red car follows a hummingbird through the areas and has to get it home before the storm.
 * No score, no arrow, no clock: the bird itself is the way, and its throat shows how far it got.
 */
export class Hummingbird
{
    constructor()
    {
        this.game = Game.getInstance()
        this.state = 'loading'
        this.time = 0           // In this state
        this.count = 0          // Flowers it has drunk from
        this.stormy = false
        this.waits = 0
        this.progressTween = null
        this.motion = new THREE.Vector3()       // Of the car, per second
        this.motionWas = new THREE.Vector3()
        this.ready = loadModels().then((models) => this.start(models))
        this.ready.catch((error) => console.error('Hummingbird >', error))
    }

    start(models)
    {
        this.bird = new Bird(models)
        this.voice = new Voice(this.bird)
        this.pilot = new Pilot(this.bird, this.voice)
        this.pollen = new Pollen()
        this.caption = new Caption()

        const ground = ([ x, z ]) => new THREE.Vector3(x, 0, z)
        this.nest = new Nest(ground(data.nest.position))
        this.flowers = data.flowers.map((flower) => new Flower(models, ground(flower.position), flower.yaw))
        this.ways = data.flowers.map((flower) => measure(flower.way))
        this.wayHome = measure(data.wayHome)

        this.load()
        this.flowers.forEach((flower, i) => { if(i < this.count || this.isHome) flower.bloom(true) })
        this.bird.fire.value = this.glow

        this.pilot.sit(() => ({ position: this.nest.seat, yaw: 0.9, pitch: 0.15 }))
        this.bird.wings = 0
        this.bird.position.copy(this.nest.seat)
        this.set('asleep')
        this.race = new Race(this)

        this.game.inputs.events.on('honk', (action) => { if(action.active) this.startle() })
        this.game.ticker.events.on('tick', () => this.update(), 9)
    }

    /*
     * What stays between two visits
     */
    load()
    {
        let saved = null
        try { saved = JSON.parse(localStorage.getItem('hummingbird')) } catch(error) {}
        this.isHome = saved?.home === true
        // Nobody comes back into the middle of a storm: the last flower is there again
        this.count = this.isHome ? this.flowers.length : clamp(Math.floor(saved?.count) || 0, 0, this.flowers.length - 1)
    }

    save()
    {
        try { localStorage.setItem('hummingbird', JSON.stringify({ count: this.count, home: this.isHome })) } catch(error) {}
    }

    get glow()
    {
        return 0.12 + 0.22 * this.count
    }

    get car()
    {
        return this.game.player.position
    }

    get speed()
    {
        return this.game.physicalVehicle.xzSpeed
    }

    set(state)
    {
        this.state = state
        this.time = 0
        this.waits = 0
        this.done = {}
    }

    /** True once in a state, when its time has come */
    at(seconds, name = seconds)
    {
        if(this.time < seconds || this.done[name])
            return false
        this.done[name] = true
        return true
    }

    update()
    {
        const delta = Math.min(this.game.ticker.delta, 0.05) * this.game.time.scale / this.game.time.defaultScale
        this.time += delta

        this.motionWas.copy(this.motion)
        this.motion.copy(this.game.physicalVehicle.velocity).divideScalar(Math.max(this.game.ticker.deltaScaled, 0.001))

        if(this.race.active)
            this.race.update(delta)
        else
            this[this.state]?.(delta)

        const { dayCycles } = this.game
        if(this.morning && dayCycles.override.progress !== null)
            dayCycles.override.progress = (dayCycles.override.progress + Math.max(0, dayCycles.progressDelta)) % 1

        this.pilot.update(delta)
        this.bird.update(delta)
        this.pollen.update(delta)
        this.shed()
        for(const flower of this.flowers)
            flower.update(delta, this.car)

        // Look through a longer lens when little moves
        const { focus } = this, view = this.game.view
        view.lean.strength += ((focus ? 1 : 0) - view.lean.strength) * toward(focus ? 1.8 : 3, delta)
        if(focus)
            view.lean.target.lerp(focus, view.lean.strength < 0.02 ? 1 : toward(4, delta))
    }

    /** It loses gold on its way, never where it hangs */
    shed()
    {
        this.shedAt ??= this.bird.position.clone()
        if(this.bird.position.distanceTo(this.shedAt) < 0.75)
            return
        this.shedAt.copy(this.bird.position)
        if(this.bird.wings > 0.8 && this.state !== 'free' && !this.stormy)
            this.pollen.shed(this.bird.position, this.race.active ? 5 : 24)
    }

    /*
     * The states
     */
    asleep()
    {
        this.focus = null
        this.pilot.gazeAt = null
        if(this.game.reveal.step < 2 || this.game.player.state === Player.STATE_LOCKED)
            this.time = Math.min(this.time, 0.5)

        const near = this.car.distanceTo(this.nest.seat) < 26
        if(!near)
            return
        // It has a look at who is there before it opens its wings
        if(this.time > 1.6)
            this.pilot.gazeAt = this.car
        if(this.at(2.4))
            this.voice.greet()
        if(this.at(3.2))
        {
            if(this.isHome)
                return this.set('free')
            this.caption.say(this.count ? 'it waited for you.' : 'something small just woke up. follow it.', 5)
            this.set('leads')
        }
    }

    leads()
    {
        const { car, pilot, bird } = this, flower = this.flowers[this.count], way = this.ways[this.count]
        this.focus = null
        pilot.upright = 0.85
        pilot.gazeAt = Math.sin(this.time * 1.1) > 0.35 ? this.waypoint ?? flower.mouth : car
        if(pilot.busy || this.time < this.waits)
            return

        const near = Math.hypot(car.x - flower.position.x, car.z - flower.position.z)
        if(near < 8.5)
        {
            this.set('offers')
            pilot.go(flower.hover, { face: flower.face })
            return
        }

        // A place on the way in front of the car, or in front of its nose when it has lost the way
        const on = way.nearest(car), lead = Math.min(4.6 + this.speed * 0.3, 8)
        const target = new THREE.Vector3()
        if(on.distance < 7)
            way.point(on.along + lead, target)
        else
        {
            way.point(on.along + 2, target).sub(car).setY(0).setLength(5.5).add(car)
        }
        target.y = HEIGHT

        const flat = Math.hypot(bird.position.x - target.x, bird.position.z - target.z), away = Math.hypot(bird.position.x - car.x, bird.position.z - car.z)
        if(flat > 2.6 && (away < 6.5 || away > 11) || !this.done.first)
        {
            this.done.first = true
            this.waypoint = way.point(on.along + lead + 5, new THREE.Vector3())
            this.waypoint.y = HEIGHT
            pilot.go(target)
        }
        // Left alone for long, it comes back and scolds
        if(this.time > 14 && away > 4 && this.speed < 1)
        {
            this.time = 0
            this.voice.call()
        }
    }

    offers()
    {
        const { car, pilot } = this, flower = this.flowers[this.count], near = Math.hypot(car.x - flower.position.x, car.z - flower.position.z)
        this.focus = null
        if(near > 13)
        {
            this.set('leads')
            return
        }
        pilot.gazeAt = Math.floor(this.time / 0.9) % 2 ? flower.mouth : car
        const still = this.speed < STILL && near < 9.5 && this.game.player.state !== Player.STATE_LOCKED
        if(!still)
        {
            this.stillFor = 0
            if(this.time > 1.2 && !this.done.hint && this.count < 2)
            {
                this.done.hint = true
                this.caption.say('stop. let it drink.', 4)
            }
            return
        }
        this.stillFor = (this.stillFor ?? 0) + this.game.ticker.delta
        if(this.stillFor > 0.35 && !pilot.busy)
        {
            this.stillFor = 0
            this.set('drinks')
        }
    }

    drinks(delta)
    {
        const { pilot } = this
        if(this.at(0, 'start'))
            this.drunk = this.flowers[this.count]
        const flower = this.drunk
        this.focus = this.time < 5 && this.speed < 5 ? flower.mouth : null
        this.game.audio.hush.target = this.time < 4.6 ? 0.3 : 1
        this.lens(this.time < 4.6 ? 2.6 : 1, delta)
        pilot.gazeAt = flower.nectar

        if(this.at(0.01))
        {
            pilot.go(flower.drink, { quick: 0.7, face: flower.face })
            pilot.upright = 0.75
            this.pollen.give(flower.nectar)
        }
        for(const beat of [ 0.9, 1.3, 1.7, 2.1 ])
            if(this.at(beat))
                this.voice.sip()
        if(this.at(1.1, 'open'))
        {
            flower.bloom()
            this.voice.pollen()
        }
        if(this.at(1.6, 'burst'))
            this.pollen.burst(flower.mouth)
        if(this.at(2.5))
            this.voice.swallow()
        if(this.at(2.8))
        {
            this.count++
            this.save()
            gsap.to(this.bird.fire, { value: this.glow, duration: 3 })
            this.voice.success()
            // Out backwards, and one look at who has waited
            pilot.go(flower.hover.clone().add(new THREE.Vector3(0.4, 0.9, 0.4)))
            this.game.view.roll.kick(0.15)
        }
        if(this.time > 2.8)
            pilot.gazeAt = this.car
        if(this.time < 4.6)
            return

        this.game.audio.hush.target = 1
        if(this.count >= this.flowers.length)
            return this.set('listens')
        if(this.count === 1)
            this.caption.say('it knows where the next one is.', 4)
        this.set('leads')
    }

    /** The quietest moment comes before the threat: first nothing is heard, then it is announced by ear */
    listens(delta)
    {
        const { pilot, game } = this, sky = this.sky ??= new THREE.Vector3()
        this.focus = this.time < 3.4 ? this.bird.position : null
        this.lens(1, delta)
        game.audio.hush.target = 0
        sky.copy(this.bird.position).add(new THREE.Vector3(- 6, 7, - 6))
        pilot.gazeAt = this.time > 0.8 ? sky : this.car

        if(this.at(0.9))
            this.caption.say('the birds stopped singing.', 3.4)
        if(this.at(1.6))
            this.storm(true)
        if(this.at(3.6))
            game.world.lightnings?.sounds.distant[0].play()
        if(this.at(4.6))
        {
            this.voice.scold()
            this.toRoof(2)
            this.rain()
        }
        if(this.time > 5.6)
        {
            game.audio.hush.target = 1
            this.caption.say('storm. it can’t fly in this. drive it home, gently.', 6)
            this.lay()
            this.set('rides')
        }
    }

    rides()
    {
        this.focus = null
        this.game.audio.hush.target = 1
        const { car, pilot, game } = this

        // What it holds on to
        if(!pilot.seat)
        {
            if(!pilot.busy)
                this.toRoof(1.6)
            return
        }
        this.pilot.gazeAt = this.time % 5 > 3.4 ? this.nest.seat : null

        // A hard hit or a car on its back, and it cannot hold on
        const jolt = this.motionWas.distanceTo(this.motion)
        const teleported = game.player.state === Player.STATE_LOCKED || jolt > 60
        if(!teleported && this.time > 1 && (jolt > 4.5 || game.physicalVehicle.upsideDown.ratio > 0.4))
            return this.fall()

        const home = this.nest.position
        if(Math.hypot(car.x - home.x, car.z - home.z) < 6 && this.speed < STILL)
            this.set('returns')
    }

    fall()
    {
        const { bird, pilot } = this, side = Math.random() * Math.PI * 2
        const place = new THREE.Vector3(bird.position.x + Math.cos(side) * 2.5, 0.55, bird.position.z + Math.sin(side) * 2.5)
        this.voice.scold()
        this.game.view.roll.kick(0.6)
        pilot.go(place, { quick: 0.7 })
        this.fallen = place
        this.caption.say('it fell. stop next to it.', 4)
        this.pollen.burst(bird.position, 14)
        this.set('lies')
    }

    lies()
    {
        const { car, pilot } = this
        pilot.gazeAt = car
        if(this.at(7) || (this.time > 7 && this.time % 6 < 0.03))
            this.voice.call()
        const near = Math.hypot(car.x - this.fallen.x, car.z - this.fallen.z)
        if(this.time > 0.9 && near < 4.5 && this.speed < STILL && this.game.physicalVehicle.upsideDown.ratio < 0.4)
        {
            this.voice.greet()
            this.toRoof(1.6)
            this.set('rides')
        }
    }

    returns(delta)
    {
        const { pilot, nest, game } = this
        this.focus = this.time < 6 ? nest.seat : null
        this.lens(this.time < 6 ? 2.4 : 1, delta)
        if(this.at(0.3))
        {
            const above = nest.seat.clone().add(new THREE.Vector3(0.3, 1.1, 0.3))
            pilot.go(above, { onArrive: () => pilot.go(nest.seat, { quick: 0.6, onArrive: () => pilot.sit(() => ({ position: nest.seat, yaw: 0.9, pitch: 0.15 })) }) })
        }
        pilot.gazeAt = this.time > 2.4 && this.time < 4.4 ? this.car : null
        if(this.at(2.6))
            this.voice.greet()
        if(this.at(2.2, 'storm'))
        {
            this.isHome = true
            this.save()
            this.storm(false)
        }
        if(this.at(3.4))
            this.caption.say('home.', 4)
        if(this.at(4.4, 'achievement'))
            game.achievements.setProgress('hummingbird', 1)
        // Last picture like the first: a nest, a car, morning
        if(this.time > 16)
            this.set('free')
    }

    /** Afterwards it lives here: at the flowers you opened, and with you when you are still */
    free()
    {
        const { pilot, car } = this
        this.focus = null
        pilot.upright = 0.85
        if(pilot.busy || this.time < (this.rest ?? 0))
            return
        this.time = 0
        this.rest = 2.5 + Math.random() * 4

        const flower = this.flowers.filter((_) => _.position.distanceTo(car) < 16).sort((a, b) => a.position.distanceTo(car) - b.position.distanceTo(car))[0]
        const angle = Math.random() * Math.PI * 2
        if(this.speed < 1 && Math.random() < 0.6)
        {
            pilot.gazeAt = car
            pilot.go(new THREE.Vector3(car.x + Math.cos(angle) * 2.6, 2 + Math.random(), car.z + Math.sin(angle) * 2.6))
        }
        else if(flower)
        {
            pilot.gazeAt = flower.nectar
            pilot.go(flower.drink, { face: flower.face, onArrive: () => this.voice.sip() })
        }
        else
        {
            pilot.gazeAt = car
            const { motion } = this
            pilot.go(new THREE.Vector3(car.x + motion.x * 0.8 + Math.cos(angle) * 3, HEIGHT + Math.random(), car.z + motion.z * 0.8 + Math.sin(angle) * 3))
        }
    }

    /*
     * What the states use
     */
    toRoof(quick)
    {
        const { car, pilot, game } = this, roof = new THREE.Vector3(), up = new THREE.Vector3()
        const place = () => roof.set(- 0.35, 1.02, 0).applyQuaternion(game.physicalVehicle.quaternion).add(car)
        const forward = game.physicalVehicle.forward
        place()
        // The place moves on while it flies there
        const follow = () => { if(pilot.move?.to === roof) { place(); requestAnimationFrame(follow) } }
        pilot.go(roof, { quick, onArrive: () => pilot.sit(() =>
        {
            up.set(0, 0, 1).applyQuaternion(game.physicalVehicle.quaternion)
            return { position: place(), yaw: Math.atan2(- forward.x, - forward.z), pitch: 0.12 + Math.asin(clamp(forward.y, - 1, 1)), bank: - Math.asin(clamp(up.y, - 1, 1)) }
        }) })
        follow()
    }

    startle()
    {
        const { pilot, bird, car } = this
        if(bird === undefined || this.race.active || pilot.seat || pilot.busy || bird.position.distanceTo(car) > 9 || ![ 'leads', 'offers', 'free' ].includes(this.state))
            return
        const away = bird.position.clone().sub(car).setY(0).setLength(2.4).add(bird.position)
        away.y += 1
        pilot.go(away, { quick: 1.6 })
        this.voice.scold()
        if(this.state === 'offers')
            this.set('leads')
        this.waits = this.time + 1.4
    }

    /** Gold it has lost on the way here now lights the way back */
    lay()
    {
        const point = new THREE.Vector3()
        for(let along = 2; along < this.wayHome.length; along += 1.7)
        {
            this.wayHome.point(along, point)
            point.y = 0.7
            this.pollen.shed(point, 900, 1.5)
        }
        for(const flower of this.flowers)
            gsap.to(flower.glow, { value: 1.5, duration: 6, overwrite: true })
    }

    lens(strength, delta)
    {
        const pass = this.game.rendering.cheapDOFPass
        if(!this.game.view.cinematic.active)
            pass.strength.value += (strength - pass.strength.value) * toward(3, delta)
    }

    /** The light runs through its arc and never jumps: down into the storm, and through the night into a morning */
    storm(comes, duration = null)
    {
        const { dayCycles, weather } = this.game, { override } = dayCycles
        this.stormy = comes
        this.morning = false
        this.progressTween?.kill()

        // Take over from the real time of day
        if(override.strength === 0 || override.progress === null)
        {
            override.start({ progress: dayCycles.progress }, 0)
            gsap.killTweensOf(override, 'strength')
            override.strength = 1
        }
        const light = { progress: override.progress }
        const goal = comes ? (light.progress > 0.68 ? 1.37 : 0.37) : 1.02
        this.progressTween = gsap.to(light, {
            progress: goal, duration: (duration ?? (comes ? 4.5 : 13)) * PACE, ease: 'sine.inOut',
            onUpdate: () => { override.progress = light.progress % 1 },
            // From there the day goes on as if it had always been morning
            onComplete: () => { this.morning = !comes }
        })
        gsap.to(this.pollen.storm, { value: comes ? 1 : 0, duration: 4 * PACE })
        if(!comes)
        {
            weather.override.end(5 * PACE)
            this.pollen.clear()
            for(const flower of this.flowers)
                gsap.to(flower.glow, { value: 0.5, duration: 10, overwrite: true })
        }
    }

    rain(duration = 4)
    {
        this.game.weather.override.start({ humidity: 1, clouds: 1, electricField: 0.16, wind: 1, temperature: 16 }, duration * PACE)
    }

    /** The race has its own sky. Afterwards the story goes on where it was. */
    resume()
    {
        if(this.stormy)
        {
            this.storm(true, 0.01)
            this.rain(0.01)
        }
        if([ 'rides', 'lies' ].includes(this.state))
        {
            this.set('rides')
            this.toRoof(2)
        }
        else if([ 'asleep', 'leads', 'offers', 'drinks' ].includes(this.state))
            this.set(this.isHome ? 'free' : this.count < this.flowers.length ? 'leads' : 'listens')
    }
}

/** A line of points one can walk along by the meter */
function measure(points)
{
    const sums = [ 0 ]
    for(let i = 1; i < points.length; i++)
        sums.push(sums[i - 1] + Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]))
    const length = sums[sums.length - 1]

    return {
        length,
        point(along, target)
        {
            const s = clamp(along, 0, length)
            let i = 1
            while(i < points.length - 1 && sums[i] < s)
                i++
            const u = (s - sums[i - 1]) / (sums[i] - sums[i - 1])
            return target.set(points[i - 1][0] + (points[i][0] - points[i - 1][0]) * u, 0, points[i - 1][1] + (points[i][1] - points[i - 1][1]) * u)
        },
        nearest({ x, z })
        {
            let best = { distance: Infinity, along: 0 }
            for(let i = 1; i < points.length; i++)
            {
                const [ ax, az ] = points[i - 1], dx = points[i][0] - ax, dz = points[i][1] - az, own = sums[i] - sums[i - 1]
                const u = clamp(((x - ax) * dx + (z - az) * dz) / (own * own)), distance = Math.hypot(ax + dx * u - x, az + dz * u - z)
                if(distance < best.distance)
                    best = { distance, along: sums[i - 1] + own * u }
            }
            return best
        }
    }
}
