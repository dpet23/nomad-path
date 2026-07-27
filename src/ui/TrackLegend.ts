import type { TrackFeature } from '../contract/types';
import { deriveTrackId, extractTracks } from '../core/DataLoader';
import { profileAction } from '../core/MapEngine';
import type { LegendPanelConfig } from '../data/types';
import { TRANSPORT_MODE_NONE_COLOUR, TRANSPORT_MODE_NONE_LABEL } from '../styling/ColorRamps';
import { BasePanel } from './BasePanel';
import type { UIContext } from './UIContext';

// ---------------------------------------------------------------------------
// Day label formatting
// ---------------------------------------------------------------------------

const DATE_FMT = new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric' });

/** Measure name for any track-visibility toggle (single row or day group). */
const TOGGLE_TRACK_MEASURE = 'nomadpath.Toggle track';

/**
 * Format a day key as "Mar 15".
 *
 * Day keys are ISO dates, except for tracks whose source file had no
 * timestamps: those fall back to the slugified filename stem, which is shown
 * as-is rather than run through a date formatter that would render it as
 * "Invalid Date".
 */
function formatDayLabel(day: string): string {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return day;
    const [y, m, d] = day.split('-').map(Number);
    return DATE_FMT.format(new Date(y, m - 1, d));
}

// ---------------------------------------------------------------------------
// Track grouping
// ---------------------------------------------------------------------------

/** A group of tracks sharing the same day key. */
export interface DayGroup {
    day: string;
    label: string;
    tracks: TrackFeature[];
}

/** Group tracks by day, sorted chronologically. */
export function groupTracksByDay(tracks: TrackFeature[]): DayGroup[] {
    const byDay = new Map<string, TrackFeature[]>();
    for (const t of tracks) {
        const day = t.properties.day;
        const arr = byDay.get(day);
        if (arr) {
            arr.push(t);
        } else {
            byDay.set(day, [t]);
        }
    }

    const days = [...byDay.keys()];
    let dayNum = 0;

    return days.map(day => {
        const grouped = byDay.get(day)!;

        dayNum++;
        const label = `Day ${dayNum} \u2014 ${formatDayLabel(day)}`;

        return { day, label, tracks: grouped };
    });
}

// ---------------------------------------------------------------------------
// Callbacks
// ---------------------------------------------------------------------------

/** Callbacks for TrackLegend interactions. */
export interface TrackLegendCallbacks {
    onVisibilityChange?: (trackId: string, visible: boolean) => void;
    onZoomToTrack?: (trackId: string) => void;
}

// ---------------------------------------------------------------------------
// TrackLegend
// ---------------------------------------------------------------------------

/**
 * Legend panel listing tracks grouped by day with visibility checkboxes
 * and zoom-to-track buttons.
 */
export class TrackLegend extends BasePanel {
    private readonly _ctx: UIContext;
    private readonly _callbacks: TrackLegendCallbacks;
    private readonly _checkboxes = new Map<string, HTMLInputElement>();

    /**
     * Create and render the track legend panel.
     *
     * @param mapContainer - map container element
     * @param ctx - shared UI context
     * @param config - panel position and collapsed state
     * @param callbacks - optional interaction callbacks
     */
    constructor(
        mapContainer: HTMLElement,
        ctx: UIContext,
        config?: LegendPanelConfig,
        callbacks?: TrackLegendCallbacks,
    ) {
        super(mapContainer, 'np-track-legend', 'Tracks', config);
        this._ctx = ctx;
        this._callbacks = callbacks ?? {};
        this._render();
    }

    /** Rebuild the legend contents from current data. */
    update(): void {
        this.bodyEl.innerHTML = '';
        this._checkboxes.clear();
        this._render();
    }

    /** Update a checkbox to match external visibility changes. */
    setCheckboxState(trackId: string, visible: boolean): void {
        const cb = this._checkboxes.get(trackId);
        if (cb) cb.checked = visible;
    }

    /** Build and append day-group elements for all tracks. */
    private _render(): void {
        const tracks = extractTracks(this._ctx.trips);
        const groups = groupTracksByDay(tracks);

        for (const group of groups) {
            this._renderDayGroup(group);
        }
    }

