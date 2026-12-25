import * as THREE from 'three/webgpu'
import { abs, Break, float, Fn, getScreenPosition, getViewPosition, If, interleavedGradientNoise, Loop, max, mix, rtt, screenCoordinate, uniform, uv, vec2, vec3, vec4 } from 'three/tsl'
import { Game } from '../Game.js'
import { unpackNormal } from './buffers.js'
import { environmentBRDF } from '../Materials/surface.js'

/**
 * Light that needs the whole picture: corners that see less of the sky, the last centimeters of a shadow
 * that no shadow map can draw, and reflections of what is on the screen.
 * The first two run at half size. The anti-aliasing after them smooths the noise away.
 */
export class Shading
{
    constructor(scenePass)
    {
        this.game = Game.getInstance()

        this.color = scenePass.getTextureNode('output')
        this.motion = scenePass.getTextureNode('motion')
        this.surface = scenePass.getTextureNode('surface')
        this.depth = scenePass.getTextureNode('depth')

        // The camera of the world. That of the passes only looks at a square
        this.projection = uniform(new THREE.Matrix4())
        this.projectionInverse = uniform(new THREE.Matrix4())
        this.view = uniform(new THREE.Matrix4())
        this.world = uniform(new THREE.Matrix4())
        this.frame = uniform(0)

        this.occlusionRadius = uniform(1.1)
        this.occlusionStrength = uniform(2.4)
        this.contactLength = uniform(0.45)
        this.contactStrength = uniform(0.85)
        this.reflectionLength = uniform(14)
        this.reflectionStrength = uniform(1)

        // Both can be left out when there is no time for them
        this.occlusionPass = rtt(this.getOcclusion(), null, null, { type: THREE.UnsignedByteType, depthBuffer: false, resolutionScale: 0.5 })
        this.reflectionPass = rtt(this.getReflections(), null, null, { type: THREE.HalfFloatType, depthBuffer: false, resolutionScale: 0.5 })
        this.occlusionPass.renderTarget.texture.minFilter = this.occlusionPass.renderTarget.texture.magFilter = THREE.NearestFilter
    }

    update(camera)
    {
        this.projection.value.copy(camera.projectionMatrix)
        this.projectionInverse.value.copy(camera.projectionMatrixInverse)
        this.view.value.copy(camera.matrixWorldInverse)
        this.world.value.copy(camera.matrixWorld)
        this.frame.value = (this.frame.value + 1) % 32
    }

    positionAt(at)
    {
        return getViewPosition(at, this.depth.sample(at).level(0).r, this.projectionInverse)
    }

    noise(shift = 0)
    {
        return interleavedGradientNoise(screenCoordinate.xy.add(this.frame.mul(5.588238)).add(shift)).fract()
    }

    getOcclusion()
    {
        return Fn(() =>
        {
            const at = uv()
            const surface = this.surface.sample(at).level(0).toVar()
            const result = vec2(1).toVar()

            If(surface.z.greaterThan(0.01), () =>
            {
                const position = this.positionAt(at).toVar()
                const normal = this.view.mul(vec4(unpackNormal(surface.xy), 0)).xyz.normalize().toVar()
                const noise = this.noise().toVar()

                // Corners
                const radius = this.occlusionRadius
                const reach = this.projection.element(1).y.mul(radius).div(position.z.negate()).mul(0.5).toVar()
                const aspect = this.projection.element(0).x.div(this.projection.element(1).y)
                const sum = float(0).toVar()
                Loop(10, ({ i }) =>
                {
                    const step = float(i).add(noise).div(10), angle = float(i).mul(2.39996).add(noise.mul(6.2832))
                    const offset = vec2(angle.cos().mul(aspect), angle.sin()).mul(step.mul(step).mul(reach))
                    const towards = this.positionAt(at.add(offset)).sub(position).toVar()
                    const distance2 = towards.dot(towards)
                    const falloff = distance2.div(radius.mul(radius)).oneMinus().max(0)
                    sum.addAssign(towards.dot(normal).sub(0.03).max(0).div(distance2.add(0.02).sqrt()).mul(falloff))
                })
                result.x.assign(sum.mul(this.occlusionStrength).mul(2 / 10).oneMinus().clamp(0, 1))

                // Contact
                const light = this.view.mul(vec4(this.game.lighting.directionUniform, 0)).xyz.normalize().toVar()
                If(normal.dot(light).greaterThan(0.02), () =>
                {
                    const start = position.add(normal.mul(0.025)).toVar()
                    Loop(10, ({ i }) =>
                    {
                        const along = float(i).add(noise).add(0.5).div(10)
                        const point = start.add(light.mul(this.contactLength).mul(along.mul(along))).toVar()
                        const seen = this.positionAt(getScreenPosition(point, this.projection)).z.sub(point.z)
                        If(seen.greaterThan(0.012).and(seen.lessThan(0.35)), () =>
                        {
                            result.y.assign(along.smoothstep(0.4, 1))
                            Break()
                        })
                    })
                })
            })

            return vec4(result, 0, 1)
        })()
    }

