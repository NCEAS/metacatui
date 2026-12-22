define([
  "backbone",
  "cesium",
  "models/maps/Map",
  "models/maps/AssetCategory",
  "collections/maps/AssetCategories",
  "collections/maps/MapAssets",
  "models/maps/LayerLoadingCoordinator",
  "/test/js/specs/shared/clean-state.js",
  "common/SearchParams",
  "common/IconUtilities",
  "text!/test/data/models/maps/mapConfig.json",
], (
  Backbone,
  Cesium,
  Map,
  AssetCategory,
  AssetCategories,
  MapAssets,
  LayerLoadingCoordinator,
  cleanState,
  SearchParams,
  IconUtilities,
  mapConfigText,
) => {
  const expect = chai.expect;

  describe("Map Test Suite", () => {
    let baselineUrl;

    before(() => {
      SearchParams.clearStateInUrl();
      baselineUrl = window.location.href;
    });

    const state = cleanState(() => ({ model: new Map() }), beforeEach);

    afterEach(() => {
      if (window.location.href !== baselineUrl) {
        window.history.replaceState(null, "", baselineUrl);
      }
    });

    describe("Initialization", () => {
      it("creates an Map instance", () => {
        expect(state.model).to.be.instanceof(Map);
      });

      it("defaults debug to false", () => {
        expect(state.model.get("debug")).to.equal(false);
      });

      it("ignores layers if layerCategories exist", () => {
        const map = new Map({
          layerCategories: [{ layers: [{}] }],
          layers: [{}],
        });

        expect(map.has("layerCategories")).to.be.true;
        expect(map.has("layers")).to.be.false;
      });

      it("restores the URL destination when share URL syncing is enabled", () => {
        SearchParams.updateStateInUrl({
          destination: {
            latitude: 45,
            longitude: 135,
            height: 9999,
          },
        });

        const map = new Map({ showShareUrl: false });
        map.set("showShareUrl", true);

        expect(map.get("interactions").get("zoomTarget")).to.deep.equal({
          latitude: 45,
          longitude: 135,
          height: 9999,
        });
      });

      it("changes flat layer visibility based on search params", () => {
        SearchParams.updateStateInUrl({ enabledLayerIds: ["layer-2"] });
        const map = new Map({
          layers: [
            { layerId: "layer-1", visible: true },
            { layerId: "layer-2", visible: false },
          ],
        });

        expect(map.get("layers").at(0).get("visible")).to.be.false;
        expect(map.get("layers").at(1).get("visible")).to.be.true;
      });

      it("restores all layers as hidden when el is explicitly empty", () => {
        SearchParams.updateStateInUrl({ enabledLayerIds: [] });
        const map = new Map({
          layers: [
            { layerId: "layer-1", visible: true },
            { layerId: "layer-2", visible: true, opacity: 0 },
          ],
        });

        expect(map.get("layers").at(0).get("visible")).to.be.false;
        expect(map.get("layers").at(1).get("visible")).to.be.false;
        expect(map.get("layers").at(1).get("opacity")).to.equal(0);
      });

      it("preserves configured visibility for flat layers", () => {
        SearchParams.updateStateInUrl({ enabledLayerIds: ["layer-2"] });
        const map = new Map({
          layers: [
            { layerId: "layer-1", visible: true },
            { layerId: "layer-2", visible: false },
          ],
        });

        expect(map.get("layers").at(0).get("configuredVisibility")).to.be.true;
        expect(map.get("layers").at(1).get("configuredVisibility")).to.be.false;
      });

      it("changes categorized layer visibility based on search params", () => {
        SearchParams.updateStateInUrl({ enabledLayerIds: ["layer-2"] });
        const map = new Map({
          layerCategories: [
            {
              layers: [
                { layerId: "layer-1", visible: true },
                { layerId: "layer-2", visible: false },
              ],
            },
          ],
        });

        expect(map.getAllLayers()[0].get("visible")).to.be.false;
        expect(map.getAllLayers()[1].get("visible")).to.be.true;
      });

      it("shares a layer configured at 0% opacity after it is shown", () => {
        const layerCategories = [
          {
            layers: [
              { layerId: "water", visible: true, opacity: 0 },
              { layerId: "streams", visible: false, opacity: 0.01 },
              { layerId: "roads", visible: true, opacity: 0 },
            ],
          },
        ];
        const sender = new Map({ layerCategories });
        const [senderWater, senderStreams] = sender.getAllLayers();
        senderWater.show();
        senderStreams.set("visible", true);
        expect(sender.getEnabledLayerIdsForUrlState()).to.deep.equal([
          "water",
          "streams",
        ]);

        SearchParams.updateStateInUrl({
          enabledLayerIds: ["water", "streams"],
        });
        const recipient = new Map({ showShareUrl: true, layerCategories });
        const [water, streams, roads] = recipient.getAllLayers();

        expect(water.attributes).to.include({ visible: true, opacity: 0.5 });
        expect(water.toConfig()).to.include({ visible: true, opacity: 0 });
        expect(streams.attributes).to.include({ visible: true, opacity: 0.01 });
        expect(roads.attributes).to.include({ visible: false, opacity: 0 });

        recipient.updateSearchParams();
        expect(SearchParams.parseStateFromUrl().enabledLayerIds).to.deep.equal([
          "water",
          "streams",
        ]);
      });

      it("defaults flat layers with undefined visibility to visible", () => {
        const map = new Map({
          layers: [{ layerId: "layer-1" }, { layerId: "layer-2" }],
        });

        expect(map.get("layers").at(0).get("visible")).to.be.true;
        expect(map.get("layers").at(1).get("visible")).to.be.true;
      });

      it("defaults categorized layers with undefined visibility to visible", () => {
        const map = new Map({
          layerCategories: [
            {
              layers: [{ layerId: "layer-1" }, { layerId: "layer-2" }],
            },
          ],
        });

        expect(map.getAllLayers()[0].get("visible")).to.be.true;
        expect(map.getAllLayers()[1].get("visible")).to.be.true;
      });

      it("uses configuredVisibility when visible is omitted for flat layers", () => {
        const map = new Map({
          layers: [
            { layerId: "layer-1", configuredVisibility: true },
            { layerId: "layer-2", configuredVisibility: false },
          ],
        });

        expect(map.get("layers").at(0).get("configuredVisibility")).to.be.true;
        expect(map.get("layers").at(0).get("visible")).to.be.true;
        expect(map.get("layers").at(1).get("configuredVisibility")).to.be.false;
        expect(map.get("layers").at(1).get("visible")).to.be.false;
      });

      it("uses configuredVisibility when visible is omitted for categorized layers", () => {
        const map = new Map({
          layerCategories: [
            {
              layers: [
                { layerId: "layer-1", configuredVisibility: true },
                { layerId: "layer-2", configuredVisibility: false },
              ],
            },
          ],
        });

        expect(map.getAllLayers()[0].get("configuredVisibility")).to.be.true;
        expect(map.getAllLayers()[0].get("visible")).to.be.true;
        expect(map.getAllLayers()[1].get("configuredVisibility")).to.be.false;
        expect(map.getAllLayers()[1].get("visible")).to.be.false;
      });

      it("throws when model instance layers are provided", () => {
        const layerModel = new Backbone.Model({
          layerId: "layer-1",
          visible: true,
          configuredVisibility: false,
        });
        expect(() => new Map({ layers: [layerModel] })).to.throw(
          "Map configuration layers must contain plain MapAssetConfig objects, not Backbone model instances.",
        );
      });

      it("throws when model instance category layers are provided", () => {
        const layerModel = new Backbone.Model({
          layerId: "layer-1",
          visible: true,
        });
        expect(
          () =>
            new Map({
              layerCategories: [{ layers: [layerModel] }],
            }),
        ).to.throw(
          "Map configuration layerCategories[].layers must contain plain MapAssetConfig objects, not Backbone model instances.",
        );
      });

      it("sets viewfinderCards from config with layers (legacy zoomPresets key)", () => {
        const map = new Map({
          zoomPresets: [
            {
              latitude: 55,
              longitude: 66,
              height: 77,
              description: "Some zoom preset",
              title: "Zoom 1",
              layerIds: ["layer1"],
            },
          ],
          layers: [{}],
        });

        expect(
          map
            .get("viewfinderCardsCollection")
            .at(0)
            .get("viewfinderCards")
            .at(0)
            .get("title"),
        ).to.equal("Zoom 1");
      });

      it("sets viewfinderCards from config with layerCategories (legacy zoomPresets key)", () => {
        const map = new Map({
          zoomPresets: [
            {
              latitude: 55,
              longitude: 66,
              height: 77,
              description: "Some zoom preset",
              title: "Zoom 1",
              layerIds: ["layer1"],
            },
          ],
          layerCategories: [{ layers: [{}] }],
        });

        expect(
          map
            .get("viewfinderCardsCollection")
            .at(0)
            .get("viewfinderCards")
            .at(0)
            .get("title"),
        ).to.equal("Zoom 1");
      });

      it("filters out enabledLayerIds for layerIds that do not exist", () => {
        const map = new Map({
          zoomPresets: [
            {
              latitude: 55,
              longitude: 66,
              height: 77,
              description: "Some zoom preset",
              title: "Zoom 1",
              layerIds: ["layer1", "layer2"],
            },
          ],
          layerCategories: [{ layers: [{ layerId: "layer1" }] }],
        });

        // Deep equality check with .to.eql
        expect(
          map
            .get("viewfinderCardsCollection")
            .at(0)
            .get("viewfinderCards")
            .at(0)
            .get("enabledLayerIds"),
        ).to.eql(["layer1"]);
      });

      it("accepts debug from config", () => {
        const map = new Map({ debug: true });

        expect(map.get("debug")).to.equal(true);
      });

      it("accepts show3DTilesInspector from config", () => {
        const map = new Map({ show3DTilesInspector: true });

        expect(map.get("show3DTilesInspector")).to.equal(true);
      });

      it("leaves viewer layers without IDs out of shared URLs and keeps their visibility on reload", () => {
        const config = {
          showShareUrl: true,
          layers: [
            { label: "Water", visible: true },
            { label: "Roads", visible: false },
            { layerId: "sites", visible: true },
            { layerId: "buildings", visible: false },
          ],
        };
        state.model = new Map(config);

        state.model.updateSearchParams();
        expect(SearchParams.parseStateFromUrl().enabledLayerIds).to.deep.equal([
          "sites",
        ]);
        const reloaded = new Map(config);

        expect(reloaded.get("layers").pluck("visible")).to.deep.equal([
          true,
          false,
          true,
          false,
        ]);
      });

      it("writes camera position and enabled layers to the URL", () => {
        const map = new Map({
          layers: [
            { layerId: "layer-1", visible: true },
            { layerId: "layer-2", visible: false },
          ],
        });

        map.get("interactions").setCameraPosition({
          latitude: 45,
          longitude: 135,
          height: 9999,
          heading: 1,
          pitch: 2,
          roll: 3,
        });
        map.set("showShareUrl", true);
        map.updateSearchParams();

        expect(SearchParams.parseStateFromUrl().destination).to.deep.equal({
          latitude: 45,
          longitude: 135,
          height: 9999,
          heading: 1,
          pitch: 2,
          roll: 3,
        });
        expect(SearchParams.parseStateFromUrl().enabledLayerIds).to.deep.equal([
          "layer-1",
        ]);
      });
    });

    describe("sharing a compound layer", () => {
      const dataset = {
        type: "CompoundLayer",
        layerId: "survey",
        label: "Survey",
        assets: [
          { layerId: "outlines", maxCameraHeight: 100 },
          { layerId: "coverage", visible: false },
          { layerId: "summary", minCameraHeight: 100 },
        ],
      };

      it("keeps defaults without el and clears every view for empty or parent-only lists", () => {
        const layers = [dataset];
        const defaults = new Map({ layers });
        expect(defaults.getEnabledLayerIdsForUrlState()).to.deep.equal([
          "outlines",
          "summary",
        ]);
        for (const enabledLayerIds of [[], ["survey"]]) {
          SearchParams.updateStateInUrl({ enabledLayerIds });
          const map = new Map({ layers });
          const [group] = map.getAllLayers();
          expect(group.get("visible")).to.be.false;
          expect(group.assets.pluck("visible")).to.deep.equal([
            false,
            false,
            false,
          ]);
        }
      });

      it("keeps the configured visibility of views without IDs when el is empty", () => {
        const water = { label: "Water" };
        const roads = { label: "Roads", visible: false };
        const sites = { layerId: "sites" };
        SearchParams.updateStateInUrl({ enabledLayerIds: [] });
        const map = new Map({
          layers: [
            { ...dataset, assets: [water, roads, sites] },
            { ...dataset, layerId: "hidden", visible: false, assets: [water] },
            { ...dataset, layerId: "transparent", opacity: 0, assets: [water] },
          ],
        });
        const [survey, hidden, transparent] = map.getAllLayers();
        expect(survey.assets.pluck("visible")).to.deep.equal([
          true,
          false,
          false,
        ]);
        expect(survey.get("visible")).to.be.true;
        expect(hidden.get("visible")).to.be.false;
        expect(transparent.get("opacity")).to.equal(0);
      });

      it("applies mixed IDs to a transparent dataset and saves the configured defaults", () => {
        const config = { ...dataset, opacity: 0 };
        const layerCategories = [{ layers: [config, { layerId: "roads" }] }];
        SearchParams.updateStateInUrl({
          enabledLayerIds: ["survey", "coverage", "roads"],
        });
        const map = new Map({ layerCategories });
        const [group] = map.getAllLayers();
        expect(group.get("opacity")).to.equal(0.5);
        expect(map.getEnabledLayerIdsForUrlState()).to.deep.equal([
          "coverage",
          "roads",
        ]);
        expect(map.toConfig().layerCategories[0].layers[0]).to.deep.equal(
          config,
        );
        map.resetLayerVisibility();
        expect(group.get("opacity")).to.equal(0);
        expect(group.assets.pluck("visible")).to.deep.equal([
          true,
          false,
          true,
        ]);
      });

      it("keeps the linked choices across both zoom boundaries", () => {
        SearchParams.updateStateInUrl({
          enabledLayerIds: ["outlines", "summary"],
        });
        const linked = new Map({ layers: [dataset] });
        const [outlines, coverage, summary] = linked.getRenderLayers();
        for (const height of [99, 100, 99]) {
          linked.get("interactions").setCameraPosition({ height });
          expect(outlines.isVisible()).to.equal(height < 100);
          expect(summary.isVisible()).to.equal(height >= 100);
          expect(coverage.isVisible()).to.be.false;
        }
      });

      it("cancels the shared selection if the dataset disappears before arrival", () => {
        SearchParams.updateStateInUrl({
          destination: { longitude: -80, latitude: 45, height: 99 },
          activeFeatures: [{ layerId: "outlines", featureId: "plot" }],
        });
        const map = new Map({ layers: [dataset], showShareUrl: true });
        const [group] = map.getAllLayers();
        const flight = map.get("interactions").get("zoomTarget");
        expect(map.featureRestoreSession.waitingForArrival).to.be.true;
        map.removeAsset(group);
        expect(map.featureRestoreSession).to.be.null;
        flight.complete();
        expect(SearchParams.parseStateFromUrl().activeFeatures).to.deep.equal(
          [],
        );
        map.set("showShareUrl", false);
      });

      it("updates el when a view is switched off without moving the camera or hiding the dataset", async () => {
        const layers = [dataset];
        const map = new Map({ layers });
        const [group] = map.getAllLayers();
        map.get("interactions").setCameraPosition({ height: 100 });
        map.set("showShareUrl", true);
        map.updateSearchParams();
        expect(SearchParams.parseStateFromUrl().enabledLayerIds).to.deep.equal([
          "outlines",
          "summary",
        ]);

        group.assets.get("summary").setVisibility(false);
        expect(group.get("visible")).to.be.true;
        // Let the normal URL debounce run without another camera event.
        await new Promise((resolve) => setTimeout(resolve, 200));
        expect(SearchParams.parseStateFromUrl().enabledLayerIds).to.deep.equal([
          "outlines",
        ]);
        const reopened = new Map({ layers });
        expect(reopened.getEnabledLayerIdsForUrlState()).to.deep.equal([
          "outlines",
        ]);
      });

      it("includes a failed view in el until the dataset is hidden", () => {
        const layers = [dataset];
        const map = new Map({ layers, showShareUrl: true });
        const [group] = map.getAllLayers();
        group.assets.get("summary").setVisibility(false);
        group.assets.get("outlines").setError("Unavailable");
        map.updateSearchParams();
        expect(SearchParams.parseStateFromUrl().enabledLayerIds).to.deep.equal([
          "outlines",
        ]);
        group.setVisibility(false);
        map.updateSearchParams();
        expect(SearchParams.parseStateFromUrl().enabledLayerIds).to.deep.equal(
          [],
        );
        const [hidden] = new Map({ layers }).getAllLayers();
        hidden.show();
        expect(hidden.assets.pluck("visible")).to.deep.equal([
          true,
          true,
          true,
        ]);
        group.show();
        expect(map.getEnabledLayerIdsForUrlState()).to.deep.equal(["outlines"]);
        map.set("showShareUrl", false);
      });

      it("keeps the picked child's ID in f and restores its feature from the link", async () => {
        const layers = [
          {
            ...dataset,
            assets: [
              {
                layerId: "outlines",
                type: "GeoJsonDataSource",
                clickFeatureAction: "showDetails",
                cesiumOptions: {
                  data: {
                    type: "Feature",
                    properties: { id: "plot" },
                    geometry: { type: "Point", coordinates: [-80, 45] },
                  },
                },
              },
              { layerId: "coverage" },
            ],
          },
        ];
        const config = {
          layers,
          showShareUrl: true,
          clickFeatureAction: "zoom",
        };
        const sender = new Map(config);
        const [outlines] = sender.getRenderLayers();
        await outlines.whenReady();
        const interactions = sender.get("interactions");
        interactions.setHoveredFeatures([outlines.getFeatureById("plot")]);
        interactions.handleClick(interactions, "LEFT_CLICK");
        expect(sender.getSelectedFeatures().at(0).get("mapAsset")).to.equal(
          outlines,
        );
        sender.updateSearchParams();
        expect(SearchParams.parseStateFromUrl().activeFeatures).to.deep.equal([
          { layerId: "outlines", featureId: "plot" },
        ]);

        const recipient = new Map(config);
        const [restored] = recipient.getRenderLayers();
        await restored.whenReady();
        expect(recipient.getSelectedFeatures().at(0).get("mapAsset")).to.equal(
          restored,
        );
        expect(recipient.findFeature("plot", "outlines").layer).to.equal(
          restored,
        );
        restored.compoundLayer.setVisibility(false);
        expect(recipient.getSelectedFeatures()).to.have.length(0);
        expect(SearchParams.parseStateFromUrl().activeFeatures).to.deep.equal(
          [],
        );
        expect(restored.get("visible")).to.be.true;
        recipient.set("showShareUrl", false);
      });

      for (const action of ["hide", "remove"]) {
        it(`cancels lookups and clears only the dataset's features when you ${action} it`, () => {
          const map = new Map({
            layers: [dataset, { layerId: "roads" }],
            showShareUrl: true,
          });
          const [group, roads] = map.getAllLayers();
          const [outlines, , summary] = map.getRenderLayers();
          const interactions = map.get("interactions");
          interactions.setCameraPosition({ height: 99 });
          const features = [outlines, roads].map((mapAsset) => ({
            mapAsset,
            featureID: "plot",
            properties: { id: "plot" },
          }));
          interactions.setHoveredFeatures(features);
          map.selectFeatures(features);
          outlines.resetStatus();
          outlines.getFeatureById = sinon.stub().returns(null);
          outlines.getFeatureAttributes = () => ({
            mapAsset: outlines,
            properties: { id: "late" },
          });
          map.set("restoreState", {
            activeFeatures: [
              ...map.get("restoreState").activeFeatures,
              { layerId: "outlines", featureId: "late" },
            ],
          });
          map.applyFeatureRestoreState();
          expect(map.featureRestoreSession).to.exist;
          expect(map.get("isLoadingLayers")).to.be.true;
          if (action === "hide") group.setVisibility(false);
          else map.removeAsset(group);
          expect(map.featureRestoreSession).to.be.null;
          expect(map.get("isLoadingLayers")).to.be.false;
          outlines.getFeatureById.returns({});
          outlines.setReady();
          expect(map.getSelectedFeatures().pluck("mapAsset")).to.deep.equal([
            roads,
          ]);
          expect(
            interactions.get("hoveredFeatures").pluck("mapAsset"),
          ).to.deep.equal([roads]);
          expect(SearchParams.parseStateFromUrl().activeFeatures).to.deep.equal(
            [{ layerId: "roads", featureId: "plot" }],
          );
          expect(summary.get("visible")).to.be.true;
          map.set("showShareUrl", false);
        });
      }
    });

    describe("Layer zoom ranges", () => {
      it("keeps invalid zoom limits in the config without loading the layer", () => {
        const config = {
          label: "Trees",
          type: "Cesium3DTileset",
          visible: true,
          minCameraHeight: 50000,
          maxCameraHeight: 20000,
        };
        const map = new Map({ layers: [config, { label: "Roads" }] });
        const [trees, roads] = map.getAllLayers();
        const load = sinon.spy(trees, "createCesiumModel");
        expect(trees.get("status")).to.equal("error");
        expect(trees.has("cesiumModel")).to.be.false;
        expect(trees.canZoomToExtent()).to.be.false;
        const interactions = map.get("interactions");
        interactions.setCameraPosition({ height: 10000 });
        trees.show();
        map.resetLayerVisibility();
        interactions.setCameraPosition({ height: 60000 });

        expect(trees.get("visible")).to.be.false;
        expect(load.called).to.be.false;
        expect(map.get("isLoadingLayers")).to.be.false;
        expect(roads.isVisible()).to.be.true;
        const saved = map.toConfig().layers[0];
        expect(saved).to.include(config);
        expect(saved).not.to.have.any.keys(
          "status",
          "statusDetails",
          "zoomRangeStatus",
        );
      });

      it("switches layers in separate categories at the same height", () => {
        const map = new Map({
          layerCategories: [
            { layers: [{ layerId: "roads", maxCameraHeight: 100 }] },
            { layers: [{ layerId: "overview", minCameraHeight: 100 }] },
          ],
        });
        const [detail, overview] = map.getAllLayers();
        const interactions = map.get("interactions");
        interactions.setCameraPosition({ height: 99 });
        expect(detail.isVisible()).to.be.true;
        expect(overview.isVisible()).to.be.false;
        interactions.setCameraPosition({ height: 100 });
        expect(detail.isVisible()).to.be.false;
        expect(overview.isVisible()).to.be.true;
        expect(
          map.toConfig().layerCategories[1].layers[0].minCameraHeight,
        ).to.equal(100);
      });

      it("includes an added layer in the URL after Reset even when it's out of range", () => {
        const map = new Map({ layers: [] });
        const interactions = map.get("interactions");
        interactions.setCameraPosition({ height: 500 });
        const layer = map.addAsset({
          layerId: "streets",
          maxCameraHeight: 100,
          status: "loading",
        });
        expect(layer.get("zoomRangeStatus")).to.equal("tooHigh");
        expect(map.get("isLoadingLayers")).to.be.false;
        layer.setVisibility(false);
        expect(map.getEnabledLayerIdsForUrlState()).to.deep.equal([]);
        map.resetLayerVisibility();
        expect(map.getEnabledLayerIdsForUrlState()).to.deep.equal(["streets"]);
        expect(layer.isVisible()).to.be.false;
        interactions.setCameraPosition({ height: 50 });
        expect(layer.get("isLoadingLayer")).to.be.true;
        interactions.setCameraPosition({ height: 500 });
        expect(layer.get("isLoadingLayer")).to.be.false;
        expect(map.get("isLoadingLayers")).to.be.false;
      });

      it("clears only features from the layer that goes out of range", () => {
        const map = new Map({ layers: [{ maxCameraHeight: 100 }, {}] });
        const interactions = map.get("interactions");
        interactions.setCameraPosition({ height: 50 });
        const features = map.getAllLayers().map((mapAsset, index) => ({
          mapAsset,
          properties: { id: String(index) },
          featureID: String(index),
        }));
        map.selectFeatures(features);
        interactions.setHoveredFeatures(features);
        interactions.setCameraPosition({ height: 150 });
        expect(map.getSelectedFeatures().pluck("featureID")).to.deep.equal([
          "1",
        ]);
        expect(
          interactions.get("hoveredFeatures").pluck("featureID"),
        ).to.deep.equal(["1"]);
      });

      describe("shared features on arrival", () => {
        const bridge = { layerId: "roads", featureId: "bridge" };
        let clock, map, interactions, roads, parks;

        beforeEach(() => {
          clock = sinon.useFakeTimers();
        });

        afterEach(() => {
          map.set("showShareUrl", false);
          clock.restore();
        });

        function openLink(height, activeFeatures = [bridge]) {
          SearchParams.updateStateInUrl({
            activeFeatures,
            destination:
              height == null ? {} : { latitude: 45, longitude: -82, height },
          });
          map = new Map({
            showShareUrl: true,
            layers: [
              { layerId: "roads", maxCameraHeight: 100, status: "loading" },
              { layerId: "parks", status: "ready" },
            ],
          });
          interactions = map.get("interactions");
          [roads, parks] = map.getAllLayers();
          parks.getFeatureById = () => null;
          roads.getFeatureById = sinon.stub().returns(null);
          roads.getFeatureAttributes = () => ({
            mapAsset: roads,
            properties: { id: "bridge" },
            featureID: "bridge",
          });
          const flight = interactions.get("zoomTarget");
          interactions.set("zoomTarget", null);
          return flight;
        }

        it("starts the full loading timeout when the camera arrives", () => {
          const flight = openLink(50);
          interactions.trigger("moveStart");
          interactions.setCameraPosition({ height: 150 });
          interactions.setCameraPosition({ height: 50 });
          clock.tick(20000);
          expect(roads.getFeatureById.called).to.be.false;

          flight.complete();
          clock.tick(14999);
          roads.getFeatureById.returns({});
          roads.setReady();
          expect(map.getSelectedFeatures().pluck("featureID")).to.deep.equal([
            "bridge",
          ]);
        });

        it("drops a feature outside the destination range even if the flight passes through it", () => {
          const flight = openLink(150);
          roads.getFeatureById.returns({});
          roads.setReady();
          interactions.setCameraPosition({ height: 50 });
          expect(roads.getFeatureById.called).to.be.false;
          interactions.setCameraPosition({ height: 150 });
          flight.complete();
          expect(SearchParams.parseStateFromUrl().activeFeatures).to.deep.equal(
            [],
          );

          interactions.setCameraPosition({
            height: 150,
            latitude: 45,
            longitude: -79,
          });
          clock.tick(300000);
          interactions.setCameraPosition({
            height: 50,
            latitude: 45,
            longitude: -79,
          });
          expect(roads.getFeatureById.called).to.be.false;
          expect(map.getSelectedFeatures()).to.have.length(0);
        });

        it("uses the first camera height for links without coordinates", () => {
          openLink();
          roads.getFeatureById.returns({});
          roads.setReady();
          interactions.setCameraPosition({ height: 50 });
          expect(map.getSelectedFeatures().pluck("featureID")).to.deep.equal([
            "bridge",
          ]);
        });

        it("keeps the features that loaded when another times out", () => {
          const park = { layerId: "parks", featureId: "grove" };
          const flight = openLink(50, [park, bridge]);
          parks.getFeatureById = () => ({});
          parks.getFeatureAttributes = () => ({
            mapAsset: parks,
            properties: { id: "grove" },
            featureID: "grove",
          });
          interactions.setCameraPosition({ height: 50 });
          flight.complete();
          clock.tick(15000);
          roads.getFeatureById.returns({});
          roads.setReady();

          expect(map.getSelectedFeatures().pluck("featureID")).to.deep.equal([
            "grove",
          ]);
          expect(SearchParams.parseStateFromUrl().activeFeatures).to.deep.equal(
            [park],
          );
        });

        it("ignores a cancelled flight even if the camera later reaches its destination", () => {
          const flight = openLink(50);
          flight.cancel();
          interactions.setCameraPosition({ height: 50 });
          roads.getFeatureById.returns({});
          roads.setReady();
          flight.complete();
          expect(map.getSelectedFeatures()).to.have.length(0);
          expect(SearchParams.parseStateFromUrl().activeFeatures).to.deep.equal(
            [],
          );
        });

        for (const [reason, interrupt] of [
          [
            "the viewer interacts with the map",
            () => interactions.trigger("viewerInput"),
          ],
          [
            "a new flight starts",
            () => map.zoomTo({ latitude: 48, longitude: -83, height: 70 }),
          ],
          [
            "the timeout expires after an unrelated layer is hidden",
            () => {
              clock.tick(14000);
              parks.setVisibility(false);
              clock.tick(1000);
            },
          ],
        ]) {
          it(`stops waiting for a shared feature when ${reason}`, () => {
            const flight = openLink(50);
            interactions.setCameraPosition({ height: 50 });
            flight.complete();
            interrupt();
            roads.getFeatureById.returns({});
            roads.setReady();
            expect(map.getSelectedFeatures()).to.have.length(0);
            expect(
              SearchParams.parseStateFromUrl().activeFeatures,
            ).to.deep.equal([]);
          });
        }
      });

      it("cancels a pending feature lookup when its layer goes out of range", () => {
        const map = new Map({
          showShareUrl: true,
          layers: [{ layerId: "roads", maxCameraHeight: 100, status: "ready" }],
        });
        const [detail] = map.getAllLayers();
        const interactions = map.get("interactions");
        interactions.setCameraPosition({ height: 50 });
        const cancel = sinon.spy();
        detail.getFeatureById = () => null;
        detail.waitForFeatureById = () => cancel;
        map.set("restoreState", {
          activeFeatures: [{ layerId: "roads", featureId: "bridge" }],
        });
        map.applyFeatureRestoreState();

        interactions.setCameraPosition({ height: 150 });
        expect(cancel.calledOnce).to.be.true;
        expect(map.getSelectedFeatures().length).to.equal(0);
        map.set("showShareUrl", false);
      });
    });

    describe("resetLayerVisibility", () => {
      it("restores the initial filter selections on visible and hidden layers", () => {
        const map = new Map({
          layers: [true, false].map((visible) => ({
            type: "GeoJsonDataSource",
            cesiumOptions: {
              data: { type: "FeatureCollection", features: [] },
            },
            visible,
            filters: [
              { property: "year", allValues: [2019, 2020], values: [2019] },
              { property: "region", allValues: ["north", "south"] },
            ],
          })),
        });
        const [shown, hidden] = map.getAllLayers();
        for (const layer of [shown, hidden]) {
          layer.setVisibility(false);
          const [year, region] = layer.get("filters").models;
          year.set("values", []);
          region.set("values", ["south"]);
        }

        map.resetLayerVisibility();

        expect(shown.isVisible()).to.be.true;
        expect(hidden.isVisible()).to.be.false;
        for (const layer of [shown, hidden]) {
          expect(layer.get("filters").pluck("values")).to.deep.equal([
            [2019],
            ["north", "south"],
          ]);
        }
      });

      it("keeps visible selections and pending features in the share URL", () => {
        const map = new Map({
          showShareUrl: true,
          layers: [
            {
              layerId: "surveys",
              filters: [
                { property: "year", allValues: [2019, 2020], values: [2019] },
              ],
            },
            { layerId: "roads", status: "loading" },
          ],
        });
        const [layer, roads] = map.getAllLayers();
        roads.getFeatureById = () => null;
        layer.setFilterValues(layer.get("filters").at(0), [2019, 2020]);
        map.selectFeatures(
          [2019, 2020].map((year) => ({
            featureID: String(year),
            mapAsset: layer,
            properties: { id: String(year), year },
          })),
        );
        const pending = { featureId: "bridge", layerId: "roads" };
        map.set("restoreState", {
          activeFeatures: [...map.get("restoreState").activeFeatures, pending],
        });
        map.applyFeatureRestoreState();

        try {
          map.resetLayerVisibility();

          expect(map.getSelectedFeatures().pluck("featureID")).to.deep.equal([
            "2019",
          ]);
          expect(SearchParams.parseStateFromUrl().activeFeatures).to.deep.equal(
            [{ featureId: "2019", layerId: "surveys" }, pending],
          );
        } finally {
          map.clearFeatureRestoreSession();
        }
      });

      it("redraws each changed layer once and skips unchanged layers", () => {
        const map = new Map({
          layers: [
            {
              type: "Cesium3DTileset",
              cesiumModel: {},
              opacity: 0.7,
              filters: [
                { property: "year", allValues: [2019, 2020], values: [2019] },
                { property: "region", allValues: ["north", "south"] },
              ],
            },
            { type: "Cesium3DTileset", cesiumModel: {}, opacity: 0.7 },
          ],
        });
        const [layer, other] = map.getAllLayers();
        const [year, region] = layer.get("filters").models;
        year.set("values", [2020]);
        region.set("values", ["north"]);
        layer.set("opacity", 0.5);
        map.selectFeatures([
          { mapAsset: layer, properties: { year: 2020, region: "north" } },
        ]);
        const redraw = sinon.spy();
        const otherRedraw = sinon.spy();
        layer.on("appearanceChanged", redraw);
        other.on("appearanceChanged", otherRedraw);

        map.resetLayerVisibility();
        expect(redraw.callCount).to.equal(1);
        expect(otherRedraw.called).to.be.false;

        map.resetLayerVisibility();
        expect(redraw.callCount).to.equal(1);
        expect(otherRedraw.called).to.be.false;
      });

      it("restores each layer's configured visibility and opacity", () => {
        const map = new Map({
          layers: [
            { layerId: "water", visible: true, opacity: 0.6 },
            { layerId: "roads", visible: false, opacity: 0.8 },
            { layerId: "streams", visible: true, opacity: 0 },
          ],
        });
        const [water, roads, streams] = map.getAllLayers();
        water.set({ visible: false, opacity: 0.1 });
        roads.set({ visible: true, opacity: 0.3 });
        streams.show();

        map.resetLayerVisibility();
        map.set("showShareUrl", true);
        map.updateSearchParams();

        expect(water.attributes).to.include({ visible: true, opacity: 0.6 });
        expect(roads.attributes).to.include({ visible: false, opacity: 0.8 });
        expect(streams.attributes).to.include({ visible: false, opacity: 0 });
        expect(SearchParams.parseStateFromUrl().enabledLayerIds).to.deep.equal([
          "water",
        ]);
      });
    });

    describe("toConfig", () => {
      it("round-trips the categorized map config fixture", () => {
        const inputConfig = JSON.parse(mapConfigText);
        const savedConfig = new Map(JSON.parse(mapConfigText)).toConfig();
        const reloadedConfig = new Map(
          JSON.parse(JSON.stringify(savedConfig)),
        ).toConfig();
        const {
          layerCategories,
          terrains,
          viewfinderCardCategories,
          ...mapSettings
        } = inputConfig;

        expect(reloadedConfig).to.deep.equal(savedConfig);
        expect(savedConfig).to.deep.include(mapSettings);
        expect(savedConfig.layerCategories).to.have.length(
          layerCategories.length,
        );
        layerCategories.forEach((category, index) => {
          const savedCategory = savedConfig.layerCategories[index];
          expect(savedCategory).to.deep.include({
            label: category.label,
            icon: category.icon,
            expanded: category.expanded,
          });
          expect(savedCategory.layers).to.have.length(category.layers.length);
          category.layers.forEach((layer, layerIndex) => {
            expect(savedCategory.layers[layerIndex]).to.deep.include(layer);
          });
        });
        expect(savedConfig.terrains).to.have.length(terrains.length);
        terrains.forEach((terrain, index) => {
          expect(savedConfig.terrains[index]).to.deep.include(terrain);
        });
        expect(savedConfig.viewfinderCardCategories).to.have.length(
          viewfinderCardCategories.length,
        );
        const firstCard = viewfinderCardCategories[0].viewfinderCards[0];
        viewfinderCardCategories.forEach((category, index) => {
          const savedCategory = savedConfig.viewfinderCardCategories[index];
          expect(savedCategory).to.deep.include({
            label: category.label,
            icon: category.icon,
            expanded: category.expanded,
          });
          expect(savedCategory.viewfinderCards).to.have.length(
            category.viewfinderCards.length,
          );
          category.viewfinderCards.forEach((card, cardIndex) => {
            const savedCard = savedCategory.viewfinderCards[cardIndex];
            expect(savedCard.title).to.equal(card.title);
            expect(savedCard.description).to.equal(card.description);
            expect(savedCard.image).to.equal(card.image);
            expect(savedCard.featureId).to.equal(card.featureId);
            expect(savedCard.featureLayerId).to.equal(card.featureLayerId);
            // The first card's top-level location adds a map button.
            if (index !== 0 || cardIndex !== 0) {
              expect(savedCard.buttons).to.deep.equal(card.buttons);
            }
          });
        });
        const firstSavedCard =
          savedConfig.viewfinderCardCategories[0].viewfinderCards[0];
        expect(firstSavedCard.buttons).to.deep.equal([
          ...firstCard.buttons,
          {
            type: "map",
            ordinality: "secondary",
            label: "View Layers",
            icon: "eye-open",
            latitude: firstCard.latitude,
            longitude: firstCard.longitude,
            height: firstCard.height,
            layerIds: firstCard.layerIds,
          },
        ]);
      });

      it("saves current config settings without live map state", () => {
        const map = new Map({ showToolbar: false });
        map.set("showToolbar", true);
        map.set("homePosition", { longitude: -80, latitude: 45 });
        map.set("activeVisualizationUrl", "https://example.com/live");

        const config = map.toConfig();

        expect(config.showToolbar).to.equal(true);
        expect(config.homePosition).to.deep.equal({
          longitude: -80,
          latitude: 45,
        });
        expect(config).not.to.have.any.keys(
          "interactions",
          "allLayers",
          "restoreState",
          "activeVisualizationUrl",
          "originalConfig",
        );
      });

      it("keeps map defaults and false values without nullish settings", () => {
        const config = new Map({ showToolbar: false }).toConfig();

        expect(config).to.include({ showToolbar: false, showLayerList: true });
        expect(config).not.to.have.any.keys("feedbackText", "globeBaseColor");
      });

      it("saves current flat layers and reloads the saved config", () => {
        const map = new Map({
          layers: [{ type: "OpenStreetMapImageryProvider", label: "Old" }],
        });
        map.get("layers").at(0).set("label", "Edited");
        map.addAsset({ type: "OpenStreetMapImageryProvider", label: "Added" });

        const config = map.toConfig();
        const reloaded = new Map(JSON.parse(JSON.stringify(config)));

        expect(config.layers.map((layer) => layer.label)).to.deep.equal([
          "Edited",
          "Added",
        ]);
        expect(reloaded.get("layers").pluck("label")).to.deep.equal([
          "Edited",
          "Added",
        ]);
      });

      it("saves current category metadata and assets with the config icon ID", async () => {
        const originalFetchIcon = IconUtilities.fetchIcon;
        IconUtilities.fetchIcon = () => Promise.resolve("<svg></svg>");

        try {
          const map = new Map({
            layerCategories: [
              {
                label: "Old category",
                icon: "category-icon-pid",
                layers: [
                  { type: "OpenStreetMapImageryProvider", label: "Old" },
                ],
              },
            ],
            layers: [
              { type: "OpenStreetMapImageryProvider", label: "Ignored" },
            ],
          });
          const category = map.get("layerCategories").at(0);
          category.set("label", "Edited category");
          category.get("mapAssets").at(0).set("label", "Edited layer");
          category.get("mapAssets").add({
            type: "OpenStreetMapImageryProvider",
            label: "Added layer",
          });
          await Promise.resolve();

          expect(category.get("icon")).not.to.equal("category-icon-pid");

          const config = map.toConfig();

          expect(config).not.to.have.property("layers");
          expect(config.layerCategories[0].label).to.equal("Edited category");
          expect(config.layerCategories[0].icon).to.equal("category-icon-pid");
          expect(config.layerCategories[0].expanded).to.equal(false);
          expect(
            config.layerCategories[0].layers.map((layer) => layer.label),
          ).to.deep.equal(["Edited layer", "Added layer"]);
          expect(config.layerCategories[0]).not.to.have.property("mapAssets");
          const reloaded = new Map(JSON.parse(JSON.stringify(config)));
          expect(reloaded.get("layerCategories").at(0).get("label")).to.equal(
            "Edited category",
          );
          expect(
            reloaded.getAllLayers().map((layer) => layer.get("label")),
          ).to.deep.equal(["Edited layer", "Added layer"]);
        } finally {
          IconUtilities.fetchIcon = originalFetchIcon;
        }
      });

      it("saves current terrain assets", () => {
        const map = new Map({
          terrains: [{ type: "CesiumTerrainProvider", label: "Old terrain" }],
        });
        map.get("terrains").at(0).set("label", "Edited terrain");

        expect(map.toConfig().terrains[0].label).to.equal("Edited terrain");
      });

      it("saves and reloads zoom limits without saving the current zoom state", () => {
        const layer = {
          type: "OpenStreetMapImageryProvider",
          visible: true,
          minCameraHeight: 0,
          maxCameraHeight: 10000,
        };
        const map = new Map({ layers: [layer] });
        const interactions = map.get("interactions");
        interactions.setCameraPosition({ height: 5000 });
        const inRange = map.toConfig();

        interactions.setCameraPosition({ height: 12345 });
        expect(map.get("layers").at(0).isVisible()).to.be.false;
        const saved = map.toConfig();
        expect(saved).to.deep.equal(inRange);
        expect(saved.layers[0]).to.include(layer);

        const reloaded = new Map(JSON.parse(JSON.stringify(saved)));
        reloaded.get("interactions").setCameraPosition({ height: 5000 });
        expect(reloaded.get("layers").at(0).isVisible()).to.be.true;
      });

      it("saves config visibility despite a live URL override", () => {
        SearchParams.updateStateInUrl({ enabledLayerIds: [] });
        const map = new Map({
          layers: [
            {
              type: "OpenStreetMapImageryProvider",
              layerId: "layer-1",
              visible: true,
            },
          ],
        });

        expect(map.get("layers").at(0).get("visible")).to.equal(false);
        expect(map.toConfig().layers[0].visible).to.equal(true);
      });

      it("round-trips an empty effective layer list", () => {
        const map = new Map();
        map.get("layers").reset();
        const config = map.toConfig();
        const reloaded = new Map(JSON.parse(JSON.stringify(config)));

        expect(config.layers).to.deep.equal([]);
        expect(reloaded.get("layers")).to.be.instanceof(MapAssets);
        expect(reloaded.getAllLayers()).to.have.length(0);
      });

      it("returns a detached JSON-safe config without live asset references", () => {
        const map = new Map({
          layers: [{ type: "OpenStreetMapImageryProvider", label: "Original" }],
        });
        map.get("layers").at(0).set("cesiumModel", { mapModel: map });

        const config = map.toConfig();
        config.homePosition.longitude = 12;
        config.layers[0].label = "Changed copy";

        expect(
          JSON.parse(JSON.stringify(config)).layers[0],
        ).not.to.have.property("cesiumModel");
        expect(map.get("homePosition").longitude).to.equal(-65);
        expect(map.get("layers").at(0).get("label")).to.equal("Original");
      });

      it("saves simple cards in the canonical category wrapper", () => {
        const map = new Map({
          viewfinderCards: [
            {
              title: "Home",
              latitude: 45,
              longitude: -80,
              imageFallback: null,
              featureId: null,
              featureLayerId: null,
            },
          ],
        });
        const config = map.toConfig();

        expect(config.viewfinderCardCategories).to.deep.equal([
          {
            label: "Zoom to...",
            icon: "plane",
            expanded: true,
            viewfinderCards: [
              {
                title: "Home",
                description: "",
                buttons: [
                  {
                    type: "map",
                    ordinality: "secondary",
                    label: "View Layers",
                    icon: "eye-open",
                    latitude: 45,
                    longitude: -80,
                    layerIds: [],
                  },
                ],
              },
            ],
          },
        ]);
        expect(config).not.to.have.any.keys(
          "viewfinderCards",
          "zoomPresets",
          "zoomPresetCategories",
        );
      });

      it("saves grouped inline card edits without live references", () => {
        const map = new Map({
          layers: [
            {
              type: "OpenStreetMapImageryProvider",
              layerId: "site",
              label: "Site",
            },
          ],
          viewfinderCardCategories: [
            {
              label: "Places",
              icon: "map-marker",
              expanded: false,
              viewfinderCards: [
                {
                  title: "Old title",
                  description: "Old description",
                  image: "https://example.com/old.png",
                  imageFallback: "https://example.com/fallback.png",
                  featureId: "feature-1",
                  featureLayerId: "site",
                  buttons: [
                    {
                      id: "open-dashboard",
                      type: "iframe",
                      label: "Open dashboard",
                      url: "https://example.com/dashboard",
                      initialQueryParams: { theme: "dark" },
                    },
                  ],
                },
              ],
            },
          ],
        });
        const category = map.get("viewfinderCardsCollection").at(0);
        const card = category.get("viewfinderCards").at(0);
        category.set({ label: "Edited places", expanded: true });
        card.set({
          title: "Edited title",
          image: "https://example.com/new.png",
        });
        card.set("buttons", [
          { ...card.get("buttons")[0], label: "Edited dashboard" },
        ]);
        card.set("featureLayer", map.get("layers").at(0));
        card.set("enabledLayerLabels", ["Site"]);

        const saved = map.toConfig().viewfinderCardCategories[0];

        expect(saved.label).to.equal("Edited places");
        expect(saved.expanded).to.equal(true);
        expect(saved.icon).to.equal("map-marker");
        expect(saved.viewfinderCards[0]).to.deep.equal({
          title: "Edited title",
          description: "Old description",
          image: "https://example.com/new.png",
          imageFallback: "https://example.com/fallback.png",
          featureId: "feature-1",
          featureLayerId: "site",
          buttons: [
            {
              id: "open-dashboard",
              type: "iframe",
              label: "Edited dashboard",
              url: "https://example.com/dashboard",
              initialQueryParams: { theme: "dark" },
            },
          ],
        });
        expect(map.has("originalConfig")).to.equal(false);
      });

      it("converts both legacy simple and category keys to canonical output", () => {
        const simple = new Map({
          zoomPresets: [
            { title: "Simple", position: { latitude: 1, longitude: 2 } },
          ],
        });
        const grouped = new Map({
          zoomPresetCategories: [
            {
              label: "Legacy",
              zoomPresets: [{ title: "Grouped", layerIds: ["site"] }],
            },
          ],
        });

        expect(
          simple.toConfig().viewfinderCardCategories[0].viewfinderCards[0]
            .buttons,
        ).to.have.length(1);
        expect(
          grouped.toConfig().viewfinderCardCategories[0].viewfinderCards[0]
            .buttons,
        ).to.deep.equal([
          {
            type: "map",
            ordinality: "secondary",
            label: "View Layers",
            icon: "eye-open",
            layerIds: ["site"],
          },
        ]);
        expect(grouped.toConfig()).not.to.have.any.keys(
          "zoomPresets",
          "zoomPresetCategories",
        );
        expect(
          grouped.toConfig().viewfinderCardCategories[0],
        ).not.to.have.property("zoomPresets");
      });

      it("keeps one legacy map action after two save and reload cycles", () => {
        [
          { position: { latitude: 45, longitude: -80 }, layerIds: ["site"] },
          { layerIds: ["site"] },
        ].forEach((legacyCard) => {
          const first = new Map({
            viewfinderCards: [{ title: "Legacy", ...legacyCard }],
          });
          const second = new Map(first.toConfig());
          const third = new Map(second.toConfig());

          expect(
            second.toConfig().viewfinderCardCategories[0].viewfinderCards[0]
              .buttons,
          ).to.have.length(1);
          expect(
            third.toConfig().viewfinderCardCategories[0].viewfinderCards[0]
              .buttons,
          ).to.have.length(1);
        });
      });

      it("keeps a URL card source before and after fetched cards load", () => {
        const source = {
          url: "https://leonetwork.org/en/lists/geojson/example",
          layerIds: ["site"],
          featureLayerId: "site",
          initialQueryParams: { language: "en" },
        };
        const map = new Map({
          viewfinderCardCategories: [
            { label: "Network", viewfinderCards: source },
          ],
        });
        const cards = map
          .get("viewfinderCardsCollection")
          .at(0)
          .get("viewfinderCards");
        expect(
          map.toConfig().viewfinderCardCategories[0].viewfinderCards,
        ).to.deep.equal(source);

        cards.sync = (_method, _collection, options) => {
          options.success({
            features: [
              {
                type: "Feature",
                geometry: { type: "Point", coordinates: [-80, 45] },
                properties: {
                  id: "observation-1",
                  localized_date: "2026 Sep 24",
                  thumbnail_url: "/en/attachments/thumbnail/image-1",
                  observation: { title: "Fetched", summary: "Summary" },
                },
              },
            ],
          });
        };
        cards.fetch();

        expect(cards).to.have.length(1);
        expect(
          map.toConfig().viewfinderCardCategories[0].viewfinderCards,
        ).to.deep.equal(source);
      });

      it("keeps a category icon ID after its SVG loads", async () => {
        const originalFetchIcon = IconUtilities.fetchIcon;
        IconUtilities.fetchIcon = () => Promise.resolve("<svg></svg>");

        try {
          const map = new Map({
            viewfinderCardCategories: [
              {
                label: "Places",
                icon: "doi:10.1234/icon",
                viewfinderCards: [],
              },
            ],
          });
          await Promise.resolve();
          const category = map.get("viewfinderCardsCollection").at(0);

          expect(category.get("icon")).not.to.equal("doi:10.1234/icon");
          expect(map.toConfig().viewfinderCardCategories[0].icon).to.equal(
            "doi:10.1234/icon",
          );
        } finally {
          IconUtilities.fetchIcon = originalFetchIcon;
        }
      });

      it("omits only assets explicitly marked as live and temporary", () => {
        const map = new Map({ layers: [] });
        map.addAsset({
          type: "OpenStreetMapImageryProvider",
          label: "Legitimate hidden layer",
          hideInLayerList: true,
        });
        map.addAsset({
          type: "CustomDataSource",
          label: "Your Polygon",
          transient: true,
        });

        expect(map.toConfig().layers.map((layer) => layer.label)).to.deep.equal(
          ["Legitimate hidden layer"],
        );
      });
    });

    describe("getLayerGroups", () => {
      it("returns an array of MapAssets", () => {
        const layers = new MapAssets([{}]);
        state.model.set("layers", layers);

        expect(state.model.getLayerGroups()).to.have.lengthOf(1);
        expect(state.model.getLayerGroups()[0]).to.equal(layers);
      });

      it("ignores layers if layerCategories exist", () => {
        state.model.set("layers", new MapAssets([{}]));

        const category1 = new AssetCategory({ layers: [{}] });
        const category2 = new AssetCategory({ layers: [{}] });
        state.model.set(
          "layerCategories",
          new AssetCategories([category1, category2]),
        );

        expect(state.model.getLayerGroups()).to.have.lengthOf(2);
      });
    });

    describe("moveAsset", () => {
      const state = cleanState(() => ({}), beforeEach);

      afterEach(() => {
        state.model.getAllLayers().forEach((asset) => asset.stopListening());
        state.model.stopListening();
      });

      [
        { from: 0, to: 2, order: [1, 2, 0] },
        { from: 2, to: 0, order: [2, 0, 1] },
      ].forEach(({ from, to, order }) => {
        it(`moves a flat layer from position ${from + 1} to ${to + 1}`, () => {
          state.model = new Map({
            layers: [
              { label: "Water", visible: false },
              { label: "Roads", visible: false },
              { label: "Basemap", visible: false },
            ],
          });
          const layers = state.model.get("layers");
          const previous = layers.models.slice();
          const asset = previous[from];
          const reset = sinon.spy();
          const granular = sinon.spy();
          layers.on("reset", reset);
          layers.on("add remove", granular);

          expect(state.model.moveAsset(asset, layers, to)).to.equal(true);

          const expected = order.map((index) => previous[index].cid);
          expect(layers.models.map((model) => model.cid)).to.deep.equal(
            expected,
          );
          expect(
            state.model.getAllLayers().map((model) => model.cid),
          ).to.deep.equal(expected);
          expect(
            state.model.get("allLayers").models.map((model) => model.cid),
          ).to.deep.equal(expected);
          expect(asset.collection === layers).to.equal(true);
          expect(reset.calledOnce).to.equal(true);
          expect(reset.firstCall.args[0] === layers).to.equal(true);
          expect(
            reset.firstCall.args[1].previousModels.map((model) => model.cid),
          ).to.deep.equal(previous.map((model) => model.cid));
          expect(granular.called).to.equal(false);
        });
      });

      [
        {
          name: "moving into an empty category",
          emptySource: false,
          sourceLabels: ["Roads"],
          targetLabels: ["Water"],
        },
        {
          name: "moving its source's last layer",
          emptySource: true,
          sourceLabels: [],
          targetLabels: ["Roads", "Water"],
        },
      ].forEach(({ name, emptySource, sourceLabels, targetLabels }) => {
        it(`notifies both collections after ${name}`, () => {
          state.model = new Map({
            layerCategories: [
              {
                label: "Overlays",
                layers: [
                  { label: "Water", visible: false },
                  { label: "Roads", visible: false },
                ],
              },
              { label: "Base maps", layers: [] },
            ],
          });
          const [source, target] = state.model.getLayerGroups();
          if (emptySource) state.model.moveAsset(source.at(0), target, 0);
          const asset = source.at(0);
          const previousSource = source.pluck("label");
          const previousTarget = target.pluck("label");
          const resets = sinon.spy();
          const granular = sinon.spy();
          [source, target].forEach((layers) => {
            layers.on("add remove", granular);
            layers.on("reset", (collection, options) => {
              resets(collection, options);
              expect(source.pluck("label")).to.deep.equal(sourceLabels);
              expect(target.pluck("label")).to.deep.equal(targetLabels);
              expect(asset.collection === target).to.equal(true);
              expect(state.model.get("allLayers").pluck("label")).to.deep.equal(
                ["Roads", "Water"],
              );
            });
          });

          expect(state.model.moveAsset(asset, target, 0)).to.equal(true);

          expect(target.at(0) === asset).to.equal(true);
          expect(asset.get("mapModel") === state.model).to.equal(true);
          expect(
            state.model.getAllLayers().map((model) => model.get("label")),
          ).to.deep.equal(["Roads", "Water"]);
          expect(resets.calledTwice).to.equal(true);
          expect(resets.firstCall.args[0] === source).to.equal(true);
          expect(resets.secondCall.args[0] === target).to.equal(true);
          expect(
            resets.firstCall.args[1].previousModels.map((model) =>
              model.get("label"),
            ),
          ).to.deep.equal(previousSource);
          expect(
            resets.secondCall.args[1].previousModels.map((model) =>
              model.get("label"),
            ),
          ).to.deep.equal(previousTarget);
          expect(granular.called).to.equal(false);
        });
      });

      it("stops old layer collections from receiving changes after moves and removal", () => {
        state.model = new Map({
          layerCategories: [
            {
              label: "Overlays",
              layers: [
                { label: "Water", visible: false },
                { label: "Roads", visible: false },
              ],
            },
            { label: "Base maps", layers: [] },
          ],
        });
        const [source, target] = state.model.getLayerGroups();
        const water = source.at(0);
        const retiredCollections = [];
        const retiredChanges = [];
        state.model.on("change:allLayers", (model) => {
          const previous = model.previous("allLayers");
          retiredCollections.push(previous);
          previous.on("change:label", (asset) => {
            retiredChanges.push(asset.get("label"));
          });
        });

        state.model.moveAsset(water, source, 1);
        state.model.moveAsset(water, target, 0);
        state.model.moveAsset(water, source, 0);
        state.model.moveAsset(water, source, 1);
        state.model.removeAsset(water);
        water.set("label", "Removed water");

        expect(retiredChanges).to.deep.equal([]);
        expect(retiredCollections.length).to.be.greaterThan(0);
        retiredCollections.forEach((collection) => {
          expect(collection).to.have.lengthOf(0);
        });
        const current = state.model.get("allLayers");
        const currentChanges = [];
        current.on("change:label", (asset) => {
          currentChanges.push(asset.get("label"));
        });
        source.at(0).set("label", "Updated roads");
        expect(currentChanges).to.deep.equal(["Updated roads"]);
        expect(current.pluck("label")).to.deep.equal(["Updated roads"]);
        expect(retiredChanges).to.deep.equal([]);
        water.stopListening();
      });

      it("does not reset or change config for an unchanged position", () => {
        state.model = new Map({ layers: [{ label: "Water", visible: false }] });
        const layers = state.model.get("layers");
        const config = state.model.toConfig();
        const reset = sinon.spy();
        layers.on("reset", reset);

        expect(state.model.moveAsset(layers.at(0), layers, 0)).to.equal(false);

        expect(reset.called).to.equal(false);
        expect(state.model.toConfig()).to.deep.equal(config);
      });
    });

    describe("setUpUrlStateListeners", () => {
      it("restores the visible match when another category filters out the same feature", async () => {
        const activeFeatures = [{ layerId: "roads", featureId: "main" }];
        SearchParams.updateActiveFeatures(activeFeatures);
        const roads = {
          layerId: "roads",
          type: "CzmlDataSource",
          cesiumOptions: {
            data: [
              { id: "document", version: "1.0" },
              { id: "main", properties: { id: "main", year: 2022 } },
            ],
          },
        };
        const filtered = {
          ...roads,
          filters: [{ property: "year", filterType: "numeric", max: 2020 }],
        };
        const map = new Map({
          showShareUrl: true,
          layerCategories: [{ layers: [filtered] }, { layers: [roads] }],
        });
        const [first, second] = map.getAllLayers();
        await Promise.all([first.whenReady(), second.whenReady()]);

        expect(SearchParams.parseStateFromUrl().activeFeatures).to.deep.equal(
          activeFeatures,
        );
        expect(map.getSelectedFeatures().at(0).get("mapAsset")).to.equal(
          second,
        );
        map.set("showShareUrl", false);
      });

      for (const action of ["hide", "remove"]) {
        it(`restores a feature if you ${action} another layer with the same ID while it loads`, async () => {
          const activeFeatures = [{ layerId: "roads", featureId: "main" }];
          SearchParams.updateActiveFeatures(activeFeatures);
          const response = Cesium.when.defer();
          const fetchJson = sinon
            .stub(Cesium.Resource.prototype, "fetchJson")
            .returns(response.promise);
          const roads = {
            layerId: "roads",
            type: "GeoJsonDataSource",
            cesiumOptions: { data: "roads.geojson" },
          };
          try {
            state.model = new Map({
              showShareUrl: true,
              layerCategories: [
                { layers: [roads] },
                { layers: [{ layerId: "roads" }] },
              ],
            });
            const [owner, other] = state.model.getAllLayers();
            expect(fetchJson.calledOnce).to.be.true;
            if (action === "hide") other.setVisibility(false);
            else state.model.removeAsset(other);

            expect(
              SearchParams.parseStateFromUrl().activeFeatures,
            ).to.deep.equal(activeFeatures);
            response.resolve({
              type: "Feature",
              properties: { id: "main" },
              geometry: { type: "Point", coordinates: [-80, 45] },
            });
            await owner.whenReady();
            expect(
              state.model.getSelectedFeatures().pluck("mapAsset"),
            ).to.deep.equal([owner]);
          } finally {
            fetchJson.restore();
            state.model.set("showShareUrl", false);
          }
        });

        it(`keeps only the pending feature in the URL when you ${action} the selected feature's layer`, () => {
          const roads = { layerId: "roads", status: "ready" };
          const map = new Map({
            showShareUrl: true,
            layerCategories: [
              { layers: [roads] },
              { layers: [roads] },
              { layers: [{ layerId: "slow", status: "loading" }] },
            ],
          });
          const [owner, other, slow] = map.getAllLayers();
          for (const layer of [owner, other, slow]) {
            layer.getFeatureById = (id) =>
              layer.get("status") === "ready" ? id : null;
            layer.getFeatureAttributes = (id) => ({
              mapAsset: layer,
              featureID: id,
              properties: { id },
            });
          }
          const pending = { layerId: "slow", featureId: "station" };
          map.set("restoreState", {
            activeFeatures: [{ layerId: "roads", featureId: "main" }, pending],
          });
          map.applyFeatureRestoreState();
          expect(map.getSelectedFeatures().pluck("mapAsset")).to.deep.equal([
            owner,
          ]);

          const lookup = sinon.spy(slow, "getFeatureById");
          if (action === "hide") owner.setVisibility(false);
          else map.removeAsset(owner);

          expect(lookup.calledOnce).to.be.true;
          expect(SearchParams.parseStateFromUrl().activeFeatures).to.deep.equal(
            [pending],
          );
          slow.setReady();
          expect(map.getSelectedFeatures().pluck("mapAsset")).to.deep.equal([
            slow,
          ]);
          map.set("showShareUrl", false);
        });

        it(`waits for tiles when you ${action} another layer with the same ID`, () => {
          const roads = { layerId: "roads", status: "ready" };
          const map = new Map({
            showShareUrl: true,
            layerCategories: [
              { layers: [roads] },
              { layers: [{ ...roads, visible: false }] },
            ],
          });
          const [first, other] = map.getAllLayers();
          const [firstTiles, otherTiles] = [first, other].map((layer) => {
            const tiles = new Cesium.Event();
            layer.getFeatureById = sinon.stub().returns(null);
            layer.waitForFeatureById = (_id, retry) =>
              tiles.addEventListener(retry);
            return tiles;
          });
          map.set("restoreState", {
            activeFeatures: [{ layerId: "roads", featureId: "main" }],
          });
          map.applyFeatureRestoreState();
          expect(firstTiles.numberOfListeners).to.equal(1);
          other.show();
          if (action === "hide") first.setVisibility(false);
          else map.removeAsset(first);

          expect(firstTiles.numberOfListeners).to.equal(0);
          other.getFeatureById.returns({});
          other.getFeatureAttributes = () => ({
            mapAsset: other,
            featureID: "main",
            properties: { id: "main" },
          });
          otherTiles.raiseEvent();
          expect(map.getSelectedFeatures().pluck("mapAsset")).to.deep.equal([
            other,
          ]);
          map.set("showShareUrl", false);
        });

        it(`keeps the URL selection when you ${action} another layer with the same ID`, () => {
          const map = new Map({
            showShareUrl: true,
            layerCategories: [
              { layers: [{ layerId: "roads" }] },
              { layers: [{ layerId: "roads" }] },
            ],
          });
          const [owner, other] = map.getAllLayers();
          map.selectFeatures([
            { mapAsset: owner, featureID: "main", properties: { id: "main" } },
          ]);

          if (action === "hide") other.setVisibility(false);
          else map.removeAsset(other);

          expect(map.getSelectedFeatures().at(0).get("mapAsset")).to.equal(
            owner,
          );
          expect(SearchParams.parseStateFromUrl().activeFeatures).to.deep.equal(
            [{ layerId: "roads", featureId: "main" }],
          );
          map.set("showShareUrl", false);
        });
      }

      it("does not duplicate selectedFeatures URL sync listeners on repeated setup", () => {
        const map = new Map({ showShareUrl: true });
        const originalUpdateActiveFeatures = SearchParams.updateActiveFeatures;
        let updateActiveFeaturesCallCount = 0;

        SearchParams.updateActiveFeatures = () => {
          updateActiveFeaturesCallCount += 1;
        };

        try {
          map.setUpUrlStateListeners();
          map.setUpUrlStateListeners();
          map.setUpUrlStateListeners();

          map.selectFeatures([
            {
              featureID: "feat-1",
              properties: {},
              mapAsset: null,
              featureObject: {},
              label: null,
            },
          ]);

          expect(updateActiveFeaturesCallCount).to.equal(1);
        } finally {
          SearchParams.updateActiveFeatures = originalUpdateActiveFeatures;
        }
      });

      it("syncs only stable property-based feature ids to URL state", () => {
        const map = new Map({ showShareUrl: true });
        const originalUpdateActiveFeatures = SearchParams.updateActiveFeatures;
        let latestFeatures = null;

        SearchParams.updateActiveFeatures = (features) => {
          latestFeatures = features;
        };

        try {
          map.selectFeatures([
            {
              featureID: "cesium-generated-uuid",
              properties: {
                id: "stable-feature-id",
              },
              mapAsset: null,
              featureObject: {},
              label: null,
            },
            {
              featureID: "another-unstable-uuid",
              properties: {},
              mapAsset: null,
              featureObject: {},
              label: null,
            },
          ]);

          expect(latestFeatures).to.deep.equal([
            { featureId: "stable-feature-id", layerId: null },
          ]);
        } finally {
          SearchParams.updateActiveFeatures = originalUpdateActiveFeatures;
        }
      });
    });

    describe("applyFeatureRestoreState", () => {
      let layerCount = 0;
      const makeLayer = (overrides = {}) =>
        Object.assign(
          {
            cid: `c${++layerCount}`,
            status: "ready",
            get(key) {
              return this[key];
            },
            set(key, val) {
              this[key] = val;
            },
            getFeatureById: () => null,
          },
          overrides,
        );

      it("does nothing when activeFeatures is empty", () => {
        const map = new Map({ showShareUrl: true });
        map.set("restoreState", { activeFeatures: [] });
        map.applyFeatureRestoreState();
        expect(map.getSelectedFeatures()?.models).to.have.lengthOf(0);
      });

      it("does nothing when showShareUrl is false", () => {
        const map = new Map({ showShareUrl: false });
        map.set("restoreState", {
          activeFeatures: [{ featureId: "feat-1", layerId: null }],
        });
        map.applyFeatureRestoreState();
        expect(map.getSelectedFeatures()?.models).to.have.lengthOf(0);
      });

      it("selects a feature when a ready layer finds it immediately", () => {
        const map = new Map({ showShareUrl: true });
        const fakeFeature = {};
        const mapAsset = new Backbone.Model({ layerId: "layer-a" });
        const fakeAttrs = {
          featureID: "feat-1",
          properties: {},
          mapAsset,
          featureObject: fakeFeature,
          label: null,
        };

        const layer = makeLayer({
          layerId: "layer-a",
          getFeatureById: (id) => (id === "feat-1" ? fakeFeature : null),
          getFeatureAttributes: () => fakeAttrs,
        });

        map.getAllLayers = () => [layer];
        map.set("restoreState", {
          activeFeatures: [{ featureId: "feat-1", layerId: null }],
        });
        map.applyFeatureRestoreState();

        const selected = map.getSelectedFeatures()?.models || [];
        expect(selected.some((f) => f.get("featureID") === "feat-1")).to.equal(
          true,
        );
      });

      it("uses waitForFeatureById when a ready tileset layer doesn't find the feature immediately", (done) => {
        const map = new Map({ showShareUrl: true });
        const fakeFeature = {};
        const mapAsset = new Backbone.Model({ layerId: "buildings" });
        const fakeAttrs = {
          featureID: "building-42",
          properties: {},
          mapAsset,
          featureObject: fakeFeature,
          label: null,
        };

        let tileAvailable = false;
        let tileCallback = null;
        const layer = makeLayer({
          layerId: "buildings",
          // Returns the feature only once the tile is "loaded"
          getFeatureById: () => (tileAvailable ? fakeFeature : null),
          getFeatureAttributes: () => fakeAttrs,
          waitForFeatureById: (_id, cb) => {
            tileCallback = cb;
            return () => {};
          },
        });

        map.getAllLayers = () => [layer];
        // Replacing the layer list bypasses the map's loading-state listeners.
        LayerLoadingCoordinator.updateLayerLoadingState(map);
        map.set("restoreState", {
          activeFeatures: [{ featureId: "building-42", layerId: null }],
        });
        map.applyFeatureRestoreState();

        expect(map.get("isLoadingLayers")).to.equal(false);
        expect(map.get("loadingLayersMessage")).to.equal(null);

        expect(
          (map.getSelectedFeatures()?.models || []).some(
            (f) => f.get("featureID") === "building-42",
          ),
        ).to.equal(false);

        // Simulate tile becoming visible: mark feature available then fire callback
        tileAvailable = true;
        tileCallback();

        setTimeout(() => {
          const selected = map.getSelectedFeatures()?.models || [];
          expect(
            selected.some((f) => f.get("featureID") === "building-42"),
          ).to.equal(true);
          expect(map.get("isLoadingLayers")).to.equal(false);
          done();
        }, 0);
      });

      it("retries feature restore when layer loading metadata changes", () => {
        const map = new Map({ showShareUrl: true });
        const fakeFeature = {};
        const fakeAttrs = {
          featureID: "road-feature-1",
          properties: {},
          mapAsset: null,
          featureObject: fakeFeature,
          label: null,
        };

        let featureAvailable = false;
        const layer = makeLayer({
          label: "Habitat roads",
          status: "loading",
          displayReady: false,
          getFeatureById: (id) =>
            id === "road-feature-1" && featureAvailable ? fakeFeature : null,
          getFeatureAttributes: () => fakeAttrs,
        });

        map.getAllLayers = () => [layer];
        map.set("restoreState", {
          activeFeatures: [{ featureId: "road-feature-1", layerId: null }],
        });
        map.applyFeatureRestoreState();

        expect(
          (map.getSelectedFeatures()?.models || []).some(
            (f) => f.get("featureID") === "road-feature-1",
          ),
        ).to.equal(false);

        featureAvailable = true;
        layer.set("status", "ready");
        map.handleLayerLoadingStateChange();

        expect(
          (map.getSelectedFeatures()?.models || []).some(
            (f) => f.get("featureID") === "road-feature-1",
          ),
        ).to.equal(true);
      });

      it("keeps the restore session active across partial feature resolution", (done) => {
        const map = new Map({ showShareUrl: true });
        const originalUpdateActiveFeatures = SearchParams.updateActiveFeatures;
        const urlUpdates = [];
        const fakeFeatureA = {};
        const fakeFeatureB = {};
        const mapAsset = new Backbone.Model({ layerId: "layer-main" });
        const fakeAttrsA = {
          featureID: "feature-a",
          properties: { id: "feature-a" },
          mapAsset,
          featureObject: fakeFeatureA,
          label: null,
        };
        const fakeAttrsB = {
          featureID: "feature-b",
          properties: { id: "feature-b" },
          mapAsset,
          featureObject: fakeFeatureB,
          label: null,
        };

        let tileAvailable = false;
        let tileCallback = null;

        SearchParams.updateActiveFeatures = (features) => {
          urlUpdates.push(features.map((feature) => ({ ...feature })));
        };

        const layer = makeLayer({
          layerId: "layer-main",
          getFeatureById: (id) => {
            if (id === "feature-a") return fakeFeatureA;
            if (id === "feature-b" && tileAvailable) return fakeFeatureB;
            return null;
          },
          getFeatureAttributes: (feature) => {
            if (feature === fakeFeatureA) return fakeAttrsA;
            if (feature === fakeFeatureB) return fakeAttrsB;
            return null;
          },
          waitForFeatureById: (id, cb) => {
            if (id === "feature-b") tileCallback = cb;
            return () => {};
          },
        });

        map.getAllLayers = () => [layer];
        map.set("restoreState", {
          activeFeatures: [
            { featureId: "feature-a", layerId: null },
            { featureId: "feature-b", layerId: null },
          ],
        });

        try {
          map.applyFeatureRestoreState();

          expect(
            (map.getSelectedFeatures()?.models || []).some(
              (f) => f.get("featureID") === "feature-a",
            ),
          ).to.equal(true);
          expect(
            (map.getSelectedFeatures()?.models || []).some(
              (f) => f.get("featureID") === "feature-b",
            ),
          ).to.equal(false);
          expect(map.featureRestoreSession?.requestedFeatures).to.deep.equal([
            { featureId: "feature-a", layerId: null },
            { featureId: "feature-b", layerId: null },
          ]);
          expect(urlUpdates.at(-1)).to.deep.equal([
            { featureId: "feature-a", layerId: "layer-main" },
            { featureId: "feature-b", layerId: null },
          ]);

          tileAvailable = true;
          tileCallback();

          setTimeout(() => {
            try {
              const selected = map.getSelectedFeatures()?.models || [];
              expect(
                selected.some((f) => f.get("featureID") === "feature-a"),
              ).to.equal(true);
              expect(
                selected.some((f) => f.get("featureID") === "feature-b"),
              ).to.equal(true);
              expect(map.featureRestoreSession).to.equal(null);
              expect(urlUpdates.at(-1)).to.deep.equal([
                { featureId: "feature-a", layerId: "layer-main" },
                { featureId: "feature-b", layerId: "layer-main" },
              ]);
              SearchParams.updateActiveFeatures = originalUpdateActiveFeatures;
              done();
            } catch (error) {
              SearchParams.updateActiveFeatures = originalUpdateActiveFeatures;
              done(error);
            }
          }, 0);
        } catch (error) {
          SearchParams.updateActiveFeatures = originalUpdateActiveFeatures;
          done(error);
        }
      });

      it("restores the matching layer when feature ids collide", () => {
        const map = new Map({ showShareUrl: true });
        const layerAAsset = new Backbone.Model({ layerId: "layer-a" });
        const layerBAsset = new Backbone.Model({ layerId: "layer-b" });
        const sharedFeatureId = "row-1";
        const featureA = { source: "a" };
        const featureB = { source: "b" };

        const layerA = makeLayer({
          layerId: "layer-a",
          getFeatureById: (id) => (id === sharedFeatureId ? featureA : null),
          getFeatureAttributes: (feature) =>
            feature === featureA
              ? {
                  featureID: sharedFeatureId,
                  properties: { source: "a" },
                  mapAsset: layerAAsset,
                  featureObject: featureA,
                  label: null,
                }
              : null,
        });
        const layerB = makeLayer({
          layerId: "layer-b",
          getFeatureById: (id) => (id === sharedFeatureId ? featureB : null),
          getFeatureAttributes: (feature) =>
            feature === featureB
              ? {
                  featureID: sharedFeatureId,
                  properties: { source: "b" },
                  mapAsset: layerBAsset,
                  featureObject: featureB,
                  label: null,
                }
              : null,
        });

        map.getAllLayers = () => [layerA, layerB];
        map.set("restoreState", {
          activeFeatures: [
            {
              featureId: sharedFeatureId,
              layerId: "layer-b",
            },
          ],
        });

        map.applyFeatureRestoreState();

        const selected = map.getSelectedFeatures()?.models || [];
        expect(selected).to.have.lengthOf(1);
        expect(selected[0].get("mapAsset").get("layerId")).to.equal("layer-b");
      });

      it("cancels pending feature restore waiters when showShareUrl turns off", () => {
        const map = new Map({ showShareUrl: true });
        let cancelCount = 0;

        const layer = makeLayer({
          getFeatureById: () => null,
          waitForFeatureById: () => {
            return () => {
              cancelCount += 1;
            };
          },
        });

        map.getAllLayers = () => [layer];
        map.set("restoreState", {
          activeFeatures: [{ featureId: "feature-slow", layerId: null }],
        });
        map.applyFeatureRestoreState();

        expect(cancelCount).to.equal(0);

        map.handleShowShareUrlChange(map, false);

        expect(cancelCount).to.equal(1);
      });

      it("skips layers without getFeatureById", () => {
        const map = new Map({ showShareUrl: true });
        const layer = { get: () => "ready" };
        map.getAllLayers = () => [layer];
        map.set("restoreState", {
          activeFeatures: [{ featureId: "feat-x", layerId: null }],
        });
        map.applyFeatureRestoreState();
        expect(map.getSelectedFeatures()?.models).to.have.lengthOf(0);
      });

      it("cancels stale async waiters before starting a new restore", () => {
        const map = new Map({ showShareUrl: true });

        let waitCallCount = 0;
        let cancelCallCount = 0;
        const layer = makeLayer({
          getFeatureById: () => null,
          waitForFeatureById: () => {
            waitCallCount += 1;
            return () => {
              cancelCallCount += 1;
            };
          },
        });

        map.getAllLayers = () => [layer];
        map.set("restoreState", {
          activeFeatures: [{ featureId: "feature-a", layerId: null }],
        });
        map.applyFeatureRestoreState();

        map.set("restoreState", {
          activeFeatures: [{ featureId: "feature-b", layerId: null }],
        });
        map.applyFeatureRestoreState();

        expect(waitCallCount).to.equal(2);
        expect(cancelCallCount).to.equal(1);
      });

      it("does not create duplicate async waiters for repeated restores of same ids", () => {
        const map = new Map({ showShareUrl: true });

        let waitCallCount = 0;
        const layer = makeLayer({
          getFeatureById: () => null,
          waitForFeatureById: () => {
            waitCallCount += 1;
            return () => {};
          },
        });

        map.getAllLayers = () => [layer];
        map.set("restoreState", {
          activeFeatures: [{ featureId: "feature-a", layerId: null }],
        });
        map.applyFeatureRestoreState();
        map.applyFeatureRestoreState();
        map.applyFeatureRestoreState();

        expect(waitCallCount).to.equal(1);
      });

      it("replaces a stale restore session when comma-containing ids form a different scope", () => {
        const map = new Map({ showShareUrl: true });
        const layer = makeLayer({
          layerId: "layer-1",
          getFeatureById: () => null,
          waitForFeatureById: () => () => {},
        });

        map.getAllLayers = () => [layer];
        map.featureRestoreSession = {
          cancelers: [],
          key: JSON.stringify({
            featureKeys: [
              JSON.stringify({ featureId: "a", layerId: null }),
              JSON.stringify({ featureId: "b,c", layerId: null }),
            ],
            layerIds: [layer.cid],
          }),
          requestedFeatures: [
            { featureId: "a", layerId: null },
            { featureId: "b,c", layerId: null },
          ],
        };
        map.set("restoreState", {
          activeFeatures: [
            { featureId: "a,b", layerId: null },
            { featureId: "c", layerId: null },
          ],
        });

        map.applyFeatureRestoreState();

        expect(map.featureRestoreSession?.requestedFeatures).to.deep.equal([
          { featureId: "a,b", layerId: null },
          { featureId: "c", layerId: null },
        ]);
      });

      it("re-runs feature restore when a hidden searchable layer becomes visible after no session was created", () => {
        const map = new Map({ showShareUrl: true });
        const fakeFeature = {};
        const fakeAttrs = {
          featureID: "hidden-feature-1",
          properties: {},
          mapAsset: null,
          featureObject: fakeFeature,
          label: null,
        };

        const layer = makeLayer({
          layerId: "searchable-layer",
          visible: false,
          status: "ready",
          getFeatureById: (id) =>
            id === "hidden-feature-1" ? fakeFeature : null,
          getFeatureAttributes: () => fakeAttrs,
        });

        map.getAllLayers = () => [layer];
        map.set("restoreState", {
          activeFeatures: [{ featureId: "hidden-feature-1", layerId: null }],
        });

        map.applyFeatureRestoreState();
        expect(map.featureRestoreSession).to.equal(null);
        expect(
          (map.getSelectedFeatures()?.models || []).some(
            (feature) => feature.get("featureID") === "hidden-feature-1",
          ),
        ).to.equal(false);

        layer.set("visible", true);
        map.handleLayerVisibilityChange(layer, true);

        expect(
          (map.getSelectedFeatures()?.models || []).some(
            (feature) => feature.get("featureID") === "hidden-feature-1",
          ),
        ).to.equal(true);
      });

      it("replaces restore waiters when visible searchable layers change for the same requested feature ids", (done) => {
        const map = new Map({ showShareUrl: true });
        const fakeFeature = {};
        const fakeAttrs = {
          featureID: "road-feature-1",
          properties: {},
          mapAsset: null,
          featureObject: fakeFeature,
          label: null,
        };

        let roadReady = false;
        let staleRoadCallback = null;
        let roadCancelCount = 0;
        let fallbackWaitCount = 0;

        const roadsLayer = makeLayer({
          layerId: "roads",
          label: "Roads",
          visible: true,
          status: "ready",
          getFeatureById: (id) => {
            if (id === "road-feature-1" && roadReady) return fakeFeature;
            return null;
          },
          getFeatureAttributes: () => fakeAttrs,
          waitForFeatureById: (_id, cb) => {
            staleRoadCallback = cb;
            return () => {
              roadCancelCount += 1;
            };
          },
        });

        const fallbackLayer = makeLayer({
          layerId: "fallback",
          label: "Fallback",
          visible: true,
          status: "loading",
          getFeatureById: () => null,
          waitForFeatureById: () => {
            fallbackWaitCount += 1;
            return () => {};
          },
        });

        map.getAllLayers = () => [roadsLayer, fallbackLayer];
        map.set("restoreState", {
          activeFeatures: [{ featureId: "road-feature-1", layerId: null }],
        });

        map.applyFeatureRestoreState();
        expect(roadCancelCount).to.equal(0);

        roadsLayer.set("visible", false);
        map.applyFeatureRestoreState();

        expect(roadCancelCount).to.equal(1);
        expect(fallbackWaitCount).to.equal(2);

        roadReady = true;
        staleRoadCallback();

        setTimeout(() => {
          try {
            const selected = map.getSelectedFeatures()?.models || [];
            expect(
              selected.some((f) => f.get("featureID") === "road-feature-1"),
            ).to.equal(false);
            done();
          } catch (error) {
            done(error);
          }
        }, 0);
      });

      it("keeps loading clear when no layer can continue the restore asynchronously", () => {
        const map = new Map({ showShareUrl: true });
        const layer = makeLayer({
          getFeatureById: () => null,
        });

        map.getAllLayers = () => [layer];
        // Replacing the layer list bypasses the map's loading-state listeners.
        LayerLoadingCoordinator.updateLayerLoadingState(map);
        map.set("restoreState", {
          activeFeatures: [{ featureId: "missing-feature", layerId: null }],
        });
        map.applyFeatureRestoreState();

        expect(map.get("isLoadingLayers")).to.equal(false);
      });

      it("keeps restore state alive when an unrelated layer is hidden", () => {
        const map = new Map({ showShareUrl: true });

        const roadsLayer = makeLayer({
          layerId: "roads",
          label: "Roads",
          visible: true,
          status: "ready",
          getFeatureById: () => null,
        });
        const buildingsLayer = makeLayer({
          layerId: "buildings",
          label: "Buildings",
          visible: true,
          status: "ready",
          getFeatureById: () => null,
          waitForFeatureById: () => () => {},
        });
        const hiddenLayer = makeLayer({
          layerId: "hidden",
          label: "Hidden",
          visible: false,
          status: "ready",
          getFeatureById: () => null,
        });

        map.getAllLayers = () => [roadsLayer, buildingsLayer, hiddenLayer];
        const activeFeatures = [
          { featureId: "loaded-feature", layerId: "roads" },
          { featureId: "pending-feature", layerId: "buildings" },
        ];
        map.set("restoreState", { activeFeatures });
        SearchParams.updateActiveFeatures(activeFeatures);

        map.applyFeatureRestoreState();
        expect(map.featureRestoreSession).to.not.equal(null);

        hiddenLayer.set("visible", false);
        map.handleLayerVisibilityChange(hiddenLayer, false);

        expect(map.featureRestoreSession).to.not.equal(null);
        expect(map.get("restoreState")?.activeFeatures).to.deep.equal(
          activeFeatures,
        );
        expect(SearchParams.parseStateFromUrl().activeFeatures).to.deep.equal(
          activeFeatures,
        );
      });

      it("clears pending feature restore ids from the URL when the restoring layer is hidden before the feature appears", () => {
        const map = new Map({ showShareUrl: true });
        let cancelCount = 0;

        const roadsLayer = makeLayer({
          layerId: "roads",
          label: "Roads",
          visible: true,
          status: "ready",
          getFeatureById: () => null,
          waitForFeatureById: () => {
            return () => {
              cancelCount += 1;
            };
          },
        });

        map.getAllLayers = () => [roadsLayer];
        map.set("restoreState", {
          activeFeatures: [{ featureId: "road-feature-1", layerId: "roads" }],
        });
        SearchParams.updateActiveFeatures([
          { featureId: "road-feature-1", layerId: "roads" },
        ]);

        map.applyFeatureRestoreState();
        expect(map.featureRestoreSession).to.not.equal(null);
        expect(SearchParams.parseStateFromUrl().activeFeatures).to.deep.equal([
          { featureId: "road-feature-1", layerId: "roads" },
        ]);

        roadsLayer.set("visible", false);
        map.handleLayerVisibilityChange(roadsLayer, false);

        expect(cancelCount).to.equal(1);
        expect(map.featureRestoreSession).to.equal(null);
        expect(map.get("restoreState")?.activeFeatures).to.deep.equal([]);
        expect(SearchParams.parseStateFromUrl().activeFeatures).to.deep.equal(
          [],
        );
      });

      it("does not treat feature restore sessions as map layer loading state", () => {
        const map = new Map({ showShareUrl: true });

        const layer = makeLayer({
          label: "Habitat roads",
          visible: true,
          status: "ready",
          displayReady: true,
          getFeatureById: () => null,
          waitForFeatureById: () => () => {},
        });

        map.getAllLayers = () => [layer];
        map.set("restoreState", {
          activeFeatures: [{ featureId: "road-feature-1", layerId: null }],
        });

        map.applyFeatureRestoreState();
        LayerLoadingCoordinator.updateLayerLoadingState(map);

        expect(map.featureRestoreSession).to.not.equal(null);
        expect(map.get("isLoadingLayers")).to.equal(false);
        expect(map.get("loadingLayersMessage")).to.equal(null);
      });

      it("clears loading state when a restored layer is toggled off before loading, and reopens on toggle on", () => {
        const map = new Map({ showShareUrl: true });
        let waitCallCount = 0;

        const layer = makeLayer({
          label: "Roads (HABITAT-OSM)",
          status: "ready",
          displayReady: false,
          visible: true,
          getFeatureById: () => null,
          waitForFeatureById: () => {
            waitCallCount += 1;
            return () => {};
          },
        });

        map.getAllLayers = () => [layer];
        map.set("restoreState", {
          activeFeatures: [{ featureId: "road-feature-1", layerId: null }],
        });

        map.applyFeatureRestoreState();
        LayerLoadingCoordinator.updateLayerLoadingState(map);

        expect(map.get("isLoadingLayers")).to.equal(true);
        expect(map.get("loadingLayersMessage")).to.equal(
          "Loading Roads (HABITAT-OSM)",
        );

        layer.set("visible", false);
        map.applyFeatureRestoreState();
        LayerLoadingCoordinator.updateLayerLoadingState(map);

        expect(map.get("isLoadingLayers")).to.equal(false);
        expect(map.get("loadingLayersMessage")).to.equal(null);

        layer.set("visible", true);
        map.applyFeatureRestoreState();
        LayerLoadingCoordinator.updateLayerLoadingState(map);

        expect(map.get("isLoadingLayers")).to.equal(true);
        expect(map.get("loadingLayersMessage")).to.equal(
          "Loading Roads (HABITAT-OSM)",
        );
        expect(waitCallCount).to.equal(2);
      });

      it("treats visible loading layers as map loading state", () => {
        const map = new Map({ showShareUrl: false });
        const layer = makeLayer({
          label: "Habitat roads",
          status: "loading",
          visible: true,
        });

        map.getAllLayers = () => [layer];
        LayerLoadingCoordinator.updateLayerLoadingState(map);

        expect(map.get("isLoadingLayers")).to.equal(true);
        expect(map.get("loadingLayersMessage")).to.equal(
          "Loading Habitat roads",
        );
      });

      it("recalculates loading state when a loading layer is added dynamically", () => {
        const map = new Map({
          showShareUrl: false,
          layers: [
            {
              layerId: "base",
              label: "Base",
              visible: true,
              status: "ready",
              displayReady: true,
              excludeFromLoadingState: true,
            },
          ],
        });

        expect(map.get("isLoadingLayers")).to.equal(false);

        map.addAsset({
          layerId: "roads",
          label: "Roads",
          visible: true,
          status: "ready",
          displayReady: false,
        });

        expect(map.get("isLoadingLayers")).to.equal(true);
        expect(map.get("loadingLayersMessage")).to.equal("Loading Roads");
      });

      it("recalculates loading state when a loading layer is removed dynamically", () => {
        const map = new Map({
          showShareUrl: false,
          layers: [
            {
              layerId: "base",
              label: "Base",
              visible: true,
              status: "ready",
              displayReady: true,
              excludeFromLoadingState: true,
            },
          ],
        });

        const roads = map.addAsset({
          layerId: "roads",
          label: "Roads",
          visible: true,
          status: "loading",
          displayReady: false,
        });

        expect(map.get("isLoadingLayers")).to.equal(true);
        expect(map.get("loadingLayersMessage")).to.equal("Loading Roads");

        map.removeAsset(roads);

        expect(map.get("isLoadingLayers")).to.equal(false);
        expect(map.get("loadingLayersMessage")).to.equal(null);
      });

      it("does not treat failed visible layers as still loading", () => {
        const map = new Map({ showShareUrl: false });
        const layer = makeLayer({
          label: "Lakes",
          status: "error",
          visible: true,
          displayReady: false,
        });

        map.getAllLayers = () => [layer];
        LayerLoadingCoordinator.updateLayerLoadingState(map);

        expect(map.get("isLoadingLayers")).to.equal(false);
        expect(map.get("loadingLayersMessage")).to.equal(null);
      });

      it("treats visible layers that are not yet display-ready as loading", () => {
        const map = new Map({ showShareUrl: false });
        const layer = makeLayer({
          label: "Buildings (HABITAT-OSM)",
          status: "ready",
          visible: true,
          displayReady: false,
        });

        map.getAllLayers = () => [layer];
        LayerLoadingCoordinator.updateLayerLoadingState(map);

        expect(map.get("isLoadingLayers")).to.equal(true);
        expect(map.get("loadingLayersMessage")).to.equal(
          "Loading Buildings (HABITAT-OSM)",
        );
      });

      it("syncs per-layer loading flags with aggregate loading state", () => {
        const map = new Map({ showShareUrl: false });
        const roads = makeLayer({
          label: "Roads",
          status: "ready",
          visible: true,
          displayReady: false,
        });
        const buildings = makeLayer({
          label: "Buildings",
          status: "ready",
          visible: true,
          displayReady: true,
        });

        map.getAllLayers = () => [roads, buildings];
        LayerLoadingCoordinator.updateLayerLoadingState(map);

        expect(roads.get("isLoadingLayer")).to.equal(true);
        expect(buildings.get("isLoadingLayer")).to.equal(false);
        expect(map.get("isLoadingLayers")).to.equal(true);

        roads.set("displayReady", true);
        LayerLoadingCoordinator.updateLayerLoadingState(map);

        expect(roads.get("isLoadingLayer")).to.equal(false);
        expect(buildings.get("isLoadingLayer")).to.equal(false);
        expect(map.get("isLoadingLayers")).to.equal(false);
        expect(map.get("loadingLayersMessage")).to.equal(null);
      });

      it("ignores helper layers that opt out of loading state tracking", () => {
        const map = new Map({ showShareUrl: false });
        const layers = [
          makeLayer({
            label: "Your Polygon",
            status: "loading",
            visible: true,
            excludeFromLoadingState: true,
          }),
          makeLayer({
            label: "Habitat roads",
            status: "ready",
            visible: true,
            displayReady: false,
          }),
        ];

        map.getAllLayers = () => layers;
        LayerLoadingCoordinator.updateLayerLoadingState(map);

        expect(map.get("isLoadingLayers")).to.equal(true);
        expect(map.get("loadingLayersMessage")).to.equal(
          "Loading Habitat roads",
        );
      });

      it("summarizes multiple visible loading layers in the loading message", () => {
        const map = new Map({ showShareUrl: false });
        const layers = [
          makeLayer({
            label: "Habitat roads",
            status: "loading",
            visible: true,
          }),
          makeLayer({
            label: "Wetlands",
            status: "ready",
            visible: true,
            displayReady: false,
          }),
          makeLayer({
            label: "Elevation",
            status: "ready",
            visible: true,
            displayReady: false,
          }),
        ];

        map.getAllLayers = () => layers;
        LayerLoadingCoordinator.updateLayerLoadingState(map);

        expect(map.get("loadingLayersMessage")).to.equal(
          "Loading Habitat roads and 2 other layers",
        );
      });

      it("removes unsafe attributes from short and truncated loading messages", () => {
        [
          {
            label:
              'CO<sub onclick="void 0">2</sub> m<sup onmouseover="void 0">2</sup>',
            message: "Loading CO<sub>2</sub> m<sup>2</sup>",
          },
          {
            label:
              'CO<sub onclick="void 0">2</sub> m<sup onmouseover="void 0">2</sup> 12345678901234567890123456789012345678901234567890',
            message:
              "Loading CO<sub>2</sub> m<sup>2</sup> 1234567890123456789012345678901234567890123…",
          },
        ].forEach(({ label, message }) => {
          const map = new Map({
            showShareUrl: false,
            layers: [{ label, status: "loading", visible: true }],
          });

          expect(map.get("isLoadingLayers")).to.equal(true);
          expect(map.get("loadingLayersMessage")).to.equal(message);
          map.getAllLayers().forEach((layer) => layer.stopListening());
          map.stopListening();
        });
      });

      it("preserves sub/sup markup in the label so it renders like the menu", () => {
        const map = new Map({ showShareUrl: false });
        const layer = makeLayer({
          label: "Average Terrestrial Net CO<sub>2</sub> Balance",
          status: "loading",
          visible: true,
        });

        map.getAllLayers = () => [layer];
        LayerLoadingCoordinator.updateLayerLoadingState(map);

        expect(map.get("loadingLayersMessage")).to.equal(
          "Loading Average Terrestrial Net CO<sub>2</sub> Balance",
        );
      });

      it("truncates a long label without breaking markup it contains", () => {
        const map = new Map({ showShareUrl: false });
        const layer = makeLayer({
          label:
            "Very Long Terrestrial Net CO<sub>2</sub> Balance And More Words",
          status: "loading",
          visible: true,
        });

        map.getAllLayers = () => [layer];
        LayerLoadingCoordinator.updateLayerLoadingState(map);

        expect(map.get("loadingLayersMessage")).to.equal(
          "Loading Very Long Terrestrial Net CO<sub>2</sub> Balance And More Wor…",
        );
      });

      describe("feature restore timeout", () => {
        let clock;

        beforeEach(() => {
          clock = sinon.useFakeTimers();
        });

        afterEach(() => {
          clock.restore();
        });

        it("clears the restore session and cancels every registered waiter once the bounded wait elapses", () => {
          const map = new Map({
            showShareUrl: true,
            featureRestoreTimeoutMs: 1000,
          });

          let cancelCountA = 0;
          let cancelCountB = 0;

          const layerA = makeLayer({
            layerId: "layer-a",
            status: "ready",
            getFeatureById: () => null,
            waitForFeatureById: () => () => {
              cancelCountA += 1;
            },
          });
          const layerB = makeLayer({
            layerId: "layer-b",
            status: "ready",
            getFeatureById: () => null,
            waitForFeatureById: () => () => {
              cancelCountB += 1;
            },
          });

          map.getAllLayers = () => [layerA, layerB];
          map.set("restoreState", {
            activeFeatures: [
              { featureId: "feature-a", layerId: "layer-a" },
              { featureId: "feature-b", layerId: "layer-b" },
            ],
          });

          map.applyFeatureRestoreState();

          expect(map.featureRestoreSession).to.not.equal(null);
          expect(cancelCountA).to.equal(0);
          expect(cancelCountB).to.equal(0);

          clock.tick(999);
          expect(map.featureRestoreSession).to.not.equal(null);
          expect(cancelCountA).to.equal(0);
          expect(cancelCountB).to.equal(0);

          clock.tick(1);

          expect(map.featureRestoreSession).to.equal(null);
          expect(cancelCountA).to.equal(1);
          expect(cancelCountB).to.equal(1);

          clock.tick(10000);
          expect(cancelCountA).to.equal(1);
          expect(cancelCountB).to.equal(1);
        });
      });
    });
  });
});
