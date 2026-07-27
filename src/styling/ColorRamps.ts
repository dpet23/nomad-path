import type { ExpressionSpecification } from 'maplibre-gl';

import { CAPABILITIES } from '../contract/capabilities';
import type { AttributeRanges } from '../contract/types';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

/** Identifier of a render capability. Single source of truth: CAPABILITIES. */
export type ColourAttribute = keyof typeof CAPABILITIES;

/** Display label for each ColourAttribute. */
export const COLOUR_ATTRIBUTE_REGISTRY: Record<ColourAttribute, { label: string }> = {
    day: { label: 'Day' },
    speeds: { label: 'Speed' },
    elevations: { label: 'Elevation' },
    sunAngles: { label: 'Daylight' },
    transportMode: { label: 'Transport mode' },
};

// MapLibre's ExpressionSpecification is a complex discriminated union that
// TypeScript cannot verify from manually-built array literals. We cast via
// unknown — the runtime values are valid MapLibre expressions.
export type MaplibreExpression = ExpressionSpecification | string;

/** Cast an unknown array literal to a MapLibre expression. */
const expr = (e: unknown): MaplibreExpression => e as MaplibreExpression;

// ---------------------------------------------------------------------------
// Transport modes
//
// A track's transport mode is whatever string its source file wrote in its
// activity element — an open set the library cannot know in advance. So there
// is no registry of modes and no per-mode colour: modes take their colour from
// an ordered palette, assigned by `assignTransportModeColours`.
// ---------------------------------------------------------------------------

/**
 * Ordered categorical palette for transport modes.
 *
 * Slots are handed out in order, so the palette can be extended or truncated
 * at the end without disturbing what came before. Verified with a
 * colourblind-separation checker against a light surface: every adjacent pair
 * clears a CVD deltaE of 8 and a normal-vision deltaE of 15 (OKLab x100).
 * Four slots sit under 3:1 contrast on white, which is why mode identity is
 * never carried by colour alone — the attribute legend and every track row
 * show the mode's name beside its colour.
 *
 * One palette serves every basemap for now. Choosing a palette per basemap is
 * a future change: it replaces this default at the call sites that read it and
 * needs nothing from the assignment logic.
 */
export const TRANSPORT_MODE_PALETTE: readonly string[] = [
    '#2a78d6', // blue
    '#eb6834', // orange
    '#1baf7a', // aqua
    '#eda100', // yellow
    '#e87ba4', // magenta
    '#008300', // green
    '#4a3aa7', // violet
    '#e34948', // red
    '#0f9bbd', // cyan
    '#96551a', // brown
    '#9c4dbb', // purple
    '#7aa32b', // lime
    '#c2185b', // rose
    '#b07d00', // amber
    '#009e8f', // teal
    '#6f7fe0', // periwinkle
];

/** Colour for tracks whose source file declared no transport mode. */
export const TRANSPORT_MODE_NONE_COLOUR = '#B4B2A9';

/** Label shown for tracks whose source file declared no transport mode. */
export const TRANSPORT_MODE_NONE_LABEL = 'Other';

/**
 * Assign a palette colour to each transport mode.
 *
 * Modes are sorted, so the assignment depends only on which modes are present
 * — never on track order, and never on which tracks happen to be visible, so
 * toggling one track cannot repaint the others. The sort is case-sensitive
 * because modes are verbatim source strings: "Walking" and "walking" are two
 * distinct modes and get two distinct colours.
 *
 * A trip can hold more modes than the palette has slots, in which case the
 * palette wraps. Two modes then share a colour, which the legend and the track
 * rows disambiguate by name.
 */
export function assignTransportModeColours(
    modes: Iterable<string>,
    palette: readonly string[] = TRANSPORT_MODE_PALETTE,
): Map<string, string> {
    const sorted = [...new Set(modes)].sort();
    return new Map(sorted.map((mode, i) => [mode, palette[i % palette.length]]));
}

