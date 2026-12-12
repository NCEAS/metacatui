"use strict";

/**
 * A complete {@link ExportSurface} with no map behind it, for testing the
 * export tool without a GPU. Methods are sinon spies or stubs, so tests can
 * check calls or replace return values. The contract spec runs against it as
 * well as the Cesium adapter, so it cannot drift from the real one.
 */
define([], () => {
  /**
   * @param {object} [options] Options.
   * @param {number} [options.width] The map's width, in CSS pixels.
   * @param {number} [options.height] The map's height, in CSS pixels.
   * @returns {object} The fake surface. Besides the interface it has
   * `emitRender()`, `emitRenderError(error)` and a `load` object whose `busy`
   * and `progress` are what `trackLoading().getState()` returns.
   */
  function makeFakeExportSurface({ width = 1000, height = 600 } = {}) {
    const el = document.createElement("div");
    const inputEl = document.createElement("canvas");
    el.appendChild(inputEl);
    const renderListeners = new Set();
    const errorListeners = new Set();
    const load = { busy: 0, progress: 0 };
    const listen = (set) => (callback) => {
      set.add(callback);
      return () => set.delete(callback);
    };

    const surface = {
      el,
      inputEl,
      capabilities: { topDown: true, heading: true },
      load,
      closed: false,
      getViewportRect: () => ({
        left: 0,
        top: 0,
        right: width,
        bottom: height,
        width,
        height,
      }),
      getViewportSize: () => ({ width, height }),
      getPixelRatio: () => 1,
      getRenderLimits: () => ({}),
      onRender: sinon.spy(listen(renderListeners)),
      onRenderError: sinon.spy(listen(errorListeners)),
      requestRender: sinon.spy(),
      isClosed: () => surface.closed,
      setCameraInputsEnabled: sinon.spy(),
      enterTopDown: sinon.spy(),
      exitTopDown: sinon.spy(),
      rotateHeadingBy: sinon.spy(),
      getHeading: () => 0,
      getMetersPerPixel: () => 10,
      trackLoading: sinon.spy(() => ({
        getState: () => ({ busy: load.busy, progress: load.progress }),
        describe: () => ({ busy: load.busy }),
        stop: sinon.spy(),
      })),
      setResolutionScale: sinon.spy(),
      guardRenderLoop: sinon.spy(() => () => {}),
      captureFrame: sinon.spy((draw) => {
        const source = document.createElement("canvas");
        source.width = width * 2;
        source.height = height * 2;
        draw(source);
      }),
      emitRender: () => renderListeners.forEach((callback) => callback()),
      emitRenderError: (error) =>
        errorListeners.forEach((callback) => callback(error)),
    };
    return surface;
  }

  return makeFakeExportSurface;
});
