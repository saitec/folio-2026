import * as THREE from 'three/webgpu'
import { Game } from '../Game.js'
import { cameraPosition, color, float, Fn, hash, max, mix, positionWorld, property, screenUV, texture, uniform, vec2, vec3, vec4, viewportSharedTexture } from 'three/tsl'
import { lerp, remap, remapClamp } from '../utilities/maths.js'
import { MeshDefaultMaterial } from '../Materials/MeshDefaultMaterial.js'
import { schlick, sunBRDF } from '../Materials/surface.js'
import { packNormal } from '../Passes/buffers.js'

export class WaterSurface
{
    constructor()
    {
        this.game = Game.getInstance()

        this.hasRipples = false
        this.hasIce = false
        this.hasSplashes = false

        // Debug
        if(this.game.debug.active)
        {
            this.debugPanel = this.game.debug.panel.addFolder({
                title: '🌊 Water surface',
                expanded: false,
            })

            this.ripplesDebugPanel = this.debugPanel.addFolder({
                title: 'Ripples',
                expanded: true,
            })

            this.iceDebugPanel = this.debugPanel.addFolder({
                title: 'Ice',
                expanded: true,
            })

            this.splashesDebugPanel = this.debugPanel.addFolder({
                title: 'Splashes',
                expanded: true,
            })

            this.shoreDebugPanel = this.debugPanel.addFolder({
                title: 'shore',
                expanded: true,
            })

            this.waterDebugPanel = this.debugPanel.addFolder({
                title: 'water',
                expanded: true,
            })
        }

        this.setGeometry()
        this.setNodes()
        this.setMaterial()
        this.setMesh()
        this.setIce()

        this.game.ticker.events.on('tick', () =>
        {
            this.update()
        }, 10)
    }

    setGeometry()
    {
        this.geometry = new THREE.PlaneGeometry(1, 1, 1, 1)
        this.geometry.rotateX(- Math.PI * 0.5)
    }

