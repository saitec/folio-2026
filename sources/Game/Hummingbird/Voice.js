import { Game } from '../Game.js'
import { remapClamp } from '../utilities/maths.js'

/** The sounds of the bird, taken from the Hummingbird game. One hears it before one sees it. */
export class Voice
{
    constructor(bird)
    {
        this.game = Game.getInstance()
        this.bird = bird

        const register = (name, volume, options = {}) => this.game.audio.register({
            group: 'hummingbird',
            path: `sounds/hummingbird/${name}.mp3`,
            volume,
            loop: false,
            autoplay: false,
            antiSpam: 0.05,
            positions: this.bird.position,
            distanceFade: 24,
            ...options
        })

        // Its wings: 57 beats a second, higher when it works hard
        register('other', 0, {
            loop: true,
            autoplay: true,
            distanceFade: 13,
            onPlaying: (item) =>
            {
                item.volume = bird.visible ? remapClamp(bird.wings, 0.3, 1, 0, 0.3) * (1 + bird.load * 0.6) : 0
                item.rate = 1 + bird.load * 0.18
            }
        })

        const vary = (item) => { item.rate = 0.94 + Math.random() * 0.12 }
        const several = (names, volume) =>
        {
            const items = names.map((name) => register(name, volume, { onPlay: vary }))
            let last = - 1
            return () =>
            {
                last = (last + 1 + Math.floor(Math.random() * (items.length - 1))) % items.length
                items[last].play()
            }
        }
        this.dart = several([ 'zip_1', 'zip_2' ], 0.5)
        this.stop = several([ 'stop_1', 'stop_2' ], 0.3)
        this.sip = several([ 'sip_1', 'sip_2', 'sip_3', 'sip_4' ], 0.6)
        const one = (name, volume) => { const item = register(name, volume); return () => item.play() }
        this.greet = one('chirp_1', 0.55)
        this.call = one('chirp_2', 0.5)
        this.scold = one('chirp_3', 0.5)
        this.swallow = one('swallow', 0.6)
        this.pollen = one('pollen', 0.4)
        this.success = one('success', 0.6)
    }
}
