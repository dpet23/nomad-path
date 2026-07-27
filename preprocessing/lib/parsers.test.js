// @vitest-environment node
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
import { describe, expect, it } from 'vitest';

import { parseFile, parseGPX, parseKML } from './parsers.js';

const FIXTURES = join(dirname(fileURLToPath(import.meta.url)), '../fixtures');

// ---------------------------------------------------------------------------
// parseGPX — track with OsmAnd metadata, timestamps, and elevation
// ---------------------------------------------------------------------------

describe('parseGPX — track with metadata', () => {
    const { tracks, waypoints } = parseGPX(join(FIXTURES, 'sample-track.gpx'));

    it('returns one track', () => {
        expect(tracks).toHaveLength(1);
    });

    it('reads track name from <trk><name>', () => {
        expect(tracks[0].name).toBe('Morning Drive');
    });

    it('reads transport mode verbatim from <osmand:activity> metadata', () => {
        // fixture says "driving" — passed through unmapped, unchanged
        expect(tracks[0].transportMode).toBe('driving');
    });

    it('returns three points', () => {
        expect(tracks[0].points).toHaveLength(3);
    });

    it('reads lon/lat correctly', () => {
        expect(tracks[0].points[0].lon).toBeCloseTo(139.6917, 4);
        expect(tracks[0].points[0].lat).toBeCloseTo(35.6895, 4);
    });

    it('reads elevation in metres', () => {
        expect(tracks[0].points[0].elevation).toBe(40);
        expect(tracks[0].points[1].elevation).toBe(42);
    });

    it('reads timestamps as Unix milliseconds', () => {
        expect(tracks[0].points[0].time).toBe(Date.parse('2024-03-15T08:00:00Z'));
        expect(tracks[0].points[1].time).toBe(Date.parse('2024-03-15T08:05:00Z'));
    });

    it('reads speed from <osmand:speed> extension (m/s → km/h)', () => {
        // 8.33 m/s × 3.6 ≈ 29.988 km/h
        expect(tracks[0].points[0].speedKmh).toBeCloseTo(8.33 * 3.6, 2);
    });

    it('reads speed from <speed_2d><value> extension (m/s → km/h)', () => {
        // 12.5 m/s × 3.6 = 45 km/h
        expect(tracks[0].points[1].speedKmh).toBeCloseTo(45, 2);
    });

    it('omits speedKmh when no speed extension is present', () => {
        expect(tracks[0].points[2].speedKmh).toBeUndefined();
    });

    it('returns no waypoints', () => {
        expect(waypoints).toHaveLength(0);
    });
});

// ---------------------------------------------------------------------------
// parseGPX — activity inside <trk><extensions>
// ---------------------------------------------------------------------------

describe('parseGPX — activity in <trk><extensions>', () => {
    const { tracks } = parseGPX(join(FIXTURES, 'sample-trk-activity.gpx'));

    it('reads transport mode verbatim from <osmand:activity> inside <trk><extensions>', () => {
        expect(tracks[0].transportMode).toBe('walking');
    });

    it('reads track name', () => {
        expect(tracks[0].name).toBe('Morning Walk');
    });
});

// ---------------------------------------------------------------------------
// parseGPX — track without elevation (activity = walking)
// ---------------------------------------------------------------------------

describe('parseGPX — no elevation, walking activity', () => {
    const { tracks } = parseGPX(join(FIXTURES, 'sample-no-elevation.gpx'));

    it('reads transport mode verbatim from metadata', () => {
        expect(tracks[0].transportMode).toBe('walking');
    });

    it('omits elevation when the <ele> element is absent', () => {
        expect(tracks[0].points[0].elevation).toBeUndefined();
    });

    it('still reads timestamps', () => {
        expect(tracks[0].points[0].time).toBe(Date.parse('2024-03-15T10:00:00Z'));
    });
});

// ---------------------------------------------------------------------------
// parseGPX — waypoints-only file
// ---------------------------------------------------------------------------

describe('parseGPX — waypoints only', () => {
    const { tracks, waypoints } = parseGPX(join(FIXTURES, 'sample-waypoints.gpx'));

    it('returns no tracks', () => {
        expect(tracks).toHaveLength(0);
    });

    it('returns two waypoints', () => {
        expect(waypoints).toHaveLength(2);
    });

    it('reads waypoint name and coordinates', () => {
        expect(waypoints[0].name).toBe('Hotel Gracery Shinjuku');
        expect(waypoints[0].lon).toBeCloseTo(139.7006, 4);
        expect(waypoints[0].lat).toBeCloseTo(35.6938, 4);
    });

    it('reads category from GPX <type> element', () => {
        expect(waypoints[0].category).toBe('accommodation');
        expect(waypoints[1].category).toBe('landmark');
    });
});

// ---------------------------------------------------------------------------
// parseKML — plain LineString track
// ---------------------------------------------------------------------------

describe('parseKML — plain LineString track', () => {
    const { tracks, waypoints } = parseKML(join(FIXTURES, 'flight-SYD-NRT.kml'));

    it('returns one track', () => {
        expect(tracks).toHaveLength(1);
    });

    it('reads track name', () => {
        expect(tracks[0].name).toBe('Flight SYD-NRT');
    });

    it('reads three coordinate points (KML order: lon,lat,alt)', () => {
        expect(tracks[0].points).toHaveLength(3);
        expect(tracks[0].points[0].lon).toBeCloseTo(151.1772, 4);
        expect(tracks[0].points[0].lat).toBeCloseTo(-33.9461, 4);
    });

    it('omits transportMode — KML carries no activity, and the filename is not consulted', () => {
        expect(tracks[0]).not.toHaveProperty('transportMode');
    });

    it('has no timestamps for plain KML LineString', () => {
        expect(tracks[0].points[0].time).toBeUndefined();
    });

    it('returns no waypoints', () => {
        expect(waypoints).toHaveLength(0);
    });
});

