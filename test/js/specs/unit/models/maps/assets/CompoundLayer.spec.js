define([
  "models/maps/Map",
  "models/maps/assets/CesiumVectorData",
  "models/maps/assets/Cesium3DTileset",
  "text!/test/data/models/maps/darts-compound-map.json",
], (MapModel, CesiumVectorData, Cesium3DTileset, dartsConfigText) => {
  const { expect } = chai;
  const dataset = {
    type: "CompoundLayer",
    layerId: "water",
    label: "Water",
    assets: [
      {
        label: "Rivers",
        layerId: "rivers",
        opacity: 0.4,
        filters: [
          { property: "year", allValues: [2020, 2021], values: [2020] },
        ],
        colorPalettes: [{ property: "year" }, { property: "length" }],
      },
      { label: "Lakes", layerId: "lakes", visible: false, hideInLegend: true },
    ],
  };

  describe("CompoundLayer", () => {
    it("loads DARTS views by zoom range and filters only the outlines by year", async () => {
      const config = JSON.parse(dartsConfigText);
      const [, outlines, coverage] = config.layers[0].assets;
      const data = {
        type: "Feature",
        properties: { id: "outline-1", year: 2020 },
        geometry: {
          type: "LineString",
          coordinates: [
            [-135, 68],
            [-135, 69],
          ],
        },
      };
      outlines.cesiumOptions.data = data;
      coverage.cesiumOptions.data = data;
      const sandbox = sinon.createSandbox();
      try {
        const tiles = sandbox.stub(
          Cesium3DTileset.prototype,
          "createCesiumModel",
        );
        sandbox.stub(CesiumVectorData.prototype, "runVisualizers");
        const map = new MapModel(config);
        map.setUrlSyncPaused(true);
        const [summary, years, area] = map.getRenderLayers();
        const camera = map.get("interactions");
        camera.set("cameraPosition", { height: 20000 });
        expect(tiles.firstCall.calledOn(summary)).to.be.true;
        expect(years.get("cesiumModel")).to.be.null;
        const loaded = [years, area].map(
          (asset) =>
            new Promise((resolve) => {
              asset.on("change:status", (_model, status) => {
                if (status !== "loading") resolve(status);
              });
            }),
        );
        camera.set("cameraPosition", { height: 10000 });
        expect(await Promise.all(loaded)).to.deep.equal(["ready", "ready"]);
        expect(years.getFeatureById("outline-1")).to.exist;
        expect(area.get("opacity")).to.equal(0.35);
        const filter = years.get("filters").at(0);
        years.setFilterValues(filter, [2021]);
        expect(years.featureIsVisible(data.properties)).to.be.false;
        expect(area.featureIsVisible(data.properties)).to.be.true;
        expect(summary.featureIsVisible(data.properties)).to.be.true;
        expect(map.toConfig().layers).to.deep.equal(config.layers);
      } finally {
        sandbox.restore();
      }
    });

    it("retains out-of-range choices and selects all only after the last view is switched off", () => {
      const map = new MapModel({
        layers: [
          {
            ...dataset,
            assets: [
              { ...dataset.assets[0], minCameraHeight: 20000 },
              { ...dataset.assets[1], maxCameraHeight: 20000 },
            ],
          },
        ],
      });
      const [group] = map.getAllLayers();
      const [rivers, lakes] = map.getRenderLayers();
      expect(group.assets.at(0)).to.equal(rivers);
      expect(rivers.get("mapModel")).to.equal(map);
      const camera = map.get("interactions");
      camera.set("cameraPosition", { height: 10000 });
      expect(rivers.isVisible()).to.be.false;
      lakes.show();
      lakes.setVisibility(false);
      expect(group.isSwitchedOn()).to.be.true;
      group.setVisibility(false);
      camera.set("cameraPosition", { height: 20000 });
      expect(rivers.isVisible()).to.be.false;
      group.show();
      expect(rivers.isVisible()).to.be.true;
      expect(lakes.isSwitchedOn()).to.be.false;
      rivers.setVisibility(false);
      expect(group.isSwitchedOn()).to.be.false;
      group.show();
      expect(lakes.isSwitchedOn()).to.be.true;
      expect(lakes.isVisible()).to.be.false;
    });

    it("keeps child errors independent and resets choices without activating a hidden dataset", () => {
      const map = new MapModel({ layers: [{ ...dataset, visible: false }] });
      const [group] = map.getAllLayers();
      const [rivers, lakes] = map.getRenderLayers();
      const years = rivers.get("filters").at(0);
      expect(rivers.isSwitchedOn()).to.be.true;
      expect(rivers.isVisible()).to.be.false;
      rivers.setFilterValues(years, [2021]);
      expect(rivers.isVisible()).to.be.true;
      rivers.setError("No data");
      expect(group.isSwitchedOn()).to.be.true;
      expect(lakes.isSwitchedOn()).to.be.false;
      group.setVisibility(false);
      rivers.setReady();
      expect(rivers.isVisible()).to.be.false;
      rivers.setVisibility(false, 0);
      rivers.setError("No data");
      lakes.show();
      rivers.set("colorPalette", rivers.get("colorPalettes")[1]);
      map.resetLayerVisibility();
      expect(group.isSwitchedOn()).to.be.false;
      expect(lakes.isSwitchedOn()).to.be.false;
      expect(rivers.isSwitchedOn()).to.be.true;
      expect(rivers.get("colorPalette").get("property")).to.equal("year");
      expect(years.get("values")).to.deep.equal([2020]);
      expect(rivers.get("opacity")).to.equal(0.4);
      rivers.setReady();
      expect(rivers.isVisible()).to.be.false;
    });

    it("restores cleared filters before enabling a view from zero shared opacity", () => {
      const map = new MapModel({ layers: [{ ...dataset, opacity: 0 }] });
      const [group] = map.getAllLayers();
      const [rivers, lakes] = map.getRenderLayers();
      const years = rivers.get("filters").at(0);
      expect(group.isSwitchedOn()).to.be.false;
      expect(rivers.isSwitchedOn()).to.be.true;
      const draws = [];
      rivers.on("opacityOrVisibilityChanged", () => {
        if (rivers.isVisible()) draws.push(rivers.get("opacity"));
      });
      group.setVisibility(true, 0.35);
      expect(draws).to.deep.equal([0.35]);
      expect(rivers.get("opacity")).to.equal(0.35);
      expect(lakes.isSwitchedOn()).to.be.false;
      rivers.setFilterValues(years, []);
      group.setVisibility(false, 0);
      let values;
      group.once("change:visible", () => {
        values = years.get("values");
      });
      rivers.show();
      expect(values).to.deep.equal([2020, 2021]);
      expect(group.get("opacity")).to.equal(0.5);
      expect(lakes.isSwitchedOn()).to.be.false;
      rivers.setVisibility(false);
      group.setVisibility(true, 0.35);
      expect(lakes.isVisible()).to.be.true;
      expect(lakes.get("opacity")).to.equal(0.35);
      map.resetLayerVisibility();
      expect(group.get("opacity")).to.equal(0);
      expect(group.isSwitchedOn()).to.be.false;
      expect(rivers.isSwitchedOn()).to.be.true;
      expect(lakes.isSwitchedOn()).to.be.false;
    });

    for (const opacity of [undefined, 0, 1, 0.7]) {
      it(`moves and saves the original views and parent opacity (${opacity})`, () => {
        const config = {
          ...dataset,
          ...(opacity === undefined ? {} : { opacity }),
          unknown: "keep",
          minCameraHeight: 999,
          zoomToLayerId: "rivers",
          assets: [
            { ...dataset.assets[0], opacity: 0, extra: 1 },
            dataset.assets[1],
          ],
        };
        const map = new MapModel({
          layerCategories: [
            { label: "A", layers: [config] },
            { label: "B", layers: [{ layerId: "base" }] },
          ],
        });
        const [group] = map.getAllLayers();
        const [rivers] = map.getRenderLayers();
        expect(group.hasZoomRange()).to.be.false;
        expect(rivers.isSwitchedOn()).to.equal(opacity !== undefined);
        rivers.show();
        rivers.setFilterValues(rivers.get("filters").at(0), [2021]);
        rivers.set("colorPalette", rivers.get("colorPalettes")[1]);
        group.set("label", "New name");
        group.setVisibility(true, 0.6);
        map.moveAsset(group, map.getLayerGroups()[1], 0);
        const saved = map.toConfig();
        expect(saved.layerCategories[1].layers[0]).to.deep.equal({
          ...config,
          label: "New name",
        });
        const reopened = new MapModel(saved);
        expect(
          reopened.getAllLayers()[0].assets.pluck("layerId"),
        ).to.deep.equal(["rivers", "lakes"]);
      });
    }

    it("loads a view when its dataset is shown and ignores late updates after removal", () => {
      const load = sinon.stub(CesiumVectorData.prototype, "createCesiumModel");
      try {
        const map = new MapModel({
          layers: [
            {
              ...dataset,
              visible: false,
              assets: [
                { ...dataset.assets[0], type: "GeoJsonDataSource" },
                dataset.assets[1],
              ],
            },
          ],
        });
        const [group] = map.getAllLayers();
        const [rivers] = map.getRenderLayers();
        expect(load.called).to.be.false;
        group.show();
        expect(load.calledOnce).to.be.true;
        expect(map.get("isLoadingLayers")).to.be.true;
        group.setVisibility(false);
        expect(map.get("isLoadingLayers")).to.be.false;
        rivers.setReady();
        expect(rivers.isVisible()).to.be.false;
        group.show();
        expect(load.calledOnce).to.be.true;
        map.removeAsset(group);
        rivers.set("status", "loading");
        expect(map.get("isLoadingLayers")).to.be.false;
        expect(rivers.get("isLoadingLayer")).to.be.false;
        // Finishing a request can reinstall the vector layer's listeners.
        rivers.setReady();
        rivers.setListeners();
        const redraw = sinon.stub(rivers, "requestAppearanceUpdate");
        const selected = map.getSelectedFeatures();
        selected.add({ featureID: "river", mapAsset: rivers, properties: {} });
        expect(redraw.called).to.be.false;
        map.addAsset(group);
        selected.reset();
        selected.add({ featureID: "river", mapAsset: rivers, properties: {} });
        expect(redraw.calledOnce).to.be.true;
      } finally {
        load.restore();
      }
    });

    it("keeps the other view visible and saves the unknown zoom target when one view has invalid heights", () => {
      const warning = sinon.stub(console, "warn");
      try {
        const config = {
          ...dataset,
          zoomToLayerId: "missing",
          assets: [
            { ...dataset.assets[0], minCameraHeight: 50, maxCameraHeight: 10 },
            {
              ...dataset.assets[1],
              visible: true,
              colorPalettes: [],
              colorPalette: { property: "area" },
            },
          ],
        };
        const map = new MapModel({ layers: [config] });
        const [group] = map.getAllLayers();
        const [rivers, lakes] = map.getRenderLayers();
        expect(group.zoomTarget).to.be.undefined;
        expect(warning.calledWithMatch(/zoomToLayerId/)).to.be.true;
        expect(rivers.get("status")).to.equal("error");
        expect(lakes.get("colorPalette").get("property")).to.equal("area");
        expect(lakes.isVisible()).to.be.true;
        expect(map.toConfig().layers[0]).to.deep.equal(config);
      } finally {
        warning.restore();
      }
    });

    it("enables only the edited child from zero individual opacity", () => {
      const map = new MapModel({
        layers: [
          {
            ...dataset,
            visible: false,
            assets: [{ ...dataset.assets[0], opacity: 0 }, dataset.assets[1]],
          },
        ],
      });
      const [group] = map.getAllLayers();
      const [rivers, lakes] = map.getRenderLayers();
      rivers.setVisibility(true, 0.25);
      expect(rivers.isVisible()).to.be.true;
      expect(rivers.get("opacity")).to.equal(0.25);
      expect(lakes.isSwitchedOn()).to.be.false;
      rivers.setVisibility(false, 0);
      expect(group.isSwitchedOn()).to.be.false;
      group.show();
      expect(rivers.get("opacity")).to.equal(0.5);
      expect(lakes.isVisible()).to.be.true;
    });

    it("hides a single view with its dataset and keeps it nested on save", () => {
      const config = { ...dataset, assets: [dataset.assets[0]] };
      const map = new MapModel({ layers: [config] });
      const [group] = map.getAllLayers();
      const [rivers] = map.getRenderLayers();

      expect(rivers.get("layerId")).to.equal("rivers");
      expect(rivers.isVisible()).to.be.true;
      group.setVisibility(false);
      expect(rivers.isVisible()).to.be.false;
      expect(map.toConfig().layers).to.deep.equal([config]);
    });

    it("keeps other layers available when a dataset has invalid views", () => {
      const [rivers] = dataset.assets;
      for (const assets of [
        undefined,
        null,
        {},
        [],
        [rivers, null],
        [rivers, []],
        [dataset],
      ]) {
        const map = new MapModel({ layers: [{ layerId: "roads" }] });
        const [roads] = map.getAllLayers();
        const group = map.addAsset({
          type: "CompoundLayer",
          layerId: "invalid",
          assets,
        });

        expect(group.get("status")).to.equal("error");
        expect(map.getRenderLayers()).to.deep.equal([roads]);
        expect(roads.isVisible()).to.be.true;
      }
    });
  });
});
