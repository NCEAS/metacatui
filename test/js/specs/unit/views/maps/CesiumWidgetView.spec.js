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
      it("requests a frame on each map as soon as a layer changes appearance", () => {
        const otherView = new CesiumWidgetView();
        [state.view, otherView].forEach((view) => {
          view.scene = { requestRender: sinon.spy() };
          view.setAssetListeners();
          view.model.getLayerGroups()[0].at(0).trigger("appearanceChanged");
        });

        expect(state.view.scene.requestRender.calledOnce).to.be.true;
        expect(otherView.scene.requestRender.calledOnce).to.be.true;
      });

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
