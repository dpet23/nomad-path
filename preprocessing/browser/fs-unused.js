/**
 * Stands in for Node's `fs` in the browser bundle.
 *
 * parsers.js imports `readFileSync` at module scope but only calls it on the
 * path-string branch of `sourceText`, which the browser never takes — it
 * always passes File objects and reads them with FileReaderSync. Rollup still
 * has to resolve the import, hence this module.
 *
 * It throws rather than returning undefined on purpose. A silent stub would
 * turn "the browser somehow took the Node branch" into an unreadable
 * downstream failure; this names the problem at the point it happens.
 */

export function readFileSync() {
    throw new Error(
        'readFileSync is not available in the browser build. ' +
            'This means a path string reached the parser instead of a File — ' +
            'the browser build must pass File objects.',
    );
}

// The bundled validator (dist/contract.js) does `import fs from 'fs'` for
// geojsonhint's CJS interop. It never calls it — geojsonhint's file-reading
// path is its CLI, which the contract bundle neutralises — but the default
// import still has to resolve.
export default { readFileSync };
