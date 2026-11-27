/**
 * The parse → enrich → group → GeoJSON pipeline, with no I/O of its own.
 *
 * This is the part of preprocessing that is identical whether it runs in the
 * Node CLI or in a browser Web Worker. It takes sources that are already
 * discovered (a path walk on the CLI, a folder pick in the browser) and
 * returns the finished GeoJSON plus the counts the CLI needs for its [OK]
 * line. Discovery, config reading, validation and writing stay with the
 * callers, because those are exactly the parts that differ per environment.
 *
 * `parseFile` accepts a path or a `File`, so nothing here needs to know which
 * environment it's in — see `Source` in ./parsers.js.
 */

import { extname } from 'path';

import { enrichTrack } from './enrichment.js';
import { groupTracks } from './grouping.js';
import { buildGeoJSON, compareTracks } from './output.js';
import { parseFile, sourceName } from './parsers.js';

/**
 * @typedef {Object} PipelineInput
 * @property {import('./parsers.js').Source[]} sources - files to parse
 * @property {(source: import('./parsers.js').Source) => string} relPath -
 *   the path to record on each track, relative to the input root, forward
 *   slashes. The CLI passes a path-relative function; the browser passes
 *   webkitRelativePath.
 * @property {(track: object, relPath: string) => object} augment -
 *   attaches `group` / `hidden` / `excludeFromAutoBounds` from config, and
 *   `relPath` (groupTracks spreads the track, so it survives to
 *   `featureSource` below).
 * @property {string} tripName
 * @property {Record<string, {hidden?: boolean}>} [poiCategoryConfig]
 * @property {(source: import('./parsers.js').Source) => void} [onUnsupported] -
 *   called for each file skipped for an unrecognised extension.
 */

/**
 * @typedef {Object} PipelineResult
 * @property {object} geojson - the FeatureCollection, unvalidated
 * @property {string[]} featureSource - featureIndex → input path, mirroring
 *   buildGeoJSON's ordering (tracks sorted by day, then waypoints)
 * @property {Map<string, number>} skippedByExt - extension → skip count
 */

/**
 * Run the pipeline over already-discovered sources.
 *
 * Parse failures are thrown with the offending file's relative path
 * prefixed, so callers can report them without re-deriving context.
 * Unsupported extensions are skipped, not fatal — a trips folder full of
 * photos should still build.
 *
 * @param {PipelineInput} input
 * @returns {PipelineResult}
 * @throws {Error} on a real parse failure, or when no tracks were found
 */
export function runPipeline({
    sources,
    relPath,
    augment,
    tripName,
    poiCategoryConfig = {},
    onUnsupported,
}) {
    const allTracks = [];
    const allWaypoints = [];
    /** @type {Map<string, number>} */
    const skippedByExt = new Map();

    for (const source of sources) {
        try {
            const { tracks, waypoints } = parseFile(source);
            const rel = relPath(source);
            allTracks.push(...tracks.map(t => augment(enrichTrack(t), rel)));
            allWaypoints.push(...waypoints);
        } catch (err) {
            if (err.message?.startsWith('Unsupported file format')) {
                const ext = extname(sourceName(source)).toLowerCase() || 'no-ext';
                skippedByExt.set(ext, (skippedByExt.get(ext) ?? 0) + 1);
                onUnsupported?.(source);
            } else {
                const e = new Error(`${relPath(source)}: ${err.message}`);
                e.cause = err;
                throw e;
            }
        }
    }

    if (allTracks.length === 0) {
        // Tagged rather than message-matched: callers word this differently
        // for their own users, and a reworded message must not silently
        // reclassify as a parse failure.
        const e = new Error('no tracks found (no parseable GPX or KML files)');
        e.code = 'NO_TRACKS';
        throw e;
    }

    const grouped = groupTracks(allTracks);
    const geojson = buildGeoJSON({
        tracks: grouped,
        waypoints: allWaypoints,
        tripName,
        poiCategoryConfig,
    });

    // Same comparator buildGeoJSON sorted by — imported, not re-stated, so a
    // change to feature ordering cannot leave this mapping behind and start
    // blaming validator failures on the wrong file.
    const sortedGrouped = [...grouped].sort(compareTracks);
    const featureSource = [
        ...sortedGrouped.map(t => t.relPath ?? t.sourceFile),
        ...allWaypoints.map(() => null),
    ];

    return { geojson, featureSource, skippedByExt };
}
