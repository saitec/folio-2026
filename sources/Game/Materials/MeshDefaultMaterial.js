import * as THREE from 'three/webgpu'
import { Game } from '../Game.js'
import { cameraPosition, color, float, Fn, luminance, mix, normalWorld, positionWorld, property, vec2, vec3, vec4 } from 'three/tsl'
import { bend, detailNode, environmentBRDF, schlick, sunBRDF, SURFACES } from './surface.js'
import { leave, motionNode, packNormal } from '../Passes/buffers.js'

/**
 * Everything solid in this world.
 * Metal and roughness, lit by the sun (GGX, with its shadow), by the sky (HDRIs, see Environment) and by the ground nearby.
 * `surface` picks a set of values of SURFACES, and every value can be given on its own as a number or a node.
 */
export class MeshDefaultMaterial extends THREE.MeshLambertNodeMaterial
{
    static revealDiscardNodeBuilder = (game, outputColor) =>
    {
        return Fn(([ outputColor ]) =>
        {
            const distanceToCenter = positionWorld.xz.sub(game.reveal.position2Uniform).length()
            distanceToCenter.greaterThan(game.reveal.distance).discard()

            const revealMix = distanceToCenter.step(game.reveal.distance.sub(game.reveal.thickness))
            // const revealMix = game.reveal.distance.sub(distanceToCenter).oneMinus().max(0).pow(4)
            const revealColor = game.reveal.color.mul(game.reveal.intensity)
            return mix(outputColor.rgb, revealColor, revealMix)
        })(outputColor)
    }
    
