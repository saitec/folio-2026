import { atan, step, exp, float, floor, fract, max, min, mix, screenSize, uniform, vec2, vec3, vec4, viewportUV } from 'three/tsl'

/**
 * Edge glow, after the Apple Intelligence gradient loop:
 * a soft, blurred band of colour hugs the screen's edge, and the gradient
 * slides slowly around it on a loop. No noise, no pulsing: just a calm drift.
 * Only edge pixels get light; the middle of the screen stays untouched.
 */
export function edgeGlow(input, time, { strength = 0.42 } = {})
{
    const glowStrength = uniform(strength)

    const aspect = screenSize.x.div(screenSize.y)
    const uvCentered = viewportUV.sub(0.5)

    // Distance to the screen's rounded edge (a rounded-rectangle SDF), in screen-height units
    const radius = float(0.06)
    const p = vec2(uvCentered.x.mul(aspect), uvCentered.y).abs()
    const q = p.sub(vec2(aspect.mul(0.5), 0.5)).add(radius)
    const outside = max(q, vec2(0)).length().add(min(max(q.x, q.y), 0)).sub(radius)
    const edge = outside.negate().max(0)

    // Where we are around the border, 0..1. Two full gradient loops per lap,
    // a whole number, so the wrap point never shows a seam
    const around = atan(uvCentered.y, uvCentered.x.mul(aspect)).div(Math.PI * 2).add(0.5)
    const t = fract(around.mul(2).sub(time.mul(0.035))).mul(4)

    // Soft blue, lavender, pink, coral, then back to blue
    const c0 = vec3(0.55, 0.65, 1.0)
    const c1 = vec3(0.78, 0.6, 1.0)
    const c2 = vec3(1.0, 0.58, 0.8)
    const c3 = vec3(1.0, 0.6, 0.52)
    const i = floor(t)
    const f = fract(t).smoothstep(0, 1)
    const from = mix(mix(c0, c1, step(1, i)), mix(c2, c3, step(3, i)), step(2, i))
    const to = mix(mix(c1, c2, step(1, i)), mix(c3, c0, step(3, i)), step(2, i))
    const color = mix(from, to, f)

    // One wide blurred haze plus a faint crisp line right at the edge
    const haze = exp(edge.div(0.045).negate()).mul(0.75)
    const line = exp(edge.div(0.006).negate()).mul(0.35)
    const light = haze.add(line)

    // Screen blend, safe on HDR input: above 1 it simply adds nothing
    const glow = color.mul(light).mul(glowStrength).clamp(0, 1)
    const base = input.rgb
    const screened = base.add(glow.mul(vec3(1).sub(base.min(1))))

    return { node: vec4(screened, 1), strength: glowStrength }
}
