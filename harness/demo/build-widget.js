// Demo-only build widget: pick a local folder (or files) and run the
// preprocessing pipeline in the browser, with no terminal.
//
// The pipeline itself runs in a Web Worker (dist/preprocessing-worker.js),
// not here. That is not for background-threading its own sake: the pipeline
// reads files synchronously, and browsers only permit synchronous file reads
// (FileReaderSync) inside a worker, where there is no UI to freeze. Running
// it there is what lets preprocessing/lib/* stay synchronous and shared with
// the Node CLI rather than forking into an async browser copy.
//
// It also makes cancellation real: worker.terminate() stops the thread
// outright, mid-parse, with no cooperation needed from the pipeline. A build
// running on the page thread could only be stopped at checkpoints we would
// have to add.
//
// Lives in the harness, NOT the library: it consumes the worker's message
// protocol and the library's public create surface, so it ships with nothing.
//
// Styling lives in the sibling `build-widget.css` (linked by index.html).

import { closeOtherPanels, PANEL_CLASS } from './panels.js';

const WORKER_URL = '../dist/preprocessing-worker.js';

/**
 * Mount the build widget: a "Build…" toggle in the toolbar, and a panel
 * holding the pickers, the progress log, and the finished build's download.
 *
 * The toggle follows profiling-widget.js — one button that opens and closes,
 * carrying aria-expanded — so both demo panels behave the same way. Closing
 * therefore has NO side effect on a running build; cancelling is its own
 * button, shown only while a build is in flight.
 *
 * @param {HTMLElement} toolbarEl - the demo toolbar to mount into.
 * @param {object} handlers
 * @param {(geojson: object, tripName: string) => Promise<void>} handlers.onBuilt -
 *   called with a validated FeatureCollection when a build succeeds.
 * @returns {void}
 */