/** Colour used for missing / null attribute data. */
export const MISSING_COLOUR = '#9E9E9E';

// ---------------------------------------------------------------------------
// Colour constants
// ---------------------------------------------------------------------------

// Rainbow spectrum: red (hue 0) at day 0, violet (hue 270) at the last day.
// Uses interpolate-hcl for perceptual uniformity across the hue range.
// Intermediate stops at 1/3 (green) and 2/3 (cyan) force HCL to take the
// 270° forward arc through yellow→green→cyan→blue rather than the short
// 90° backward path through magenta.
const DAY_COLOUR_START = 'hsl(0, 85%, 52%)'; // red
const DAY_COLOUR_MID1 = 'hsl(100, 72%, 38%)'; // green
const DAY_COLOUR_MID2 = 'hsl(200, 78%, 46%)'; // cyan-blue
const DAY_COLOUR_END = 'hsl(270, 85%, 52%)'; // violet

// Speed ramp
const SPEED_LOW = '#4CAF50';
const SPEED_MID = '#FFEB3B';
const SPEED_HIGH = '#F44336';

// Elevation ramp
const ELEV_LOW = '#2E7D32';
const ELEV_MID = '#FDD835';
const ELEV_HIGH = '#FFFFFF';

// Sun angle ramp — matches the legend gradient in getColourStops()
const SUN_MIDNIGHT = '#1A1040';
const SUN_DEEP_NIGHT = '#2D2A80';
const SUN_TWILIGHT = '#4A5BB8';
const SUN_HORIZON = '#E86520';
const SUN_LOW_DAY = '#F5B020';
const SUN_NOON = '#FFF176';

// ---------------------------------------------------------------------------
// Colour stop generation (for legend gradient rendering)
// ---------------------------------------------------------------------------

/** A colour stop: [normalised position 0–1, CSS colour string]. */
export type ColourStop = [number, string];

/**
 * Return an array of colour stops for rendering a legend gradient.
 *
 * For continuous attributes the stops match the MapLibre interpolation.
 * For `day`, returns the rainbow spectrum stops.
 * `transportMode` has no gradient — it is a discrete set of modes, which the
 * legend renders as a labelled list — so it returns no stops.
 */
export function getColourStops(attribute: ColourAttribute, ranges: AttributeRanges, maxDayIndex: number): ColourStop[] {
    switch (attribute) {
        case 'day':
            if (maxDayIndex === 0)
                return [
                    [0, DAY_COLOUR_START],
                    [1, DAY_COLOUR_START],
                ];
            return [
                [0, DAY_COLOUR_START],
                [1 / 3, DAY_COLOUR_MID1],
                [2 / 3, DAY_COLOUR_MID2],
                [1, DAY_COLOUR_END],
            ];

        case 'speeds':
            if (!ranges.speed)
                return [
                    [0, MISSING_COLOUR],
                    [1, MISSING_COLOUR],
                ];
            return [
                [0, SPEED_LOW],
                [0.5, SPEED_MID],
                [1, SPEED_HIGH],
            ];

        case 'elevations':
            if (!ranges.elevation)
                return [
                    [0, MISSING_COLOUR],
                    [1, MISSING_COLOUR],
                ];
            return [
                [0, ELEV_LOW],
                [0.5, ELEV_MID],
                [1, ELEV_HIGH],
            ];

        case 'sunAngles':
            return [
                [0, SUN_MIDNIGHT], // Midnight
                [0.2, SUN_DEEP_NIGHT], // Deep night
                [0.23, SUN_TWILIGHT], // Civil twilight
                [0.25, SUN_HORIZON], // Sunrise
                [0.35, SUN_LOW_DAY], // Low morning sun
                [0.5, SUN_NOON], // Noon
                [0.65, SUN_LOW_DAY], // Low afternoon sun
                [0.75, SUN_HORIZON], // Sunset
                [0.77, SUN_TWILIGHT], // Civil twilight
                [0.8, SUN_DEEP_NIGHT], // Deep night
                [1.0, SUN_MIDNIGHT], // Midnight
            ];

        case 'transportMode':
            return [];
    }
}

