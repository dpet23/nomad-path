import { basename, extname } from 'path';

import tzlookup from '@photostructure/tz-lookup';
import { DateTime } from 'luxon';

// ---------------------------------------------------------------------------
// Day assignment
// ---------------------------------------------------------------------------

/**
 * Slugify a string for use in a day key (lowercase, hyphens, no spaces).
 *
 * @param {string} str
 * @returns {string}
 */
function slugify(str) {
    return str
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '');
}

/**
 * Assign a local calendar date string (YYYY-MM-DD) to a track based on the
 * timestamp and timezone of its first timed point.
 *
 * Falls back to the source filename stem if no timestamps are present.
 *
 * @param {import('./enrichment.js').EnrichedTrack} track
 * @returns {string}
 */
function assignDay(track) {
    const firstTimed = track.points.find(p => p.time != null);
    if (!firstTimed) {
        return slugify(basename(track.sourceFile, extname(track.sourceFile)));
    }
    let tz;
    try {
        tz = tzlookup(firstTimed.lat, firstTimed.lon);
    } catch {
        tz = 'UTC';
    }
    return DateTime.fromMillis(firstTimed.time, { zone: tz }).toFormat('yyyy-MM-dd');
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * @typedef {import('./enrichment.js').EnrichedTrack & {
 *   day: string;
 *   group: string | null;
 *   hidden?: boolean;
 * }} GroupedTrack
 */

/**
 * Assign a `day` label to each enriched track, determining how tracks are
 * grouped for display and toggling on the map.
 *
 * `day` is the local calendar date (YYYY-MM-DD) of the track's first timed
 * point, in that point's timezone. Tracks sharing a date show and hide
 * together, whatever kind of track they are.
 *
 * @param {import('./enrichment.js').EnrichedTrack[]} tracks
 * @returns {GroupedTrack[]}
 */
export function groupTracks(tracks) {
    return tracks.map(track => ({ ...track, day: assignDay(track) }));
}
