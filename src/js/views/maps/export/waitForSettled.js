"use strict";

/**
 * Waits until the map has loaded the data for the current view, so that the
 * export does not capture a half-drawn map.
 * @module waitForSettled
 * @classcategory Views/Maps/Export
 * @since 0.0.0
 */
define(["views/maps/export/constants", "models/maps/export/exportLayers"], (
  constants,
  getExportLayers,
) => {
  const {
    EXPORT_SETTLE_TIMEOUT_MS,
    EXPORT_SETTLE_STALL_MS,
    EXPORT_SETTLE_STABLE_FRAMES,
    EXPORT_QUIET_MS,
  } = constants;

  /** How often, in milliseconds, the loading state is checked. */
  const CHECK_INTERVAL_MS = 100;

  /**
   * Logs the layers that failed to load, so a missing layer can be traced.
   * @param {Map} model The map model.
   * @returns {number} How many layers failed.
   */
  function reportFailedLayers(model) {
    const failed = getExportLayers.getFailedLayers(model);
    if (failed.length) {
      // eslint-disable-next-line no-console
      console.warn(
        `Map export: layers failed to load. ${JSON.stringify(
          failed.map((asset) => ({
            label: asset.get("label"),
            type: asset.get("type"),
            details: String(asset.get("statusDetails")),
          })),
        )}`,
      );
    }
    return failed.length;
  }

  /**
   * @param {Map} model The map model.
   * @returns {object|null} The active terrain's status, for the log.
   */
  function describeTerrain(model) {
    const terrain = model.get?.("terrains")?.first?.();
    return terrain
      ? { status: terrain.get("status"), visible: terrain.isVisible() }
      : null;
  }

  /**
   * Waits until the map has finished loading the data for the current view.
   * Resolves once nothing has been loading for `EXPORT_QUIET_MS` and at least
   * `EXPORT_SETTLE_STABLE_FRAMES` frames have been drawn. Gives up when
   * nothing has progressed for `EXPORT_SETTLE_STALL_MS`, or when
   * `EXPORT_SETTLE_TIMEOUT_MS` has passed in total, and logs what was still
   * loading. Progress is the map loading something, or a layer finishing
   * loading.
   * @param {ExportSurface} surface The map.
   * @param {Map} model The map model, for the layers' loading status.
   * @param {object} [options] Options.
   * @param {AbortSignal} [options.signal] Rejects with an AbortError when
   * aborted.
   * @returns {Promise<{settled: boolean, failedLayers: number}>} `settled`
   * is false when a limit was reached first, or when a visible layer failed
   * to load. `failedLayers` is how many visible layers failed. Rejects if the
   * map fails to draw or is closed.
   */
  function waitForSettled(surface, model, { signal } = {}) {
    return new Promise((resolve, reject) => {
      let frames = 0;
      let idleSince = null;
      let done = false;
      const start = Date.now();
      let lastProgress = start;
      let lastBusy = Infinity;
      let mostProgress = 0;
      let timer = null;
      let removeAbort = () => {};

      const tracker = surface.trackLoading();
      const removeRender = surface.onRender(() => {
        frames += 1;
      });
      // A map that fails to draw will not recover, so waiting longer is futile.
      const removeRenderError = surface.onRenderError((error) => {
        // eslint-disable-next-line no-use-before-define
        finish(
          reject,
          error instanceof Error ? error : new Error(String(error)),
        );
      });

      const finish = (settle, value) => {
        if (done) return;
        done = true;
        clearInterval(timer);
        tracker.stop();
        removeRender();
        removeRenderError();
        removeAbort();
        settle(value);
      };

      const check = () => {
        if (surface.isClosed()) {
          finish(reject, new Error("The map was closed."));
          return;
        }
        const now = Date.now();
        const state = tracker.getState();
        const loadingLayers = getExportLayers.getLoadingLayers(model).length;
        const busy = state.busy + loadingLayers;
        if (busy < lastBusy || state.progress > mostProgress) {
          lastProgress = now;
        }
        lastBusy = busy;
        mostProgress = Math.max(mostProgress, state.progress);

        if (busy !== 0) {
          idleSince = null;
        } else if (idleSince === null) {
          idleSince = now;
          frames = 0;
        } else if (
          now - idleSince >= EXPORT_QUIET_MS &&
          frames >= EXPORT_SETTLE_STABLE_FRAMES
        ) {
          const failedLayers = reportFailedLayers(model);
          finish(resolve, { settled: failedLayers === 0, failedLayers });
          return;
        }

        const stalled = now - lastProgress >= EXPORT_SETTLE_STALL_MS;
        if (stalled || now - start >= EXPORT_SETTLE_TIMEOUT_MS) {
          // Stringified so the details show without expanding the object.
          // eslint-disable-next-line no-console
          console.warn(
            `Map export: gave up waiting for the map. ${JSON.stringify({
              reason: stalled ? "no progress" : "time limit",
              waitedMs: now - start,
              layersLoading: loadingLayers,
              terrain: describeTerrain(model),
              ...tracker.describe(),
              frames,
              hidden: document.hidden,
            })}`,
          );
          finish(resolve, {
            settled: false,
            failedLayers: reportFailedLayers(model),
          });
          return;
        }
        // Maps that only draw when asked would otherwise never progress.
        surface.requestRender();
      };

      if (signal) {
        const abort = () =>
          finish(reject, new DOMException("Aborted", "AbortError"));
        if (signal.aborted) {
          abort();
          return;
        }
        signal.addEventListener("abort", abort, { once: true });
        removeAbort = () => signal.removeEventListener("abort", abort);
      }
      timer = setInterval(check, CHECK_INTERVAL_MS);
      surface.requestRender();
    });
  }

  return waitForSettled;
});
