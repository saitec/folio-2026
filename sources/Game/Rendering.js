import * as THREE from 'three/webgpu'
import { convertToTexture, pass } from 'three/tsl'
import { bloom } from 'three/addons/tsl/display/BloomNode.js'
import { traa } from 'three/addons/tsl/display/TRAANode.js'
import { Game } from './Game.js'
import { Modals } from './Modals.js'
import { finish } from './Passes/finish.js'
import { Lens } from './Passes/lens.js'
import { Shading } from './Passes/shading.js'
import { sceneMRT, updateMatrices } from './Passes/buffers.js'
import { Inspector } from 'three/addons/inspector/Inspector.js'

export class Rendering
{
    constructor()
    {
        this.game = Game.getInstance()

        if(this.game.debug.active)
        {
            this.debugPanel = this.game.debug.panel.addFolder({
                title: '📸 Rendering',
                expanded: false,
            })
        }
    }

    start()
    {
        this.setStats()

        this.game.ticker.events.on('tick', () =>
        {
            this.render()
        }, 998)

        this.game.viewport.events.on('change', () =>
        {
            this.resize()
        })
    }

    async setRenderer()
    {
        this.renderer = new THREE.WebGPURenderer({
            canvas: this.game.canvasElement,
            powerPreference: 'high-performance',
            forceWebGL: false,
            antialias: !this.game.viewport.isMobile && this.game.viewport.pixelRatio < 2
        })
        this.renderer.setSize(this.game.viewport.width, this.game.viewport.height)
        this.renderer.setPixelRatio(this.game.viewport.pixelRatio)
        this.renderer.sortObjects = false

        this.renderer.domElement.classList.add('experience')
        this.renderer.shadowMap.enabled = true
        // this.renderer.shadowMap.type = THREE.PCFSoftShadowMap
        this.renderer.setOpaqueSort((a, b) =>
        {
            return a.renderOrder - b.renderOrder
        })
        this.renderer.setTransparentSort((a, b) =>
        {
            return a.renderOrder - b.renderOrder
        })

        if(location.hash.match(/inspector/i))
        {
            this.renderer.inspector = new Inspector()
        }

        // Make the renderer control the ticker
        this.renderer.setAnimationLoop((elapsedTime) => { this.game.ticker.update(elapsedTime) })

        return this.renderer
            .init()
    }

    setPostprocessing()
    {
        this.postProcessing = new THREE.RenderPipeline(this.renderer)
        this.lens = new Lens()
        this.finishPass = finish()
        this.graphs = new Map()

        // Quality
        const qualityChange = (level) =>
        {
            if(!this.graphs.has(level))
                this.graphs.set(level, level === 0 ? this.getHighGraph() : this.getLowGraph())

            this.graph = this.graphs.get(level)
            this.postProcessing.outputNode = this.graph.node
            this.postProcessing.needsUpdate = true
        }
        qualityChange(this.game.quality.level)
        this.game.quality.events.on('change', qualityChange)

        this.setGovernor()
        this.setRest()
        this.setPostprocessingDebug()
    }

    /**
     * Behind the open booking pane nobody watches the world: it hardly moves, or not at all where the pane covers
     * everything. That leaves the computer to the calendar.
     */
    setRest()
    {
        this.rest = { active: false, frame: 0, from: 0 }
        this.rest.skips = () =>
        {
            const { modals, viewport } = this.game, { rest } = this
            rest.active = modals.state === Modals.OPEN && modals.current?.name === 'book-time'
            const now = performance.now()
            if(!rest.active)
                rest.from = now
            rest.frame++
            if(now - rest.from < 800)
                return false
            return viewport.width <= 760 || rest.frame % 3 !== 0
        }
    }

    getBloom(input, nMips)
    {
        const bloomPass = bloom(input)
        bloomPass._nMips = nMips
        bloomPass.threshold.value = 1.1
        bloomPass.strength.value = 0.16
        bloomPass.radius.value = 0.5
        bloomPass.smoothWidth.value = 1
        return bloomPass
    }

    /**
     * Scene (light, motion, surface) → corners, contact shadows and reflections → anti-aliasing over time
     * → lens (depth of field and motion blur in one) → bloom → film
     */
    getHighGraph()
    {
        const { scene, view } = this.game
        const scenePass = pass(scene, view.camera, { samples: 0 })
        scenePass.setMRT(sceneMRT())
        scenePass.getTexture('surface').type = THREE.UnsignedByteType

        const depth = scenePass.getTextureNode('depth'), motion = scenePass.getTextureNode('motion')
        const shading = new Shading(scenePass)
        const graph = { scenePass, shading, extras: true }

        graph.build = () =>
        {
            const shaded = convertToTexture(shading.node({ occlusion: true, reflections: graph.extras }))
            const steady = traa(shaded, depth, motion, view.camera)
            const exposed = convertToTexture(this.lens.node(steady.getTextureNode(), depth, motion))
            graph.bloom ??= this.getBloom(exposed, 5)
            graph.bloom.inputNode = exposed
            graph.node = this.finishPass.node(exposed, graph.bloom, { sharpen: true })
            return graph
        }

        return graph.build()
    }

    /** Scene → a little bloom → film. The same light and the same materials */
    getLowGraph()
    {
        const scenePass = pass(this.game.scene, this.game.view.camera)
        const color = scenePass.getTextureNode('output'), bloomPass = this.getBloom(color, 2)
        return { scenePass, bloom: bloomPass, node: this.finishPass.node(color, bloomPass) }
    }

