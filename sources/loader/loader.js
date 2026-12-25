// Runs the loading picture and knows how far the game is. In the page itself, before everything else.
(function()
{
    var root = document.documentElement, element = document.querySelector('.loader'), canvas = element.querySelector('canvas')
    var label = element.querySelector('.js-loader-label'), bar = element.querySelector('.js-loader-bar')
    var isClock = __TIME_ONLY__ || /^time\./.test(location.hostname), isCalm = matchMedia('(prefers-reduced-motion: reduce)').matches
    var send = null, failed = false, opened = false, value = 0, changed = performance.now(), whenOpen = null

    var end = function()
    {
        if(element)
            element.remove()
        element = null
        if(worker)
            worker.terminate()
        worker = null
    }
    var hear = function(message)
    {
        if(message.done)
            end()
        if(message.log)
            console.warn('Loader >', message.log)
    }

    // A worker keeps drawing while the game is being built. Browsers without that draw here
    var worker = null
    try
    {
        var offscreen = canvas.transferControlToOffscreen()
        worker = new Worker(URL.createObjectURL(new Blob([ '(' + (function(scene)
        {
            var receive = null
            onmessage = function(event)
            {
                if(event.data.canvas)
                    receive = scene(event.data.canvas, function(message){ postMessage(message) }, event.data.isClock, event.data.isCalm)
                else if(receive)
                    receive(event.data)
            }
        }).toString() + ')(' + loaderScene.toString() + ')' ], { type: 'text/javascript' })))
        worker.onmessage = function(event){ hear(event.data) }
        worker.postMessage({ canvas: offscreen, isClock: isClock, isCalm: isCalm }, [ offscreen ])
        send = function(message){ if(worker) worker.postMessage(message) }
    }
    catch(error)
    {
        if(offscreen)
        {
            var fresh = document.createElement('canvas')
            canvas.replaceWith(fresh)
            canvas = fresh
        }
        worker = null
        try{ send = loaderScene(canvas, hear, isClock, isCalm) }catch(error2){}
    }
    send = send || function(){}

    var measure = function(){ send({ width: innerWidth, height: innerHeight, ratio: Math.min(devicePixelRatio || 1, 1.5) }) }
    if(isClock)
    {
        // Sai's clock shows the time in Bangalore
        var minutes = (Date.now() / 60000 + 330) % 720
        send({ hands: [ minutes / 720 * 2 * Math.PI, minutes % 60 / 60 * 2 * Math.PI ] })
    }
    measure()
    addEventListener('resize', measure)

    var reload = function(){ var url = new URL(location.href); url.searchParams.set('v', Date.now()); location.replace(url.href) }
    element.querySelector('.js-loader-retry').addEventListener('click', reload)

    window.__folioFail = function(message)
    {
        if(failed || opened) return
        failed = true
        element.classList.add('is-error')
        label.textContent = /webgl|getContext|getSupportedExtensions|this\.gl|adapter|gpu/i.test(String(message))
            ? 'your browser blocked 3D graphics. turn on hardware acceleration, or open this in Chrome, Safari or Edge'
            : 'something broke while loading. reload to try again'
    }

    // No WebGPU and no WebGL 2: the world can't be drawn here. Say so right away
    try{ if(!navigator.gpu && !document.createElement('canvas').getContext('webgl2')) window.__folioFail('webgl unavailable') }catch(error){}

    window.__loader = {
        // 0 to 1. Never goes back
        progress: function(progress)
        {
            if(progress <= value) return
            value = progress
            changed = performance.now()
            bar.setAttribute('aria-valuenow', Math.round(value * 100))
            send({ goal: value })
        },
        camera: function(target){ send({ target: target }) },
        // The world is drawn below: let it in
        open: function()
        {
            if(opened || !element) return
            opened = true
            clearInterval(watch)
            element.classList.add('is-open')
            send({ open: true })
            setTimeout(end, 4000)
        }
    }

    // Until the game takes over: what has arrived of its code, roughly 3 files. Then watch out for a line that is stuck
    var watch = setInterval(function()
    {
        if(value < 0.24)
            window.__loader.progress(Math.min(performance.getEntriesByType('resource').filter(function(entry){ return /\.(js|wasm)\b/.test(entry.name) }).length * 0.03, 0.24))
        if(failed) return
        var isStuck = performance.now() - changed > 15000
        element.classList.toggle('is-slow', isStuck)
        label.textContent = isStuck ? 'slow network, still trying' : ''
    }, 250)
})()
