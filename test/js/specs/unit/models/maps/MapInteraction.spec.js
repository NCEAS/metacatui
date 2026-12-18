define([
  "models/maps/MapInteraction",
  "collections/maps/Features",
  "models/maps/Map",
  "collections/maps/MapAssets",
  "models/maps/assets/MapAsset",
], function (MapInteraction, Features, Map, MapAssets, MapAsset) {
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

    it("should set feature with one map assets collection", () => {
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
      expect(spy.args[0][1].assets).to.be.instanceof(MapAssets);
      expect(spy.args[0][1].assets.length).to.equal(3);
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

  describe("disabling feature interaction", function () {
    it("should ignore hover, click and select while disabled", function () {
      const model = new MapInteraction();
      model.disableFeatureInteraction();
      model.setHoveredFeatures([{ id: "a" }]);
      model.selectFeatures([{ id: "a" }]);
      model.set("hoveredFeatures", new Features([{ label: "a" }]));
      model.handleClick(model, "LEFT_CLICK");
      model.get("hoveredFeatures").length.should.equal(1);
      model.get("selectedFeatures").length.should.equal(0);
      model.get("clickedFeatures").length.should.equal(0);
    });

    it("should clear hovered features and keep the selection", function () {
      const model = new MapInteraction();
      model.set("selectedFeatures", new Features([{ label: "a" }]));
      model.set("hoveredFeatures", new Features([{ label: "b" }]));
      model.disableFeatureInteraction();
      model.get("hoveredFeatures").length.should.equal(0);
      model.get("selectedFeatures").length.should.equal(1);
    });

    it("should still let code clear the selection while disabled", function () {
      [null, undefined, [], new Features()].forEach((cleared) => {
        const model = new MapInteraction();
        model.set("selectedFeatures", new Features([{ label: "a" }]));
        model.disableFeatureInteraction();
        model.selectFeatures(cleared);
        model.get("selectedFeatures").length.should.equal(0);
        model.enableFeatureInteraction();
        model.get("selectedFeatures").length.should.equal(0);
      });
    });

    it("should select features again once enabled", function () {
      const model = new MapInteraction();
      model.disableFeatureInteraction();
      model.enableFeatureInteraction();
      model.selectFeatures([{ label: "a" }]);
      model.get("selectedFeatures").length.should.equal(1);
    });

    it("should restyle the layers of selected features when toggled", function () {
      const layer = { updateAppearance: sinon.spy() };
      const model = new MapInteraction();
      model.set("selectedFeatures", {
        models: [{ get: () => layer }, { get: () => layer }],
      });
      model.disableFeatureInteraction();
      layer.updateAppearance.callCount.should.equal(1);
      model.enableFeatureInteraction();
      layer.updateAppearance.callCount.should.equal(2);
    });

    it("should not report features as selected while disabled", function () {
      const interactions = new MapInteraction();
      const asset = new MapAsset();
      asset.set("mapModel", {
        get: () => interactions,
        getSelectedFeatures: () => ({ containsFeature: () => true }),
      });
      asset.featureIsSelected({}).should.equal(true);
      interactions.disableFeatureInteraction();
      asset.featureIsSelected({}).should.equal(false);
      interactions.enableFeatureInteraction();
      asset.featureIsSelected({}).should.equal(true);
    });
  });
});
