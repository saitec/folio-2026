import 'dotenv/config'
import restart from 'vite-plugin-restart'
import wasm from 'vite-plugin-wasm'
import basicSsl from '@vitejs/plugin-basic-ssl'
import { nodePolyfills } from 'vite-plugin-node-polyfills'

export default {
    root: 'sources/', // Sources files (typically where index.html is)
    envDir: '../',  // Directory where the env file is located
    publicDir: '../static/', // Path from "root" to static assets (files that are served as they are)
    base: './', // Public path (what's after the domain)
    server:
    {
        // https: true,
        host: true, // Open to local network and display URL
        open: true // Open in browser
    },
    build:
    {
        outDir: '../dist', // Output in the dist/ folder
        emptyOutDir: true, // Empty the folder first
        sourcemap: false, // Add sourcemap
        rolldownOptions:
        {
            output:
            {
                // Vendor chunks rarely change, so returning visitors keep them cached between deploys
                codeSplitting:
                {
                    groups:
                    [
                        { name: 'three', test: /node_modules[\\/]three[\\/]/ },
                        { name: 'vendor', test: /node_modules[\\/](gsap|howler|camera-controls|msgpack-lite|buffer|base64-js|ieee754|seedrandom|uuid|normalize-wheel|emoji-regex|int64-buffer|event-lite|isarray)[\\/]/ }
                    ]
                }
            }
        }
    },
    plugins:
    [
        wasm(),
        restart({ restart: [ '../static/**', ] }), // Restart server on static file change
        nodePolyfills({ include: [ 'buffer' ], globals: { Buffer: true, global: true, process: false } }), // msgpack-lite only needs Buffer; the full set dragged in ~1 MB of crypto code
        // basicSsl()
    ]
}