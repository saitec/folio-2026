import { color, float, mix, positionWorld, rangeFogFactor, screenCoordinate, uniform, vec2, vec3, viewportUV } from 'three/tsl'
import { Game } from './Game.js'
import { isTimeOnly } from './utilities/timeLink.js'

export class Fog
{
    constructor()
    {
        this.game = Game.getInstance()
        
        this.colorA = uniform(color('#ff0000'))
        this.colorB = uniform(color('#0000ff'))
        this.radialCenter = uniform(vec2(0, 0))
        this.radialStart = uniform(0)
        this.radialEnd = uniform(1)

        const colorMix = vec2(viewportUV.xy).sub(this.radialCenter).length().smoothstep(this.radialStart, this.radialEnd)
        // Slim booking site: one calm tone instead of a screen gradient; the edge glow brings the colour
        this.color = isTimeOnly() ? mix(this.colorA, this.colorB, 0.5) : mix(this.colorA, this.colorB, colorMix)
        this.game.scene.backgroundNode = this.color

        this.near = uniform(this.game.view.optimalArea.nearDistance)
        this.far = uniform(this.game.view.optimalArea.farDistance)
        this.strength = rangeFogFactor(this.near, this.far)
        // this.strength = float(1)

        // Slim booking site: fog of war. Past the ring the world melts into the night,
        // so there is nothing out there to look at (or to draw).
        if(isTimeOnly())
        {
            const respawn = this.game.respawns.getByName('timeMachine')
            this.war = {
                center: uniform(vec2(respawn ? respawn.position.x : 0, respawn ? respawn.position.z : 0)),
                start: uniform(13),
                end: uniform(24)
            }
            const distance = positionWorld.xz.sub(this.war.center).length()
            this.strength = rangeFogFactor(this.near, this.far).max(distance.smoothstep(this.war.start, this.war.end))
        }

        this.game.ticker.events.on('tick', () =>
        {
            this.update()
        }, 10)

        // Debug
        if(this.game.debug.active)
        {
            const debugPanel = this.game.debug.panel.addFolder({
                title: '☁️ Fog',
                expanded: false,
            })
            debugPanel.addBinding(this.radialCenter, 'value', { value: 'offset', min: 0, max: 1 })
        }
    }

    update()
    {
        // Apply day cycles values
        const amplitude = this.game.view.optimalArea.farDistance - this.game.view.optimalArea.nearDistance
        this.colorA.value.copy(this.game.dayCycles.properties.fogColorA.value)
        this.colorB.value.copy(this.game.dayCycles.properties.fogColorB.value)
        this.near.value = this.game.view.optimalArea.nearDistance + this.game.dayCycles.properties.fogNearRatio.value * amplitude
        this.far.value = this.game.view.optimalArea.nearDistance + this.game.dayCycles.properties.fogFarRatio.value * amplitude
    }
}