export function mountBuildWidget(toolbarEl, { onBuilt }) {
    // `webkitdirectory` is the only folder-picking API available on Android
    // Chrome — showDirectoryPicker is desktop-Chromium only, and drag-and-drop
    // of folders does not exist on mobile. Despite the vendor prefix it is
    // supported across all current browsers.
    const folderInput = document.createElement('input');
    folderInput.type = 'file';
    folderInput.hidden = true;
    folderInput.multiple = true;
    folderInput.webkitdirectory = true;

    const fileInput = document.createElement('input');
    fileInput.type = 'file';
    fileInput.hidden = true;
    fileInput.multiple = true;
    fileInput.accept = '.gpx,.kml';

    // --- panel ----------------------------------------------------------
    const panel = document.createElement('div');
    panel.className = `np-build ${PANEL_CLASS}`;
    panel.id = 'np-build-panel';
    panel.hidden = true;
    panel.innerHTML =
        '<div class="np-build__head">' +
        '<span class="np-build__spinner" hidden></span>' +
        '<h2 class="np-build__title">Build</h2>' +
        '<span class="np-build__elapsed"></span>' +
        '</div>' +
        '<div class="np-build__pickers">' +
        '<button type="button" class="np-build__btn np-build__pick-folder">Open folder…</button>' +
        '<button type="button" class="np-build__btn np-build__pick-files">Open files…</button>' +
        '<button type="button" class="np-build__btn np-build__cancel" hidden>Cancel</button>' +
        '</div>' +
        '<ul class="np-build__log" hidden></ul>' +
        '<div class="np-build__actions" hidden>' +
        '<a class="np-build__btn np-build__download" download="trip-data.geojson">Download</a>' +
        '</div>';

    const log = panel.querySelector('.np-build__log');
    const spinner = panel.querySelector('.np-build__spinner');
    const elapsedEl = panel.querySelector('.np-build__elapsed');
    const actions = panel.querySelector('.np-build__actions');
    const download = panel.querySelector('.np-build__download');
    const folderBtn = panel.querySelector('.np-build__pick-folder');
    const fileBtn = panel.querySelector('.np-build__pick-files');
    const cancelBtn = panel.querySelector('.np-build__cancel');

    const toggle = document.createElement('button');
    toggle.type = 'button';
    toggle.className = 'np-build__toggle';
    toggle.textContent = 'Build…';
    toggle.setAttribute('aria-expanded', 'false');
    toggle.setAttribute('aria-controls', panel.id);
    toggle.addEventListener('click', () => {
        const opening = panel.hidden;
        // Both demo panels share the top-centre anchor, so opening one closes
        // any other. `.np-panel` is the marker the widgets agree on; each
        // still owns its own toggle state via aria-expanded.
        if (opening) closeOtherPanels(panel);
        panel.hidden = !opening;
        toggle.setAttribute('aria-expanded', String(opening));
    });

    toolbarEl.append(folderInput, fileInput, toggle);
    // Mount the panel in the positioned #stage (the map area below the
    // toolbar) so its top-centre anchor sits under the toolbar, not over it.
    (document.getElementById('stage') ?? document.body).appendChild(panel);

    /** The worker of the build currently running, or null when idle. */
    let activeWorker = null;
    /** Object URL backing the download link; revoked before being replaced. */
    let downloadUrl = null;
    let timerId = null;
    let startedAt = 0;

    folderBtn.addEventListener('click', () => folderInput.click());
    fileBtn.addEventListener('click', () => fileInput.click());
    cancelBtn.addEventListener('click', () => cancel());

    folderInput.addEventListener('change', () => {
        run([...folderInput.files]);
        // Reset so picking the SAME folder again still fires a change event.
        folderInput.value = '';
    });
    fileInput.addEventListener('change', () => {
        run([...fileInput.files]);
        fileInput.value = '';
    });

    /**
     * Build the picked files, then hand the result to the demo.
     *
     * @param {File[]} files
     */
    function run(files) {
        if (files.length === 0) return;

        // A pick while a build is running replaces it rather than racing it.
        cancel();

        // The trip name the CLI derives from the input directory's parent; in
        // the browser the picked folder itself is the closest equivalent.
        const root = files[0].webkitRelativePath?.split('/')[0];
        const tripName = titleCase(root ?? 'Trip');

        resetPanel();
        append(`Building ${tripName} — ${files.length} file${files.length === 1 ? '' : 's'}…`);
        setRunning(true);

        // A fresh worker per build: the pipeline holds no state worth reusing,
        // and a new one cannot inherit a wedged or terminated predecessor.
        const worker = new Worker(new URL(WORKER_URL, import.meta.url), { type: 'module' });
        activeWorker = worker;

        worker.onmessage = async (event) => {
            // Ignore anything from a worker we already cancelled or replaced.
            if (activeWorker !== worker) return;
            worker.terminate();
            activeWorker = null;
            setRunning(false);

            const msg = event.data;
            if (!msg.ok) {
                // Mirrors the CLI's [FAIL] categories.
                append(`${msg.kind}: ${msg.detail}`, 'error');
                return;
            }

            append(summarise(msg.stats), 'ok');
            offerDownload(msg.geojson);

            try {
                append('Rendering…');
                await onBuilt(msg.geojson, tripName);
                append('Done — the map is showing this build.', 'ok');
            } catch (err) {
                append(`Render failed: ${err.message}`, 'error');
            }
        };

        worker.onerror = (err) => {
            if (activeWorker !== worker) return;
            worker.terminate();
            activeWorker = null;
            setRunning(false);
            // A worker that fails to load reports an opaque event, so name the
            // likely cause rather than showing an empty message.
            append(
                `Worker failed: ${err.message || 'could not load the preprocessing worker'}`,
                'error',
            );
        };

        worker.postMessage({ files, tripName });
    }

    /** Stop any running build. Safe to call when idle. */
    function cancel() {
        if (!activeWorker) return;
        activeWorker.terminate();
        activeWorker = null;
        setRunning(false);
        append('Cancelled.', 'error');
    }

    /**
     * @param {string} text
     * @param {'ok'|'error'} [kind]
     */
    function append(text, kind) {
        const li = document.createElement('li');
        li.className = 'np-build__line' + (kind ? ` np-build__line--${kind}` : '');
        li.textContent = text;
        log.appendChild(li);
        log.hidden = false;
        log.scrollTop = log.scrollHeight;
    }

    function resetPanel() {
        log.replaceChildren();
        log.hidden = true;
        actions.hidden = true;
        elapsedEl.textContent = '';
    }

    /** @param {boolean} running */
    function setRunning(running) {
        spinner.hidden = !running;
        cancelBtn.hidden = !running;
        folderBtn.disabled = running;
        fileBtn.disabled = running;

        clearInterval(timerId);
        timerId = null;
        if (running) {
            startedAt = performance.now();
            elapsedEl.textContent = '0.0s';
            timerId = setInterval(() => {
                elapsedEl.textContent = `${((performance.now() - startedAt) / 1000).toFixed(1)}s`;
            }, 100);
        } else if (startedAt) {
            elapsedEl.textContent = `${((performance.now() - startedAt) / 1000).toFixed(1)}s`;
        }
    }

    /** @param {object} geojson */
    function offerDownload(geojson) {
        if (downloadUrl) URL.revokeObjectURL(downloadUrl);
        downloadUrl = URL.createObjectURL(
            new Blob([JSON.stringify(geojson)], { type: 'application/geo+json' }),
        );
        download.href = downloadUrl;
        actions.hidden = false;
    }
}

/**
 * Summarise a finished build, echoing the shape of the CLI's [OK] line.
 *
 * @param {object} stats - geojson.metadata.stats plus a `skipped` count
 * @returns {string}
 */
function summarise(stats) {
    const modes = Object.entries(stats.transportModes ?? {})
        .sort((a, b) => b[1] - a[1])
        .map(([mode, n]) => `${n} ${mode}`)
        .join(', ');

    const parts = [`${stats.trackCount} tracks${modes ? ` (${modes})` : ''}`];
    if (stats.waypointCount > 0) parts.push(`${stats.waypointCount} POI`);
    if (stats.dateRange) parts.push(`${stats.dateRange.start} → ${stats.dateRange.end}`);
    if (stats.skipped > 0) parts.push(`${stats.skipped} skipped`);
    return parts.join(' | ');
}

/**
 * @param {string} s
 * @returns {string}
 */
function titleCase(s) {
    return s.replace(/[-_]+/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
}