// ---------------------------------------------------------------------------
// parseKML — FlightAware gx:Track
//
// gx:Track parsing (timestamps, coordinates) is still supported. What is gone
// is any special meaning attached to the file: neither the "FlightAware"
// filename nor the "FlightAware ✈ …" document name confers a transport mode.
// ---------------------------------------------------------------------------

describe('parseKML — FlightAware gx:Track', () => {
    const { tracks } = parseKML(join(FIXTURES, 'FlightAware_QFA468_YMML_YSSY_20250912.kml'));

    it('returns one track', () => {
        expect(tracks).toHaveLength(1);
    });

    it('omits transportMode — a "FlightAware" filename confers nothing', () => {
        expect(tracks[0]).not.toHaveProperty('transportMode');
    });

    it('reads track name from Placemark', () => {
        expect(tracks[0].name).toBe('QF 468');
    });

    it('reads timestamps from gx:Track', () => {
        expect(tracks[0].points[0].time).toBe(Date.parse('2025-09-12T06:59:32Z'));
    });

    it('reads three coordinate points', () => {
        expect(tracks[0].points).toHaveLength(3);
    });
});

describe('parseKML — FlightAware document name', () => {
    const { tracks } = parseKML(join(FIXTURES, 'renamed-flight.kml'));

    it('omits transportMode — a "FlightAware" <Document><name> confers nothing', () => {
        expect(tracks[0]).not.toHaveProperty('transportMode');
    });
});

// ---------------------------------------------------------------------------
// parseKML — flights/ subfolder is an ordinary folder
// ---------------------------------------------------------------------------

describe('parseKML — flights/ subfolder', () => {
    const { tracks } = parseKML(join(FIXTURES, 'flights', 'cruise-chartered.kml'));

    it('omits transportMode — the folder name confers nothing', () => {
        expect(tracks[0]).not.toHaveProperty('transportMode');
    });
});

// ---------------------------------------------------------------------------
// parseFile — dispatch and error handling
// ---------------------------------------------------------------------------

describe('parseFile', () => {
    it('dispatches .gpx to parseGPX', () => {
        const { tracks } = parseFile(join(FIXTURES, 'sample-track.gpx'));
        expect(tracks).toHaveLength(1);
    });

    it('dispatches .kml to parseKML', () => {
        const { tracks } = parseFile(join(FIXTURES, 'flight-SYD-NRT.kml'));
        expect(tracks).toHaveLength(1);
    });

    it('throws a descriptive error for unsupported extensions', () => {
        expect(() => parseFile('track.tcx')).toThrow('Unsupported file format');
    });
});

// ---------------------------------------------------------------------------
// parseGPX — empty document
// ---------------------------------------------------------------------------

describe('parseGPX — empty document', () => {
    const { tracks, waypoints } = parseGPX(join(FIXTURES, 'sample-empty.gpx'));

    it('returns no tracks for a GPX with no <trk> elements', () => {
        expect(tracks).toHaveLength(0);
    });

    it('returns no waypoints for a GPX with no <wpt> elements', () => {
        expect(waypoints).toHaveLength(0);
    });
});

// ---------------------------------------------------------------------------
// parseGPX — activity case is preserved
// ---------------------------------------------------------------------------

describe('parseGPX — mixed-case activity string', () => {
    const { tracks } = parseGPX(join(FIXTURES, 'sample-unknown-activity.gpx'));

    it('preserves the activity string exactly, including case', () => {
        // fixture says "Snorkeling" — not lowercased, not mapped
        expect(tracks[0].transportMode).toBe('Snorkeling');
    });
});

// ---------------------------------------------------------------------------
// parseGPX — flights/ subfolder is an ordinary folder
// ---------------------------------------------------------------------------

describe('parseGPX — flights/ subfolder', () => {
    // Fixture metadata says "driving"; the folder name must not override it
    const { tracks } = parseGPX(join(FIXTURES, 'flights', 'sample.gpx'));

    it('uses the activity metadata, unaffected by the folder name', () => {
        expect(tracks[0].transportMode).toBe('driving');
    });
});

// ---------------------------------------------------------------------------
// parseGPX — track and waypoints in the same file
// ---------------------------------------------------------------------------

describe('parseGPX — track and waypoints in same file', () => {
    const { tracks, waypoints } = parseGPX(join(FIXTURES, 'sample-track-with-waypoints.gpx'));

    it('returns the track', () => {
        expect(tracks).toHaveLength(1);
        expect(tracks[0].name).toBe('Morning Stroll');
    });

    it('returns the waypoint', () => {
        expect(waypoints).toHaveLength(1);
        expect(waypoints[0].name).toBe('Shinjuku Station');
        expect(waypoints[0].category).toBe('landmark');
    });
});

// ---------------------------------------------------------------------------
// parseGPX — speed extension priority (both on same trkpt)
// ---------------------------------------------------------------------------

describe('parseGPX — speed extension priority', () => {
    const { tracks } = parseGPX(join(FIXTURES, 'sample-both-speed-extensions.gpx'));

    it('prefers <osmand:speed> (10 m/s → 36 km/h) over <speed_2d> (5 m/s) when both present', () => {
        expect(tracks[0].points[0].speedKmh).toBeCloseTo(36, 1);
    });
});
