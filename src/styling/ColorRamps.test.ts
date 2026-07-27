import { describe, expect, it } from 'vitest';

import {
    assignTransportModeColours,
    buildColourExpression,
    getColourStops,
    TRANSPORT_MODE_NONE_COLOUR,
    TRANSPORT_MODE_PALETTE,
} from './ColorRamps';

// ---------------------------------------------------------------------------
// buildColourExpression
// ---------------------------------------------------------------------------

describe('buildColourExpression', () => {
    const ranges = {
        speed: { min: 0, max: 100, unit: 'km/h' },
        elevation: { min: 0, max: 1000, unit: 'm' },
    };

    it('returns a string for day mode with a single day (maxDayIndex 0)', () => {
        const result = buildColourExpression('day', ranges, 0);
        expect(typeof result).toBe('string');
    });

    it('returns an array expression for day mode with multiple days', () => {
        const result = buildColourExpression('day', ranges, 5);
        expect(Array.isArray(result)).toBe(true);
        expect((result as unknown[])[0]).toBe('interpolate-hcl');
    });

    it('returns a match expression for transportMode, one branch per mode', () => {
        const colours = assignTransportModeColours(['Driving', 'Snorkel']);
        const result = buildColourExpression('transportMode', ranges, 0, colours) as unknown[];
        expect(result[0]).toBe('match');
        expect(result[1]).toEqual(['get', 'transportMode']);
        // ['match', input, 'Driving', c1, 'Snorkel', c2, fallback]
        expect(result.slice(2)).toEqual([
            'Driving',
            colours.get('Driving'),
            'Snorkel',
            colours.get('Snorkel'),
            TRANSPORT_MODE_NONE_COLOUR,
        ]);
    });

    it('paints verbatim mode strings, including case variants, as separate branches', () => {
        const colours = assignTransportModeColours(['Walking', 'walking']);
        const result = buildColourExpression('transportMode', ranges, 0, colours) as unknown[];
        expect(result).toContain('Walking');
        expect(result).toContain('walking');
    });

    it('returns a flat no-mode colour when no track declares a mode', () => {
        // A `match` with no branches is not a valid MapLibre expression.
        expect(buildColourExpression('transportMode', ranges, 0, new Map())).toBe(TRANSPORT_MODE_NONE_COLOUR);
    });

    it('returns a fallback colour when speed range is absent', () => {
        const result = buildColourExpression('speeds', {}, 0);
        expect(typeof result).toBe('string');
    });

    it('returns an interpolate expression when speed range is present', () => {
        const result = buildColourExpression('speeds', ranges, 0);
        expect(Array.isArray(result)).toBe(true);
        expect((result as unknown[])[0]).toBe('case');
    });

    it('returns an interpolate expression for elevation', () => {
        const result = buildColourExpression('elevations', ranges, 0);
        expect(Array.isArray(result)).toBe(true);
        expect((result as unknown[])[0]).toBe('case');
    });

    it('returns an interpolate expression for sunAngle', () => {
        const result = buildColourExpression('sunAngles', ranges, 0);
        expect(Array.isArray(result)).toBe(true);
        expect((result as unknown[])[0]).toBe('case');
    });

    it('speed expression uses flat colour when min === max (no degenerate interpolation)', () => {
        const equalRanges = { speed: { min: 50, max: 50, unit: 'km/h' } };
        const result = buildColourExpression('speeds', equalRanges, 0) as unknown[];
        // Should be a case expression with no interpolation
        expect(result[0]).toBe('case');
        // The non-null branch should be a flat colour string, not an array
        expect(typeof result[3]).toBe('string');
    });

    it('elevation expression uses flat colour when min === max (no degenerate interpolation)', () => {
        const equalRanges = { elevation: { min: 100, max: 100, unit: 'm' } };
        const result = buildColourExpression('elevations', equalRanges, 0) as unknown[];
        expect(result[0]).toBe('case');
        expect(typeof result[3]).toBe('string');
    });
});

// ---------------------------------------------------------------------------
// Transport mode palette
// ---------------------------------------------------------------------------