    setNodes()
    {
        /**
         * Ripples
         */
        this.ripplesRatio = uniform(1)
        const ripplesSlopeFrequency = uniform(10)
        const ripplesNoiseFrequency = uniform(0.1)
        const ripplesNoiseOffset = uniform(0.345)

        this.ripplesRatioBinding = this.game.debug.addManualBinding(
            this.ripplesDebugPanel,
            this.ripplesRatio,
            'value',
            { label: 'ripplesRatio', min: 0, max: 1, step: 0.001 },
            () =>
            {
                return remapClamp(this.game.weather.temperature.value, 0, -3, 1, 0)
            }
        )

        const ripplesNode = Fn(([terrainData]) =>
        {           
            const baseRipple = terrainData.b.add(this.game.wind.localTime.mul(0.5)).mul(ripplesSlopeFrequency)
            const rippleIndex = baseRipple.floor()

            const ripplesNoise = texture(
                this.game.noises.perlin,
                positionWorld.xz.add(rippleIndex.div(ripplesNoiseOffset)).mul(ripplesNoiseFrequency)
            ).r
            
            const ripples = terrainData.b
                .add(this.game.wind.localTime.mul(0.5))
                .mul(ripplesSlopeFrequency)
                .mod(1)
                .sub(terrainData.b.remap(0, 1, -0.3, 1).oneMinus())
                .add(ripplesNoise)

            ripples.assign(this.ripplesRatio.remap(0, 1, -1, -0.4).step(ripples))

            return ripples
        })

        // Debug
        if(this.game.debug.active)
        {
            this.ripplesDebugPanel.addBinding(ripplesSlopeFrequency, 'value', { label: 'ripplesSlopeFrequency', min: 0, max: 50, step: 0.01 })
            this.ripplesDebugPanel.addBinding(ripplesNoiseFrequency, 'value', { label: 'ripplesNoiseFrequency', min: 0, max: 1, step: 0.01 })
            this.ripplesDebugPanel.addBinding(ripplesNoiseOffset, 'value', { label: 'ripplesNoiseOffset', min: 0, max: 1, step: 0.001 })
        }

        /**
         * Ice
         */
        this.iceRatio = uniform(0)
        const iceNoiseFrequency = uniform(0.3)

        this.iceRatioBinding = this.game.debug.addManualBinding(
            this.iceDebugPanel,
            this.iceRatio,
            'value',
            { label: 'iceRatio', min: 0, max: 1, step: 0.001 },
            () =>
            {
                return remapClamp(this.game.weather.temperature.value, 0, -5, 0, 1)
            }
        )

        const iceNode = Fn(([terrainData]) =>
        {
            const iceVoronoi = texture(
                this.game.noises.voronoi,
                positionWorld.xz.mul(iceNoiseFrequency)
            ).g

            const ice = terrainData.b.remapClamp(0, this.iceRatio, 0, 1).toVar()
            ice.assign(iceVoronoi.step(ice))

            return ice
        })

        // Debug
        if(this.game.debug.active)
        {
            this.iceDebugPanel.addBinding(iceNoiseFrequency, 'value', { label: 'iceNoiseFrequency', min: 0, max: 1, step: 0.01 })
        }

        /**
         * Splashes
         */
        this.splashesRatio = uniform(0)
        const splashesNoiseFrequency = uniform(0.33)
        const splashesTimeFrequency = uniform(6)
        const splashesThickness = uniform(0.3)
        const splashesEdgeAttenuationLow = uniform(0.14)
        const splashesEdgeAttenuationHigh = uniform(1)

        this.splashesRatioBinding = this.game.debug.addManualBinding(
            this.splashesDebugPanel,
            this.splashesRatio,
            'value',
            { label: 'splashesRatio', min: 0, max: 1, step: 0.001 },
            () =>
            {
                return Math.pow(this.game.weather.rain.value, 2)
            }
        )

        const splashesNode = Fn(() =>
        {
            // Noises
            const splashesVoronoi = texture(
                this.game.noises.voronoi,
                positionWorld.xz.mul(splashesNoiseFrequency)
            )
            const splashPerlin = texture(
                this.game.noises.perlin,
                positionWorld.xz.mul(splashesNoiseFrequency.mul(0.25))
            ).r

            // Base
            const splash = splashesVoronoi.r

            // Time
            const splashTimeRandom = hash(splashesVoronoi.b.mul(123456)).add(splashPerlin)
            const splashTime = this.game.wind.localTime.mul(splashesTimeFrequency).add(splashTimeRandom)
            splash.assign(splash.sub(splashTime).mod(1))
            
            // Thickness
            const edgeMutliplier = splashesVoronoi.g.remapClamp(splashesEdgeAttenuationLow, splashesEdgeAttenuationHigh, 0, 1)
            const thickness = splashesThickness.mul(edgeMutliplier)
            splash.assign(splash.step(thickness).oneMinus())
            
            // Visibility
            const splashVisibilityRandom = hash(splashesVoronoi.b.mul(654321))
            const visible = splashVisibilityRandom.add(splashPerlin).mod(1)
            visible.assign(this.splashesRatio.step(visible))
            splash.assign(splash.mul(visible))
            
            return splash
        })

        // Debug
        if(this.game.debug.active)
        {
            this.splashesDebugPanel.addBinding(splashesNoiseFrequency, 'value', { label: 'splashesNoiseFrequency', min: 0, max: 1, step: 0.01 })
            this.splashesDebugPanel.addBinding(splashesTimeFrequency, 'value', { label: 'splashesTimeFrequency', min: 0, max: 100, step: 0.1 })
            this.splashesDebugPanel.addBinding(splashesThickness, 'value', { label: 'splashesThickness', min: 0, max: 1, step: 0.01 })
            this.splashesDebugPanel.addBinding(splashesEdgeAttenuationLow, 'value', { label: 'splashesEdgeAttenuationLow', min: 0, max: 1, step: 0.01 })
            this.splashesDebugPanel.addBinding(splashesEdgeAttenuationHigh, 'value', { label: 'splashesEdgeAttenuationHigh', min: 0, max: 1, step: 0.01 })
        }

        /**
         * Shore
         */
        const shoreEdge = uniform(0.17)
        
        const shoreNode = Fn(([terrainData]) =>
        {
            return shoreEdge.step(terrainData.b)
        })

        // Debug
        if(this.game.debug.active)
        {
            this.shoreDebugPanel.addBinding(shoreEdge, 'value', { label: 'shoreEdge', min: 0, max: 0.3, step: 0.001 })
        }

        /**
         * Details mask
         */
        this.detailsMask = () =>
        {
            return Fn(() =>
            {
                // Terrain data
                // const terrainUv = this.game.terrain.worldPositionToUvNode(positionWorld.xz)
                const terrainData = this.game.terrain.terrainNode(positionWorld.xz)
                const value = float(0)

                // Ripples
                if(this.hasRipples)
                    value.assign(max(value, ripplesNode(terrainData)))

                // Ice
                if(this.hasIce)
                    value.assign(max(value, iceNode(terrainData)))
            
                // Splashes
                if(this.hasSplashes)
                    value.assign(max(value, splashesNode()))

                // Shore
                value.assign(max(value, shoreNode(terrainData)))

                return value
            })()
        }

        /**
         * Water between the foam
         */
        this.wavesFrequency = uniform(0.16)
        this.wavesStrength = uniform(0.045)
        this.refraction = uniform(0.02)
        this.clarity = uniform(1.9)

        // Waves run in two directions, and lie still under the ice
        const wavesNode = Fn(() =>
        {
            const time = this.game.wind.localTime, position = positionWorld.xz.mul(this.wavesFrequency)
            const height = (at) => texture(this.game.noises.perlin, at.add(vec2(time.mul(0.045), time.mul(0.02)))).r.add(texture(this.game.noises.perlin, at.mul(2.3).sub(vec2(time.mul(0.03), time.mul(0.07)))).r.mul(0.5))
            const step = 0.02
            const here = height(position).toVar()
            const slope = vec2(height(position.add(vec2(step, 0))).sub(here), height(position.add(vec2(0, step))).sub(here))
            const strength = this.wavesStrength.mul(this.iceRatio.oneMinus()).mul(this.splashesRatio.add(1))
            return vec3(slope.x.div(step).mul(strength).negate(), 1, slope.y.div(step).mul(strength).negate()).normalize()
        })

        this.waterNode = (facts, lightFacts) => Fn(() =>
        {
            const { lighting, environment, fog, terrain } = this.game
            const normal = wavesNode().toVar()
            const view = cameraPosition.sub(positionWorld).normalize().toVar()
            const depth = terrain.terrainNode(positionWorld.xz).b.clamp(0, 1).toVar()

            // The ground below, bent by the waves, and the deeper the less of it
            const below = viewportSharedTexture(screenUV.add(normal.xz.mul(this.refraction).mul(depth))).rgb
            const sun = lighting.colorUniform.mul(lighting.intensityUniform)
            const light = sun.mul(lighting.directionUniform.y).add(environment.tint)
            const through = vec3(1.6, 0.42, 0.3).mul(depth.mul(this.clarity).negate()).exp()
            const body = vec3(0.008, 0.065, 0.075).mul(light)
            const water = mix(body, below, through).toVar()

            // The sky above
            const roughness = float(0.06)
            const cosine = normal.dot(view).clamp(0.001, 1).toVar(), reflectance = schlick(float(0.02), cosine).toVar()
            water.assign(mix(water, environment.specularNode(view.negate().reflect(normal), roughness), reflectance))

            // The sun on it
            const halfway = view.add(lighting.directionUniform).normalize(), nDotL = normal.dot(lighting.directionUniform).clamp(0, 1)
            const glint = sun.mul(sunBRDF(nDotL, cosine, normal.dot(halfway).clamp(0, 1), float(0.16))).mul(nDotL).mul(0.03)
            water.addAssign(glint)

            facts.assign(vec4(packNormal(normal), roughness, 1))
            lightFacts.assign(vec2(0, 0.02))

            return MeshDefaultMaterial.revealDiscardNodeBuilder(this.game, mix(water, fog.color, fog.strength))
        })()

        // Debug
        if(this.game.debug.active)
        {
            this.waterDebugPanel.addBinding(this.wavesFrequency, 'value', { label: 'wavesFrequency', min: 0, max: 1, step: 0.001 })
            this.waterDebugPanel.addBinding(this.wavesStrength, 'value', { label: 'wavesStrength', min: 0, max: 0.2, step: 0.001 })
            this.waterDebugPanel.addBinding(this.refraction, 'value', { label: 'refraction', min: 0, max: 0.1, step: 0.001 })
            this.waterDebugPanel.addBinding(this.clarity, 'value', { label: 'clarity', min: 0, max: 6, step: 0.01 })
        }
    }

