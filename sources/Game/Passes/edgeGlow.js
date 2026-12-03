import { atan, cos, sin, exp, float, max, min, mx_noise_float, screenSize, uniform, vec2, vec3, vec4, viewportUV } from 'three/tsl'

/**
 * Edge glow, after the Apple Intelligence screen glow:
 * light hugs the edge of the screen, its colours drift along the border
 * through a noise-driven hue shift, and it breathes. Only edge pixels get
 * meaningful light; the middle of the screen stays untouched.
 *
 * Tuned to pastel reds: coral, pink, peach and a little lavender.
 */
export function edgeGlow(input, time, { strength = 0.5 } = {})
{
    const glowStrength = uniform(strength)

    const aspect = screenSize.x.div(screenSize.y)
    const uvCentered = viewportUV.sub(0.5)

    // Distance to the screen's rounded edge (a rounded-rectangle SDF), in screen-height units.
    // Rounded corners keep the light from mitering into hard diagonals.
    const radius = float(0.06)
    const p = vec2(uvCentered.x.mul(aspect), uvCentered.y).abs()
    const q = p.sub(vec2(aspect.mul(0.5), 0.5)).add(radius)
    const outside = max(q, vec2(0)).length().add(min(max(q.x, q.y), 0)).sub(radius)
    const edge = outside.negate().max(0)

    // Where we are around the border, 0..1
    const around = atan(uvCentered.y, uvCentered.x.mul(aspect)).div(Math.PI * 2).add(0.5)

    // Slow flowing noise along the border: drives hue and how far the light reaches
    // Noise sampled on a circle, so there is no seam where the angle wraps
    const angle = around.mul(Math.PI * 2)
    const ring = vec2(cos(angle), sin(angle))
    const flow = mx_noise_float(vec3(ring.mul(1.6), time.mul(0.12))).mul(0.5).add(0.5)
    const flowB = mx_noise_float(vec3(ring.mul(0.8).add(7.3), time.mul(0.07).add(4.1))).mul(0.5).add(0.5)

    // Two layers, like stacked blurred strokes: a tight bright one and a wide soft one
    const reach = flowB.mul(0.022).add(0.012)
    const tight = exp(edge.div(reach.mul(0.3)).negate())
    const wide = exp(edge.div(reach.mul(1.3)).negate()).mul(0.45)
    const breath = cos(time.mul(0.6)).mul(0.08).add(0.92)
    const light = tight.add(wide).mul(flow.mul(0.6).add(0.4)).mul(breath)

    // Cosine palette walked by the hue, around coral, pink, peach and lavender
    const hue = time.mul(0.025).add(flow.mul(0.6))
    const tau = Math.PI * 2
    const color = vec3(0.96, 0.5, 0.58).add(
        vec3(0.04, 0.22, 0.26).mul(cos(vec3(hue, hue, hue).mul(tau).add(vec3(0.0, 1.9, 3.6))))
    )

    // Screen blend: lifts the edge without washing out the scene
    const glow = color.mul(light).mul(glowStrength).clamp(0, 1)
    // Screen blend that stays safe on HDR input: above 1 it simply adds nothing
    const base = input.rgb
    const screened = base.add(glow.mul(vec3(1).sub(base.min(1))))

    return { node: vec4(screened, 1), strength: glowStrength }
}
