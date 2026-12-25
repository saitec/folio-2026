import * as THREE from 'three/webgpu'
import { acos, atan, dot, float, mix, texture, uniform, vec2, vec3, vec4 } from 'three/tsl'
import { Game } from './Game.js'

const HALF_ONE = 15360
const _rotation = new THREE.Matrix4()
const _transposed = new THREE.Matrix4()

/**
 * The light of the sky, from photographs.
 * Four HDRIs (day, dusk, night and dawn) are mixed by the hour. scripts/pbr-bake.mjs prefilters them, so that
 * a rough or a mirror-like reflection is one texture fetch, and the diffuse light three small matrices.
 */
export class Environment
{
    static names = [ 'day', 'dusk', 'night', 'dawn' ]
    static detailLayers = 6

    constructor()
    {
        this.game = Game.getInstance()

        this.weights = [ 0, 0, 0, 0 ]
        this.tolerance = this.game.quality.level === 0 ? 0.01 : 0.03

        this.setSkies()
        this.setDetail()
        this.setNodes()
        this.update()

        this.game.ticker.events.on('tick', () =>
        {
            this.update()
        }, 10)

        // Debug
        if(this.game.debug.active)
        {
            const debugPanel = this.game.debug.panel.addFolder({
                title: '🌅 Environment',
                expanded: false,
            })
            debugPanel.addBinding(this.intensity, 'value', { label: 'intensity', min: 0, max: 3, step: 0.01 })
            debugPanel.addBinding(this.detailStrength, 'value', { label: 'detailStrength', min: 0, max: 3, step: 0.01 })
            debugPanel.addBinding(this.wetness, 'value', { label: 'wetness', min: 0, max: 1, step: 0.01 })
        }
    }

    setSkies()
    {
        const { sizes, skies } = this.game.resources.skiesData
        const packed = new Uint32Array(this.game.resources.skiesBuffer)
        this.levels = sizes.length

        // Shared exponent to floats
        const decoded = new Float32Array(packed.length * 3)
        for(let i = 0; i < packed.length; i++)
        {
            const value = packed[i], scale = 2 ** ((value >>> 27) - 24)
            decoded[i * 3    ] = (value & 511) * scale
            decoded[i * 3 + 1] = ((value >>> 9) & 511) * scale
            decoded[i * 3 + 2] = ((value >>> 18) & 511) * scale
        }
        const length = decoded.length / skies.length
        this.skies = skies.map((sky, index) => decoded.subarray(index * length, (index + 1) * length))

        // One texture for the sky of the moment, a level for every fifth of roughness
        this.data = new Uint16Array(length / 3 * 4).fill(HALF_ONE)
        const mipmaps = []
        let offset = 0
        for(const width of sizes)
        {
            const height = width / 2
            mipmaps.push({ width, height, data: this.data.subarray(offset, offset += width * height * 4) })
        }

        this.texture = new THREE.DataTexture(mipmaps[0].data, sizes[0], sizes[0] / 2, THREE.RGBAFormat, THREE.HalfFloatType)
        this.texture.mipmaps = mipmaps
        this.texture.generateMipmaps = false
        this.texture.wrapS = THREE.RepeatWrapping
        this.texture.magFilter = THREE.LinearFilter
        this.texture.minFilter = THREE.LinearMipmapLinearFilter

        // Spherical harmonics as quadratic forms: light(n) = (n, 1) · M · (n, 1)
        this.forms = skies.map(({ sh }) => [ 0, 1, 2 ].map((c) =>
        {
            const s = sh.map((v) => v[c])
            const xx = 0.546274 * s[8], yy = - xx, zz = 3 * 0.315392 * s[6]
            const xy = 0.546274 * s[4], yz = 0.546274 * s[5], xz = 0.546274 * s[7]
            const x = 0.2443015 * s[3], y = 0.2443015 * s[1], z = 0.2443015 * s[2]
            return new THREE.Matrix4().set(
                xx, xy, xz, x,
                xy, yy, yz, y,
                xz, yz, zz, z,
                x, y, z, 0.282095 * s[0] - 0.315392 * s[6]
            )
        }))
    }

