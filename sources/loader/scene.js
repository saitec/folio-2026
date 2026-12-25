/**
 * The loading picture: a toy jeep laps a ring at night, a long exposure of its lights.
 * Plain WebGL 2 and nothing else, as this has to be there before anything else is. It runs in a worker, so that it
 * keeps moving while the game is built. It must not use anything from outside of this function: vite.config.js puts
 * it into the page as text, and loader.js starts it from there.
 *
 * Floor coordinates: x to the right of the screen, y away from the viewer, 1 = 1 unit of the game, 0 = where the car lands.
 */
function loaderScene(canvas, say, isClock, isCalm)
{
    const RADIUS = 3.5
    const gl = canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, powerPreference: 'high-performance' })
    if(!gl)
        return null

    const vertex = `#version 300 es
void main(){ gl_Position = vec4(vec2((gl_VertexID << 1) & 2, gl_VertexID & 2) * 2. - 1., 0., 1.); }`

    const fragment = `#version 300 es
precision highp float;
uniform vec2 size, camera, offset, hands;
uniform float time, second, angle, slip, progress, ring, hole, fade, flash;
uniform sampler2D digits;
out vec4 result;
const float PI = 3.14159265;
const vec3 VIOLET = vec3(.56, .33, 1.), CORAL = vec3(1., .36, .33), WARM = vec3(1., .72, .46), RED = vec3(1., .05, .07);

float hash(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float box(vec3 p, vec3 b, float r){ vec3 q = abs(p) - b + r; return length(max(q, 0.)) + min(max(q.x, max(q.y, q.z)), 0.) - r; }
float segment(vec2 p, vec2 b){ return length(p - b * clamp(dot(p, b) / dot(b, b), 0., 1.)); }
float glow(float d, float w){ return w / (abs(d) + w); }

// x: along the car, y: across, z: up. Second value: 0 paint, 1 glass, 2 rubber
vec2 jeep(vec3 p){
    float body = box(p - vec3(0., 0., .4), vec3(.74, .35, .15), .06);
    float cabin = box(p - vec3(-.14, 0., .66), vec3(.42 - .12 * (p.z - .6), .31, .17), .05);
    float rack = box(p - vec3(-.14, 0., .86), vec3(.34, .25, .025), .02);
    vec3 w = vec3(abs(p.x) - .46, abs(p.y) - .36, p.z - .22);
    vec2 c = vec2(length(w.xz) - .22, abs(w.y) - .09);
    float wheels = min(max(c.x, c.y), 0.) + length(max(c, 0.)) - .015;
    vec2 near = vec2(body, 0.);
    if(cabin < near.x) near = vec2(cabin, abs(p.z - .69) < .085 ? 1. : 0.);
    if(rack < near.x) near = vec2(rack, 2.);
    if(wheels < near.x) near = vec2(wheels, 2.);
    return near;
}

void main(){
    vec2 screen = (gl_FragCoord.xy * 2. - size) / size.y * .2217;
    float s = sin(camera.y), c = cos(camera.y);
    vec3 eye = vec3(offset, 0.) + camera.x * vec3(0., -s, c);
    vec3 ray = normalize(vec3(screen.x, s + screen.y * c, -c + screen.y * s));
    vec2 p = eye.xy - ray.xy * eye.z / ray.z;
    float pixel = camera.x * .4434 / size.y, far = length(p);

    // Where the jeep is, and what its lights reach
    vec2 at = ring * vec2(sin(angle), cos(angle));
    float turn = angle + slip;
    vec2 ahead = vec2(cos(turn), -sin(turn)), aside = vec2(ahead.y, -ahead.x);
    vec2 q = vec2(dot(p - at, ahead), dot(p - at, aside));
    float x = max(q.x - .72, 0.), width = .035 + .1 * x * x;
    float beam = (exp(-pow(q.y - .24, 2.) / width) + exp(-pow(q.y + .24, 2.) / width)) * smoothstep(.0, .35, x) / (.7 + .3 * x * x);
    float shadow = smoothstep(-.12, .3, length(max(abs(q) - vec2(.6, .26), 0.)));
    vec2 back = q + vec2(.9, 0.);
    float brake = .16 / (.12 + dot(back, back));
    vec3 light = WARM * beam * 1.5 + RED * brake * .5;

    // Asphalt, with the small crosses of the world painted on it
    float grain = hash(floor(p / .035)), coarse = hash(floor(p / .11) + 7.);
    vec2 cell = fract(mat2(.7071, .7071, -.7071, .7071) * p / 1.7 + .5) - .5;
    float cross = min(max(abs(cell.x) - .055, abs(cell.y) - .011), max(abs(cell.y) - .055, abs(cell.x) - .011)) * 1.7;
    cross = smoothstep(pixel, -pixel, cross);
    float sky = exp(-far * far * .018);
    vec3 color = vec3(.07, .05, .1) * (.3 + sky) * (.85 + .3 * coarse);
    color += light * (.2 + .22 * grain + .25 * step(.965, coarse)) * shadow;
    color += cross * (VIOLET * .32 * (.25 + sky) + light * .7);
    color *= mix(.35, 1., shadow);

    // The ring: how far along we are
    float d = far - ring, around = mod(atan(p.x, p.y) + 2. * PI, 2. * PI);
    float head = progress * 2. * PI, lit = smoothstep(.02, -.02, around - head) * step(.001, progress);
    float line = smoothstep(.035 + pixel, .035 - pixel, abs(d));
    vec3 tint = mix(VIOLET, CORAL, clamp(around / (2. * PI), 0., 1.));
    color += line * mix(VIOLET * .16, tint * 2.4, lit) + lit * tint * (pow(glow(d, .05), 1.6) * .8 + .05 * exp(-abs(d) * 1.8));
    vec2 tip = p - ring * vec2(sin(head), cos(head));
    color += tint * .035 / (.02 + dot(tip, tip)) * step(.001, progress) * (1. - flash);

    // The long exposure of the rear lights
    float behind = mod(angle - around + 4. * PI, 2. * PI), trail = exp(-behind * .85) * smoothstep(0., .12, behind);
    color += RED * trail * (pow(glow(d - .25, .022), 1.35) + pow(glow(d + .25, .022), 1.35)) * 1.5;

#ifdef CLOCK
    // Twelve hours, and the hands of Sai's clock
    float hour = (fract(around / (2. * PI) * 12. + .5) - .5) / 12. * 2. * PI * far;
    float index = floor(around / (2. * PI) * 12. + .5), quarter = step(mod(index, 3.), .5);
    float mark = max(abs(hour) - mix(.022, .045, quarter), abs(far - 2.72) - mix(.09, .2, quarter));
    float passed = smoothstep(-.02, .02, progress * 12. - index);
    color += smoothstep(pixel, -pixel, mark) * (mix(VIOLET * .5, vec3(1.5, 1.25, 1.2), passed) + light);
    // Past the ring the watch goes on: a mark for every second, and the wheels that move it, a tooth at a time
    float place = around / (2. * PI) * 60., nearest = floor(place + .5), on = mod(floor(second) + .5, 60.);
    float isOn = step(abs(mod(nearest, 60.) - floor(on)), .5), five = step(mod(nearest, 5.), .5), jump = exp(-fract(second) * 4.) * isOn;
    float tick = max(abs(place - nearest) / 60. * 2. * PI * far - .018 - .016 * max(five, isOn), max(ring + .45 - far, far - ring - .62 - .14 * five - .3 * jump));
    color += smoothstep(pixel, -pixel, tick) * (mix(VIOLET * .45, vec3(1.2, 1., .95), step(mod(nearest, 60.), on)) + CORAL * 2. * isOn + light) * step(hole, .001);
    float beat = fract(second), drive = (floor(second) - exp(-beat * 13.) * cos(beat * 26.)) * 2. * PI;
    float big = ring * 1.72, small = big * 8. / 60.;
    float wheel = far - big - .1 * clamp(cos(around * 60. - drive) * 2.2, -1., 1.);
    wheel = max(wheel, big - .34 - far);
    float beside = (fract(around / (2. * PI) * 10. + .5) - .5) / 10. * 2. * PI;
    vec2 g = vec2(sin(beside) * far, big + small - cos(beside) * far);
    float reaches = length(g), heading = atan(g.x, g.y);
    float pinion = max(reaches - small + .1 * clamp(cos(heading * 8. - drive) * 2.2, -1., 1.), small - .24 - reaches);
    pinion = min(pinion, min(max(abs(sin(2. * heading - drive / 4.)) * reaches * .5 - .04, reaches - small + .24), reaches - .16));
    float inner = step(hole, .001);
    color += inner * (VIOLET * (.45 * smoothstep(pixel, -pixel, abs(wheel) - .012) + .07 * smoothstep(pixel, -pixel, wheel))
        + CORAL * (.45 * smoothstep(pixel, -pixel, abs(pinion) - .012) + .06 * smoothstep(pixel, -pixel, pinion)));
    color += inner * light * .5 * smoothstep(pixel, -pixel, min(wheel, pinion));
    float hourHand = segment(p, 1.25 * vec2(sin(hands.x), cos(hands.x))), minuteHand = segment(p, 2.05 * vec2(sin(hands.y), cos(hands.y)));
    color += vec3(1.5, 1.3, 1.25) * smoothstep(pixel, -pixel, hourHand - .07) + CORAL * 2. * smoothstep(pixel, -pixel, minuteHand - .04);
    color += (CORAL * glow(minuteHand, .03) + VIOLET * glow(hourHand, .04)) * .3;
#else
    // Start line, and the number painted on the road
    vec2 tile = vec2(p.x, d);
    if(p.y > 0. && abs(tile.x) < .24 && abs(tile.y) < .64){
        float check = mod(floor(tile.x / .16) + floor(tile.y / .16), 2.);
        color += check * (vec3(.13, .12, .16) + light * .8) * shadow;
    }
    if(abs(p.x) < 1.8 && abs(p.y) < 1.2){
        float paint = texture(digits, vec2(p.x / 3.6 + .5, .5 - p.y / 2.4)).r;
        color = mix(color, vec3(.95, .88, 1.) * (.6 + .25 * grain) + light * .9, paint * .92);
    }
#endif

    // The jeep
    float solid = 0.;
    vec3 center = vec3(at, .45);
    float along = dot(center - eye, ray);
    if(length(eye + ray * along - center) < 1.1){
        vec3 o = eye - vec3(at, 0.);
        o = vec3(dot(o.xy, ahead), dot(o.xy, aside), o.z);
        vec3 r = vec3(dot(ray.xy, ahead), dot(ray.xy, aside), ray.z);
        float t = along - 1.1; vec2 hit = vec2(1.);
        for(int i = 0; i < 40; i++){ hit = jeep(o + r * t); if(hit.x < .004 || t > along + 1.1) break; t += hit.x * .9; }
        if(hit.x < .02){
            vec3 h = o + r * t; vec2 e = vec2(.006, -.006);
            vec3 n = normalize(e.xyy * jeep(h + e.xyy).x + e.yyx * jeep(h + e.yyx).x + e.yxy * jeep(h + e.yxy).x + e.xxx * jeep(h + e.xxx).x);
            vec3 base = hit.y < .5 ? vec3(.78, .07, .1) : hit.y < 1.5 ? vec3(.03, .03, .06) : vec3(.05, .045, .06);
            float edge = pow(1. - max(dot(n, -r), 0.), 3.);
            vec3 inward = vec3(0., dot(-normalize(at), aside), 0.);
            vec3 paint = base * (.1 + .8 * max(n.z, 0.) + .3 * max(-n.y, 0.)) + (VIOLET * .5 + base * .3) * edge;
            paint += (hit.y > .5 && hit.y < 1.5 ? 1. : .25) * VIOLET * pow(max(dot(reflect(r, n), normalize(vec3(.3, .4, .8))), 0.), 18.);
            paint += tint * .25 * max(dot(n, inward), 0.) * base * 4.;
            float lamp = step(abs(abs(h.y) - .24), .075) * step(abs(h.z - .42), .055);
            paint += lamp * (step(.7, h.x) * WARM * 5. + step(h.x, -.7) * RED * 5.);
            float top = step(abs(h.z - .86), .06) * step(.18, h.x) * step(abs(fract(h.y * 6.) - .5), .3);
            paint += top * step(hit.y, 2.5) * step(1.5, hit.y) * WARM * 2.;
            color = paint; solid = 1.;
        }
    }
    vec2 lampAt = q - vec2(.8, 0.);
    color += WARM * .012 / (.02 + dot(lampAt, lampAt) * .6) * (1. - solid);

    // Film
    color *= fade * (1. + flash * .8);
    color = 1. - exp(-color * 1.55);
    color = pow(color, vec3(.86));
    color += (hash(gl_FragCoord.xy + fract(time) * 61.) - .5) / 160.;

    // The ring opens and lets the world in
    float cover = hole > 0. ? max(smoothstep(hole - pixel * 2., hole + pixel * 2., far), solid) : 1.;
    float rim = hole > 0. ? exp(-abs(far - hole) * 5.) * flash : 0.;
    result = vec4(max(color, 0.) * cover + mix(CORAL, WARM, .4) * rim * (1. - solid), min(cover + rim * .6, 1.));
}`

    const program = gl.createProgram()
    for(const [ type, source ] of [ [ gl.VERTEX_SHADER, vertex ], [ gl.FRAGMENT_SHADER, isClock ? fragment.replace('precision', '#define CLOCK\nprecision') : fragment ] ])
    {
        const shader = gl.createShader(type)
        gl.shaderSource(shader, source)
        gl.compileShader(shader)
        gl.attachShader(program, shader)
    }
    gl.linkProgram(program)
    if(!gl.getProgramParameter(program, gl.LINK_STATUS))
    {
        say({ log: gl.getShaderInfoLog(gl.getAttachedShaders(program)[1]) || gl.getProgramInfoLog(program) })
        return null
    }
    gl.useProgram(program)
    gl.bindVertexArray(gl.createVertexArray())
    const at = {}
    for(const name of [ 'size', 'camera', 'offset', 'hands', 'time', 'second', 'angle', 'slip', 'progress', 'ring', 'hole', 'fade', 'flash' ])
        at[name] = gl.getUniformLocation(program, name)

    // The number, drawn anew only when it changes
    let number = -1, paper = null
    if(!isClock)
    {
        paper = (typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(384, 256) : Object.assign(document.createElement('canvas'), { width: 384, height: 256 })).getContext('2d')
        gl.bindTexture(gl.TEXTURE_2D, gl.createTexture())
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    }
    const write = (value) =>
    {
        if(!paper || value === number)
            return
        number = value
        paper.fillStyle = '#000'
        paper.fillRect(0, 0, 384, 256)
        paper.fillStyle = '#fff'
        paper.font = '900 196px "SF Pro Rounded", "Arial Rounded MT Bold", Nunito, system-ui, "Segoe UI", Roboto, Arial, sans-serif'
        paper.textAlign = 'center'
        paper.textBaseline = 'middle'
        paper.fillText(value, 192, 138, 372)
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, paper.canvas)
    }

    const state = {
        width: 1, height: 1, ratio: 1, scale: 1,
        goal: 0, shown: 0, angle: -0.9, speed: 0, time: 0, last: 0, slow: 0,
        opened: -1, done: false, target: null, camera: null, hands: [ 0, 0 ]
    }

    // As View.js places the camera: narrow windows step back. 0.31: Quality level 0, 0.27: level 1
    const place = () => ({ radius: 15 + (15 + 9 * (Math.max(1, 16 / 9 / (state.width / state.height)) - 1)) * 0.55, phi: Math.PI * 0.31, x: 0, y: 0 })

    const draw = (now) =>
    {
        if(state.done)
            return
        const gap = Math.min((now - state.last) / 1000 || 0, 0.25), delta = Math.min(gap, 0.05)
        state.last = now
        state.time += delta
        frame(draw)

        // Fewer pixels for a computer that has its hands full
        state.slow = Math.max(0, state.slow + (gap > 0.03 ? 1 : -0.5))
        if(state.slow > 12 && state.scale > 0.5)
        {
            state.scale *= 0.75
            state.slow = 0
        }

        // Progress: what is known, and a little on its own, so that it never stands
        const goal = Math.max(state.goal, Math.min(state.goal + 0.05, 0.99) * (1 - Math.exp(-state.time * 0.9)))
        state.shown += (goal - state.shown) * (1 - Math.exp(-delta * (state.opened >= 0 ? 14 : 3.2)))
        write(Math.min(100, Math.round(state.shown * 100)))

        const pace = isCalm ? 0.25 : 1.25 + 0.35 * Math.sin(state.time * 0.8)
        state.speed += (pace - state.speed) * (1 - Math.exp(-delta * 1.6))
        state.angle += state.speed * delta

        // The camera glides to where the game has its own
        const wanted = state.target || place()
        state.camera = state.camera || { ...wanted, radius: wanted.radius * 1.12 }
        for(const key in wanted)
            state.camera[key] += (wanted[key] - state.camera[key]) * (1 - Math.exp(-delta * (state.target ? 9 : 1.2)))

        // Opening
        let ring = RADIUS, hole = 0, flash = 0, fade = 0.3 + 0.7 * Math.min(1, state.time / 0.45)
        if(state.opened >= 0)
        {
            state.opened += delta
            const t = Math.min(state.opened / (isCalm ? 0.6 : 1.5), 1)
            if(isCalm)
                canvas.fadeOut = 1 - t
            else
            {
                const inside = Math.min(Math.max((t - 0.12) / 0.26, 0), 1), outside = Math.max((t - 0.26) / 0.74, 0)
                ring = RADIUS + 34 * Math.pow(outside, 2.4)
                hole = inside < 1 ? (RADIUS - 0.04) * (1 - Math.pow(1 - inside, 3)) : ring
                flash = Math.min(t / 0.12, 1)
                state.angle += delta * 1.6
            }
            if(t >= 1)
            {
                state.done = true
                gl.clear(gl.COLOR_BUFFER_BIT)
                say({ done: true })
                const lose = gl.getExtension('WEBGL_lose_context')
                lose && lose.loseContext()
                return
            }
            if(isCalm)
                fade *= 1 - t
        }

        const width = Math.max(1, Math.round(state.width * state.ratio * state.scale)), height = Math.max(1, Math.round(state.height * state.ratio * state.scale))
        if(canvas.width !== width || canvas.height !== height)
        {
            canvas.width = width
            canvas.height = height
        }
        gl.viewport(0, 0, width, height)
        gl.uniform2f(at.size, width, height)
        gl.uniform2f(at.camera, state.camera.radius, state.camera.phi)
        gl.uniform2f(at.offset, state.camera.x, state.camera.y)
        gl.uniform2f(at.hands, state.hands[0], state.hands[1])
        gl.uniform1f(at.time, state.time)
        gl.uniform1f(at.second, Date.now() / 1000 % 60)
        gl.uniform1f(at.angle, state.angle % (Math.PI * 2))
        gl.uniform1f(at.slip, 0.16 + 0.05 * Math.sin(state.time * 1.7))
        gl.uniform1f(at.progress, state.shown)
        gl.uniform1f(at.ring, ring)
        gl.uniform1f(at.hole, hole)
        gl.uniform1f(at.fade, fade)
        gl.uniform1f(at.flash, flash)
        gl.drawArrays(gl.TRIANGLES, 0, 3)
    }

    const frame = (callback) => typeof requestAnimationFrame === 'function' ? requestAnimationFrame(callback) : setTimeout(() => callback(performance.now()), 16)
    let isRunning = false
    return (message) =>
    {
        if(message.open)
        {
            state.goal = 1
            state.opened = Math.max(state.opened, 0)
        }
        else
            Object.assign(state, message)
        if(!isRunning)
        {
            isRunning = true
            frame(draw)
        }
    }
}
