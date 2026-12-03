define([
  "views/maps/CesiumWidgetView",
  "collections/maps/MapAssets",
  "collections/maps/AssetCategories",
  "models/maps/assets/MapAsset",
  "cesium",
  "/test/js/specs/shared/clean-state.js",
], (
  CesiumWidgetView,
  MapAssets,
  AssetCategories,
  MapAsset,
  Cesium,
  cleanState,
) => {
  const expect = chai.expect;
  chai.should();
  const spy = sinon.spy();

  describe("CesiumWidgetView Test Suite", () => {
    let tilesInspectorStub;

    const state = cleanState(() => {
      return { view: new CesiumWidgetView() };
    }, beforeEach);

    afterEach(() => {
      spy.resetHistory();
      tilesInspectorStub?.restore();
      tilesInspectorStub = null;
    });

    describe("Initialization", () => {
      it("creates a CesiumWidgetView instance", () => {
        state.view.should.be.instanceof(CesiumWidgetView);
      });
    });

    describe("render", () => {
      it("adds and removes imagery layers whose source retains a shortcut type", () => {
        const addImagery = sinon.spy();
        const removeImagery = sinon.spy();
        state.view.addImagery = addImagery;
        state.view.removeImagery = removeImagery;

        ["NaturalEarthII", "USGSImageryTopo"].forEach((type) => {
          const cesiumModel = {};
          const asset = new MapAsset({
            type,
            visible: true,
            status: "ready",
            cesiumModel,
          });

          state.view.addAsset(asset);
          expect(addImagery.calledWith(cesiumModel)).to.equal(true);
          state.view.removeAsset(asset);
          expect(removeImagery.calledWith(cesiumModel)).to.equal(true);
        });
        expect(addImagery.callCount).to.equal(2);
        expect(removeImagery.callCount).to.equal(2);
      });

      it("adds layers in reverse orders", () => {
        state.view.model.set(
          "layers",
          new MapAssets([{ label: "layer 1" }, { label: "layer 2" }]),
        );
        state.view.addAsset = spy;

        state.view.render();

        expect(spy.callCount).to.equal(2);
        expect(spy.args[0][0].get("label")).to.equal("layer 2");
        expect(spy.args[1][0].get("label")).to.equal("layer 1");
      });

      it("adds layers within each layer category in reverse orders", () => {
        state.view.model.set(
          "layerCategories",
          new AssetCategories([
            { layers: [{ label: "layer 1" }, { label: "layer 2" }] },
            { layers: [{ label: "layer 3" }] },
          ]),
        );
        state.view.addAsset = spy;

        state.view.render();

        expect(spy.callCount).to.equal(3);
        expect(spy.args[0][0].get("label")).to.equal("layer 2");
        expect(spy.args[1][0].get("label")).to.equal("layer 1");
        expect(spy.args[2][0].get("label")).to.equal("layer 3");
      });

      const createImageryLayer = (type) => {
        return {
          label: `layer ${type}`,
          type,
          visible: true,
          cesiumOptions: {
            url: "https://example.com",
          },
        };
      };

      it("sorts imagery by the order of layers in map", () => {
        const layer1 = createImageryLayer("OpenStreetMapImageryProvider");
        const layer2 = createImageryLayer("WebMapServiceImageryProvider");
        state.view.model.set("layers", new MapAssets([layer1, layer2]));

        state.view.render();

        expect(state.view.scene.imageryLayers.length).to.equal(2);
        state.view.scene.imageryLayers
          .get(1)
          .imageryProvider.should.be.instanceof(
            Cesium.OpenStreetMapImageryProvider,
          );
        state.view.scene.imageryLayers
          .get(0)
          .imageryProvider.should.be.instanceof(
            Cesium.WebMapServiceImageryProvider,
          );
      });

      it("sorts imagery by the order of layer categories in map", () => {
        const layer1 = createImageryLayer("OpenStreetMapImageryProvider");
        const layer2 = createImageryLayer("WebMapServiceImageryProvider");
        const layer3 = createImageryLayer("WebMapTileServiceImageryProvider");
        state.view.model.set(
          "layerCategories",
          new AssetCategories([
            { layers: [layer1, layer2] },
            { layers: [layer3] },
          ]),
        );

        state.view.render();

        expect(state.view.scene.imageryLayers.length).to.equal(3);
        state.view.scene.imageryLayers
          .get(2)
          .imageryProvider.should.be.instanceof(
            Cesium.OpenStreetMapImageryProvider,
          );
        state.view.scene.imageryLayers
          .get(1)
          .imageryProvider.should.be.instanceof(
            Cesium.WebMapServiceImageryProvider,
          );
        state.view.scene.imageryLayers
          .get(0)
          .imageryProvider.should.be.instanceof(
            Cesium.WebMapTileServiceImageryProvider,
          );
      });

      it("uses base color from model if applicable", () => {
        state.view.model.set("globeBaseColor", "red");

        state.view.render();

        expect(state.view.scene.globe.baseColor).to.deep.equal(
          new Cesium.Color(
            /* red= */ 1,
            /* green= */ 0,
            /* blue= */ 0,
            /* alpha= */ 1,
          ),
        );
      });

      it("enables Cesium debug helpers when configured", () => {
        state.view.model.set("debug", true);

        state.view.render();

        expect(state.view.scene.debugShowFramesPerSecond).to.equal(true);
        expect(state.view.scene.globe.showSkirts).to.equal(false);
        expect(state.view.scene.imageryLayers.length).to.equal(3);
        const imageryProviders = Array.from(
          { length: state.view.scene.imageryLayers.length },
          (_, index) =>
            state.view.scene.imageryLayers.get(index).imageryProvider,
        );
        expect(
          imageryProviders.some(
            (provider) => provider instanceof Cesium.GridImageryProvider,
          ),
        ).to.equal(true);
        expect(
          imageryProviders.some(
            (provider) =>
              provider instanceof Cesium.TileCoordinatesImageryProvider,
          ),
        ).to.equal(true);
        expect(
          state.view.el.querySelector(".cesium-debug-overlay")?.textContent,
        ).to.contain("Camera");
      });

      it("renders the 3D Tiles inspector when configured", () => {
        tilesInspectorStub = sinon
          .stub(Cesium, "Cesium3DTilesInspector")
          .callsFake(function (container, scene) {
            this.container = container;
            this.scene = scene;
            this.destroy = sinon.spy();
            this.isDestroyed = () => false;
          });
        state.view.load3DTilesInspectorCSS = sinon.spy();
        state.view.model.set("show3DTilesInspector", true);

        state.view.render();

        expect(state.view.load3DTilesInspectorCSS.calledOnce).to.equal(true);
        expect(tilesInspectorStub.callCount).to.equal(1);
        expect(tilesInspectorStub.args[0][1]).to.equal(state.view.scene);
        expect(
          state.view.el.querySelector(".cesium-3d-tiles-inspector-container"),
        ).to.equal(state.view.tilesInspectorContainer);
      });

      it("runs debug and inspector initialization only once per render", () => {
        state.view.model.set("debug", true);
        state.view.model.set("show3DTilesInspector", true);
        state.view.enableDebugMode = sinon.spy();
        state.view.render3DTilesInspector = sinon.spy();

        state.view.render();

        expect(state.view.enableDebugMode.calledOnce).to.equal(true);
        expect(state.view.render3DTilesInspector.calledOnce).to.equal(true);
      });
    });

    describe("map export support", () => {
      const makeScene = () => ({
        rethrowRenderErrors: false,
        debugShowFramesPerSecond: true,
        canvas: {},
        globe: { tilesLoaded: true },
        primitives: { length: 0 },
        requestRender: sinon.spy(),
        screenSpaceCameraController: { enableInputs: true },
      });

      it("renderTo rethrows render errors and restores the render loop", () => {
        const scene = makeScene();
        const widget = {
          useDefaultRenderLoop: true,
          _showRenderLoopErrors: true,
          resize: sinon.spy(),
          render: () => {
            expect(scene.rethrowRenderErrors).to.equal(true);
            // Cesium stops its render loop when a render fails.
            widget.useDefaultRenderLoop = false;
            throw new Error("out of memory");
          },
        };
        state.view.scene = scene;
        state.view.widget = widget;
        const draw = sinon.spy();

        expect(() => state.view.renderTo(draw)).to.throw("out of memory");

        expect(draw.callCount).to.equal(0);
        expect(scene.rethrowRenderErrors).to.equal(false);
        expect(widget.useDefaultRenderLoop).to.equal(true);
        expect(widget._showRenderLoopErrors).to.equal(true);
        expect(scene.debugShowFramesPerSecond).to.equal(true);
      });

      it("guardRenderLoop restarts a render loop stopped by an error", () => {
        const scene = makeScene();
        const widget = { useDefaultRenderLoop: true, _showRenderLoopErrors: true };
        state.view.scene = scene;
        state.view.widget = widget;

        const restore = state.view.guardRenderLoop();
        expect(widget._showRenderLoopErrors).to.equal(false);
        widget.useDefaultRenderLoop = false;
        restore();

        expect(widget.useDefaultRenderLoop).to.equal(true);
        expect(widget._showRenderLoopErrors).to.equal(true);
      });

      it("counts visible layers that have not been added to the scene yet", () => {
        state.view.scene = makeScene();
        state.view.updateAllDataSources = () => true;
        state.view.model.set(
          "layers",
          new MapAssets([
            { visible: true, opacity: 1, status: "loading" },
            { visible: false, opacity: 1, status: "loading" },
            { visible: true, opacity: 1, status: "ready" },
          ]),
        );

        expect(state.view.getUnsettledCount()).to.equal(1);
      });

      it("ignores hidden tilesets when looking for loading progress", () => {
        const tileset = (show, visible) => ({
          show,
          tilesLoaded: false,
          mapAssetModel: { isVisible: () => visible },
        });
        const shown = tileset(true, true);
        state.view.getTilesets = () => [
          shown,
          tileset(false, true),
          tileset(true, false),
        ];

        expect(state.view.getVisibleTilesets()).to.deep.equal([shown]);
        expect(state.view.getPendingTilesets()).to.deep.equal([shown]);
      });

      it("reports a failed layer only while the user has it switched on, and does not count it as loading", () => {
        state.view.scene = makeScene();
        state.view.updateAllDataSources = () => true;
        state.view.model.set(
          "layers",
          new MapAssets([
            { visible: true, opacity: 1, status: "loading" },
            { visible: false, opacity: 1, status: "loading" },
            { visible: true, opacity: 1, status: "ready" },
          ]),
        );
        state.view.model.getAllLayers().forEach((layer) => {
          if (layer.get("status") === "loading") layer.set("status", "error");
        });

        // The model switches a failed layer off.
        expect(state.view.getFailedLayers()).to.have.lengthOf(0);
        expect(state.view.getUnsettledCount()).to.equal(0);

        const failed = state.view.model
          .getAllLayers()
          .filter((layer) => layer.get("status") === "error");
        failed.forEach((layer) => layer.set("visible", true));
        expect(state.view.getFailedLayers()).to.have.lengthOf(2);
        failed[0].set("visible", false);
        expect(state.view.getFailedLayers()).to.have.lengthOf(1);
      });

      it("counts a visible terrain that is still loading, and reports one that failed", () => {
        state.view.scene = makeScene();
        state.view.updateAllDataSources = () => true;
        const terrain = new MapAssets([
          { visible: true, opacity: 1, status: "loading" },
          { visible: true, opacity: 1, status: "loading" },
        ]);
        state.view.model.set("layers", new MapAssets([]));
        state.view.model.set("terrains", terrain);

        expect(state.view.getUnsettledCount()).to.equal(1);
        terrain.first().set("status", "error");
        expect(state.view.getUnsettledCount()).to.equal(0);
        expect(state.view.getFailedLayers()).to.have.lengthOf(1);
      });

      it("keeps flights to an object target pointing straight down while locked", () => {
        const flyTo = sinon.spy();
        state.view.camera = { flyTo, heading: 1 };
        state.view.topDownLocked = true;
        const destination = new Cesium.Cartesian3(1, 2, 3);

        state.view.completeFlight({ destination });

        const target = flyTo.firstCall.args[0];
        expect(target.destination).to.equal(destination);
        expect(target.orientation.pitch).to.equal(-Cesium.Math.PI_OVER_TWO);
        expect(target.orientation.heading).to.equal(1);
      });

      it("stops a flight in progress when the camera inputs are disabled", () => {
        const cancelFlight = sinon.spy();
        state.view.scene = makeScene();
        state.view.camera = { cancelFlight };

        state.view.setCameraInputsEnabled(false);
        expect(cancelFlight.callCount).to.equal(1);
        state.view.setCameraInputsEnabled(true);
        expect(cancelFlight.callCount).to.equal(1);
      });
    });

    describe("cleanup", () => {
      it("destroys the Cesium widget on close", () => {
        state.view.render();
        const widget = state.view.widget;

        state.view.onClose();

        expect(widget.isDestroyed()).to.equal(true);
        expect(state.view.widget).to.equal(null);
      });

      it("destroys the 3D Tiles inspector on close", () => {
        const destroy = sinon.spy();
        const container = document.createElement("div");
        state.view.el.appendChild(container);
        state.view.tilesInspector = {
          destroy,
          isDestroyed: () => false,
        };
        state.view.tilesInspectorContainer = container;

        state.view.onClose();

        expect(destroy.calledOnce).to.equal(true);
        expect(state.view.tilesInspector).to.equal(null);
        expect(state.view.tilesInspectorContainer).to.equal(null);
        expect(state.view.el.contains(container)).to.equal(false);
      });

      it("removes camera and preRender listeners on close", () => {
        const removePreRenderLightListener = sinon.spy();
        state.view.removePreRenderLightListener = removePreRenderLightListener;
        state.view.removeCameraListeners = sinon.spy();

        state.view.onClose();

        expect(state.view.removeCameraListeners.calledOnce).to.equal(true);
        expect(removePreRenderLightListener.calledOnce).to.equal(true);
        expect(state.view.removePreRenderLightListener).to.equal(null);
      });
    });
  });
});
