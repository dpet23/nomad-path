/**
 * Web Worker entry point for the browser build.
 *
 * Why a worker rather than the page: the pipeline reads files synchronously
 * (readFileSync on the CLI). Browsers refuse synchronous file reads on the
 * page thread, because a blocked page thread means a frozen UI — but a worker
 * has no UI to freeze, so `FileReaderSync` is permitted there and nowhere
 * else. Running here therefore lets `preprocessing/lib/*` stay synchronous
 * and shared with the CLI instead of forking into an async copy.
 *
 * Protocol: the page posts `{ files, tripName }` where `files` is an array of
 * File objects from an <input type="file" webkitdirectory> pick. The worker
 * replies with `{ ok: true, geojson, stats }` or `{ ok: false, kind, detail }`,
 * where `kind` mirrors the CLI's [FAIL] categories.
 */

import { parse as parseYAML } from 'yaml';

import { validate } from '../../dist/contract.js';
import { CONFIG_FILE } from '../lib/config.js';
import { buildIgnoreMatcher } from '../lib/ignore.js';
import { runPipeline } from '../lib/pipeline.js';

/**
 * The path of a picked file relative to the chosen folder, forward slashes.
 *
 * `webkitRelativePath` is set by the browser for a directory pick and always
 * includes the chosen folder as its first component ("hawaii/day1.gpx"), so
 * we drop that to match the CLI, where paths are relative to inputDir and the
 * root folder name is not part of them. A single-file pick leaves it empty,
 * in which case the bare filename is already the right answer.
 *
 * @param {File} file
 * @returns {string}
 */
function relPath(file) {
    const wrp = file.webkitRelativePath;
    if (!wrp) return file.name;
    const slash = wrp.indexOf('/');
    return slash === -1 ? wrp : wrp.slice(slash + 1);
}

/**
 * Build the group/hidden augmenter from a parsed config.
 *
 * Mirrors the CLI's augmentTrack. The CLI needs statSync to tell a directory
 * component from a filename; here the browser has already told us, because
 * webkitRelativePath only contains a slash when a real folder is involved.
 *
 * @param {Record<string, {hidden?: boolean, excludeFromAutoBounds?: boolean}>} groupConfig
 * @returns {(track: object, rel: string) => object}
 */
function makeAugment(groupConfig) {
    return (track, rel) => {
        const group = rel.includes('/') ? rel.split('/')[0] : null;
        const cfg = (group && groupConfig[group]) ?? {};
        return {
            ...track,
            relPath: rel,
            group,
            hidden: cfg.hidden === true,
            excludeFromAutoBounds: cfg.excludeFromAutoBounds ?? false,
        };
    };
}

self.onmessage = (event) => {
    const { files, tripName } = event.data;

    try {
        // --- config -----------------------------------------------------
        // Same precedence as the CLI: absent is a valid state, malformed is
        // fatal. A silently-ignored typo would produce a build that differs
        // from the CLI's for the same folder.
        let groupConfig = {};
        let poiCategoryConfig = {};
        let rawIgnore;

        const configFile = files.find(f => relPath(f) === CONFIG_FILE);
        if (configFile) {
            let parsed;
            try {
                parsed = parseYAML(new FileReaderSync().readAsText(configFile));
            } catch (err) {
                return fail('Config', `${CONFIG_FILE}: ${err.message}`);
            }
            groupConfig = parsed?.groups ?? {};
            poiCategoryConfig = parsed?.poi_categories ?? {};
            rawIgnore = parsed?.ignore;
        }

        let isIgnored;
        try {
            // null root: a File only ever knows its path relative to the pick,
            // so there is nothing to make it relative TO. Passing '' instead
            // would route through path.resolve → process.cwd(), which does not
            // exist in a worker.
            isIgnored = buildIgnoreMatcher(rawIgnore, null);
        } catch (err) {
            return fail('Config', `${CONFIG_FILE}: ${err.message}`);
        }

        const sources = files.filter(
            f => relPath(f) !== CONFIG_FILE && !isIgnored(relPath(f)),
        );

        // --- pipeline ---------------------------------------------------
        let result;
        try {
            result = runPipeline({
                sources,
                relPath,
                augment: makeAugment(groupConfig),
                tripName,
                poiCategoryConfig,
            });
        } catch (err) {
            if (err.code === 'NO_TRACKS') {
                return fail('Empty', 'no tracks found (no parseable GPX or KML files in that folder)');
            }
            return fail('Parse', err.message);
        }

        const { geojson, featureSource, skippedByExt } = result;

        // --- validate ---------------------------------------------------
        // Same gate as the CLI: invalid output is never handed on, so a
        // browser build can't render something the CLI would have rejected.
        const validation = validate(geojson);
        if (!validation.ok) {
            const details = validation.failures.map((f) => {
                if (f.kind === 'feature') {
                    return `${featureSource[f.featureIndex] ?? `features[${f.featureIndex}]`}: ${f.checks.join(', ')}`;
                }
                return f.kind === 'top-level' ? `top-level: ${f.message}` : `metadata: ${f.message}`;
            });
            return fail('Validation', details.join('\n'));
        }

        const skipped = [...skippedByExt.values()].reduce((a, b) => a + b, 0);
        self.postMessage({
            ok: true,
            geojson,
            stats: { ...geojson.metadata.stats, skipped },
        });
    } catch (err) {
        // Anything unanticipated still reaches the user as a message rather
        // than a silent dead worker.
        fail('Internal', err?.message ?? String(err));
    }
};

/**
 * @param {string} kind   mirrors the CLI's [FAIL] categories
 * @param {string} detail
 */
function fail(kind, detail) {
    self.postMessage({ ok: false, kind, detail });
}
