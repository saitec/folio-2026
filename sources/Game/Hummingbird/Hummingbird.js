import * as THREE from 'three/webgpu'
import { Game } from '../Game.js'
import data from '../../data/hummingbird.js'
import { Bird } from './Bird.js'
import { Flower } from './Flower.js'
import { loadModels } from './models.js'
import { Nest } from './Nest.js'
import { Pilot } from './Pilot.js'
import { Player } from '../Player.js'
import { Pollen } from './Pollen.js'
import { Race } from './Race.js'
import { Voice } from './Voice.js'

const STILL = 1.4           // A car slower than this is no threat
const AWAY = 60             // Farther than this nobody can see it

/**
 * A hummingbird with a nest, a few flowers and nothing to do. It wants nothing from the car:
 * it sits, drinks, and has a look at who comes by. Only on the circuit it still races.
 */
export class Hummingbird
{
    constructor()
    {
        this.game = Game.getInstance()
        this.motion = new THREE.Vector3()       // Of the car, per second
        this.rest = 0                           // Seconds until it does something else
        this.met = false                        // Has it greeted this visitor?
        this.ready = loadModels().then((models) => this.start(models))
        this.ready.catch((error) => console.error('Hummingbird >', error))
    }

    start(models)
    {
        const ground = ([ x, z ]) => new THREE.Vector3(x, 0, z)
        this.nest = new Nest(ground(data.nest.position))
        this.flowers = data.flowers.map((flower) => new Flower(models, ground(flower.position), flower.yaw))
        for(const flower of this.flowers)
            flower.bloom(true)

        this.bird = new Bird(models)
        this.bird.fire.value = 1.2
        this.bird.wings = 0
        this.voice = new Voice(this.bird)
        this.pilot = new Pilot(this.bird, this.voice)
        this.pollen = new Pollen()
        this.goHome()
        this.race = new Race(this)

        this.game.inputs.events.on('honk', (action) => { if(action.active) this.startle() })
        this.game.ticker.events.on('tick', () => this.update(), 9)
    }

    get car()
    {
        return this.game.player.position
    }

    /** Back in the nest at once. Nobody sees it, as this only happens far away from it. */
    goHome()
    {
        const { bird, nest, pilot } = this
        bird.position.copy(nest.seat)
        pilot.move = null
        pilot.gazeAt = null
        this.sit()
        this.rest = 5
    }

    sit()
    {
        this.pilot.sit(() => ({ position: this.nest.seat, yaw: 0.9, pitch: 0.15 }))
    }

    update()
    {
        const { game, bird, pilot, car, race } = this
        const delta = Math.min(game.ticker.delta, 0.05) * game.time.scale / game.time.defaultScale
        this.motion.copy(game.physicalVehicle.velocity).divideScalar(Math.max(game.ticker.deltaScaled, 0.001))
        this.pollen.update(delta)

        const away = race.active ? 0 : car.distanceTo(this.nest.seat)
        bird.visible = away < AWAY
        if(!bird.visible)
        {
            this.met = false
            return
        }

        if(race.active)
            race.update(delta)
        else
            this.chill(delta, away)

        pilot.update(delta)
        bird.update(delta)
        this.shed()
        for(const flower of this.flowers)
            flower.update(delta, car)
    }

    chill(delta, away)
    {
        const { car, pilot, bird, nest, voice, game } = this
        const near = away < 13, still = game.physicalVehicle.xzSpeed < STILL
        const isHere = near && game.reveal.step >= 2 && game.player.state !== Player.STATE_LOCKED

        pilot.upright = 0.85
        if(isHere && !this.met)
        {
            this.met = true
            this.rest = Math.min(this.rest, 1.2)
            voice.greet()
            game.achievements.setProgress('hummingbird', 1)
        }

        // Too close is too close
        if(!pilot.busy && !still && bird.position.distanceTo(car) < 2.6)
            return this.startle()

        this.rest -= delta
        if(!pilot.seat)
            pilot.gazeAt = near && Math.sin(game.ticker.elapsed * 0.7) > - 0.2 ? car : this.drinksAt?.nectar ?? nest.seat
        else
            pilot.gazeAt = near ? car : null
        if(pilot.busy || this.rest > 0)
            return

        // What next? Mostly a flower, then the nest, and sometimes who has come and waits
        const chance = Math.random()
        if(isHere && still && chance < 0.3)
        {
            const angle = Math.atan2(bird.position.z - car.z, bird.position.x - car.x) + (Math.random() - 0.5)
            this.drinksAt = null
            pilot.go(new THREE.Vector3(car.x + Math.cos(angle) * 2.4, 2 + Math.random() * 0.5, car.z + Math.sin(angle) * 2.4))
            this.rest = 2.5 + Math.random() * 2
        }
        else if(!pilot.seat && chance > 0.72)
        {
            this.drinksAt = null
            pilot.go(nest.seat.clone().setY(nest.seat.y + 0.7), { quick: 0.8, onArrive: () => pilot.go(nest.seat, { quick: 0.6, onArrive: () => this.sit() }) })
            this.rest = 7 + Math.random() * 6
        }
        else
        {
            const others = this.flowers.filter((flower) => flower !== this.drinksAt), flower = others[Math.floor(Math.random() * others.length)]
            this.drinksAt = flower
            pilot.go(flower.hover, { face: flower.face, onArrive: () => pilot.go(flower.drink, { quick: 0.7, face: flower.face, onArrive: () =>
            {
                voice.sip()
                this.pollen.burst(flower.mouth, 6)
            } }) })
            this.rest = 3 + Math.random() * 4
        }
    }

    /** It loses a little gold on its way */
    shed()
    {
        this.shedAt ??= this.bird.position.clone()
        if(this.bird.position.distanceTo(this.shedAt) < 0.75)
            return
        this.shedAt.copy(this.bird.position)
        if(this.bird.wings > 0.8)
            this.pollen.shed(this.bird.position, 5)
    }

    startle()
    {
        const { pilot, bird, car, nest } = this
        if(!bird.visible || this.race.active || pilot.busy || bird.position.distanceTo(car) > 9)
            return
        this.drinksAt = null
        this.voice.scold()
        pilot.go(nest.seat.clone().add(new THREE.Vector3(0.3, 1.6, - 0.3)), { quick: 1.6 })
        this.rest = 2.5
    }
}
