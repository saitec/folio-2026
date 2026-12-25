import * as THREE from 'three/webgpu'
import { Cycles } from './Cycles.js'

// lightIntensity and skyIntensity are in the same unit: 1 lights a white wall to 1
const presets = {
    day:   { revealColor: new THREE.Color('#5f7dff'), revealIntensity: 12, electricField: 0, temperature: 5, lightColor: new THREE.Color('#ffe5ca'), lightIntensity: 2.7, skyDusk: 0, skyNight: 0, skyDawn: 0, skyColor: new THREE.Color('#e4eaff'), skyIntensity: 0.52, exposure: 1.02, fogColorA: new THREE.Color('#a9dcec'), fogColorB: new THREE.Color('#aab4e6'), fogNearRatio: 0.2, fogFarRatio: 1.25 },
    dusk:  { revealColor: new THREE.Color('#ff86d9'), revealIntensity: 5.55, electricField: 0.25, temperature: 0, lightColor: new THREE.Color('#ff7a4a'), lightIntensity: 2.2, skyDusk: 1, skyNight: 0, skyDawn: 0, skyColor: new THREE.Color('#c9a6e8'), skyIntensity: 0.42, exposure: 1.05, fogColorA: new THREE.Color('#5a5fc4'), fogColorB: new THREE.Color('#e07aa6'), fogNearRatio: 0, fogFarRatio: 1.4 },
    night: { revealColor: new THREE.Color('#b678ff'), revealIntensity: 10, electricField: 1, temperature: -7.5, lightColor: new THREE.Color('#93aaff'), lightIntensity: 0.95, skyDusk: 0, skyNight: 1, skyDawn: 0, skyColor: new THREE.Color('#6d7ed2'), skyIntensity: 0.4, exposure: 1.5, fogColorA: new THREE.Color('#0d1c4a'), fogColorB: new THREE.Color('#2a1040'), fogNearRatio: -0.4, fogFarRatio: 1.25 },
    dawn:  { revealColor: new THREE.Color('#ff9d9d'), revealIntensity: 4.85, electricField: 0.25, temperature: 0, lightColor: new THREE.Color('#ffab78'), lightIntensity: 2.1, skyDusk: 0, skyNight: 0, skyDawn: 1, skyColor: new THREE.Color('#f3cfe0'), skyIntensity: 0.46, exposure: 0.9, fogColorA: new THREE.Color('#e3b4dc'), fogColorB: new THREE.Color('#ffb48a'), fogNearRatio: 0.2, fogFarRatio: 1.4 },
}

export class DayCycles extends Cycles
{
    constructor()
    {
        const forcedProgress = import.meta.env.VITE_DAY_CYCLE_PROGRESS ? parseFloat(import.meta.env.VITE_DAY_CYCLE_PROGRESS) : null
        super('🕜 Day Cycles', 4 * 60, forcedProgress, false)
    }

    get presets()
    {
        return presets
    }

    getKeyframesDescriptions()
    {
        // Debug
        if(this.game.debug.active)
        {
            this.debugPanel.addBinding(this, 'duration', { min: 1, max: 60 * 10, step: 1 })

            for(const presetKey in presets)
            {
                const preset = presets[presetKey]
                const presetsDebugPanel = this.debugPanel.addFolder({
                    title: presetKey,
                    expanded: true,
                })

                this.game.debug.addThreeColorBinding(presetsDebugPanel, preset.revealColor, 'revealColor')
                presetsDebugPanel.addBinding(preset, 'revealIntensity', { min: 0, max: 20, step: 0.001 })
                this.game.debug.addThreeColorBinding(presetsDebugPanel, preset.lightColor, 'lightColor')
                presetsDebugPanel.addBinding(preset, 'lightIntensity', { min: 0, max: 20 })
                this.game.debug.addThreeColorBinding(presetsDebugPanel, preset.fogColorA, 'fogColorA')
                this.game.debug.addThreeColorBinding(presetsDebugPanel, preset.fogColorB, 'fogColorB')
                this.game.debug.addThreeColorBinding(presetsDebugPanel, preset.skyColor, 'skyColor')
                presetsDebugPanel.addBinding(preset, 'skyIntensity', { min: 0, max: 4 })
                presetsDebugPanel.addBinding(preset, 'exposure', { min: 0, max: 4 })
                presetsDebugPanel.addBinding(preset, 'fogNearRatio', { label: 'near', min: -2, max: 2, step: 0.001 })
                presetsDebugPanel.addBinding(preset, 'fogFarRatio', { label: 'far', min: -2, max: 2, step: 0.001 })
            }
        }

        return [
            [
                { properties: presets.day, stop: 0.0 }, // day
                { properties: presets.day, stop: 0.15 }, // day
                { properties: presets.dusk, stop: 0.25 }, // Dusk
                { properties: presets.night, stop: 0.35 }, // Night
                { properties: presets.night, stop: 0.6 }, // Night
                { properties: presets.dawn, stop: 0.8 }, // Dawn
                { properties: presets.day, stop: 0.9 }, // day
            ]
        ]
    }

    getIntervalDescriptions()
    {
        return [
            { name: 'night', start: 0.25, end: 0.7 },
            { name: 'deepNight', start: 0.35, end: 0.6 },
        ]
    }
}