    setMaterial()
    {
        const foam = this.detailsMask()
        const material = new MeshDefaultMaterial({
            // Reflections and contact shadows have to find the surface
            depthWrite: true,
            colorNode: color(0xffffff),
            alphaNode: foam,
            alphaTest: 0,
            roughness: 0.55,
            hasCoreShadows: false,
            hasDropShadows: true,
            hasLightBounce: false,
            hasFog: true,
            hasWater: false,
            transparent: true
        })

        const foamOutput = material.outputNode
        const facts = property('vec4', 'surfaceFacts'), lightFacts = property('vec2', 'surfaceLightFacts')
        const water = this.waterNode(facts, lightFacts)
        material.outputNode = Fn(() =>
        {
            const surface = foamOutput.toVar(), foamFacts = facts.toVar(), foamLight = lightFacts.toVar()
            const cover = foam.smoothstep(0.4, 0.6).toVar()
            const result = mix(water, surface.rgb, cover)
            facts.assign(vec4(mix(facts, foamFacts, cover).xyz, 1))
            lightFacts.assign(mix(lightFacts, foamLight, cover))
            return vec4(result, 1)
        })()

        material.maskShadowNode = this.detailsMask().greaterThan(0.5)

        // Already exist
        if(this.material)
        {
            this.material.dispose()
            this.material = material
            this.mesh.material = this.material
        }

        // Don't exist yet
        else
        {
            this.material = material
        }
    }

