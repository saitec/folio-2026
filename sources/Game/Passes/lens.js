import * as THREE from 'three/webgpu'
import { float, Fn, getViewPosition, If, interleavedGradientNoise, Loop, max, screenCoordinate, uniform, uv, vec2, vec4 } from 'three/tsl'

const SAMPLES = 14

/**
 * One exposure of a real camera: every sample is a ray through another point of the lens, at another moment of the shutter.
 * So depth of field and motion blur come from the same few samples, and a sharp and quiet part of the picture costs only one.
 */
export class Lens
{
    constructor()
    {
        this.strength = uniform(1)          // 0 is sharp all over, 1 the usual lens, more for a longer one
        this.focus = uniform(30)            // Meters
        this.aperture = uniform(0.03)      // Of the height of the picture, for things infinitely far away
        this.limit = uniform(0.011)
        this.shutter = uniform(1)           // Of the time of a frame, see update()
        this.shutterTime = 1 / 60           // Open for a whole frame of a fluent game, half of one at 30 fps
        this.motionLimit = uniform(0.022)
        this.projectionInverse = uniform(new THREE.Matrix4())
        this.frame = uniform(0)
    }

    update(camera, focus, delta)
    {
        this.focus.value = focus
        this.projectionInverse.value.copy(camera.projectionMatrixInverse)
        this.shutter.value = Math.min(1, this.shutterTime / Math.max(delta, 1 / 240))
        this.frame.value = (this.frame.value + 1) % 32
    }

    /** `color` is a texture node of the picture after anti-aliasing */
    node(color, depth, motion)
    {
        const depthAt = (at) => getViewPosition(at, depth.sample(at).level(0).r, this.projectionInverse).z.negate()
        const blurOf = (z) => z.sub(this.focus).div(z).abs().sub(0.035).max(0).mul(this.aperture).mul(this.strength).min(this.limit.mul(this.strength.max(1)))

        return Fn(() =>
        {
            const size = vec2(color.size(0)).toVar(), aspect = vec2(size.y.div(size.x), 1)
            // The anti-aliasing has no neighbours at the very edge and gets it too dark
            const border = vec2(2.5).div(size).toVar(), inside = (at) => at.clamp(border, border.oneMinus())
            const at = inside(uv()).toVar()
            const sharp = color.sample(at).level(0).rgb.toVar()

            const z = depthAt(at).toVar(), blur = blurOf(z).toVar()
            const path = motion.sample(at).level(0).xy.mul(vec2(0.5, -0.5)).div(aspect).mul(this.shutter).toVar()
            const speed = path.length().toVar()
            path.mulAssign(this.motionLimit.div(speed.max(0.00001)).min(1))
            speed.assign(speed.min(this.motionLimit))

            const pixels = max(blur, speed.mul(0.5)).mul(size.y)
            const result = sharp.toVar()

            If(pixels.greaterThan(0.6), () =>
            {
                const noise = interleavedGradientNoise(screenCoordinate.xy.add(this.frame.mul(5.588238))).toVar()
                const sum = sharp.toVar(), weights = float(1).toVar()
                Loop(SAMPLES, ({ i }) =>
                {
                    const index = float(i).add(noise)
                    const angle = float(i).mul(2.39996).add(noise.mul(6.2832))
                    const ring = index.div(SAMPLES).sqrt()
                    const moment = index.mul(0.618034).fract().sub(0.5)
                    const offset = vec2(angle.cos(), angle.sin()).mul(ring).mul(blur).add(path.mul(moment))
                    const there = inside(at.add(offset.mul(aspect))).toVar()

                    // Sharp things in front keep to themselves
                    const zThere = depthAt(there).toVar()
                    const reaches = max(blurOf(zThere).div(ring.mul(blur).add(0.0001)), speed.mul(300)).clamp(0, 1)
                    const weight = zThere.lessThan(z.sub(0.4)).select(reaches, 1)

                    sum.addAssign(color.sample(there).level(0).rgb.mul(weight))
                    weights.addAssign(weight)
                })
                result.assign(sum.div(weights))
            })

            return vec4(result, 1)
        })()
    }
}
