import * as THREE from 'three/webgpu'
import { clamp, dartEase, dartSeconds, hang, lerp, settle, smooth, toward, wrap } from './flight.js'

const LOOK = 0.16 // Seconds it looks at a place before it goes there

/**
 * Flies the bird: it hangs, darts or sits. The gaze goes first, the body comes after it.
 */
export class Pilot
{
    constructor(bird, voice)
    {
        this.bird = bird
        this.voice = voice
        this.at = bird.position.clone()
        this.way = new THREE.Vector3()
        this.move = null
        this.seat = null
        this.gazeAt = null
        this.since = 9
        this.time = 0
        this.last = this.at.clone()
        this.upright = 0.85
    }

    get busy()
    {
        return this.move !== null
    }

    /** Dart to a place. `to` may be a vector that moves on the way, like the roof of a car. */
    go(to, { onArrive = null, quick = 1, face = null } = {})
    {
        if(this.seat)
        {
            this.at.copy(this.bird.position)
            this.seat = null
        }
        const from = this.at.clone(), distance = from.distanceTo(to)
        this.move = { from, to, t: - LOOK / quick, seconds: dartSeconds(distance) / quick, arc: Math.min(distance * 0.09, 1.1), onArrive, distance, face, loud: distance > 1.5 }
    }

    /** Sit on something: a function that says where and how */
    sit(seat)
    {
        this.move = null
        this.seat = seat
    }

    update(delta)
    {
        const { bird } = this
        this.time += delta
        this.since += delta

        // Sitting, folded up
        if(this.seat)
        {
            const { position, yaw, pitch = 0.45, bank = 0 } = this.seat()
            bird.position.copy(position)
            this.at.copy(position)
            this.last.copy(position)
            bird.yaw += wrap(yaw - bird.yaw) * toward(18, delta)
            bird.pitch = lerp(bird.pitch, pitch, toward(12, delta))
            bird.bank = lerp(bird.bank, bank, toward(12, delta))
            bird.wings = lerp(bird.wings, 0, toward(9, delta))
            if(bird.wings < 0.01)
                bird.wings = 0
            this.gaze(delta, bird.yaw, 0.1)
            return
        }

        bird.wings = lerp(bird.wings, 1, toward(16, delta))
        const place = new THREE.Vector3().copy(this.at)
        let pitch = this.upright, face = null, load = 0

        if(this.move)
        {
            const m = this.move, before = m.t
            m.t += delta
            if(before <= 0 && m.t > 0 && m.loud)
                this.voice?.dart()

            const u = clamp(m.t / m.seconds), e = dartEase(u)
            this.at.lerpVectors(m.from, m.to, e)
            this.at.y += Math.sin(Math.PI * e) * m.arc
            place.copy(this.at)
            this.way.copy(m.to).sub(m.from)

            // Stretched out like an arrow, then upright with the tail open to brake
            const fly = m.t > 0 ? smooth(0, 0.12, u) * (1 - smooth(0.55, 0.85, u)) : 0
            const brake = smooth(0.55, 0.8, u) * (1 - smooth(0.92, 1, u))
            const long = smooth(0.8, 3, m.distance)
            pitch = lerp(lerp(this.upright, 0.12, fly * long), 1.25, brake * long)
            load = brake
            if(m.distance > 0.8)
                face = Math.atan2(- this.way.x, - this.way.z)

            if(u >= 1)
            {
                this.move = null
                this.at.copy(m.to)
                this.since = 0
                this.way.normalize()
                if(m.loud)
                    this.voice?.stop()
                if(m.face !== null)
                    face = m.face
                m.onArrive?.()
            }
        }
        else
        {
            place.addScaledVector(this.way, settle(this.since, 0.4))
        }
        hang(this.time, place)

        // The body turns after the gaze, and leans into its way
        const gaze = this.gazeAt ? Math.atan2(- (this.gazeAt.x - place.x), - (this.gazeAt.z - place.z)) : bird.yaw
        const turn = wrap((face ?? gaze) - bird.yaw)
        bird.yaw += turn * toward(face !== null ? 14 : 4, delta)
        const speed = place.distanceTo(this.last) / Math.max(delta, 0.001)
        this.last.copy(place)
        bird.bank = lerp(bird.bank, clamp(turn * 0.5, - 0.7, 0.7) * smooth(0, 6, speed), toward(10, delta))
        bird.pitch = lerp(bird.pitch, pitch, toward(16, delta))
        bird.load = lerp(bird.load, load, toward(12, delta))
        bird.position.copy(place)
        this.gaze(delta, bird.yaw, - 0.1)
    }

    /** Where it looks. The place it flies to always wins. */
    gaze(delta, yaw, pitch)
    {
        const { bird } = this, target = this.move ? this.move.to : this.gazeAt
        if(target)
        {
            const dx = target.x - bird.position.x, dy = target.y - bird.position.y, dz = target.z - bird.position.z, flat = Math.hypot(dx, dz)
            if(flat > 0.15)
                yaw = Math.atan2(- dx, - dz)
            pitch = clamp(Math.atan2(dy, Math.max(flat, 0.15)), - 1, 0.8)
        }
        bird.look.set(yaw, pitch)
    }
}