    setMesh()
    {
        this.mesh = new THREE.Mesh(this.geometry, this.material)
        
        const halfExtent = this.game.view.optimalArea.radius
        this.mesh.scale.setScalar(halfExtent * 2)

        this.mesh.position.y = this.game.water.surfaceElevation
        this.mesh.castShadow = true
        this.mesh.receiveShadow = true
        // this.mesh.renderOrder = -1
        this.game.scene.children.unshift(this.mesh)

        this.game.viewport.events.on('throttleChange', () =>
        {
            const halfExtent = this.game.view.optimalArea.radius
            this.mesh.scale.setScalar(halfExtent * 2)
        }, 2)
    }

    setIce()
    {
        this.ice = {}

        this.ice.halfThickness = 0.5
        this.ice.physical = this.game.physics.getPhysical({
            type: 'kinematicPositionBased',
            position: new THREE.Vector3(0, this.game.water.surfaceElevation - this.ice.halfThickness, 0),
            frictionRule: 'min',
            friction: 0.02,
            enabled: false,
            colliders:
            [
                { shape: 'cuboid', parameters: [ 256, this.ice.halfThickness, 256 ] },
            ]
        })
    }

    update()
    {
        // Apply weather
        this.ripplesRatioBinding.update()
        this.iceRatioBinding.update()
        this.splashesRatioBinding.update()

        // Mesh
        this.mesh.position.x = this.game.view.optimalArea.position.x
        this.mesh.position.z = this.game.view.optimalArea.position.z
        this.mesh.renderOrder = 1

        // Material
        const hasRipples = this.ripplesRatio.value > 0.0001
        const hasIce = this.iceRatio.value > 0.0001
        const hasSplashes = this.splashesRatio.value > 0.0001

        if(
            hasRipples !== this.hasRipples ||
            hasIce !== this.hasIce ||
            hasSplashes !== this.hasSplashes
        )
        {
            this.hasRipples = hasRipples
            this.hasIce = hasIce
            this.hasSplashes = hasSplashes
            
            this.setMaterial()
        }

        // Ice
        const friction = lerp(0.5, 0.02, this.iceRatio.value)
        this.ice.physical.body.collider(0).setFriction(friction)
        this.ice.physical.body.setNextKinematicTranslation({ x: 0, y: lerp(- 1.5 - this.ice.halfThickness, this.game.water.surfaceElevation - this.ice.halfThickness, this.iceRatio.value), z: 0})

        if(this.iceRatio.value > 0)
        {
            if(!this.ice.physical.body.isEnabled())
            {
                this.game.objects.enable(this.ice)
            }
        }
        else
        {
            if(this.ice.physical.body.isEnabled())
            {
                this.game.objects.disable(this.ice)
            }
        }
    }
}