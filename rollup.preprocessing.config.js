import alias from '@rollup/plugin-alias';
import commonjs from '@rollup/plugin-commonjs';
import json from '@rollup/plugin-json';
import resolve from '@rollup/plugin-node-resolve';
import replace from '@rollup/plugin-replace';

/**
 * Browser build of the preprocessing pipeline, as a Web Worker.
 *
 * The worker is where the pipeline can stay synchronous — FileReaderSync
 * exists only there — so preprocessing/lib/* is bundled unchanged rather
 * than forked into an async browser copy.
 *
 * `path` → path-browserify: the maintained browser implementation of Node's
 * path API (already a transitive dependency), so lib/* keeps its existing
 * `import { basename } from 'path'` lines untouched. Not a hand-written
 * stand-in.
 *
 * `fs` → an empty stub: parsers.js imports readFileSync at module scope but
 * only calls it on the string branch, which the browser never takes. Rollup
 * needs the import to resolve; nothing reaches it at runtime, and the File
 * branch throws a clear error if a caller somehow gets it wrong.
 *
 * `require.main === module` → false: same reason as rollup.contract.config.js
 * (geojsonhint's CJS CLI bootstrap references `require`, undefined in ESM).
 */
/** @type {import('rollup').RollupOptions} */
export default {
    input: 'preprocessing/browser/worker.js',
    output: {
        file: 'dist/preprocessing-worker.js',
        format: 'esm',
        sourcemap: true,
        inlineDynamicImports: true,
    },
    plugins: [
        replace({
            preventAssignment: true,
            values: { 'require.main === module': 'false' },
        }),
        alias({
            entries: [
                { find: 'path', replacement: 'path-browserify' },
                { find: 'fs', replacement: new URL('preprocessing/browser/fs-unused.js', import.meta.url).pathname },
            ],
        }),
        resolve({ browser: true, preferBuiltins: false }),
        commonjs(),
        json(),
    ],
};
