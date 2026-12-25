import fs from 'node:fs'
import path from 'node:path'

const folder = path.resolve(import.meta.dirname, '../sources/loader')
const read = (name) => fs.readFileSync(path.join(folder, name), 'utf-8').trim()
const slim = (code) => code.replace(/\/\*[\s\S]*?\*\//g, '').split('\n').map(line => line.trim()).filter(line => line && !line.startsWith('//')).join('\n')

// The big files that the game asks for once its code runs. Named here, they come in alongside the code
const files = (isTimeOnly) => [
    isTimeOnly ? 'time/area-compressed.glb?cb=1' : 'areas/areas-compressed.glb?cb=1',
    ...(isTimeOnly ? [ 'hummingbird/models.json', 'hummingbird/models.bin' ] : []),
    'pbr/skies.bin?cb=1', 'terrain/terrain.ktx?cb=1', 'terrain/terrain-compressed.glb?cb=1', 'scenery/scenery-compressed.glb?cb=1',
    'draco/draco_wasm_wrapper.js', 'draco/draco_decoder.wasm', 'basis/basis_transcoder.js', 'basis/basis_transcoder.wasm'
]

/**
 * Puts the loading picture into the page itself, and orders what the page asks for:
 * the picture waits for nothing, all that is big starts at once.
 */
export default function loader(isTimeOnly)
{
    return [
        {
            name: 'loader-inline',
            transformIndexHtml:
            {
                order: 'pre',
                handler: (html) => html.replace('<!-- loader -->', () => `<style>${slim(read('loader.css'))}</style>
    ${read('loader.html')}
    <script>
${slim(read('scene.js'))}
${slim(read('loader.js')).replace('__TIME_ONLY__', isTimeOnly)}
</script>`)
            }
        },
        {
            name: 'loader-order',
            transformIndexHtml:
            {
                order: 'post',
                handler: (html, { bundle }) =>
                {
                    if(!bundle)
                        return html

                    // A stylesheet holds back everything that follows it, so it follows the loading picture
                    const styles = []
                    html = html.replace(/\s*<link rel="stylesheet" crossorigin[^>]*>/g, (tag) => { styles.push(tag.trim()); return '' })
                    html = html.replace('<div class="game">', () => `${styles.join('\n    ')}\n    <div class="game">`)

                    const built = Object.keys(bundle).filter(name => /rapier/.test(name))
                    const tags = [
                        ...built.filter(name => name.endsWith('.js')).map(name => `<link rel="modulepreload" crossorigin href="./${name}">`),
                        ...built.filter(name => name.endsWith('.wasm')).map(name => `<link rel="preload" href="./${name}" as="fetch" crossorigin>`),
                        ...files(isTimeOnly).map(name => `<link rel="preload" href="./${name}" as="fetch" crossorigin>`),
                        '<link rel="preload" href="./pbr/detail.webp?cb=1" as="image" crossorigin>'
                    ]
                    return html.replace('</head>', () => `    ${tags.join('\n    ')}\n</head>`)
                }
            }
        }
    ]
}
