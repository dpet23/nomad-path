// Note: geometry simplification is intentionally omitted at this stage.
// MapLibre's GeoJSON source `tolerance` option handles zoom-level-aware
// simplification at render time, preserving all attribute data intact.
// An attribute-aware simplification pass can be added here post-MVP once
// real trip data is available to tune tolerances.

import { featureCollection, lineString, point } from '@turf/helpers';

/**
 * @typedef {import('./grouping.js').GroupedTrack} GroupedTrack
 * @typedef {import('./parsers.js').RawWaypoint} RawWaypoint
 */

// ---------------------------------------------------------------------------
// Attribute ranges
// ---------------------------------------------------------------------------

/**
 * Accumulate a min/max range from an array of nullable numeric values.
 *
 * @param {{min: number, max: number}} range - mutated in place
 * @param {(number | null | undefined)[]} values
 */
function updateRange(range, values) {
    for (const v of values) {
        if (v == null || !isFinite(v)) continue;
        if (v < range.min) range.min = v;
        if (v > range.max) range.max = v;
    }
}

// ---------------------------------------------------------------------------
// Parallel array helpers
// ---------------------------------------------------------------------------

/**
 * Extract a named scalar field from an array of points into a parallel array.
 * Returns null if every value is absent, so callers can omit the property.
 *
 * @param {object[]} points
 * @param {string} field
 * @returns {(number | null)[] | null}
 */
function extractArray(points, field) {
    const arr = points.map(p => p[field] ?? null);
    return arr.every(v => v === null) ? null : arr;
}

/**
 * Extract sunAngle values, returning null if all points lack a timestamp
 * (e.g. a plain KML LineString with no time data).
 *
 * @param {import('./enrichment.js').EnrichedPoint[]} points
 * @returns {(number | null)[] | null}
 */
function extractSunAngles(points) {
    const arr = points.map(p => p.sunAngle ?? null);
    return arr.every(v => v === null) ? null : arr;
}

// ---------------------------------------------------------------------------
// Feature builders
// ---------------------------------------------------------------------------

/**
 * Convert a grouped, enriched track into a GeoJSON LineString Feature.
 *
 * @param {GroupedTrack} track
 * @returns {import('../../src/data/types.js').TrackFeature}
 */
function trackToFeature(track) {
    const coordinates = track.points.map(p => [p.lon, p.lat]);

    const times = extractArray(track.points, 'time');
    const elevations = extractArray(track.points, 'elevation');
    const speeds = extractArray(track.points, 'speedKmh');
    const sunAngles = extractSunAngles(track.points);

    return lineString(coordinates, {
        name: track.name,
        day: track.day,
        type: 'track',
        ...(track.hidden && { hidden: true }),
        ...(track.excludeFromAutoBounds && { excludeFromAutoBounds: true }),
        group: track.group ?? null,
        ...(track.transportMode && { transportMode: track.transportMode }),
        ...(times && { times }),
        ...(elevations && { elevations }),
        ...(speeds && { speeds }),
        ...(sunAngles && { sunAngles }),
    });
}

/**
 * Convert a raw waypoint into a GeoJSON Point Feature.
 *
 * @param {RawWaypoint} waypoint
 * @param {Record<string, { hidden?: boolean }>} poiCategoryConfig
 * @returns {import('../../src/data/types.js').POIFeature}
 */
function waypointToFeature(waypoint, poiCategoryConfig) {
    const hidden = poiCategoryConfig[waypoint.category]?.hidden === true;
    return point([waypoint.lon, waypoint.lat], {
        name: waypoint.name,
        type: 'poi',
        category: waypoint.category,
        ...(hidden && { hidden: true }),
    });
}

// ---------------------------------------------------------------------------
// Track ordering
// ---------------------------------------------------------------------------

/**
 * Compare two strings by code unit, locale-independently.
 *
 * NOT localeCompare: its result depends on the runtime's locale (under sv-SE
 * "ärlig" sorts after "zebra"; under en-US, before it), so the same input
 * folder would emit a different feature order for different users. Feature
 * order is part of the output format — it drives legend order and MapLibre's
 * draw order — so it has to be a property of the data, not of the machine.
 *
 * @param {string} a
 * @param {string} b
 * @returns {number}
 */
function compareStrings(a, b) {
    if (a < b) return -1;
    return a > b ? 1 : 0;
}

/**
 * Timestamp of a track's first timed point, or null when it has none.
 *
 * Timestamp-less tracks are a supported input, not a defect: a route drawn by
 * hand in a map tool carries no times. They get a filename-stem day key
 * (see grouping.js) and null sunAngles, and still render.
 *
 * @param {import('./grouping.js').GroupedTrack} track
 * @returns {number|null}
 */
function firstTime(track) {
    const timed = track.points.find(p => p.time != null);
    return timed ? timed.time : null;
}

