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

        // Only now does time run: nothing ticks in a world that is half built. The renderer controls the ticker
        this.renderer.setAnimationLoop((elapsedTime) => { this.game.ticker.update(elapsedTime) })
    }

    /**
     * The first pictures, in an order in which nothing is done twice: an empty scene sets up the light, its shadow and
     * all passes. Only then the materials come out as they stay, so now they are compiled. Then the world is drawn.
     */
    async warm()
    {
        const { scene } = this.game, hidden = scene.children.filter((child) => child.visible && !child.isLight && !child.isCamera)
        for(const child of hidden)
            child.visible = false

        this.start()
        await new Promise((resolve) => this.game.ticker.wait(2, resolve))
        this.holds = true
        for(const child of hidden)
            child.visible = true
        await this.compile()
        this.holds = false
    }

    /**
     * Hands the materials to the graphics driver all at once, which works on them side by side. Drawn without this,
     * the page stands still for every single one. `everything`: also what is hidden or out of sight.
     */
    async compile(everything = false)
    {
        const { renderer } = this, { scene, view } = this.game, { scenePass } = this.graph
        const hidden = [], culled = []
        if(everything)
            scene.traverse((child) =>
            {
                if(typeof child.userData.preventPreRender !== 'undefined')
                    return
                if(!child.visible)
                {
                    child.visible = true
                    hidden.push(child)
                }
                if(child.frustumCulled)
                {
                    child.frustumCulled = false
                    culled.push(child)
                }
            })

        // As PassNode.compileAsync(). While it works, three leaves the renderer set to this pass whenever it takes a
        // break, so everything drawn in between, and after it, first has to get the renderer back
        const target = renderer.getRenderTarget(), mrt = renderer.getMRT(), size = renderer.getDrawingBufferSize(new THREE.Vector2())
        scenePass.renderTarget.samples = scenePass.options.samples === undefined ? renderer.samples : scenePass.options.samples
        scenePass.setSize(size.width, size.height)
        renderer.setRenderTarget(scenePass.renderTarget)
        renderer.setMRT(scenePass.getMRT())
        const compiled = renderer.compileAsync(scene, view.camera)
        const release = () =>
        {
            renderer.setRenderTarget(target)
            renderer.setMRT(mrt)
        }
        release()
        this.game.ticker.events.on('tick', release, 0)

        for(const child of hidden)
            child.visible = false
        for(const child of culled)
            child.frustumCulled = true

        // Never worth getting stuck for: what is missing is compiled when it is drawn
        const settled = compiled.catch((error) => console.warn('Rendering > compile', error)).then(() =>
        {
            this.game.ticker.events.off('tick', release)
            release()
        })
        await Promise.race([ settled, new Promise((resolve) => setTimeout(resolve, 8000)) ])
    }

    /** Resolves once the pictures come fluently: everything is compiled and on the graphics card. Waits 2.5 s at most */
    async settle()
    {
        const from = performance.now(), frame = () => new Promise((resolve) => requestAnimationFrame(resolve))
        for(let i = 0; i < 3; i++)
            await frame()

        const queue = this.renderer.backend.device?.queue
        if(queue)
            await Promise.race([ queue.onSubmittedWorkDone(), new Promise((resolve) => setTimeout(resolve, 2500)) ])

        let last = await frame(), fluent = 0
        while(fluent < 3 && performance.now() - from < 2500)
        {
            const now = await frame()
            fluent = now - last < 50 ? fluent + 1 : 0
            last = now
        }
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

        if(this.holds)
            return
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