"use strict";

/**
 * The contract between the map export tool and the map widget that draws the
 * map. The export controller, overlay and exporter use the map only through
 * this interface, so they do not depend on the map library. Each map library
 * has an adapter that implements it (see {@link CesiumExportSurface}); to
 * export from a different map library, write a new adapter and return it from
 * {@link MapWidgetContainerView#getExportSurface}.
 *
 * The members describe what the export needs, not how a library provides it.
 * Decisions such as how long to wait for data, where to measure the scale and
 * which gestures rotate the map belong to the export modules, not the adapter.
 * All positions and sizes are in CSS pixels, relative to the top left of the
 * map, unless stated otherwise.
 * @module ExportSurface
 * @classcategory Views/Maps/Export/Surface
 * @since 0.0.0
 */
define([], () => {
  /**
   * @typedef {object} RenderLimits
   * @property {number} [maxViewportWidth] The widest image the GPU can draw.
   * @property {number} [maxViewportHeight] The tallest image the GPU can
   * draw.
   * @property {number} [maxRenderbufferSize] The largest render buffer.
   */

  /**
   * Reports how much of the map is still loading, while it is being tracked.
   * @typedef {object} LoadTracker
   * @property {function(): {busy: number, progress: number}} getState `busy`
   * is how many things the map is still loading for the current view (0 when
   * it has everything it needs). `progress` only ever increases, and
   * increases whenever something finishes loading, so that a slow load can be
   * told apart from a stuck one.
   * @property {function(): object} describe Details of what is still
   * loading, for the log when the export gives up waiting.
   * @property {function(): void} stop Stop tracking.
   */

  /**
   * @typedef {object} ExportSurface
   * @property {HTMLElement} el The element that holds the map. The export
   * overlay is added to it, and it is watched for size changes.
   * @property {HTMLElement} inputEl The element that receives pointer input on
   * the map, for the heading rotation gesture.
   * @property {{topDown: boolean, heading: boolean}} capabilities Whether the
   * map can be locked to a top-down view, and whether its heading can be
   * rotated.
   * @property {function(): DOMRect} getViewportRect The map's drawing area,
   * in page coordinates.
   * @property {function(): {width: number, height: number}} getViewportSize
   * The size of the map's drawing area.
   * @property {function(): number} getPixelRatio Device pixels per CSS pixel
   * in the map's drawing area, not counting `setResolutionScale`.
   * @property {function(): RenderLimits} getRenderLimits The GPU's size
   * limits, where known.
   * @property {function(Function): Function} onRender Calls the function
   * after each frame the map draws. Returns a function that stops it.
   * @property {function(function(Error): void): Function} onRenderError Calls
   * the function when the map fails to draw. Returns a function that stops it.
   * @property {function(): void} requestRender Asks the map to draw a frame.
   * @property {function(): boolean} isClosed True once the map has been
   * closed.
   * @property {function(boolean): void} setCameraInputsEnabled Allows or
   * blocks the user from moving the map. Blocking also stops a flight.
   * @property {function(): void} enterTopDown Locks the view to look straight
   * down. The user can still pan, zoom and rotate the heading.
   * @property {function(): void} exitTopDown Restores the normal controls.
   * @property {function(number): void} rotateHeadingBy Turns the view by an
   * angle, in radians. Positive values turn the map counter-clockwise.
   * @property {function(): number} getHeading The direction the top of the
   * view faces, in radians clockwise from north.
   * @property {Function} getMetersPerPixel Takes a point (`{x, y}`) and
   * returns the ground distance of one CSS pixel there, or null when the
   * ground is not there (e.g. the sky).
   * @property {function(): LoadTracker} trackLoading Starts tracking what the
   * map is loading.
   * @property {function(number): void} setResolutionScale Draws the map at a
   * multiple of its normal resolution, with matching detail, without
   * changing its size on screen. Call with 1 to restore.
   * @property {function(): Function} guardRenderLoop Prepares the map for a
   * draw that may fail, so that a failure does not leave it broken. Returns
   * a function that undoes this and recovers from a failure, and may return
   * a promise to wait for while it does.
   * @property {Function} captureFrame Draws one frame without anything that
   * is only meant for interactive use (such as selection highlights), and
   * passes the drawn image (a `CanvasImageSource`) to the given function.
   * The function must copy what it needs at once. Throws if the frame cannot
   * be drawn; an error with a `maxResolutionScale` means the frame can be
   * drawn at that resolution scale or lower. Call it within
   * `guardRenderLoop`.
   */

  /** The members every {@link ExportSurface} must have. */
  const REQUIRED_MEMBERS = [
    "el",
    "inputEl",
    "capabilities",
    "getViewportRect",
    "getViewportSize",
    "getPixelRatio",
    "getRenderLimits",
    "onRender",
    "onRenderError",
    "requestRender",
    "isClosed",
    "setCameraInputsEnabled",
    "enterTopDown",
    "exitTopDown",
    "rotateHeadingBy",
    "getHeading",
    "getMetersPerPixel",
    "trackLoading",
    "setResolutionScale",
    "guardRenderLoop",
    "captureFrame",
  ];

  /**
   * Checks that an object has every member of the {@link ExportSurface}
   * contract, so that an incomplete adapter fails when it is created rather
   * than part way through an export.
   * @param {object} surface The object to check.
   * @returns {ExportSurface} The same object.
   * @throws {TypeError} When a member is missing.
   */
  function assertSurface(surface) {
    const missing = surface
      ? REQUIRED_MEMBERS.filter((name) => surface[name] === undefined)
      : REQUIRED_MEMBERS;
    if (missing.length) {
      throw new TypeError(
        `The map export surface is missing: ${missing.join(", ")}.`,
      );
    }
    return surface;
  }

  return { REQUIRED_MEMBERS, assertSurface };
});
