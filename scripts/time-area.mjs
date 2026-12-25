/**
 * The booking site only ever shows the clock's island, so it gets a model with just that in it.
 * Run again after static/areas/areas.glb changes: node scripts/time-area.mjs
 */
import { NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import { draco, prune } from '@gltf-transform/functions'
import draco3d from 'draco3dgltf'

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
    'draco3d.decoder': await draco3d.createDecoderModule(),
    'draco3d.encoder': await draco3d.createEncoderModule(),
})
const document = await io.read('static/areas/areas.glb')
const scene = document.getRoot().listScenes()[0]
for(const child of scene.listChildren())
{
    if(child.getName().startsWith('timeMachine'))
        continue
    const nodes = []
    child.traverse((node) => nodes.push(node))
    for(const node of nodes)
        node.dispose()
}

const quantize = { quantizationVolume: 'mesh', quantizePosition: 12, quantizeNormal: 6, quantizeTexcoord: 6, quantizeColor: 2, quantizeGeneric: 2 }
const used = new Set(document.getRoot().listNodes().flatMap((node) => node.getMesh()?.listPrimitives().map((primitive) => primitive.getMaterial()) ?? []))
for(const material of document.getRoot().listMaterials())
    if(!used.has(material))
        material.dispose()
await document.transform(prune({ keepExtras: true, keepLeaves: true, keepAttributes: true }), draco({ method: 'edgebreaker', ...quantize }))
await io.write('static/time/area-compressed.glb', document)
console.log('textures left:', document.getRoot().listTextures().map((texture) => `${texture.getName()} ${texture.getMimeType()} ${texture.getImage().length}`))
