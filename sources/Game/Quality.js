import { isTimeOnly } from './utilities/timeLink.js'
import { Events } from './Events.js'
import { Game } from './Game.js'

export class Quality
{
    constructor()
    {
        this.game = Game.getInstance()

        this.events = new Events()

        const isMobile = /Mobi|Android|iPhone|iPad|iPod/i.test(navigator.userAgent)
        // 0 = highest quality. The slim booking site always runs light: it's one small ring, so it should never drop a frame
        this.level = isMobile || isTimeOnly() ? 1 : 0
        document.documentElement.classList.toggle('is-quality-low', this.level === 1)

        // Debug
        if(this.game.debug.active)
        {
            const debugPanel = this.game.debug.panel.addFolder({
                title: '⚙️ Quality',
                expanded: false,
            })

            this.game.debug.addButtons(
                debugPanel,
                {
                    low: () =>
                    {
                        this.changeLevel(1)
                    },
                    high: () =>
                    {
                        this.changeLevel(0)
                    },
                },
                'change'
            )
        }
    }

    changeLevel(level = 0)
    {
        // Same
        if(level === this.level)
            return
            
        this.level = level
        document.documentElement.classList.toggle('is-quality-low', this.level === 1)
        this.events.trigger('change', [ this.level ])
    }
}