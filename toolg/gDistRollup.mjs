import rollupFiles from 'w-package-tools/src/rollupFiles.mjs'
import getFiles from 'w-package-tools/src/getFiles.mjs'


let fdSrc = './src'
let fdTar = './dist'


rollupFiles({
    fns: 'WOrmLowdb.mjs',
    fdSrc,
    fdTar,
    nameDistType: 'kebabCase',
    globals: {
        'util': 'util',
        'path': 'path',
        'fs': 'fs',
        'node:path': 'path',
        'node:fs': 'fs',
        'node:fs/promises': 'fsPromises',
        'node:url': 'url',
        'lowdb': 'lowdb',
        'mingo': 'mingo',
    },
    external: [
        'util',
        'path',
        'fs',
        'node:path',
        'node:fs',
        'node:fs/promises',
        'node:url',
        'lowdb',
        'mingo',
    ],
})

