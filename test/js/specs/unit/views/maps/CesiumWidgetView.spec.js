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

    describe("orientation lock", () => {
      const makeController = () => ({
        enableTilt: true,
        enableLook: true,
        enableInputs: true,
      });

      it("disables tilt and look while locked, and restores them", () => {
        const controller = makeController();
        state.view.scene = {
          mode: Cesium.SceneMode.SCENE2D,
          screenSpaceCameraController: controller,
          isDestroyed: () => false,
        };
        state.view.camera = {};

        state.view.setOrientationLock({ tolerance: 0.01 });
        expect(controller.enableTilt).to.equal(false);
        expect(controller.enableLook).to.equal(false);
        expect(state.view.orientationLock.pitch).to.equal(
          -Cesium.Math.PI_OVER_TWO,
        );

        state.view.setOrientationLock(null);
        expect(controller.enableTilt).to.equal(true);
        expect(controller.enableLook).to.equal(true);
        expect(state.view.orientationLock).to.equal(null);
      });

      it("corrects a camera that has drifted from the locked pitch", () => {
        const setView = sinon.spy();
        state.view.scene = { mode: Cesium.SceneMode.SCENE3D };
        state.view.camera = { pitch: -1, roll: 0, heading: 0.5, setView };
        state.view.orientationLock = {
          pitch: -Cesium.Math.PI_OVER_TWO,
          tolerance: 0.01,
        };

        state.view.enforceOrientationLock();
        expect(setView.callCount).to.equal(1);
        expect(setView.firstCall.args[0].orientation).to.deep.equal({
          heading: 0.5,
          pitch: -Cesium.Math.PI_OVER_TWO,
          roll: 0,
        });

        state.view.camera.pitch = -Cesium.Math.PI_OVER_TWO + 0.005;
        state.view.enforceOrientationLock();
        expect(setView.callCount).to.equal(1);
      });

      it("keeps flights to an object target at the locked pitch", () => {
        const flyTo = sinon.spy();
        state.view.camera = { flyTo, heading: 1 };
        state.view.orientationLock = {
          pitch: -Cesium.Math.PI_OVER_TWO,
          tolerance: 0,
        };
        const destination = new Cesium.Cartesian3(1, 2, 3);

        state.view.completeFlight({ destination });

        const target = flyTo.firstCall.args[0];
        expect(target.destination).to.equal(destination);
        expect(target.orientation.pitch).to.equal(-Cesium.Math.PI_OVER_TWO);
        expect(target.orientation.heading).to.equal(1);
      });

      it("keeps bounding sphere flights at the locked pitch", () => {
        const flyToBoundingSphere = sinon.spy();
        state.view.camera = { flyToBoundingSphere, heading: 1 };
        state.view.orientationLock = { pitch: -1.2, tolerance: 0 };

        state.view.completeFlight(new Cesium.BoundingSphere(), {
          offset: new Cesium.HeadingPitchRange(0.3, -0.5, 100),
        });

        const { offset } = flyToBoundingSphere.firstCall.args[1];
        expect(offset.pitch).to.equal(-1.2);
        expect(offset.heading).to.equal(0.3);
        expect(offset.range).to.equal(100);
      });

      it("leaves flights alone when not locked", () => {
        const flyTo = sinon.spy();
        state.view.camera = { flyTo, heading: 1 };
        const target = { destination: new Cesium.Cartesian3(1, 2, 3) };

        state.view.completeFlight(target);

        expect(flyTo.firstCall.args[0].orientation).to.equal(undefined);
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