describe('TRANSPORT_MODE_PALETTE', () => {
    it('all slots are hex colour strings', () => {
        for (const colour of TRANSPORT_MODE_PALETTE) {
            expect(colour).toMatch(/^#[0-9a-fA-F]{6}$/);
        }
    });

    it('has no duplicate slots', () => {
        expect(new Set(TRANSPORT_MODE_PALETTE).size).toBe(TRANSPORT_MODE_PALETTE.length);
    });

    it('does not reuse the no-mode colour', () => {
        expect(TRANSPORT_MODE_PALETTE).not.toContain(TRANSPORT_MODE_NONE_COLOUR);
    });
});

describe('assignTransportModeColours', () => {
    it('hands out palette slots in sorted mode order', () => {
        const colours = assignTransportModeColours(['Walking', 'Driving']);
        expect(colours.get('Driving')).toBe(TRANSPORT_MODE_PALETTE[0]);
        expect(colours.get('Walking')).toBe(TRANSPORT_MODE_PALETTE[1]);
    });

    it('is independent of input order', () => {
        const a = assignTransportModeColours(['Walking', 'Driving', 'Snorkel']);
        const b = assignTransportModeColours(['Snorkel', 'Walking', 'Driving']);
        expect([...a]).toEqual([...b]);
    });

    it('treats case variants as distinct modes with distinct colours', () => {
        const colours = assignTransportModeColours(['Walking', 'walking']);
        expect(colours.size).toBe(2);
        expect(colours.get('Walking')).not.toBe(colours.get('walking'));
    });

    it('collapses duplicate modes', () => {
        expect(assignTransportModeColours(['Driving', 'Driving']).size).toBe(1);
    });

    it('wraps the palette when there are more modes than slots', () => {
        const modes = Array.from({ length: TRANSPORT_MODE_PALETTE.length + 1 }, (_, i) => String(i).padStart(3, '0'));
        const colours = assignTransportModeColours(modes);
        expect(colours.size).toBe(modes.length);
        expect(colours.get(modes[modes.length - 1])).toBe(TRANSPORT_MODE_PALETTE[0]);
    });

    it('returns an empty map for no modes', () => {
        expect(assignTransportModeColours([]).size).toBe(0);
    });
});

// ---------------------------------------------------------------------------
// getColourStops
// ---------------------------------------------------------------------------

describe('getColourStops', () => {
    const ranges = {
        speed: { min: 0, max: 100, unit: 'km/h' },
        elevation: { min: 0, max: 1000, unit: 'm' },
    };

    it('returns 4 stops for multi-day rainbow', () => {
        const stops = getColourStops('day', ranges, 5);
        expect(stops).toHaveLength(4);
        expect(stops[0][0]).toBe(0);
        expect(stops[stops.length - 1][0]).toBe(1);
    });

    it('returns 2 identical stops for single-day', () => {
        const stops = getColourStops('day', ranges, 0);
        expect(stops).toHaveLength(2);
        expect(stops[0][1]).toBe(stops[1][1]);
    });

    it('returns 3 stops for speed', () => {
        const stops = getColourStops('speeds', ranges, 0);
        expect(stops).toHaveLength(3);
    });

    it('returns grey fallback stops when speed range is absent', () => {
        const stops = getColourStops('speeds', {}, 0);
        expect(stops[0][1]).toBe('#9E9E9E');
    });

    it('returns 3 stops for elevation', () => {
        const stops = getColourStops('elevations', ranges, 0);
        expect(stops).toHaveLength(3);
    });

    it('returns 11 stops for sunAngle (symmetric cycle)', () => {
        const stops = getColourStops('sunAngles', ranges, 0);
        expect(stops).toHaveLength(11);
        // First and last should be the same colour (midnight)
        expect(stops[0][1]).toBe(stops[10][1]);
    });

    it('sunAngle legend key colours match the map paint expression', () => {
        const stops = getColourStops('sunAngles', ranges, 0);
        const expr = buildColourExpression('sunAngles', ranges, 0) as unknown[];
        // Structure: ['case', null-check, MISSING, ['interpolate', ...]]
        const interp = expr[3] as unknown[];
        // interp = ['interpolate', ['linear'], ['get', 'sunValue'], 0, colour, ...]
        const mapStops = interp.slice(3);
        const mapColourAt = (angle: number) => {
            for (let i = 0; i < mapStops.length; i += 2) {
                if (mapStops[i] === angle) return mapStops[i + 1];
            }
            return undefined;
        };
        // Legend position → angle: 0→0, 0.25→90, 0.5→180, 0.75→270, 1.0→360
        expect(stops[0][1]).toBe(mapColourAt(0));
        expect(stops.find(s => s[0] === 0.25)?.[1]).toBe(mapColourAt(90));
        expect(stops.find(s => s[0] === 0.5)?.[1]).toBe(mapColourAt(180));
        expect(stops.find(s => s[0] === 0.75)?.[1]).toBe(mapColourAt(270));
        expect(stops.find(s => s[0] === 1.0)?.[1]).toBe(mapColourAt(360));
    });

    it('returns no stops for transportMode — it has no gradient', () => {
        expect(getColourStops('transportMode', ranges, 0)).toEqual([]);
    });
});
