import { Game } from './Game.js'

/**
 * Draws everything once, hidden or out of sight, while the loading screen is still there.
 * Through the real passes, so that the shaders are the ones needed later and driving around compiles nothing.
 */
export class PreRenderer
{
    static render()
    {
        const game = Game.getInstance()

        const hidden = [], culled = []
        game.scene.traverse((child) =>
        {
            if(typeof child.userData.preventPreRender !== 'undefined')
                return

            if(child.visible === false)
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

        // Directly, as the pipeline draws the scene only once per tick
        game.rendering.graph.scenePass.updateBefore({ renderer: game.rendering.renderer })

        // Hide back
        for(const child of hidden)
            child.visible = false
        for(const child of culled)
            child.frustumCulled = true
    }
}
