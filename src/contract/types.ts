/**
 * Contract types: the shape of trip-data.geojson that preprocessing emits and
 * the library consumes. The runtime validator and capability map live
 * alongside in this folder.
 */

/**
 * Root GeoJSON FeatureCollection with embedded trip metadata.
 */
export interface TripData {
    type: 'FeatureCollection';
    metadata: TripMetadata;
    features: (TrackFeature | POIFeature)[];
}

/** Trip-level metadata embedded in the GeoJSON. */
export interface TripMetadata {
    tripName: string;
    attributeRanges: AttributeRanges;
    stats?: TripStats;
}

/** Summary statistics embedded in the GeoJSON metadata. */
export interface TripStats {
    /** Total number of GPS tracks. */
    trackCount: number;
    /** Total number of POI waypoints. */
    waypointCount: number;
    /** Number of unique day keys covered. */
    dayCount: number;
    /**
     * Track count per transport mode, keyed by the verbatim mode string, e.g.
     * { Driving: 12, Walking: 8 }. Tracks that declared no mode count under
     * "unknown".
     */
    transportModes: Record<string, number>;
    /** Earliest and latest day keys. */
    dateRange?: { start: string; end: string };
}

/** Global min/max ranges for each continuous attribute. */
export interface AttributeRanges {
    elevation?: AttributeRange;
    speed?: AttributeRange;
    [key: string]: AttributeRange | undefined;
}

/** Min/max range for a single attribute. */
export interface AttributeRange {
    min: number;
    max: number;
    unit?: string;
}

/**
 * GeoJSON Feature representing a GPS track (LineString).
 */
export interface TrackFeature {
    type: 'Feature';
    geometry: {
        type: 'LineString';
        coordinates: ([number, number] | [number, number, number])[];
    };
    properties: TrackProperties;
}

/** Properties attached to a track feature. */
export interface TrackProperties {
    name: string;
    day: string;
    type: 'track';
    /** When true, this track is hidden at map load. Absent or false means visible. */
    hidden?: boolean;
    /** When true, this track is excluded from the initial auto-fit bounds even if visible. */
    excludeFromAutoBounds?: boolean;
    /**
     * Verbatim activity string from the source file, e.g. "Driving", "Snorkel".
     * Absent when the source declared none — the library then renders the track
     * in the neutral "no mode" colour.
     */
    transportMode?: string;
    /** Subfolder group this track belongs to (e.g. 'trip-2025', 'disasters'), or null for root-level files. */
    group?: string | null;
    /** Parallel array: Unix timestamps (ms) per point. */
    times?: number[];
    /** Parallel array: elevation (m) per point. */
    elevations?: number[];
    /** Parallel array: speed (km/h) per point. null where speed could not be determined. */
    speeds?: (number | null)[];
    /** Parallel array: perceptual sun angle (0–360°) per point.
     *  0/360 = midnight, 90 = sunrise/sunset horizon, 180 = solar noon.
     *  Mapped from solar altitude via a piecewise twilight scale.
     *  null entries indicate points with no timestamp. */
    sunAngles?: (number | null)[];
}

/**
 * GeoJSON Feature representing a Point of Interest.
 */
export interface POIFeature {
    type: 'Feature';
    geometry: {
        type: 'Point';
        coordinates: [number, number];
    };
    properties: POIProperties;
}

/** Properties attached to a POI feature. */
export interface POIProperties {
    name: string;
    type: 'poi';
    category: string;
    label?: string;
    /** When true, this POI's category is hidden at map load. Absent or false means visible. */
    hidden?: boolean;
}