/**
 * Total order over tracks, deciding the order features are emitted in.
 *
 * Must be TOTAL — every pair separated by something intrinsic to the tracks —
 * because ties otherwise fall through to the order files were discovered,
 * which differs between a Node directory walk and a browser folder pick. Two
 * modes building the same folder must produce the same file.
 *
 *   1. `day`      — the existing behaviour, preserved.
 *   2. first timestamp — within a day, tracks run in the order they happened.
 *   3. `relPath`  — untimed tracks (all tied at step 2) and multi-track files
 *                   (several <trk> elements sharing one source). Relative, not
 *                   absolute: the browser only ever knows the relative path.
 *
 * Untimed tracks sort AFTER timed ones within a day: everything whose time is
 * known, in order, then the rest.
 *
 * @param {import('./grouping.js').GroupedTrack} a
 * @param {import('./grouping.js').GroupedTrack} b
 * @returns {number}
 */
export function compareTracks(a, b) {
    const byDay = compareStrings(a.day, b.day);
    if (byDay !== 0) return byDay;

    const ta = firstTime(a);
    const tb = firstTime(b);
    if (ta !== tb) {
        if (ta === null) return 1;
        if (tb === null) return -1;
        return ta - tb;
    }

    // relPath is set by the caller's augment step; sourceFile is the fallback
    // for direct callers (tests) that build tracks without one.
    return compareStrings(a.relPath ?? a.sourceFile ?? '', b.relPath ?? b.sourceFile ?? '');
}

/**
 * Total order over waypoints, for the same reason as `compareTracks`.
 *
 * Waypoints carry no day or source path, so identity comes from category,
 * name and position — coordinates last, to separate same-named POIs (two
 * "Car Park" pins) that would otherwise tie and fall back to discovery order.
 *
 * @param {RawWaypoint} a
 * @param {RawWaypoint} b
 * @returns {number}
 */
function compareWaypoints(a, b) {
    return (
        compareStrings(a.category ?? '', b.category ?? '') ||
        compareStrings(a.name ?? '', b.name ?? '') ||
        a.lon - b.lon ||
        a.lat - b.lat
    );
}

/**
 * Count items by a derived key, returning an object whose keys are in sorted
 * order rather than first-seen order.
 *
 * @template T
 * @param {T[]} items
 * @param {(item: T) => string} keyOf
 * @returns {Record<string, number>}
 */
function countBySorted(items, keyOf) {
    const counts = new Map();
    for (const item of items) {
        const key = keyOf(item);
        counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    return Object.fromEntries([...counts].sort((a, b) => compareStrings(a[0], b[0])));
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Build a trip-data GeoJSON FeatureCollection from grouped tracks and
 * waypoints.
 *
 * The returned object matches the TripData interface from src/contract/types.ts
 * and is ready to be serialised with JSON.stringify().
 *
 * Feature order is part of the output: `compareTracks` above gives it a total
 * order, so the same input folder produces the same file whatever discovered
 * the files or which locale the machine runs in.
 *
 * @param {object} opts
 * @param {GroupedTrack[]} opts.tracks
 * @param {RawWaypoint[]} opts.waypoints
 * @param {string} opts.tripName
 * @param {Record<string, { hidden?: boolean }>} [opts.poiCategoryConfig]
 * @returns {import('../../src/data/types.js').TripData}
 */
export function buildGeoJSON({ tracks, waypoints, tripName, poiCategoryConfig = {} }) {
    const elevRange = { min: Infinity, max: -Infinity };
    const speedRange = { min: Infinity, max: -Infinity };

    const sortedTracks = [...tracks].sort(compareTracks);

    const trackFeatures = sortedTracks.map(track => {
        updateRange(elevRange, track.points.map(p => p.elevation));
        updateRange(speedRange, track.points.map(p => p.speedKmh));
        return trackToFeature(track);
    });

    const poiFeatures = [...waypoints]
        .sort(compareWaypoints)
        .map(w => waypointToFeature(w, poiCategoryConfig));

    const attributeRanges = {};
    if (isFinite(elevRange.min)) {
        attributeRanges.elevation = { min: elevRange.min, max: elevRange.max, unit: 'm' };
    }
    if (isFinite(speedRange.min)) {
        attributeRanges.speed = { min: speedRange.min, max: speedRange.max, unit: 'km/h' };
    }

    // Stats. Key order in these objects is part of the emitted JSON, and
    // insertion order would otherwise record however the files happened to be
    // discovered — which differs between a directory walk and a folder pick.
    // Counting then sorting the keys makes them a property of the data.
    const transportModes = countBySorted(sortedTracks, t => t.transportMode ?? 'unknown');
    const poiCategories = countBySorted(waypoints, w => w.category ?? 'unknown');
    const days = [...new Set(tracks.map(t => t.day))].sort();
    const stats = {
        trackCount: tracks.length,
        waypointCount: waypoints.length,
        dayCount: days.length,
        transportModes,
        poiCategories,
        ...(days.length > 0 && {
            dateRange: { start: days[0], end: days[days.length - 1] },
        }),
    };

    const collection = featureCollection([...trackFeatures, ...poiFeatures]);
    collection.metadata = { tripName, attributeRanges, stats };
    return collection;
}
