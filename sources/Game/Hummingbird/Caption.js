import gsap from 'gsap'

/** One short line at a time, for those who do not know what the bird wants */
export class Caption
{
    constructor()
    {
        this.element = document.querySelector('.js-hummingbird-caption')
    }

    say(text, seconds = 4)
    {
        if(!this.element)
            return
        this.call?.kill()
        this.element.textContent = text
        this.element.classList.add('is-visible')
        this.call = gsap.delayedCall(seconds * gsap.globalTimeline.timeScale(), () => this.hide())
    }

    hide()
    {
        this.element?.classList.remove('is-visible')
    }
}
