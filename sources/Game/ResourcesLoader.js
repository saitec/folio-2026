import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js'
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js'
import * as THREE from 'three/webgpu'
import { Game } from './Game.js'

export class ResourcesLoader
{
    constructor()
    {
        this.game = Game.getInstance()
        this.loaders = new Map()
        this.cache = new Map()
    }

    getLoader(_type)
    {
        if(this.loaders.has(_type))
            return this.loaders.get(_type)

        let loader = null
        
        if(_type === 'texture')
        {
            loader = new THREE.TextureLoader()
        }
        else if(_type === 'textureKtx')
        {
            loader = new KTX2Loader()
            loader.setTranscoderPath('./basis/')
            loader.detectSupport(this.game.rendering.renderer)
        }
        else if(_type === 'draco')
        {
            loader = new DRACOLoader()
            loader.setDecoderPath('./draco/')
            loader.preload()
        }
        else if(_type === 'gltf')
        {
            const dracoLoader = this.getLoader('draco')

            const ktx2Loader = this.getLoader('textureKtx')
            
            loader = new GLTFLoader()
            loader.setDRACOLoader(dracoLoader)
            loader.setKTX2Loader(ktx2Loader)
        }

        this.loaders.set(_type, loader)

        return loader
    }

    load(_files, _progressCallback = null)
    {
        return new Promise((resolve, reject) =>
        {
            let toLoad = _files.length
            const loadedResources = {}

            // Progress
            const progress = () =>
            {
                toLoad--

                if(typeof _progressCallback === 'function')
                    _progressCallback(toLoad, _files.length)
                
                if(toLoad === 0)
                    resolve(loadedResources)
            }

            // Save
            const save = (_file, _resource) =>
            {
                // Apply modifier
                if(typeof _file[3] !== 'undefined')
                    _file[3](_resource)
                    
                // Save in resources object
                loadedResources[_file[0]] = _resource

                // Save in cache
                this.cache.set(_file[1], _resource)
            }

            // Error
            const error = (_file) =>
            {
                console.log(`Resources > Couldn't load file ${_file[1]}`)
                reject(_file[1])
            }

            // Each file
            for(const _file of _files)
            {
                // In cache
                if(this.cache.has(_file[1]))
                {
                    // Save cached file directly in resources object
                    loadedResources[_file[0]] = this.cache.get(_file[1])

                    progress()
                }

                // Not in cache
                else
                {
                    const loader = this.getLoader(_file[2])

                    // Models: plain .glb first. Hosts that refuse .glb (like the Claude artifact host)
                    // get the base64 .glb.txt copies made by scripts/artifact-pack.py
                    if(_file[2] === 'gltf' && /\.glb(\?|$)/.test(_file[1]))
                    {
                        const fromText = () =>
                        {
                        ResourcesLoader.glbAsText = true
                        const url = _file[1].replace(/\.glb(\?.*)?$/, '.glb.txt$1')
                        fetch(url)
                            .then(response => response.ok ? response.text() : Promise.reject())
                            .then(text =>
                            {
                                const binary = atob(text.trim())
                                const bytes = new Uint8Array(binary.length)
                                for(let i = 0; i < binary.length; i++)
                                    bytes[i] = binary.charCodeAt(i)
                                loader.parse(bytes.buffer, '', resource =>
                                {
                                    save(_file, resource)
                                    progress()
                                }, () => error(_file))
                            })
                            .catch(() => error(_file))
                        }

                        if(ResourcesLoader.glbAsText)
                            fromText()
                        else
                            loader.load(_file[1], resource => { save(_file, resource); progress() }, undefined, fromText)
                        continue
                    }

                    loader.load(
                        _file[1],
                        resource => {
                            save(_file, resource)
                            progress()
                        },
                        undefined,
                        error
                    )
                }
            }
        })
    }
}