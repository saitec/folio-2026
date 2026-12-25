import { Fn, float, mix, screenCoordinate, uniform, uv, vec3, vec4 } from 'three/tsl'
import { Game } from '../Game.js'

/**
 * What a real lens and film add, in the smallest dose that still can be felt:
 * darker corners, warm lights over cool shades and a little grain. After the last pass of the Hummingbird game.
 */
export const finish = () =>
{
    const game = Game.getInstance()
    const corners = uniform(0.16), grain = uniform(0.035)

    const node = (input) => Fn(() =>
    {
        const color = input.rgb.toVar()

        // The corners of the film
        const centered = uv().sub(0.5).mul(2), radius = centered.dot(centered).mul(0.5)
        color.mulAssign(corners.negate().mul(radius).mul(radius.sqrt()).mul(1.6).exp())

        // Shades lean to blue, lights to gold
        const light = color.dot(vec3(0.2126, 0.7152, 0.0722)).clamp(0, 1)
        color.mulAssign(mix(vec3(0.965, 0.985, 1.06), vec3(1.03, 1.005, 0.965), light.smoothstep(0.1, 0.75)))

        // Grain sits in the middle tones and is new in every picture
        const seed = screenCoordinate.xy.floor().add(game.ticker.elapsedScaledUniform.mul(60).floor().mod(97).mul(vec3(13.1, 7.7, 0).xy))
        const noise = seed.dot(vec3(12.9898, 78.233, 0).xy).sin().mul(43758.5453).fract().sub(0.5)
        color.mulAssign(noise.mul(grain).mul(light.mul(light.oneMinus()).mul(3).add(0.35)).add(1))

        return vec4(color, float(1))
    })()

    return { node, corners, grain }
}
