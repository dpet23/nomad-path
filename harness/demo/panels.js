// Shared panel convention for the demo's toolbar widgets.
//
// The profiling and build panels both anchor top-centre under the toolbar —
// the horizontal centre is the one strip clear of MapLibre's corner controls.
// That means only one can usefully be open at a time, so opening one closes
// the others.
//
// The widgets stay independent: they agree on a marker class and this helper
// rather than knowing about each other, so a third panel needs no edits here
// or in the existing widgets.

/** Marker class every top-centre demo panel carries. */
export const PANEL_CLASS = 'np-panel';

/**
 * Hide every registered panel except `keep`, and sync the aria-expanded of
 * whichever toggle controls it.
 *
 * @param {HTMLElement} keep - the panel being opened.
 * @returns {void}
 */
export function closeOtherPanels(keep) {
    for (const el of document.querySelectorAll(`.${PANEL_CLASS}`)) {
        if (el === keep || el.hidden) continue;
        el.hidden = true;
        // The toggle is linked by aria-controls so its label stays truthful.
        const toggle = document.querySelector(`[aria-controls="${el.id}"]`);
        toggle?.setAttribute('aria-expanded', 'false');
    }
}
