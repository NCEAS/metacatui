"use strict";

define(["cesium", "views/maps/export/surface/CesiumExportSurface"], (
  Cesium,
  CesiumExportSurface,
) => {
  const { expect } = chai;

  describe("CesiumExportSurface Test Suite", () => {
    const makeScene = () => {
      const listeners = new Set();
      return {
        rethrowRenderErrors: false,
        debugShowFramesPerSecond: true,
        canvas: { clientWidth: 500, width: 1000 },
        globe: {
          tilesLoaded: true,
          maximumScreenSpaceError: 2,
          tileLoadProgressEvent: {
            addEventListener: (callback) => {
              listeners.add(callback);
              return () => listeners.delete(callback);
            },
          },
        },
        progressListeners: listeners,
        primitives: { length: 0 },
        requestRender: sinon.spy(),
        screenSpaceCameraController: {
          enableInputs: true,
          zoomEventTypes: ["right-drag", "wheel"],
        },
        isDestroyed: () => false,
      };
    };

    const makeView = (overrides = {}) => ({
      scene: makeScene(),
      widget: {
        useDefaultRenderLoop: true,
        _showRenderLoopErrors: true,
        resolutionScale: 1,
        isDestroyed: () => false,
        resize: sinon.spy(),
        render: sinon.spy(),
      },
      camera: { cancelFlight: sinon.spy(), heading: 0.25 },
      updateAllDataSources: () => true,
      setOrientationLock: sinon.spy(),
      pixelToMeters: () => 12,
      ...overrides,
    });

    it("captureFrame rethrows render errors and leaves the loop to the guard", async () => {
      const view = makeView();
      const { scene, widget } = view;
      widget.render = () => {
        expect(scene.rethrowRenderErrors).to.equal(true);
        expect(scene.debugShowFramesPerSecond).to.equal(false);
        // Cesium stops its render loop when a render fails.
        widget.useDefaultRenderLoop = false;
        throw new Error("out of memory");
      };
      const surface = new CesiumExportSurface(view);
      const draw = sinon.spy();

      const restore = surface.guardRenderLoop();
      expect(() => surface.captureFrame(draw)).to.throw("out of memory");

      expect(draw.callCount).to.equal(0);
      expect(scene.rethrowRenderErrors).to.equal(false);
      expect(scene.debugShowFramesPerSecond).to.equal(true);
      // Restarting here would run beside Cesium's queued frame.
      expect(widget.useDefaultRenderLoop).to.equal(false);

      await restore();
      expect(widget.useDefaultRenderLoop).to.equal(true);
      expect(widget._showRenderLoopErrors).to.equal(true);
    });

    it("captureFrame refuses a drawing buffer smaller than the canvas", () => {
      const view = makeView();
      const { scene, widget } = view;
      widget.resolutionScale = 2;
      scene.canvas = { clientWidth: 500, width: 2000, height: 1000 };
      scene.drawingBufferWidth = 1500;
      scene.drawingBufferHeight = 1000;
      const surface = new CesiumExportSurface(view);
      const draw = sinon.spy();

      let error = null;
      try {
        surface.captureFrame(draw);
      } catch (e) {
        error = e;
      }

      expect(error).to.be.instanceof(Error);
      expect(error.maxResolutionScale).to.equal(1.5);
      expect(widget.render.callCount).to.equal(0);
      expect(draw.callCount).to.equal(0);
      expect(scene.rethrowRenderErrors).to.equal(false);
    });

    it("captureFrame does not ask for a smaller scale when the context is lost", () => {
      const view = makeView();
      const { scene } = view;
      scene.canvas = { clientWidth: 500, width: 1000, height: 600 };
      // A lost WebGL context reports an empty drawing buffer.
      scene.drawingBufferWidth = 0;
      scene.drawingBufferHeight = 0;
      const surface = new CesiumExportSurface(view);
      const draw = sinon.spy();

      expect(() => surface.captureFrame(draw)).to.not.throw();
      expect(view.widget.render.callCount).to.equal(1);
    });

    it("captureFrame draws when the drawing buffer matches the canvas", () => {
      const view = makeView();
      const { scene } = view;
      scene.canvas = { clientWidth: 500, width: 1000, height: 600 };
      scene.drawingBufferWidth = 1000;
      scene.drawingBufferHeight = 600;
      const surface = new CesiumExportSurface(view);
      const draw = sinon.spy();

      surface.captureFrame(draw);

      expect(draw.calledOnceWith(scene.canvas)).to.equal(true);
    });

    it("captureFrame hides selection silhouettes while drawing", () => {
      const silhouettes = { selected: ["feature"] };
      const view = makeView({ silhouettes });
      const surface = new CesiumExportSurface(view);
      let selectedWhileDrawing;

      surface.captureFrame(() => {
        selectedWhileDrawing = silhouettes.selected;
      });

      expect(selectedWhileDrawing).to.deep.equal([]);
      expect(silhouettes.selected).to.deep.equal(["feature"]);
    });

    it("guardRenderLoop restarts a render loop stopped by an error", async () => {
      const view = makeView();
      const { widget } = view;
      const surface = new CesiumExportSurface(view);

      const restore = surface.guardRenderLoop();
      expect(widget._showRenderLoopErrors).to.equal(false);
      widget.useDefaultRenderLoop = false;
      await restore();

      expect(widget.useDefaultRenderLoop).to.equal(true);
      expect(widget._showRenderLoopErrors).to.equal(true);
    });

    it("guardRenderLoop leaves one render loop after failed captures", async () => {
      const nextFrame = () =>
        new Promise((resolve) => {
          requestAnimationFrame(resolve);
        });
      // Cesium's own render loop and useDefaultRenderLoop setter, without
      // WebGL.
      const widget = Object.create(Cesium.CesiumWidget.prototype);
      Object.assign(widget, {
        _useDefaultRenderLoop: false,
        _renderLoopRunning: false,
        _showRenderLoopErrors: true,
        _targetFrameRate: undefined,
        resize: () => {},
        render: sinon.spy(),
      });
      const view = makeView({ widget });
      const surface = new CesiumExportSurface(view);
      widget.useDefaultRenderLoop = true;
      await nextFrame();

      try {
        // Two failed attempts, as when an export retries.
        for (let attempt = 0; attempt < 2; attempt += 1) {
          const restore = surface.guardRenderLoop();
          widget.render = () => {
            // What Cesium's renderError listener does.
            widget._useDefaultRenderLoop = false;
            widget._renderLoopRunning = false;
            throw new Error("out of memory");
          };
          expect(() => surface.captureFrame(() => {})).to.throw();
          widget.render = sinon.spy();
          // eslint-disable-next-line no-await-in-loop
          await restore();
        }

        await nextFrame();
        const before = widget.render.callCount;
        const frames = 5;
        for (let i = 0; i < frames; i += 1) {
          // eslint-disable-next-line no-await-in-loop
          await nextFrame();
        }
        expect(widget.useDefaultRenderLoop).to.equal(true);
        expect(widget.render.callCount - before).to.be.within(1, frames);
      } finally {
        widget.isDestroyed = () => true;
      }
    });

    it("guardRenderLoop does nothing once the map has been destroyed", async () => {
      const view = makeView();
      const { scene, widget } = view;
      const surface = new CesiumExportSurface(view);
      const destroy = () => {
        // Like Cesium's destroyObject, which makes every method throw.
        scene.isDestroyed = () => true;
        widget.isDestroyed = () => true;
        scene.requestRender = () => {
          throw new Error("This object was destroyed");
        };
      };

      const restore = surface.guardRenderLoop();
      destroy();
      await restore();

      // Destroyed while waiting for the stopped loop to exit.
      const view2 = makeView();
      const surface2 = new CesiumExportSurface(view2);
      const restore2 = surface2.guardRenderLoop();
      view2.widget.useDefaultRenderLoop = false;
      const restoring = restore2();
      view2.scene.isDestroyed = () => true;
      view2.widget.isDestroyed = () => true;
      view2.scene.requestRender = () => {
        throw new Error("This object was destroyed");
      };
      await restoring;
      expect(view2.widget.useDefaultRenderLoop).to.equal(false);
    });

    it("ignores hidden tilesets when looking for loading progress", () => {
      const tileset = (show, visible) => ({
        show,
        tilesLoaded: false,
        mapAssetModel: { isVisible: () => visible },
      });
      const shown = tileset(true, true);
      const surface = new CesiumExportSurface(makeView());
      surface.getTilesets = () => [
        shown,
        tileset(false, true),
        tileset(true, false),
      ];

      expect(surface.getVisibleTilesets()).to.deep.equal([shown]);
      expect(surface.getPendingTilesets()).to.deep.equal([shown]);
    });

    it("tracks loading globe tiles, tilesets and vector data", () => {
      const view = makeView();
      const surface = new CesiumExportSurface(view);
      const tileset = {
        show: true,
        tilesLoaded: false,
        statistics: { numberOfLoadedTilesTotal: 4 },
      };
      surface.getTilesets = () => [tileset];
      view.updateAllDataSources = () => false;

      const tracker = surface.trackLoading();
      const emit = (remaining) =>
        view.scene.progressListeners.forEach((callback) => callback(remaining));
      emit(5);
      expect(tracker.getState()).to.deep.equal({ busy: 7, progress: 4 });

      emit(2);
      tileset.statistics.numberOfLoadedTilesTotal = 6;
      expect(tracker.getState()).to.deep.equal({ busy: 4, progress: 9 });

      emit(0);
      tileset.tilesLoaded = true;
      view.updateAllDataSources = () => true;
      expect(tracker.getState()).to.deep.equal({ busy: 0, progress: 11 });
      expect(tracker.describe().pendingTiles).to.equal(0);

      tracker.stop();
      expect(view.scene.progressListeners.size).to.equal(0);
    });

    it("stops a flight in progress when the camera inputs are disabled", () => {
      const view = makeView();
      const surface = new CesiumExportSurface(view);

      surface.setCameraInputsEnabled(false);
      expect(view.scene.screenSpaceCameraController.enableInputs).to.equal(
        false,
      );
      expect(view.camera.cancelFlight.callCount).to.equal(1);
      surface.setCameraInputsEnabled(true);
      expect(view.camera.cancelFlight.callCount).to.equal(1);
    });

    it("locks the view top-down and frees right-drag, then restores it", () => {
      const view = makeView();
      const controller = view.scene.screenSpaceCameraController;
      const surface = new CesiumExportSurface(view);

      surface.enterTopDown();
      const lock = view.setOrientationLock.firstCall.args[0];
      expect(lock.pitch).to.equal(-Cesium.Math.PI_OVER_TWO);
      expect(lock.tolerance).to.be.above(0);
      expect(controller.zoomEventTypes).to.deep.equal([
        Cesium.CameraEventType.WHEEL,
        Cesium.CameraEventType.PINCH,
      ]);

      surface.exitTopDown();
      expect(view.setOrientationLock.lastCall.args[0]).to.equal(null);
      expect(controller.zoomEventTypes).to.deep.equal(["right-drag", "wheel"]);
    });

    it("raises the detail with the resolution and restores both", () => {
      const view = makeView();
      const surface = new CesiumExportSurface(view);
      const tileset = { maximumScreenSpaceError: 16, isDestroyed: () => false };
      surface.getTilesets = () => [tileset];

      surface.setResolutionScale(2);
      expect(view.widget.resolutionScale).to.equal(2);
      expect(view.scene.globe.maximumScreenSpaceError).to.equal(1);
      expect(tileset.maximumScreenSpaceError).to.equal(8);
      surface.setResolutionScale(1.5);
      expect(tileset.maximumScreenSpaceError).to.be.closeTo(16 / 1.5, 1e-9);

      surface.setResolutionScale(1);
      expect(view.widget.resolutionScale).to.equal(1);
      expect(view.scene.globe.maximumScreenSpaceError).to.equal(2);
      expect(tileset.maximumScreenSpaceError).to.equal(16);
    });

    it("divides the resolution scale out of the pixel ratio", () => {
      const view = makeView();
      const surface = new CesiumExportSurface(view);
      expect(surface.getPixelRatio()).to.equal(2);
      view.widget.resolutionScale = 2;
      view.scene.canvas.width = 2000;
      expect(surface.getPixelRatio()).to.equal(2);
    });

    it("reports no scale where the ground cannot be measured", () => {
      const view = makeView({ pixelToMeters: () => false });
      const surface = new CesiumExportSurface(view);
      expect(surface.getMetersPerPixel({ x: 1, y: 1 })).to.equal(null);
      expect(surface.getHeading()).to.equal(0.25);
    });
  });
});