    constructor(parameters = {})
    {
        super()

        this.game = Game.getInstance()
        const { lighting, environment, localLights, water, fog } = this.game

        this.depthWrite = parameters.depthWrite ?? true
        this.depthTest = parameters.depthTest ?? true
        this.side = parameters.side ?? THREE.FrontSide
        this.wireframe = parameters.wireframe ?? false
        this.transparent = parameters.transparent ?? false
        this.shadowSide = parameters.shadowSide ?? THREE.FrontSide

        this.hasCoreShadows = parameters.hasCoreShadows ?? true
        this.hasDropShadows = parameters.hasDropShadows ?? true
        this.hasLightBounce = parameters.hasLightBounce ?? true
        this.hasFog = parameters.hasFog ?? true
        this.hasWater = parameters.hasWater ?? true
        this.hasReveal = parameters.hasReveal ?? true

        const surface = { ...SURFACES.plaster, detail: null, ...SURFACES[parameters.surface], ...parameters }
        this._roughnessNode = float(surface.roughness)
        this._metalnessNode = float(surface.metalness)
        this._translucencyNode = float(surface.translucency ?? 0)
        this._detailStrengthNode = float(surface.detailStrength)
        this.hasDetail = surface.detail !== null
        this.hasClearcoat = !!surface.clearcoat

        this._colorNode = parameters.colorNode ?? color(0xffffff)
        this._normalNode = parameters.normalNode ?? normalWorld
        this._alphaNode = parameters.alphaNode ?? float(1)
        this._shadowNode = parameters.shadowNode ?? float(0)
        this.alphaTest = parameters.alphaTest ?? 0.1

        this.normalNode = this._normalNode // Get rid of warning
        
        /**
         * Shadow catcher
         * Catch shadow as a float and remove it from initial pipeline
         */
        const catchedShadow = float(1).toVar()

        if(this.hasDropShadows)
        {
            this.receivedShadowNode = Fn(([ shadow ]) => 
            {
                catchedShadow.mulAssign(shadow.r)
                return float(1)
            })
        }

        /**
         * What the passes after this one want to know: normal and roughness, share of the sun in the light, reflectance
         */
        const facts = property('vec4', 'surfaceFacts')
        const lightFacts = property('vec2', 'surfaceLightFacts')

        /**
         * Output node
         */
        this.outputNode = Fn(() =>
        {
            // Alpha test discard
            this._alphaNode.lessThan(this.alphaTest).discard()

            const albedo = vec3(this._colorNode).toVar()
            const roughness = this._roughnessNode.toVar()
            const view = cameraPosition.sub(positionWorld).normalize().toVar()
            const normal = vec3(this._normalNode).normalize().toVar()

            // Both sides of thin things look at the camera
            if(this.side === THREE.DoubleSide || this.side === THREE.BackSide)
                normal.mulAssign(normal.dot(view).lessThan(0).select(-1, 1))

            const smoothNormal = normal.toVar()

            // Grain, scratches, pores
            if(this.hasDetail)
            {
                const { node, position } = detailNode(surface.detail)
                const detail = node().toVar()
                const strength = this._detailStrengthNode.mul(environment.detailStrength).toVar()
                normal.assign(bend(normal, position, detail.xyz.mul(strength)))
                roughness.addAssign(detail.w.sub(0.5).mul(strength).mul(0.7))
                albedo.mulAssign(detail.w.sub(0.5).mul(strength).mul(-0.5).add(1))
            }

            // Rain makes what looks up darker and smoother
            const wet = environment.wetness.mul(normal.y.smoothstep(0.2, 0.9)).toVar()
            roughness.mulAssign(wet.mul(0.6).oneMinus())
            albedo.mulAssign(wet.mul(0.35).oneMinus())
            roughness.assign(roughness.clamp(0.04, 1))

            // Foam where the water ends
            if(this.hasWater)
            {
                const nearWaterSurface = positionWorld.y.sub(water.surfaceElevationUniform).abs().greaterThan(water.surfaceThicknessUniform)
                albedo.assign(nearWaterSurface.select(albedo, vec3(1)))
            }

            const metalness = this._metalnessNode
            const matte = albedo.mul(metalness.oneMinus()).toVar()
            const f0 = mix(vec3(0.04), albedo, metalness).toVar()

            // Sun
            const light = lighting.directionUniform
            const sun = lighting.colorUniform.mul(lighting.intensityUniform)
            const nDotV = normal.dot(view).abs().clamp(0.001, 1).toVar()
            const nDotL = (this.hasCoreShadows ? normal.dot(light).clamp(0, 1) : float(0.8)).toVar()
            const visible = (this.hasDropShadows ? catchedShadow : float(1)).mul(this._shadowNode.clamp(0, 1).oneMinus()).toVar()
            const halfway = view.add(light).normalize().toVar()
            const nDotH = normal.dot(halfway).clamp(0, 1), fresnel = schlick(f0, view.dot(halfway).clamp(0, 1))

            const direct = matte.mul(nDotL).toVar()
            direct.addAssign(fresnel.mul(sunBRDF(nDotL, nDotV, nDotH, roughness)).mul(nDotL))
            
            // Sun that comes through thin things
            if(surface.translucency)
            {
                const through = normal.dot(light).negate().clamp(0, 1).mul(0.6).add(view.dot(light).negate().clamp(0, 1).pow(3))
                direct.addAssign(matte.mul(vec3(1.15, 1.1, 0.6)).mul(through).mul(this._translucencyNode))
            }

            // Sky
            const open = this._shadowNode.clamp(0, 1).mul(-0.6).add(1).toVar()
            const reflected = view.negate().reflect(normal).toVar()
            const ambient = matte.mul(environment.diffuseNode(normal)).toVar()

            // Ground nearby, in the light of the sun and of the sky
            if(this.hasLightBounce)
            {
                const orientation = smoothNormal.y.negate().smoothstep(lighting.lightBounceEdgeLow, lighting.lightBounceEdgeHigh)
                const distance = lighting.lightBounceDistance.sub(positionWorld.y.max(0)).div(lighting.lightBounceDistance).max(0)
                const { terrain } = this.game
                const ground = terrain.colorNode(terrain.terrainNode(positionWorld.xz))
                const groundLight = sun.mul(light.y.max(0)).mul(visible.mul(0.6).add(0.4)).add(environment.tint)
                ambient.addAssign(matte.mul(ground).mul(groundLight).mul(orientation).mul(distance.mul(distance)).mul(lighting.lightBounceMultiplier))
            }

            ambient.addAssign(environment.specularNode(reflected, roughness).mul(environmentBRDF(f0, roughness, nDotV)))
            ambient.mulAssign(open)

            // Lamps and headlights
            ambient.addAssign(matte.mul(localLights.node(positionWorld, normal)))

            // Clear coat of car paint: a second, thin and smooth surface above
            if(this.hasClearcoat)
            {
                const coatView = smoothNormal.dot(view).abs().clamp(0.001, 1)
                const coat = schlick(float(0.04), coatView).toVar()
                const coatLight = smoothNormal.dot(light).clamp(0, 1)
                direct.mulAssign(coat.oneMinus())
                ambient.mulAssign(coat.oneMinus())
                direct.addAssign(sunBRDF(coatLight, coatView, smoothNormal.dot(halfway).clamp(0, 1), float(0.12)).mul(coatLight).mul(0.05))
                ambient.addAssign(environment.specularNode(view.negate().reflect(smoothNormal), float(0.08)).mul(coat))
                roughness.assign(0.1)
                normal.assign(smoothNormal)
            }

            direct.mulAssign(sun.mul(visible))

            const outputColor = direct.add(ambient).toVar()
            const share = luminance(direct).div(luminance(outputColor).max(0.0001)).toVar()

            // Fog
            if(this.hasFog)
            {
                outputColor.assign(mix(outputColor, fog.color, fog.strength))
                share.mulAssign(fog.strength.oneMinus())
            }

            // Reveal
            if(this.hasReveal)
                outputColor.assign(MeshDefaultMaterial.revealDiscardNodeBuilder(this.game, outputColor))

            // Facts
            facts.assign(vec4(packNormal(normal), roughness, this.transparent ? this._alphaNode.greaterThan(0.5).select(1, 0) : 1))
            lightFacts.assign(vec2(share, luminance(f0)))

            // Output
            return vec4(outputColor, this._alphaNode)
        })()

        leave(this, { motion: vec4(motionNode, lightFacts), surface: facts })
    }
}