    /** Render a collapsible day-group section. */
    private _renderDayGroup(group: DayGroup): void {
        const trackIds = group.tracks.map(t => deriveTrackId(t));

        const wrapper = document.createElement('div');
        wrapper.className = 'np-day-group np-day-group--collapsed';

        const header = document.createElement('div');
        header.className = 'np-day-header np-day-header--collapsed';

        // Group visibility checkbox — tristate
        const groupCheckbox = document.createElement('input');
        groupCheckbox.type = 'checkbox';
        groupCheckbox.className = 'np-track-row__checkbox';
        const updateGroupCheckbox = () => {
            const visibleCount = trackIds.filter(id => this._ctx.layers.isTrackVisible(id)).length;
            groupCheckbox.checked = visibleCount > 0;
            groupCheckbox.indeterminate = visibleCount > 0 && visibleCount < trackIds.length;
        };
        updateGroupCheckbox();
        groupCheckbox.addEventListener('click', e => e.stopPropagation());
        groupCheckbox.addEventListener('change', () => {
            // Same action as a single-track toggle, just over N tracks (N setFilters
            // + one repaint) — profiled under the same 'Toggle track' measure so the
            // widget's toggle row reflects the last visibility toggle, group or not.
            profileAction(
                this._ctx.map,
                TOGGLE_TRACK_MEASURE,
                () => this._applyGroupVisibility(trackIds, groupCheckbox.checked),
                () => ({ segments: this._ctx.layers.visibleSegmentCount }),
            );
        });
        header.appendChild(groupCheckbox);

        const toggle = document.createElement('span');
        toggle.className = 'np-toggle';
        toggle.textContent = '\u25BC';
        header.appendChild(toggle);

        const label = document.createElement('span');
        label.textContent = group.label;
        header.appendChild(label);

        const zoomBtn = document.createElement('button');
        zoomBtn.className = 'np-track-row__action';
        zoomBtn.title = 'Zoom to day';
        zoomBtn.textContent = '\u{1F50D}';
        zoomBtn.addEventListener('click', e => {
            e.stopPropagation();
            this._ctx.fitToTrackGroup(trackIds);
        });
        header.appendChild(zoomBtn);

        header.addEventListener('click', () => {
            wrapper.classList.toggle('np-day-group--collapsed');
            header.classList.toggle('np-day-header--collapsed');
        });
        wrapper.appendChild(header);

        for (const track of group.tracks) {
            this._renderTrackRow(wrapper, track, updateGroupCheckbox);
        }

        this.bodyEl.appendChild(wrapper);
    }

    /**
     * Apply a group checkbox state to all its tracks: set each track's layer
     * visibility, sync the row checkbox + zoom button, then fire the visibility
     * callback once. Extracted from the group handler so the handler stays simple.
     */
    private _applyGroupVisibility(trackIds: string[], visible: boolean): void {
        for (const id of trackIds) {
            this._ctx.layers.setTrackVisible(id, visible);
            const cb = this._checkboxes.get(id);
            if (cb) {
                cb.checked = visible;
                const btn = cb.closest('.np-track-row')?.querySelector<HTMLButtonElement>('.np-track-row__action');
                if (btn) btn.disabled = !visible;
            }
        }
        this._callbacks.onVisibilityChange?.(trackIds[0] ?? '', visible);
    }

    /** Render a single track row with checkbox, name, transport mode, and zoom button. */
    private _renderTrackRow(parent: HTMLElement, track: TrackFeature, onGroupUpdate?: () => void): void {
        const trackId = deriveTrackId(track);
        const { name, transportMode } = track.properties;
        const visible = this._ctx.layers.isTrackVisible(trackId);
        const modeColour =
            (transportMode != null ? this._ctx.layers.transportModeColours.get(transportMode) : undefined) ??
            TRANSPORT_MODE_NONE_COLOUR;
        const modeLabel = transportMode ?? TRANSPORT_MODE_NONE_LABEL;

        const row = document.createElement('div');
        row.className = 'np-track-row';

        const checkbox = document.createElement('input');
        checkbox.type = 'checkbox';
        checkbox.className = 'np-track-row__checkbox';
        checkbox.checked = visible;
        this._checkboxes.set(trackId, checkbox);
        row.appendChild(checkbox);

        const nameEl = document.createElement('span');
        nameEl.className = 'np-track-row__name';
        nameEl.textContent = name;
        row.appendChild(nameEl);

        // Mode names are verbatim source strings, so the label is set as text.
        // The colour line repeats what the map draws; the name is what actually
        // identifies the mode, since a long palette cannot keep every pair of
        // colours distinguishable.
        const modeEl = document.createElement('span');
        modeEl.className = 'np-track-row__mode';
        modeEl.title = modeLabel;

        const modeLine = document.createElement('span');
        modeLine.className = 'np-track-row__mode-line';
        modeLine.style.background = modeColour;
        modeEl.appendChild(modeLine);

        const modeText = document.createElement('span');
        modeText.className = 'np-track-row__mode-name';
        modeText.textContent = modeLabel;
        modeEl.appendChild(modeText);

        row.appendChild(modeEl);

        const zoomBtn = document.createElement('button');
        zoomBtn.className = 'np-track-row__action';
        zoomBtn.title = 'Zoom to track';
        zoomBtn.textContent = '\u{1F50D}';
        zoomBtn.disabled = !visible;
        checkbox.addEventListener('change', () => {
            // Profile the WHOLE toggle action — setFilter + range recompute +
            // repaint + scale refresh (via onVisibilityChange) — to its first
            // composited frame. Measured at the UI handler, not the storm-called
            // layer mutators. Segment count is read after the visible set updates.
            profileAction(
                this._ctx.map,
                TOGGLE_TRACK_MEASURE,
                () => {
                    this._ctx.layers.setTrackVisible(trackId, checkbox.checked);
                    zoomBtn.disabled = !checkbox.checked;
                    onGroupUpdate?.();
                    this._callbacks.onVisibilityChange?.(trackId, checkbox.checked);
                },
                () => ({ segments: this._ctx.layers.visibleSegmentCount }),
            );
        });
        zoomBtn.addEventListener('click', e => {
            e.stopPropagation();
            this._ctx.fitToTrack(trackId);
            this._callbacks.onZoomToTrack?.(trackId);
        });
        row.appendChild(zoomBtn);

        parent.appendChild(row);
    }
}
