define([
  "models/maps/MapInteraction",
  "collections/maps/Features",
  "models/maps/Map",
  "collections/maps/MapAssets",
], function (MapInteraction, Features, Map, MapAssets) {
  // Configure the Chai assertion library
  var should = chai.should();
  var expect = chai.expect;

  describe("MapInteraction Test Suite", function () {
    /* Set up */
    beforeEach(function () {});

    /* Tear down */
    afterEach(function () {});

    describe("Initialization", function () {
      it("should create a MapInteraction instance", function () {
        new MapInteraction().should.be.instanceof(MapInteraction);
      });
    });

    describe("layer zoom requests", () => {
      let interactions, layers, layer, retry;

      beforeEach(() => {
        interactions = new MapInteraction();
        layers = new MapAssets([
          { type: "Cesium3DTileset", maxCameraHeight: 100 },
        ]);
        layer = layers.at(0);
        layer.updateCameraHeight(150);
        layer.resetStatus();
        retry = sinon.spy();
        expect(interactions.prepareLayerZoom(layer, retry)).to.be.false;
        expect(layer.get("loadingZoomExtent")).to.be.true;
      });

      it("retries once when the extent loads, even outside the layer's range", () => {
        layer.setReady();
        expect(retry.calledOnce).to.be.true;
        expect(layer.get("loadingZoomExtent")).to.be.false;
        layer.setVisibility(false);
        expect(retry.calledOnce).to.be.true;
      });

      it("cancels the zoom when the viewer chooses another destination", () => {
        interactions.set("zoomTarget", { longitude: 1, latitude: 2 });
        expect(layer.get("loadingZoomExtent")).to.be.false;
        layer.setReady();
        expect(retry.called).to.be.false;
      });

      it("cancels the zoom when the viewer turns the layer off", () => {
        layer.setVisibility(false);
        expect(layer.get("loadingZoomExtent")).to.be.false;
        layer.setReady();
        expect(retry.called).to.be.false;
      });

      it("cancels the zoom when the layer is removed", () => {
        layers.remove(layer);
        expect(layer.get("loadingZoomExtent")).to.be.false;
        layer.setReady();
        expect(retry.called).to.be.false;
      });
    });

    describe("setting user interactions", function () {
      it("should set the mouse position", function () {
        const model = new MapInteraction();
        const position = { longitude: 1, latitude: 2 };
        model.setMousePosition(position);
        model.get("mousePosition").get("latitude").should.equal(2);
        model.get("mousePosition").get("longitude").should.equal(1);
      });

      it("should set the scale", function () {
        const model = new MapInteraction();
        const scale = { meters: 1, pixels: 2 };
        model.setScale(scale);
        model.get("scale").get("meters").should.equal(1);
        model.get("scale").get("pixels").should.equal(2);
      });

      it("should set the view extent", function () {
        const model = new MapInteraction();
        const extent = { north: 1, east: 2, south: 3, west: 4 };
        model.setViewExtent(extent);
        model.get("viewExtent").get("north").should.equal(1);
        model.get("viewExtent").get("east").should.equal(2);
        model.get("viewExtent").get("south").should.equal(3);
        model.get("viewExtent").get("west").should.equal(4);
      });
    });

    for (const action of ["hide", "remove"]) {
      it(`stops waiting for the view's bounds when you ${action} its dataset`, () => {
        const map = new Map({
          layers: [
            {
              type: "CompoundLayer",
              layerId: "survey",
              zoomToLayerId: "plots",
              assets: [
                {
                  layerId: "plots",
                  type: "Cesium3DTileset",
                  maxCameraHeight: 100,
                },
                { layerId: "summary" },
              ],
            },
          ],
        });
        const [dataset] = map.getAllLayers();
        const target = dataset.zoomTarget;
        const retry = sinon.spy();
        target.resetStatus();
        map.get("interactions").prepareLayerZoom(target, retry);
        expect(target.get("loadingZoomExtent")).to.be.true;
        if (action === "hide") dataset.setVisibility(false);
        else map.removeAsset(dataset);
        expect(target.get("visible")).to.be.true;
        expect(target.get("loadingZoomExtent")).to.be.false;
        target.setReady();
        expect(retry.called).to.be.false;
      });
    }

    it("passes the original map assets from every category to feature parsing", () => {
      const model = new MapInteraction();
      model.set(
        "mapModel",
        new Map({
          layerCategories: [{ layers: [{}] }, { layers: [{}, {}] }],
        }),
      );
      const currentFeatures = new Features();
      model.set("selectedFeatures", currentFeatures);
      const spy = sinon.spy();
      currentFeatures.set = spy;

      model.setFeatures(
        new Features([{ label: "feature" }]),
        /* type= */ "selectedFeatures",
        true,
      );

      expect(spy.callCount).to.equal(1);
      expect(spy.args[0][1].assets).to.deep.equal(
        model.get("mapModel").getRenderLayers(),
      );
    });
  });
  it("should do nothing if the action is not LEFT_CLICK", function () {
    const model = new MapInteraction();
    const initialClickedFeatures = model.get("clickedFeatures").models.length;
    model.handleClick(model, "RIGHT_CLICK");
    model
      .get("clickedFeatures")
      .models.length.should.equal(initialClickedFeatures);
  });

  it("should set zoomTarget if clickFeatureAction is 'zoom'", function () {
    const model = new MapInteraction();
    model.set("clickFeatureAction", "zoom");
    const feature1 = new Features({ id: 1 });
    model.set("hoveredFeatures", new Features([feature1]));
    model.handleClick(model, "LEFT_CLICK");
    model.get("clickFeatureAction").should.equal("zoom");
  });
});