    /** Slopes and roughness of paint, wood, stone, metal, sand and slabs */
    setDetail()
    {
        const image = this.game.resources.surfacesDetailTexture.image
        const size = this.game.quality.level === 0 ? 512 : 256, layers = Environment.detailLayers

        const canvas = document.createElement('canvas')
        canvas.width = size
        canvas.height = size * layers
        const context = canvas.getContext('2d', { willReadFrequently: true })
        context.drawImage(image, 0, 0, size, size * layers)

        this.detailTexture = new THREE.DataArrayTexture(new Uint8Array(context.getImageData(0, 0, size, size * layers).data.buffer), size, size, layers)
        this.detailTexture.wrapS = THREE.RepeatWrapping
        this.detailTexture.wrapT = THREE.RepeatWrapping
        this.detailTexture.magFilter = THREE.LinearFilter
        this.detailTexture.minFilter = THREE.LinearMipmapLinearFilter
        this.detailTexture.generateMipmaps = true
        this.detailTexture.anisotropy = this.game.quality.level === 0 ? 4 : 1
        this.detailTexture.needsUpdate = true
    }

    setNodes()
    {
        this.intensity = uniform(1)
        this.detailStrength = uniform(1)
        this.wetness = uniform(0)
        this.tint = uniform(new THREE.Color(1, 1, 1))
        this.ground = uniform(new THREE.Color(0.34, 0.25, 0.18))
        this.azimuth = uniform(0)
        this.form = [ 0, 1, 2 ].map(() => uniform(new THREE.Matrix4()))

        /** Light that a white, matte surface sends back, before shadows */
        this.diffuseNode = (normal) =>
        {
            const n = vec4(normal, 1)
            return vec3(...this.form.map((form) => dot(n, form.mul(n)))).max(0).mul(this.tint).mul(this.intensity)
        }

        /** What a surface of this roughness reflects from this direction. Below the horizon lies this world, not that of the photographs */
        this.specularNode = (direction, roughness) =>
        {
            const uv = vec2(atan(direction.z, direction.x).div(Math.PI * 2).add(0.5).sub(this.azimuth), acos(direction.y.clamp(-1, 1)).div(Math.PI))
            const sky = texture(this.texture, uv).level(float(roughness).mul(this.levels - 1)).rgb
            return sky.mul(mix(vec3(1), this.ground, direction.y.smoothstep(0.02, -0.2))).mul(this.tint).mul(this.intensity)
        }
    }

    mix()
    {
        const active = this.weights.map((weight, index) => ({ weight, sky: this.skies[index] })).filter(({ weight }) => weight > 0.001)
        const toHalf = THREE.DataUtils.toHalfFloat, data = this.data

        for(let i = 0, j = 0; i < this.skies[0].length; i += 3, j += 4)
            for(let c = 0; c < 3; c++)
            {
                let value = 0
                for(const { weight, sky } of active)
                    value += sky[i + c] * weight
                data[j + c] = toHalf(value)
            }

        this.texture.needsUpdate = true
    }

    update()
    {
        const properties = this.game.dayCycles.properties

        // Photographs
        const weights = [ 0, properties.skyDusk.value, properties.skyNight.value, properties.skyDawn.value ]
        weights[0] = Math.max(0, 1 - weights[1] - weights[2] - weights[3])
        if(!this.mixed || weights.some((weight, index) => Math.abs(weight - this.weights[index]) > this.tolerance))
        {
            this.weights = weights
            this.mix()
            this.mixed = true
        }

        // Their sun stands where that of the game stands
        const direction = this.game.lighting.direction, azimuth = Math.atan2(direction.z, direction.x)
        this.azimuth.value = azimuth / (Math.PI * 2)
        _rotation.makeRotationY(azimuth)
        _transposed.copy(_rotation).transpose()

        for(let c = 0; c < 3; c++)
        {
            const elements = this.form[c].value.elements.fill(0)
            for(let s = 0; s < 4; s++)
                if(weights[s] > 0)
                    for(let e = 0; e < 16; e++)
                        elements[e] += this.forms[s][c].elements[e] * weights[s]
            this.form[c].value.premultiply(_transposed).multiply(_rotation)
        }

        this.tint.value.copy(properties.skyColor.value).multiplyScalar(properties.skyIntensity.value)

        // Rain stays on the ground for a while
        const rain = this.game.weather.rain.value, delta = this.game.ticker.deltaScaled
        this.wetness.value += (rain - this.wetness.value) * (1 - Math.exp(- delta * (rain > this.wetness.value ? 0.4 : 0.06)))
    }
}
