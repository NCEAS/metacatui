"use strict";

define(["cesium", "views/maps/export/constants"], (Cesium, constants) => {
  const { EXPORT_LEVEL_TOLERANCE_DEG } = constants;

  /**
   * @class CesiumExportSurface
   * @classdesc The {@link ExportSurface} for a {@link CesiumWidgetView}. This
   * is the only part of the map export tool that knows about Cesium.
   *
   * When upgrading Cesium, check that these still work. They are private or
   * internal to Cesium and can change without notice:
   * - `Scene#context._gl`, to read the GPU limits (`getRenderLimits`).
   * - `CesiumWidget#_showRenderLoopErrors`, to hide Cesium's error panel
   *   during an export (`guardRenderLoop`).
   * - `Cesium3DTileset#statistics` (`numberOfLoadedTilesTotal` and the
   *   request counts), to measure loading progress (`trackLoading`).
   *
   * It also relies on these parts of `CesiumWidgetView`: `scene`, `camera`,
   * `widget`, `silhouettes`, `isClosed`, `pixelToMeters`,
   * `updateAllDataSources` and `setOrientationLock`.
   * @classcategory Views/Maps/Export/Surface
   * @name CesiumExportSurface
   * @since 0.0.0
   */
  class CesiumExportSurface {
    /**
     * @param {CesiumWidgetView} view The rendered map widget.
     */
    constructor(view) {
      /**
       * The map widget.
       * @type {CesiumWidgetView}
       */
      this.view = view;
      /**
       * The screen space errors before `setResolutionScale`, or null.
       * @type {object|null}
       */
      this.detailBaseline = null;
      /**
       * The camera's zoom inputs before `enterTopDown`, or undefined.
       * @type {Array|undefined}
       */
      this.savedZoomEventTypes = undefined;
    }

    /** @returns {HTMLElement} The element that holds the map. */
    get el() {
      return this.view.el;
    }

    /** @returns {HTMLCanvasElement} The map canvas. */
    get inputEl() {
      return this.view.scene.canvas;
    }

    /**
     * @returns {{topDown: boolean, heading: boolean}} What this map supports.
     */
    // eslint-disable-next-line class-methods-use-this
    get capabilities() {
      return { topDown: true, heading: true };
    }

    /** @returns {DOMRect} The canvas, in page coordinates. */
    getViewportRect() {
      return this.view.scene.canvas.getBoundingClientRect();
    }

    /** @returns {{width: number, height: number}} The canvas size. */
    getViewportSize() {
      const { canvas } = this.view.scene;
      return { width: canvas.clientWidth, height: canvas.clientHeight };
    }

    /**
     * @returns {number} The number of drawing buffer pixels per CSS pixel,
     * not counting any enlargement from `setResolutionScale`.
     */
    getPixelRatio() {
      const { scene, widget } = this.view;
      const { canvas } = scene;
      if (!canvas.clientWidth) return 1;
      const enlargement = widget?.resolutionScale || 1;
      return canvas.width / canvas.clientWidth / enlargement;
    }

    /**
     * @returns {RenderLimits} The GPU's size limits, where known.
     */
    getRenderLimits() {
      try {
        // Cesium does not publicly expose these limits.
        // eslint-disable-next-line no-underscore-dangle
        const gl = this.view.scene.context._gl;
        const viewport = gl.getParameter(gl.MAX_VIEWPORT_DIMS);
        return {
          maxViewportWidth: viewport[0],
          maxViewportHeight: viewport[1],
          maxRenderbufferSize: gl.getParameter(gl.MAX_RENDERBUFFER_SIZE),
        };
      } catch (e) {
        return {};
      }
    }

    /**
     * @param {Function} callback Called after each rendered frame.
     * @returns {Function} Stops the calls.
     */
    onRender(callback) {
      return this.view.scene.postRender.addEventListener(() => callback());
    }

    /**
     * @param {function(Error): void} callback Called when a frame fails.
     * @returns {Function} Stops the calls.
     */
    onRenderError(callback) {
      return this.view.scene.renderError.addEventListener((_scene, error) =>
        callback(error),
      );
    }

    /** Ask Cesium to render a frame, if the scene still exists. */
    requestRender() {
      this.view.scene?.requestRender();
    }

    /** @returns {boolean} True once the widget has been closed. */
    isClosed() {
      return Boolean(this.view.isClosed);
    }

    /**
     * Allow or block the user from moving the camera. Blocking also stops a
     * flight that is in progress, so the camera does not move afterwards.
     * @param {boolean} enabled Whether inputs are enabled.
     */
    setCameraInputsEnabled(enabled) {
      const { scene, camera } = this.view;
      scene.screenSpaceCameraController.enableInputs = Boolean(enabled);
      if (!enabled) camera.cancelFlight();
    }

    /**
     * Lock the camera to look straight down. Right-drag no longer zooms, so
     * that it can rotate the heading (see `HeadingDrag`).
     */
    enterTopDown() {
      const controller = this.view.scene.screenSpaceCameraController;
      if (this.savedZoomEventTypes === undefined) {
        this.savedZoomEventTypes = controller.zoomEventTypes;
        controller.zoomEventTypes = [
          Cesium.CameraEventType.WHEEL,
          Cesium.CameraEventType.PINCH,
        ];
      }
      this.view.setOrientationLock({
        pitch: -Cesium.Math.PI_OVER_TWO,
        tolerance: Cesium.Math.toRadians(EXPORT_LEVEL_TOLERANCE_DEG),
      });
    }

    /** Restore the camera controls changed by `enterTopDown`. */
    exitTopDown() {
      this.view.setOrientationLock(null);
      const saved = this.savedZoomEventTypes;
      this.savedZoomEventTypes = undefined;
      const { scene } = this.view;
      if (saved !== undefined && scene && !scene.isDestroyed()) {
        scene.screenSpaceCameraController.zoomEventTypes = saved;
      }
    }

    /**
     * Rotate the camera about its view direction, which, when looking
     * straight down, rotates the map about the center of the screen.
     * @param {number} radians The change in heading. Positive values turn the
     * camera clockwise, so the map turns counter-clockwise.
     */
    rotateHeadingBy(radians) {
      if (!radians) return;
      this.view.camera.twistRight(radians);
      this.view.scene.requestRender();
    }

    /** @returns {number} The camera heading, in radians clockwise from north. */
    getHeading() {
      return this.view.camera.heading;
    }

    /**
     * @param {{x: number, y: number}} point A point on the canvas.
     * @returns {number|null} The ground distance of one CSS pixel there, or
     * null if the globe is not there.
     */
    getMetersPerPixel(point) {
      const meters = this.view.pixelToMeters(point);
      return typeof meters === "number" ? meters : null;
    }

    /**
     * Get the 3D tilesets in the scene.
     * @returns {Cesium.Cesium3DTileset[]} The tilesets.
     */
    getTilesets() {
      const tilesets = [];
      const { primitives } = this.view.scene;
      for (let i = 0; i < primitives.length; i += 1) {
        const primitive = primitives.get(i);
        if (primitive instanceof Cesium.Cesium3DTileset) {
          tilesets.push(primitive);
        }
      }
      return tilesets;
    }

    /**
     * @returns {Cesium.Cesium3DTileset[]} The tilesets that are shown and
     * belong to a layer that is visible. Hidden layers keep requesting
     * tiles, but nothing they load appears in the export.
     */
    getVisibleTilesets() {
      return this.getTilesets().filter((t) => {
        if (!t.show) return false;
        const mapAsset = t.mapAssetModel;
        return !mapAsset || mapAsset.isVisible();
      });
    }

    /**
     * @returns {Cesium.Cesium3DTileset[]} The visible tilesets that are still
     * loading.
     */
    getPendingTilesets() {
      return this.getVisibleTilesets().filter((t) => !t.tilesLoaded);
    }

    /**
     * Track the globe tiles, the visible 3D tilesets and the vector data that
     * are loading for the current camera position.
     * @returns {LoadTracker} The tracker.
     */
    trackLoading() {
      const surface = this;
      const { view } = this;
      const { scene } = view;
      let pendingTiles = 0;
      let finishedTiles = 0;
      let mostLoaded = 0;
      const removeProgress = scene.globe.tileLoadProgressEvent.addEventListener(
        (remaining) => {
          if (remaining < pendingTiles)
            finishedTiles += pendingTiles - remaining;
          pendingTiles = remaining;
        },
      );
      return {
        getState() {
          let busy = pendingTiles;
          if (scene.globe && !scene.globe.tilesLoaded) busy += 1;
          busy += surface.getPendingTilesets().length;
          // DataSourceDisplay#ready stays false because nothing calls its
          // update(), so poll the visualizers directly.
          if (view.updateAllDataSources() === false) busy += 1;
          const loaded = surface
            .getVisibleTilesets()
            .reduce((n, t) => n + t.statistics.numberOfLoadedTilesTotal, 0);
          mostLoaded = Math.max(mostLoaded, loaded);
          return { busy, progress: finishedTiles + mostLoaded };
        },
        describe() {
          const pending = surface.getPendingTilesets();
          return {
            pendingTiles,
            globeTilesLoaded: scene.globe?.tilesLoaded,
            terrainProviderReady: scene.terrainProvider?.ready,
            tilesetsLoading: pending.length,
            tilesets: pending.map((t) => {
              const s = t.statistics;
              return {
                url: String(t.resource?.url).slice(0, 100),
                attempted: s.numberOfAttemptedRequests,
                pending: s.numberOfPendingRequests,
                processing: s.numberOfTilesProcessing,
                selected: s.selected,
                loaded: s.numberOfLoadedTilesTotal,
                total: s.numberOfTilesTotal,
                sse: t.maximumScreenSpaceError,
              };
            }),
            dataSourcesReady: view.updateAllDataSources() !== false,
          };
        },
        stop() {
          removeProgress();
        },
      };
    }

    /**
     * Render the map at a multiple of its normal resolution. Cesium measures
     * screen space error in CSS pixels, so the maximum screen space error of
     * the globe and the 3D tilesets is divided by the scale, so that the
     * extra pixels show finer detail rather than a blown-up version of the
     * usual detail. Call with 1 to restore.
     * @param {number} [scale] The factor to multiply the resolution by.
     */
    setResolutionScale(scale = 1) {
      const { scene, widget } = this.view;
      if (!widget || widget.isDestroyed()) return;

      if (scale === 1) {
        const baseline = this.detailBaseline;
        if (baseline) {
          scene.globe.maximumScreenSpaceError = baseline.globe;
          baseline.tilesets.forEach(({ tileset, value }) => {
            if (!tileset.isDestroyed()) {
              // eslint-disable-next-line no-param-reassign
              tileset.maximumScreenSpaceError = value;
            }
          });
          this.detailBaseline = null;
        }
      } else {
        if (!this.detailBaseline) {
          this.detailBaseline = {
            globe: scene.globe.maximumScreenSpaceError,
            tilesets: this.getTilesets().map((tileset) => ({
              tileset,
              value: tileset.maximumScreenSpaceError,
            })),
          };
        }
        const baseline = this.detailBaseline;
        scene.globe.maximumScreenSpaceError = baseline.globe / scale;
        baseline.tilesets.forEach(({ tileset, value }) => {
          if (!tileset.isDestroyed()) {
            // eslint-disable-next-line no-param-reassign
            tileset.maximumScreenSpaceError = value / scale;
          }
        });
      }

      // Setting the scale also resizes the canvas.
      widget.resolutionScale = scale;
      // Otherwise the canvas keeps its old size until the next frame.
      widget.resize();
      scene.requestRender();
    }

    /**
     * Saves the render loop settings and hides Cesium's error panel, so that
     * a render error during an export does not leave the map stopped.
     * @returns {function(): Promise<void>} A function that restores the
     * settings and restarts the render loop if an error stopped it. It does
     * nothing once the map has been destroyed.
     */
    guardRenderLoop() {
      const { scene, widget } = this.view;
      /* eslint-disable no-underscore-dangle */
      const saved = {
        rethrow: scene.rethrowRenderErrors,
        loop: widget.useDefaultRenderLoop,
        panel: widget._showRenderLoopErrors,
      };
      // Cesium shows an error panel and stops the render loop on an error.
      // The panel flag is private; the widget has no public accessor.
      widget._showRenderLoopErrors = false;
      return async () => {
        // The map may have been closed while the export was waiting.
        if (scene.isDestroyed() || widget.isDestroyed()) return;
        scene.rethrowRenderErrors = saved.rethrow;
        widget._showRenderLoopErrors = saved.panel;
        if (saved.loop && !widget.useDefaultRenderLoop) {
          // The stopped loop still has a frame queued, which would carry on
          // beside a loop restarted now. Restart once it has run and exited.
          await new Promise((resolve) => {
            requestAnimationFrame(resolve);
          });
          if (scene.isDestroyed() || widget.isDestroyed()) return;
        }
        widget.useDefaultRenderLoop = saved.loop;
        scene.requestRender();
      };
      /* eslint-enable no-underscore-dangle */
    }

    /**
     * Hides everything in the canvas that is only meant for interactive use,
     * such as the highlight on selected 3D tile features.
     * @returns {function(): void} A function that restores the scene.
     */
    applyCleanScene() {
      const { scene, silhouettes } = this.view;
      const saved = {
        selected: silhouettes?.selected,
        fps: scene.debugShowFramesPerSecond,
      };
      if (silhouettes) silhouettes.selected = [];
      scene.debugShowFramesPerSecond = false;
      return () => {
        if (silhouettes) silhouettes.selected = saved.selected;
        scene.debugShowFramesPerSecond = saved.fps;
      };
    }

    /**
     * Checks that WebGL has a drawing buffer as large as the canvas. The
     * browser may give a large canvas a smaller buffer and stretch it to the
     * canvas size, which would save a blurry image at the full size.
     * @throws {Error} When the buffer is smaller than the canvas but not
     * empty. The error's `maxResolutionScale` is the largest resolution scale
     * that fits the buffer.
     * @since 0.0.0
     */
    assertFullDrawingBuffer() {
      const { scene, widget } = this.view;
      const { canvas } = scene;
      const ratio = Math.min(
        scene.drawingBufferWidth / canvas.width,
        scene.drawingBufferHeight / canvas.height,
      );
      // NaN when the sizes are unknown, and 0 when the WebGL context is lost,
      // which no smaller scale would fix.
      if (!(ratio > 0 && ratio < 1)) return;
      const error = new Error(
        `The drawing buffer (${scene.drawingBufferWidth}x${scene.drawingBufferHeight}) is smaller than the canvas (${canvas.width}x${canvas.height}).`,
      );
      error.maxResolutionScale = (widget.resolutionScale || 1) * ratio;
      throw error;
    }

    /**
     * Renders one clean frame and immediately passes the canvas to a
     * callback. The canvas does not preserve its drawing buffer, so the
     * callback must copy what it needs (e.g. with `drawImage`) synchronously.
     * A render error is thrown rather than swallowed, and so is a drawing
     * buffer smaller than the canvas (see `assertFullDrawingBuffer`). Call
     * it within `guardRenderLoop`, which recovers the render loop after an
     * error.
     * @param {function(HTMLCanvasElement): void} draw Called right after the
     * frame is rendered.
     */
    captureFrame(draw) {
      const { scene, widget } = this.view;
      const restore = this.applyCleanScene();
      const { rethrowRenderErrors } = scene;
      // By default Cesium swallows render errors, which would give a blank
      // image.
      scene.rethrowRenderErrors = true;
      try {
        widget.resize();
        this.assertFullDrawingBuffer();
        scene.requestRender();
        widget.render();
        draw(scene.canvas);
      } finally {
        scene.rethrowRenderErrors = rethrowRenderErrors;
        restore();
      }
    }
  }

  return CesiumExportSurface;
});
