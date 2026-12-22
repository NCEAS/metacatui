define([
  "views/maps/CesiumWidgetView",
  "views/maps/LayerDetailsView",
  "collections/maps/MapAssets",
  "collections/maps/AssetCategories",
  "models/maps/assets/MapAsset",
  "models/maps/assets/CesiumImagery",
  "cesium",
  "/test/js/specs/shared/clean-state.js",
], (
  CesiumWidgetView,
  LayerDetailsView,
  MapAssets,
  AssetCategories,
  MapAsset,
  CesiumImagery,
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

    describe("Zoom to a layer with camera height limits", () => {
      const { classes } = LayerDetailsView.prototype;

      beforeEach(() => {
        const { view } = state;
        view.el.style.cssText = "width: 800px; height: 600px";
        document.body.append(view.el);
        view.renderWidget();
      });
      afterEach(() => {
        state.view.onClose();
        state.view.remove();
      });

      it("centres on a large rectangle below the maximum height without fetching GeoJSON", () => {
        const { view } = state;
        const layer = new MapAssets([
          {
            type: "GeoJsonDataSource",
            maxCameraHeight: 20000,
            cesiumOptions: {
              data: "trees.geojson",
              rectangle: [-124, 47, -122, 49],
            },
          },
        ]).at(0);
        layer.updateCameraHeight(100000);
        const load = sinon.spy(layer, "createCesiumModel");
        view.completeFlight(layer, { duration: 0 });
        const position = view.camera.positionCartographic;
        expect(Cesium.Math.toDegrees(position.longitude)).to.be.closeTo(
          -123,
          0.01,
        );
        expect(Cesium.Math.toDegrees(position.latitude)).to.be.closeTo(
          48,
          0.01,
        );
        expect(position.height).to.be.within(19998, 19999.999);
        expect(load.called).to.be.false;
      });

      it("turns on the layer and fits the whole rectangle when the range allows", () => {
        const { view } = state;
        const rectangle = [-123, 48, -122.99, 48.01];
        const layers = new MapAssets([
          {
            type: "OpenStreetMapImageryProvider",
            visible: false,
            maxCameraHeight: 20000,
            cesiumOptions: { rectangle },
          },
        ]);
        const layer = layers.at(0);
        layers.setMapModel(view.model);
        view.model.set("layers", layers);
        view.addAsset(layer);
        view.setNavigationListeners();
        view.setCameraListeners();
        view.updateCameraPosition();
        const details = new LayerDetailsView({
          model: layer,
          isOpen: true,
        }).render();
        const fit = view.camera.getRectangleCameraCoordinates(
          Cesium.Rectangle.fromDegrees(...rectangle),
        );
        expect(layer.get("zoomRangeStatus")).to.equal("tooHigh");
        const button = details.el.querySelector("button." + classes.zoom);
        expect(button.textContent).to.include("Zoom to layer");
        button.click();
        details.remove();
        expect(layer.get("visible")).to.be.true;
        expect(layer.isVisible()).to.be.false;
        expect(view.zoomTarget).to.equal(layer);
        expect(layer.has("cesiumModel")).to.be.false;
        view.zoomOptions = { duration: 0 };
        view.postRender();
        view.camera.moveEnd.raiseEvent();
        expect(layer.isVisible()).to.be.true;
        expect(view.scene.imageryLayers.length).to.equal(1);
        expect(
          Cesium.Cartesian3.distance(view.camera.position, fit),
        ).to.be.below(0.01);
      });

      it("zooms to hidden GeoJSON features without downloading them again", async () => {
        const { view } = state;
        const layer = new MapAssets([
          {
            type: "GeoJsonDataSource",
            maxCameraHeight: 20000,
            cesiumOptions: {
              data: {
                type: "Feature",
                properties: {},
                geometry: { type: "Point", coordinates: [-123, 48] },
              },
            },
          },
        ]).at(0);
        view.setUpDataSourceDisplay();
        view.addAsset(layer);
        const load = sinon.spy(layer, "createCesiumModel");
        layer.updateCameraHeight(20000);
        expect(layer.canZoomToExtent()).to.be.false;
        layer.updateCameraHeight(1000);
        await layer.whenDisplayReady();
        layer.updateCameraHeight(20000);
        expect(layer.getEntityCollection().show).to.be.false;
        expect(layer.canZoomToExtent()).to.be.true;
        view.completeFlight(layer, { duration: 0 });
        const position = view.camera.positionCartographic;
        expect(Cesium.Math.toDegrees(position.longitude)).to.be.closeTo(
          -123,
          0.01,
        );
        expect(Cesium.Math.toDegrees(position.latitude)).to.be.closeTo(
          48,
          0.01,
        );
        expect(position.height).to.be.below(20000);
        expect(load.calledOnce).to.be.true;
      });

      it("uses the provider's bounds and waits to add imagery until it's in range", () => {
        const { view } = state;
        const layer = new MapAssets([
          {
            type: "OpenStreetMapImageryProvider",
            maxCameraHeight: 20000,
          },
        ]).at(0);
        layer.updateCameraHeight(20000);
        view.addAsset(layer);
        expect(layer.canZoomToExtent()).to.be.true;
        view.completeFlight(layer, { duration: 0 });
        expect(view.camera.positionCartographic.height).to.be.within(
          19998,
          19999.999,
        );
        expect(view.scene.imageryLayers.length).to.equal(0);
        layer.updateCameraHeight(view.camera.positionCartographic.height);
        expect(view.scene.imageryLayers.length).to.equal(1);
      });

      it("keeps focus on Zoom while loading bounds and zooms out before adding tiles", () => {
        const { view } = state;
        const layer = new MapAssets([
          { type: "Cesium3DTileset", minCameraHeight: 20000 },
        ]).at(0);
        layer.updateCameraHeight(1000);
        const load = sinon
          .stub(layer, "createCesiumModel")
          .callsFake(() => layer.resetStatus());
        layer.set("mapModel", view.model);
        view.add3DTileset = sinon.spy();
        view.addAsset(layer);
        view.setNavigationListeners();
        const details = new LayerDetailsView({
          model: layer,
          isOpen: true,
        }).render();
        view.el.append(details.el);
        const button = details.el.querySelector("button." + classes.zoom);
        button.focus();
        button.click();
        view.completeFlight(view.zoomTarget, { duration: 0 });
        expect(document.activeElement).to.equal(button);
        expect(button.getAttribute("aria-disabled")).to.equal("true");
        expect(button.getAttribute("aria-busy")).to.equal("true");
        expect(button.querySelector(`.${classes.spinner}.${classes.spinning}`))
          .to.exist;
        expect(layer.toConfig()).not.to.have.property("loadingZoomExtent");
        button.click();
        expect(view.zoomTarget).to.be.null;
        expect(load.calledOnce).to.be.true;
        const boundingSphere = new Cesium.BoundingSphere(
          Cesium.Cartesian3.fromDegrees(10, 50),
          500,
        );
        layer.set({ cesiumModel: { boundingSphere }, status: "ready" });
        expect(document.activeElement).to.equal(button);
        expect(button.getAttribute("aria-disabled")).to.equal("false");
        expect(button.getAttribute("aria-busy")).to.equal("false");
        expect(button.querySelector(`.${classes.zoomIcon}`)).to.exist;
        expect(button.querySelector(`.${classes.spinner}`)).not.to.exist;
        details.remove();
        view.completeFlight(view.zoomTarget, view.zoomOptions);
        const position = view.camera.positionCartographic;
        expect(Cesium.Math.toDegrees(position.longitude)).to.be.closeTo(
          10,
          0.01,
        );
        expect(position.height).to.be.within(20000, 20002);
        expect(view.add3DTileset.called).to.be.false;
        layer.updateCameraHeight(position.height);
        expect(view.add3DTileset.calledOnce).to.be.true;
      });

      it("updates the camera height before Viewfinder looks up the feature", () => {
        const { view } = state;
        const complete = sinon.spy(
          () => view.interactions.get("cameraPosition")?.height,
        );
        view.completeFlight(
          { longitude: -123, latitude: 48, height: 50, complete },
          { duration: 0 },
        );
        view.postRender();
        expect(complete.calledOnce).to.be.true;
        expect(complete.firstCall.returnValue).to.be.closeTo(50, 0.01);
      });

      it("cancels the queued Viewfinder selection when a new flight replaces it", () => {
        const { view } = state;
        const cancel = sinon.spy();
        view.flyTo({ longitude: -123, latitude: 48, height: 50, cancel });
        view.flyTo({ longitude: -100, latitude: 60, height: 100 });
        expect(cancel.calledOnce).to.be.true;
      });

      it("cancels Zoom to Layer if the layer is removed before the next frame", () => {
        const { view } = state;
        const layer = new MapAsset({
          maxCameraHeight: 1000,
          cesiumOptions: { rectangle: [-124, 47, -122, 49] },
        });
        const fly = sinon.spy(view.camera, "flyTo");
        view.flyTo(layer);
        view.removeAsset(layer);
        view.postRender();
        expect(fly.called).to.be.false;
      });

      it("cancels a pending flight when the camera moves or the layer we're zooming to fails to load", () => {
        const { view } = state;
        view.setCameraListeners();
        const layer = new MapAssets([
          { type: "Cesium3DTileset", maxCameraHeight: 1000 },
        ]).at(0);
        layer.updateCameraHeight(10000);
        layer.resetStatus();
        const details = new LayerDetailsView({
          model: layer,
          isOpen: true,
        }).render();
        const button = details.el.querySelector("button." + classes.zoom);
        expect(button.disabled).to.be.false;
        view.completeFlight(layer);
        expect(button.getAttribute("aria-disabled")).to.equal("true");
        view.camera.moveStart.raiseEvent();
        expect(button.getAttribute("aria-disabled")).to.equal("false");
        expect(button.querySelector(`.${classes.spinner}`)).not.to.exist;
        layer.set("status", "ready");
        expect(view.zoomTarget).to.be.null;
        layer.resetStatus();
        view.completeFlight(layer);
        layer.set("status", "error");
        expect(button.querySelector(`.${classes.spinner}`)).not.to.exist;
        layer.set("status", "ready");
        expect(button.disabled).to.be.false;
        expect(view.zoomTarget).to.be.null;
        details.remove();
      });
    });

    describe("render", () => {
      [
        {
          type: "GeoJsonDataSource",
          cesiumOptions: { data: { type: "FeatureCollection", features: [] } },
        },
        { type: "CesiumGeohash" },
      ].forEach((config) => {
        it(`draws ${config.type} once when added and cancels the pending retry on reload`, async () => {
          const { view } = state;
          const clock = sinon.useFakeTimers();
          try {
            const update = sinon.stub().returns(true);
            view.dataSourceCollection = new Cesium.DataSourceCollection();
            view.dataSourceCollection.dataSourceAdded.addEventListener(
              (_collection, source) => {
                source._visualizers = [{ update }];
              },
            );
            const layers = new MapAssets([{ ...config, visible: false }]);
            layers.setMapModel(view.model);
            const layer = layers.at(0);
            view.addAsset(layer);
            layer.show();
            await layer.whenDisplayReady();
            clock.tick(300);
            expect(update.callCount).to.equal(1);

            // Reload while the opacity change is still waiting for a retry.
            update.onSecondCall().returns(false);
            layer.set("opacity", 0.5);
            expect(update.callCount).to.equal(2);

            layer.createCesiumModel(true);
            await layer.whenDisplayReady();
            clock.tick(300);
            expect(update.callCount).to.equal(3);
          } finally {
            clock.restore();
          }
        });
      });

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

      it("skips the overview when the home position is below its minimum height", () => {
        const { view } = state;
        const layers = new MapAssets([
          { type: "GeoJsonDataSource", minCameraHeight: 1000000 },
        ]);
        const load = sinon.stub(layers.at(0), "createCesiumModel");
        view.model.set({
          layers,
          homePosition: { longitude: -123, latitude: 48, height: 500 },
        });
        view.render();
        try {
          expect(load.called).to.be.false;
          expect(layers.at(0).get("zoomRangeStatus")).to.equal("tooLow");
        } finally {
          view.onClose();
        }
      });

      it("adds imagery only once when the camera moves in and out of range", () => {
        const { view } = state;
        const layers = new MapAssets([
          {
            ...createImageryLayer("OpenStreetMapImageryProvider"),
            maxCameraHeight: 1000,
            opacity: 0.4,
          },
        ]);
        const layer = layers.at(0);
        view.model.set("layers", layers);
        const add = sinon.spy(view, "addImagery");
        view.render();
        try {
          expect(layer.get("zoomRangeStatus")).to.equal("tooHigh");
          expect(layer.has("cesiumModel")).to.be.false;
          const camera = sinon.stub(view, "getCameraPosition");
          camera.returns({ height: 999 });
          view.camera.changed.raiseEvent();
          const imagery = layer.get("cesiumModel");
          expect(imagery.show).to.be.true;
          expect(view.scene.imageryLayers.contains(imagery)).to.be.true;
          camera.returns({ height: 1000 });
          view.camera.moveEnd.raiseEvent();
          expect(imagery.show).to.be.false;
          expect(layer.get("visible")).to.be.true;
          camera.returns({ height: 999 });
          view.camera.moveEnd.raiseEvent();
          expect(imagery.show).to.be.true;
          expect(imagery.alpha).to.equal(0.4);
          expect(add.calledOnce).to.be.true;
        } finally {
          view.onClose();
        }
      });

      it("waits to draw a loaded layer until the camera returns to range", () => {
        const { view } = state;
        const layer = new MapAsset({
          type: "GeoJsonDataSource",
          minCameraHeight: 100,
          status: "loading",
        });
        view.addVectorData = sinon.spy();
        layer.updateCameraHeight(100);
        view.addAsset(layer);
        layer.updateCameraHeight(50);
        layer.set({ cesiumModel: {}, status: "ready" });
        expect(view.addVectorData.called).to.be.false;
        layer.updateCameraHeight(100);
        expect(view.addVectorData.calledOnce).to.be.true;
      });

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

    describe("Compound layers", () => {
      let sandbox;
      const imagery = { type: "OpenStreetMapImageryProvider" };
      const dataset = {
        layerId: "water",
        type: "CompoundLayer",
        label: "Water",
        assets: [
          { ...imagery, layerId: "coast" },
          { type: "CustomDataSource", layerId: "stations" },
          { ...imagery, layerId: "lakes" },
        ],
      };

      beforeEach(() => {
        sandbox = sinon.createSandbox();
        sandbox.stub(CesiumImagery.prototype, "getThumbnail");
        sandbox
          .stub(Cesium.OpenStreetMapImageryProvider.prototype, "requestImage")
          .returns(Cesium.when.resolve(document.createElement("canvas")));
        state.view.model.set("layers", new MapAssets());
      });

      afterEach(() => {
        state.view.onClose();
        sandbox.restore();
      });

      it("keeps imagery in order when you move, remove and add the dataset again", async () => {
        const { view } = state;
        const categories = new AssetCategories([
          { layers: [dataset] },
          { layers: [{ ...imagery, layerId: "land" }] },
        ]);
        categories.setMapModel(view.model);
        view.model.set("layerCategories", categories);
        view.render();
        const [water] = view.model.getAllLayers();
        const stations = water.assets.at(1);
        await stations.whenDisplayReady();
        const layers = view.scene.imageryLayers;
        const order = () =>
          Array.from({ length: layers.length }, (_, index) =>
            layers.get(index).mapAssetModel.get("layerId"),
          );
        expect(order()).to.deep.equal(["land", "lakes", "coast"]);
        expect(view.dataSourceCollection.length).to.equal(1);

        view.model.moveAsset(water, view.model.getLayerGroups()[1], 1);
        expect(order()).to.deep.equal(["lakes", "coast", "land"]);
        view.model.removeAsset(water);
        expect(order()).to.deep.equal(["land"]);
        expect(view.dataSourceCollection.length).to.equal(0);
        const refreshed = new Promise((resolve) =>
          stations.once("appearanceChanged", resolve),
        );
        view.model.addAsset(water);
        await refreshed;
        expect(order()).to.deep.equal(["land", "lakes", "coast"]);
        expect(layers.get(1).isDestroyed()).to.be.false;
        expect(view.dataSourceCollection.length).to.equal(1);
        expect(view.dataSourceCollection.get(0)).to.equal(
          stations.get("cesiumModel"),
        );
      });

      it("waits until the camera is back in range to reload imagery after a dataset returns", () => {
        const { view } = state;
        view.render();
        view.interactions.setCameraPosition({ height: 20000 });
        const water = view.model.addAsset({
          ...dataset,
          assets: [
            { ...dataset.assets[0], minCameraHeight: 20000 },
            dataset.assets[1],
          ],
        });
        const coast = water.assets.at(0);
        const original = coast.get("cesiumModel");
        view.model.removeAsset(water);
        expect(original.isDestroyed()).to.be.true;
        view.interactions.setCameraPosition({ height: 100 });
        view.model.addAsset(water);
        expect(coast.get("cesiumModel")).to.be.null;
        view.interactions.setCameraPosition({ height: 20000 });
        expect(view.scene.imageryLayers.length).to.equal(1);
        expect(coast.get("cesiumModel").show).to.be.true;
      });

      it("draws GeoJSON once when a dataset returns during a reload", async () => {
        const { view } = state;
        const data = { type: "FeatureCollection", features: [] };
        view.render();
        const water = view.model.addAsset({
          ...dataset,
          assets: [
            dataset.assets[0],
            { type: "GeoJsonDataSource", cesiumOptions: { data } },
          ],
        });
        const rivers = water.assets.at(1);
        await rivers.whenDisplayReady();

        const response = Cesium.when.defer();
        sandbox
          .stub(Cesium.Resource.prototype, "fetchJson")
          .returns(response.promise);
        rivers.set("cesiumOptions", { data: "rivers.geojson" });
        view.model.removeAsset(water);
        view.model.addAsset(water);

        const draw = sinon.spy();
        rivers.on("appearanceChanged", draw);
        response.resolve(data);
        await rivers.whenDisplayReady();
        expect(draw.calledOnce).to.be.true;
      });

      for (const action of ["hide", "remove", "close"]) {
        it(`adds late GeoJSON to the map only when the dataset returns (${action})`, async () => {
          const { view } = state;
          const response = Cesium.when.defer();
          sandbox
            .stub(Cesium.Resource.prototype, "fetchJson")
            .returns(response.promise);
          view.render();
          const water = view.model.addAsset({
            ...dataset,
            visible: false,
            assets: [
              { ...dataset.assets[0], minCameraHeight: 20000 },
              {
                type: "GeoJsonDataSource",
                layerId: "rivers",
                maxCameraHeight: 20000,
                cesiumOptions: { data: "rivers.geojson" },
              },
            ],
          });
          const [overview, rivers] = water.assets.models;
          expect(view.scene.imageryLayers.length).to.equal(0);
          expect(overview.get("status")).to.be.null;
          expect(rivers.get("status")).to.be.null;
          water.show();
          expect(view.scene.imageryLayers.length).to.equal(1);
          view.interactions.setCameraPosition({ height: 100 });
          expect(overview.get("cesiumModel").show).to.be.false;
          expect(view.model.get("isLoadingLayers")).to.be.true;

          if (action === "hide") water.setVisibility(false);
          if (action === "remove") view.model.removeAsset(water);
          if (action === "close") view.onClose();
          response.resolve({
            type: "Feature",
            properties: { id: "river" },
            geometry: { type: "Point", coordinates: [-123, 48] },
          });
          await rivers.whenReady();
          expect(view.dataSourceCollection.length).to.equal(0);
          if (action === "close") {
            expect(overview.loadingStateTrackerCancel).to.be.null;
            state.view = new CesiumWidgetView({ model: view.model }).render();
          } else {
            expect(view.model.get("isLoadingLayers")).to.be.false;
            if (action === "hide") water.show();
            else view.model.addAsset(water);
          }
          state.view.interactions.setCameraPosition({ height: 20000 });
          expect(overview.get("cesiumModel").show).to.be.true;
          expect(overview.get("cesiumModel").isDestroyed()).to.be.false;
          state.view.interactions.setCameraPosition({ height: 100 });
          await rivers.whenDisplayReady();
          expect(overview.get("cesiumModel").show).to.be.false;
          expect(rivers.getEntityCollection().show).to.be.true;
          expect(state.view.dataSourceCollection.length).to.equal(1);
          expect(state.view.model.get("isLoadingLayers")).to.be.false;
        });
      }

      it("hides a tileset without zoom limits and recreates it when the map reopens", () => {
        const { view } = state;
        sandbox.stub(Cesium, "Cesium3DTileset").callsFake(() =>
          Object.assign(new Cesium.PrimitiveCollection(), {
            readyPromise: Cesium.when.resolve(),
            tileVisible: new Cesium.Event(),
            loadProgress: new Cesium.Event(),
          }),
        );
        const water = view.model.addAsset({
          ...dataset,
          assets: [
            { type: "Cesium3DTileset", layerId: "reefs" },
            dataset.assets[1],
          ],
        });
        view.render();
        const [reefs, stations] = water.assets.models;
        const tiles = reefs.get("cesiumModel");
        const source = stations.get("cesiumModel");
        expect(view.scene.primitives.contains(tiles)).to.be.true;
        water.setVisibility(false);
        expect(tiles.show).to.be.false;
        water.show();
        expect(tiles.show).to.be.true;
        view.onClose();
        expect(view.dataSourceCollection.length).to.equal(0);
        expect(view.dataSourceDisplay.isDestroyed()).to.be.true;
        expect(tiles.tileVisible.numberOfListeners).to.equal(0);
        expect(tiles.loadProgress.numberOfListeners).to.equal(0);
        state.view = new CesiumWidgetView({ model: view.model }).render();
        const reopened = reefs.get("cesiumModel");
        expect(reopened.isDestroyed()).to.be.false;
        expect(state.view.scene.primitives.contains(reopened)).to.be.true;
        expect(state.view.dataSourceCollection.get(0)).to.equal(source);
      });

      it("cancels a queued zoom when its view or dataset disappears before the next frame", () => {
        const { view } = state;
        const water = view.model.addAsset(dataset);
        view.render();
        const coast = water.assets.at(0);
        view.model.zoomTo(coast);
        water.assets.at(2).setVisibility(false);
        expect(view.zoomTarget).to.equal(coast);
        coast.setVisibility(false);
        expect(view.zoomTarget).to.be.null;
        coast.show();
        view.model.zoomTo(coast);
        water.setVisibility(false);
        expect(view.zoomTarget).to.be.null;
        water.show();
        view.model.zoomTo(coast);
        view.model.removeAsset(water);
        expect(view.zoomTarget).to.be.null;
      });

      it("skips the flight to a view's bounds if the dataset is hidden before the next frame", async () => {
        const { view } = state;
        const water = view.model.addAsset(dataset);
        view.render();
        const coast = water.assets.at(0);
        const bounds = new Cesium.BoundingSphere();
        sandbox.stub(coast, "getBoundingSphere").resolves(bounds);
        const fly = sandbox.spy(view.camera, "flyToBoundingSphere");
        await view.completeFlight(coast);
        expect(view.zoomTarget).to.equal(bounds);
        water.setVisibility(false);
        view.postRender();
        expect(fly.called).to.be.false;
      });

      it("clears a queued zoom to a dataset view when the map closes", () => {
        const { view } = state;
        const water = view.model.addAsset(dataset);
        view.render();
        view.model.zoomTo(water.assets.at(0));
        view.onClose();
        expect(view.interactions.get("zoomTarget")).to.be.null;
      });
    });

    describe("cleanup", () => {
      it("stops waiting for a layer to come into range when the view closes", () => {
        const { view } = state;
        const layer = new MapAsset({
          type: "NaturalEarthII",
          maxCameraHeight: 100,
          status: "ready",
          cesiumModel: {},
        });
        view.addImagery = sinon.spy();
        view.addAsset(layer);
        view.onClose();
        layer.updateCameraHeight(50);
        expect(view.addImagery.called).to.be.false;
      });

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
