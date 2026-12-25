/**
 * How a hummingbird moves, after the flight of the Hummingbird game.
 * It never cruises: it hangs still, looks where it wants to go, is there, and swings out.
 */
export const TAU = Math.PI * 2
export const clamp = (v, a = 0, b = 1) => Math.min(Math.max(v, a), b)
export const lerp = (a, b, t) => a + (b - a) * t
export const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t) }
export const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a))

/** Share of the way to go in this step, the same at any frame rate */
export const toward = (rate, delta) => 1 - Math.exp(- rate * delta)

/** Seconds a dart takes over a distance: longer ways take hardly longer */
export const dartSeconds = (distance) => 0.24 + distance * 0.034

/** Most of the way in the first half */
export const dartEase = (t) => smooth(0, 1, Math.pow(clamp(t), 0.62))

/** What is left of the speed after the dead stop */
export const settle = (t, amplitude) => t < 0 ? 0 : amplitude * Math.sin(TAU * 4.2 * t) * Math.exp(- t / 0.16)

/** Never quite still: slow sines that never meet */
export const hang = (t, target) =>
{
    target.x += 0.045 * Math.sin(t * 2.9) + 0.02 * Math.sin(t * 5.3 + 1)
    target.y += 0.06 * Math.sin(t * 3.7) + 0.025 * Math.sin(t * 7.1 + 2)
    target.z += 0.045 * Math.sin(t * 2.3 + 4) + 0.02 * Math.sin(t * 6.1)
    return target
}
