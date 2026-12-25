import { agxToneMapping, Fn, float, max, min, mix, screenCoordinate, uniform, uv, vec2, vec3, vec4 } from 'three/tsl'
import { Game } from '../Game.js'

const luma = (color) => color.dot(vec3(0.2126, 0.7152, 0.0722))

/**
 * From light to a picture: exposure, the response of film (AgX), a grade, and what a real lens and film add
 * in the smallest dose that still can be felt. The last pass, for both qualities.
 */
export const finish = () =>
{
    const game = Game.getInstance()
    const exposure = uniform(1), contrast = uniform(1.4), saturation = uniform(1.3)
    const corners = uniform(0.16), grain = uniform(0.028), sharpness = uniform(0.35)

    const film = (light) =>
    {
        const color = agxToneMapping(light.max(0), exposure).toVar()
        color.assign(color.max(0).pow(contrast).mul(1.1))
        return mix(vec3(luma(color)), color, saturation).clamp(0, 1)
    }

    /** `picture` is a texture node, `glow` the bloom. Sharpens only after an anti-aliasing that softened */
    const node = (picture, glow, { sharpen = false } = {}) => Fn(() =>
    {
        const light = picture.rgb.toVar()

        // Contrast adaptive: less where there is much of it already
        if(sharpen)
        {
            const texel = vec2(1).div(vec2(picture.size(0)))
            const at = (x, y) => picture.sample(uv().add(texel.mul(vec2(x, y)))).level(0).rgb
            const a = at(0, -1).toVar(), b = at(-1, 0).toVar(), c = at(1, 0).toVar(), d = at(0, 1).toVar()
            const low = min(luma(light), min(min(luma(a), luma(b)), min(luma(c), luma(d))))
            const high = max(luma(light), max(max(luma(a), luma(b)), max(luma(c), luma(d)))).toVar()
            const amount = low.div(high.max(0.0001)).clamp(0, 1).sqrt().mul(sharpness).mul(0.25).toVar()
            const edges = a.add(b).add(c).add(d)
            light.assign(light.add(light.mul(4).sub(edges).mul(amount)).clamp(0, high.mul(1.5).add(0.05)))
        }

        light.addAssign(glow.rgb)

        // The corners of the film
        const centered = uv().sub(0.5).mul(2), radius = centered.dot(centered).mul(0.5)
        light.mulAssign(corners.negate().mul(radius).mul(radius.sqrt()).mul(1.6).exp())

        const color = film(light).toVar()

        // Shades lean to blue, lights to gold
        const tone = luma(color).toVar()
        color.mulAssign(mix(vec3(0.965, 0.985, 1.05), vec3(1.025, 1.005, 0.97), tone.smoothstep(0.05, 0.6)))

        // Grain sits in the middle tones and is new in every picture
        const seed = screenCoordinate.xy.floor().add(game.ticker.elapsedScaledUniform.mul(60).floor().mod(97).mul(vec2(13.1, 7.7)))
        const noise = seed.dot(vec2(12.9898, 78.233)).sin().mul(43758.5453).fract().sub(0.5)
        color.mulAssign(noise.mul(grain).mul(tone.mul(tone.oneMinus()).mul(3).add(0.35)).add(1))

        return vec4(color, float(1))
    })()

    return { node, exposure, contrast, saturation, corners, grain, sharpness }
}
