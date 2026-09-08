// Shared panel convention for the demo's toolbar widgets.
//
// The profiling and build panels both anchor top-centre under the toolbar —
// the horizontal centre is the one strip clear of MapLibre's corner controls.
// That means only one can usefully be open at a time, so opening one closes
// the others.
//
// Registration is explicit rather than a document query. An earlier version
// selected `.np-panel`, which is the LIBRARY's BasePanel class — every legend
// extends it — so opening a demo panel hid the track, attribute and POI
// legends with no way to get them back. A registry can only ever close panels
// that opted in, so the harness cannot reach into library UI by accident.

/** @type {Set<{panel: HTMLElement, toggle: HTMLElement}>} */
const registered = new Set();

/**
 * Register a demo panel and its toolbar toggle for mutual exclusion.
 *
 * @param {HTMLElement} panel  - the panel element, hidden via the `hidden` attribute.
 * @param {HTMLElement} toggle - the toolbar button controlling it.
 * @returns {void}
 */
export function registerPanel(panel, toggle) {
    registered.add({ panel, toggle });
}

/**
 * Hide every registered panel except `keep`, keeping each toggle's
 * aria-expanded truthful.
 *
 * @param {HTMLElement} keep - the panel being opened.
 * @returns {void}
 */
export function closeOtherPanels(keep) {
    for (const { panel, toggle } of registered) {
        if (panel === keep || panel.hidden) continue;
        panel.hidden = true;
        toggle.setAttribute('aria-expanded', 'false');
    }
}