    getReflections()
    {
        return Fn(() =>
        {
            const at = uv()
            const surface = this.surface.sample(at).level(0).toVar()
            const result = vec4(0).toVar()
            const smoothness = surface.z.smoothstep(0.42, 0.25).toVar()

            If(surface.z.greaterThan(0.01).and(smoothness.greaterThan(0)), () =>
            {
                const flat = this.view.mul(vec4(unpackNormal(surface.xy), 0)).xyz.normalize()
                const position = this.positionAt(at).add(flat.mul(0.07)).toVar()
                const noise = this.noise(17).toVar(), angle = this.noise(41).mul(6.2832)

                // Rough surfaces scatter
                const spread = vec3(angle.cos(), noise.sub(0.5), angle.sin()).mul(noise.sqrt()).mul(surface.z.mul(surface.z)).mul(0.6)
                const normal = this.view.mul(vec4(unpackNormal(surface.xy).add(spread), 0)).xyz.normalize()
                const ray = position.normalize().reflect(normal).toVar()

                const previous = float(0).toVar(), found = float(0).toVar(), length = float(0).toVar()
                Loop(22, ({ i }) =>
                {
                    const along = float(i).add(noise).add(0.4).div(22)
                    length.assign(this.reflectionLength.mul(along.mul(along)))
                    const point = position.add(ray.mul(length)).toVar()
                    const seen = this.positionAt(getScreenPosition(point, this.projection)).z.sub(point.z)
                    If(seen.greaterThan(0.03).and(seen.lessThan(length.sub(previous).mul(1.6).add(0.35))).and(length.greaterThan(0.12)), () =>
                    {
                        found.assign(1)
                        Break()
                    })
                    previous.assign(length)
                })

                If(found.greaterThan(0.5), () =>
                {
                    // Closer
                    const low = previous.toVar(), high = length.toVar()
                    Loop(4, () =>
                    {
                        const middle = low.add(high).mul(0.5).toVar()
                        const point = position.add(ray.mul(middle)).toVar()
                        const hit = this.positionAt(getScreenPosition(point, this.projection)).z.greaterThan(point.z)
                        high.assign(hit.select(middle, high))
                        low.assign(hit.select(low, middle))
                    })

                    const end = getScreenPosition(position.add(ray.mul(high)), this.projection).toVar()
                    const edge = end.sub(0.5).abs().mul(2)
                    const trust = max(edge.x, edge.y).smoothstep(1, 0.86).mul(high.div(this.reflectionLength).smoothstep(1, 0.6)).mul(smoothness)
                    result.assign(vec4(this.color.sample(end).level(0).rgb.clamp(0, 12).mul(trust), trust))
                })
            })

            return result
        })()
    }

    /** Neighbours of the small picture that belong to the same surface */
    gather(pass, depth)
    {
        const texel = vec2(1).div(vec2(pass.size(0)))
        const sum = vec4(0).toVar(), weights = float(0).toVar()
        for(const [ x, y ] of [ [ -0.5, -0.5 ], [ 0.5, -0.5 ], [ -0.5, 0.5 ], [ 0.5, 0.5 ], [ 0, 0 ] ])
        {
            const at = uv().add(texel.mul(vec2(x, y)).mul(1.5))
            const weight = float(1).div(abs(this.positionAt(at).z.sub(depth)).mul(24).add(0.05))
            sum.addAssign(pass.sample(at).mul(weight))
            weights.addAssign(weight)
        }
        return sum.div(weights)
    }

    /** The whole light: node of the picture before anti-aliasing */
    node({ occlusion = true, reflections = true } = {})
    {
        return Fn(() =>
        {
            const at = uv()
            const color = this.color.sample(at).level(0).rgb.toVar()
            const surface = this.surface.sample(at).level(0).toVar()

            If(surface.z.greaterThan(0.01), () =>
            {
                const facts = this.motion.sample(at).level(0).toVar()
                const position = this.positionAt(at).toVar()

                if(occlusion)
                {
                    // Corners only hide the sky, and contact only the sun
                    const shade = this.gather(this.occlusionPass, position.z).toVar()
                    const sun = facts.z.mul(mix(1, shade.y, this.contactStrength))
                    color.mulAssign(sun.add(facts.z.oneMinus().mul(shade.x)))
                }

                if(reflections)
                {
                    If(surface.z.lessThan(0.42), () =>
                    {
                        const normal = unpackNormal(surface.xy).toVar()
                        const direction = this.world.mul(vec4(position.normalize(), 0)).xyz.toVar()
                        const reflected = this.gather(this.reflectionPass, position.z).toVar()
                        const share = environmentBRDF(vec3(facts.w), surface.z, normal.dot(direction).abs().clamp(0.001, 1))
                        const sky = this.game.environment.specularNode(direction.reflect(normal), surface.z)
                        color.addAssign(reflected.rgb.sub(sky.mul(reflected.a)).mul(share).mul(this.reflectionStrength))
                    })
                }
            })

            return vec4(color.max(0), 1)
        })()
    }
}
