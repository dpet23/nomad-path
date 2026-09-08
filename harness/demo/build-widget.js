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
// Lives in the harness, NOT the library: it consumes the worker's message
// protocol and the library's public create/replace surface, so it ships with
// nothing.
//
// Styling lives in the sibling `build-widget.css` (linked by index.html).

const WORKER_URL = '../dist/preprocessing-worker.js';

/**
 * Mount the build widget: folder/file pickers in the toolbar, plus a download
 * link for the built GeoJSON.
 *
 * @param {HTMLElement} toolbarEl - the demo toolbar to mount into.
 * @param {object} handlers
 * @param {(geojson: object, tripName: string) => Promise<void>} handlers.onBuilt -
 *   called with a validated FeatureCollection when a build succeeds.
 * @param {(msg: string, kind?: string) => void} handlers.onStatus -
 *   progress and error reporting, matching the demo's status toast.
 * @returns {void}
 */
export function mountBuildWidget(toolbarEl, { onBuilt, onStatus }) {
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

    const folderBtn = makeButton('Open folder…', () => folderInput.click());
    const fileBtn = makeButton('Open files…', () => fileInput.click());

    // Download of the built result. An object URL rather than a data: URI so
    // a large trip does not have to fit in a URL.
    const download = document.createElement('a');
    download.className = 'np-build__btn np-build__download';
    download.textContent = 'Download';
    download.download = 'trip-data.geojson';
    download.hidden = true;
    let downloadUrl;

    folderInput.addEventListener('change', () => run([...folderInput.files]));
    fileInput.addEventListener('change', () => run([...fileInput.files]));

    toolbarEl.append(folderInput, fileInput, folderBtn, fileBtn, download);

    /**
     * Build the picked files, then hand the result to the demo.
     *
     * @param {File[]} files
     */
    function run(files) {
        if (files.length === 0) return;

        // The trip name the CLI derives from the input directory's parent; in
        // the browser the picked folder itself is the closest equivalent.
        const first = files[0];
        const root = first.webkitRelativePath?.split('/')[0];
        const tripName = titleCase(root ?? 'Trip');

        setBusy(true);
        onStatus(`Building ${files.length} file${files.length === 1 ? '' : 's'}…`);

        // A fresh worker per build: the pipeline holds no state worth reusing,
        // and a new one cannot inherit a wedged predecessor.
        const worker = new Worker(new URL(WORKER_URL, import.meta.url), { type: 'module' });

        worker.onmessage = async (event) => {
            worker.terminate();
            const msg = event.data;

            if (!msg.ok) {
                // Mirrors the CLI's [FAIL] categories.
                onStatus(`${msg.kind}: ${msg.detail}`, 'error');
                setBusy(false);
                return;
            }

            offerDownload(msg.geojson);
            try {
                await onBuilt(msg.geojson, tripName);
                onStatus(summarise(msg.stats));
            } catch (err) {
                onStatus(`Render failed: ${err.message}`, 'error');
            }
            setBusy(false);
        };

        worker.onerror = (err) => {
            worker.terminate();
            // A worker that fails to load reports an opaque event, so name the
            // likely cause rather than showing an empty message.
            onStatus(
                `Worker failed: ${err.message || 'could not load the preprocessing worker'}`,
                'error',
            );
            setBusy(false);
        };

        worker.postMessage({ files, tripName });
    }

    /** @param {object} geojson */
    function offerDownload(geojson) {
        if (downloadUrl) URL.revokeObjectURL(downloadUrl);
        downloadUrl = URL.createObjectURL(
            new Blob([JSON.stringify(geojson)], { type: 'application/geo+json' }),
        );
        download.href = downloadUrl;
        download.hidden = false;
    }

    /** @param {boolean} busy */
    function setBusy(busy) {
        folderBtn.disabled = busy;
        fileBtn.disabled = busy;
    }
}

/**
 * @param {string} label
 * @param {() => void} onClick
 * @returns {HTMLButtonElement}
 */
function makeButton(label, onClick) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'np-build__btn';
    btn.textContent = label;
    btn.addEventListener('click', onClick);
    return btn;
}

/**
 * Summarise a finished build, echoing the shape of the CLI's [OK] line.
 *
 * @param {{trackCount: number, waypointCount: number, skipped: number}} stats
 * @returns {string}
 */
function summarise(stats) {
    const parts = [`${stats.trackCount} tracks`];
    if (stats.waypointCount > 0) parts.push(`${stats.waypointCount} POI`);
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