    /**
     * Keeps the game fluent on weaker computers: when frames stay slow, first the resolution goes down,
     * then reflections go, at last the simple picture takes over. Only what helped stays, as a browser can also be slow for other reasons.
     */
    setGovernor()
    {
        this.governor = { active: true, scale: 1, step: 0, slow: 0, time: 0, frames: 0, before: 0, settle: 8 }
        const steps = [
            { scale: 1 },
            { scale: 0.85 },
            { scale: 0.7 },
            { scale: 0.7, extras: false },
            { scale: 0.85, extras: false, level: 1 },
        ]

        this.governor.apply = (step) =>
        {
            this.governor.step = step
            this.governor.scale = steps[step].scale

            // Only takes back a level that it has lowered itself
            const { quality } = this.game, lower = steps[step].level === 1
            if(lower && quality.level === 0)
            {
                this.governor.lowered = true
                quality.changeLevel(1)
            }
            else if(!lower && this.governor.lowered)
            {
                this.governor.lowered = false
                quality.changeLevel(0)
            }
            this.resize()

            const graph = this.graphs.get(0), extras = steps[step].extras ?? true
            if(graph && graph.extras !== extras)
            {
                graph.extras = extras
                graph.build()
                if(this.graph === graph)
                {
                    this.postProcessing.outputNode = graph.node
                    this.postProcessing.needsUpdate = true
                }
            }
        }

        this.governor.update = (delta) =>
        {
            const governor = this.governor
            if(!governor.active || delta > 0.2 || document.hidden || this.rest.active)
                return

            // A new world and new pictures take a moment
            if(governor.settle > 0)
            {
                governor.settle -= delta
                return
            }

            governor.time += delta
            governor.frames++
            if(governor.time < 2.5)
                return

            const average = governor.time / governor.frames
            governor.time = governor.frames = 0

            if(governor.before)
            {
                // Was it any use?
                if(average > governor.before * 0.94)
                {
                    governor.active = false
                    this.governor.apply(governor.step - 1)
                    return
                }
                governor.before = 0
            }

            if(average > 1 / 42 && governor.step < steps.length - 1 && (this.game.quality.level === 0 || governor.step < 2))
            {
                governor.before = average
                governor.settle = 1
                this.governor.apply(governor.step + 1)
            }
        }
    }

    setPostprocessingDebug()
    {
        if(!this.game.debug.active)
            return

        const folder = (title, bindings) =>
        {
            const panel = this.debugPanel.addFolder({ title, expanded: false })
            for(const [ label, node, max ] of bindings)
                panel.addBinding(node, 'value', { label, min: 0, max, step: max / 1000 })
        }

        const { bloom, shading } = this.graph
        folder('bloom', [ [ 'threshold', bloom.threshold, 4 ], [ 'strength', bloom.strength, 2 ], [ 'radius', bloom.radius, 1 ] ])
        folder('lens', [ [ 'strength', this.lens.strength, 4 ], [ 'aperture', this.lens.aperture, 0.1 ], [ 'limit', this.lens.limit, 0.05 ], [ 'motionLimit', this.lens.motionLimit, 0.1 ] ])
        folder('finish', [ 'contrast', 'saturation', 'corners', 'grain', 'sharpness' ].map((name) => [ name, this.finishPass[name], name === 'grain' ? 0.2 : 2 ]))
        if(shading)
            folder('shading', [ [ 'occlusionRadius', shading.occlusionRadius, 3 ], [ 'occlusionStrength', shading.occlusionStrength, 3 ], [ 'contactLength', shading.contactLength, 2 ], [ 'contactStrength', shading.contactStrength, 1 ], [ 'reflectionStrength', shading.reflectionStrength, 1 ] ])
    }

    setStats()
    {
        if(!location.hash.match(/stats/i))
            return
            
        this.stats = {}
        this.stats.feed = {}
        this.stats.update = () =>
        {
            this.stats.feed.drawCalls = this.renderer.info.render.drawCalls.toLocaleString()
            this.stats.feed.triangles = this.renderer.info.render.triangles.toLocaleString()
            this.stats.feed.geometries = this.renderer.info.memory.geometries.toLocaleString()
            this.stats.feed.textures = this.renderer.info.memory.textures.toLocaleString()
        }

        this.stats.update()

        // Debug
        if(this.game.debug.active)
        {
             const debugPanel = this.debugPanel.addFolder({
                title: 'Stats',
                expanded: true,
            })

            for(const feedName in this.stats.feed)
            {
                debugPanel.addBinding(this.stats.feed, feedName, { readonly: true })
            }
        }
    }

    resize()
    {
        this.renderer.setSize(this.game.viewport.width, this.game.viewport.height)
        this.renderer.setPixelRatio(this.game.viewport.pixelRatio * this.governor.scale)
        // A new size empties the canvas
        this.rest.from = performance.now()
    }

    async render()
    {
        const { camera, gaze } = this.game.view, delta = this.game.ticker.delta

        this.governor.update(delta)
        if(this.rest.skips())
            return
        updateMatrices(camera)
        this.graph.shading?.update(camera)
        this.lens.update(camera, camera.position.distanceTo(gaze), delta)
        this.finishPass.exposure.value = this.game.dayCycles.properties.exposure.value

        this.postProcessing.render()

        if(this.stats)
            this.stats.update()

        if(this.game.monitoring?.stats)
        {
            this.game.rendering.renderer.resolveTimestampsAsync(THREE.TimestampQuery.RENDER)
            this.game.monitoring.stats.update()
        }
    }
}