// ---------------------------------------------------------------------------
// Colour expressions (for MapLibre paint properties)
// ---------------------------------------------------------------------------

/**
 * Build a MapLibre paint expression for the given colour attribute.
 *
 * @param attribute - which attribute to visualise
 * @param ranges - global min/max ranges from the GeoJSON metadata
 * @param maxDayIndex - highest day index in the data (for spectrum endpoints)
 * @param modeColours - colour per transport mode, from assignTransportModeColours
 */
export function buildColourExpression(
    attribute: ColourAttribute,
    ranges: AttributeRanges,
    maxDayIndex: number,
    modeColours: ReadonlyMap<string, string> = new Map(),
): MaplibreExpression {
    switch (attribute) {
        case 'day':
            // Single day: all red. Multi-day: spread across hue spectrum.
            if (maxDayIndex === 0) return DAY_COLOUR_START;
            return expr([
                'interpolate-hcl',
                ['linear'],
                ['get', 'dayIndex'],
                0,
                DAY_COLOUR_START,
                maxDayIndex * (1 / 3),
                DAY_COLOUR_MID1,
                maxDayIndex * (2 / 3),
                DAY_COLOUR_MID2,
                maxDayIndex,
                DAY_COLOUR_END,
            ]);

        case 'transportMode':
            // `match` requires at least one label/output pair, so a trip whose
            // tracks all lack a mode paints a flat colour instead.
            if (modeColours.size === 0) return TRANSPORT_MODE_NONE_COLOUR;
            return expr(['match', ['get', 'transportMode'], ...[...modeColours].flat(), TRANSPORT_MODE_NONE_COLOUR]);

        case 'speeds': {
            const r = ranges.speed;
            if (!r) return MISSING_COLOUR;
            if (r.min === r.max) return expr(['case', ['==', ['get', 'speedValue'], null], MISSING_COLOUR, SPEED_MID]);
            const mid = (r.min + r.max) / 2;
            return expr([
                'case',
                ['==', ['get', 'speedValue'], null],
                MISSING_COLOUR,
                ['interpolate', ['linear'], ['get', 'speedValue'], r.min, SPEED_LOW, mid, SPEED_MID, r.max, SPEED_HIGH],
            ]);
        }

        case 'elevations': {
            const r = ranges.elevation;
            if (!r) return MISSING_COLOUR;
            if (r.min === r.max) return expr(['case', ['==', ['get', 'elevValue'], null], MISSING_COLOUR, ELEV_MID]);
            const mid = (r.min + r.max) / 2;
            return expr([
                'case',
                ['==', ['get', 'elevValue'], null],
                MISSING_COLOUR,
                ['interpolate', ['linear'], ['get', 'elevValue'], r.min, ELEV_LOW, mid, ELEV_MID, r.max, ELEV_HIGH],
            ]);
        }

        case 'sunAngles':
            return expr([
                'case',
                ['==', ['get', 'sunValue'], null],
                MISSING_COLOUR,
                [
                    'interpolate',
                    ['linear'],
                    ['get', 'sunValue'],
                    0,
                    SUN_MIDNIGHT,
                    72,
                    SUN_DEEP_NIGHT,
                    82.8,
                    SUN_TWILIGHT,
                    90,
                    SUN_HORIZON,
                    126,
                    SUN_LOW_DAY,
                    180,
                    SUN_NOON,
                    234,
                    SUN_LOW_DAY,
                    270,
                    SUN_HORIZON,
                    277.2,
                    SUN_TWILIGHT,
                    288,
                    SUN_DEEP_NIGHT,
                    360,
                    SUN_MIDNIGHT,
                ],
            ]);
    }
}
