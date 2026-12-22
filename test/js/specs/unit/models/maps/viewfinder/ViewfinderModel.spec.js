"use strict";

define([
  "underscore",
  "cesium",
  "common/SearchParams",
  "models/maps/viewfinder/ViewfinderModel",
  "models/maps/Map",
  "models/geocoder/Prediction",
  "models/geocoder/GeocodedLocation",
  "models/maps/viewfinder/ViewfinderCardModel",
  "collections/maps/viewfinder/ViewfinderCards",
  "models/maps/GeoPoint",
  "collections/maps/VectorFilters",
  // The file extension is required for files loaded from the /test directory.
  "/test/js/specs/shared/clean-state.js",
], (
  _,
  Cesium,
  SearchParams,
  ViewfinderModel,
  Map,
  Prediction,
  GeocodedLocation,
  ViewfinderCardModel,
  ViewfinderCards,
  GeoPoint,
  VectorFilters,
  cleanState,
) => {
  const should = chai.should();
  const expect = chai.expect;

  describe("ViewfinderModel Test Suite", () => {
    const state = cleanState(() => {
      const sandbox = sinon.createSandbox();
      const mapModel = new Map({
        zoomPresets: [
          {
            latitude: 55,
            longitude: 66,
            height: 77,
            layerIds: ["layer1"],
          },
        ],
        layers: [{ layerId: "layer1" }, { layerId: "layer2" }],
      });
      const model = new ViewfinderModel({ mapModel });
      const zoomSpy = sinon.spy(model.mapModel, "zoomTo");
      const autocompleteSpy = sandbox
        .stub(model.geocoderSearch, "autocomplete")
        .returns([]);
      const geocodeSpy = sandbox
        .stub(model.geocoderSearch, "geocode")
        .returns([]);
      const predictions = [
        new Prediction({
          description: "Some Location",
          googleMapsPlaceId: "someId",
        }),
        new Prediction({
          description: "Some Location 2",
          googleMapsPlaceId: "someId2",
        }),
      ];
      model.set({
        query: "somewhere",
        error: "some error",
        predictions,
        focusIndex: 0,
      });

      return {
        autocompleteSpy,
        geocodeSpy,
        model,
        predictions,
        sandbox,
        zoomSpy,
      };
    }, beforeEach);

    afterEach(() => {
      state.sandbox.restore();
    });

    it("creates a ViewfinderModel instance", () => {
      state.model.should.be.instanceof(ViewfinderModel);
    });

    it("sets viewfinder cards field from Map model", () => {
      const mapModel = new Map({
        zoomPresets: [{ layerIds: [] }],
        layers: [{}],
      });

      const model = new ViewfinderModel({ mapModel });

      // Reference equality.
      expect(model.get("viewfinderCards").at(0)).to.equal(
        mapModel.get("viewfinderCardsCollection").at(0),
      );
    });

    describe("autocomplete search", () => {
      it("uses a GeocoderSearch to find autocompletions", () => {
        state.model.autocompleteSearch("somewhere else");

        expect(state.autocompleteSpy.callCount).to.equal(1);
      });

      it("does not autocomplete search if query is unchanged", () => {
        state.model.autocompleteSearch("somewhere");

        expect(state.autocompleteSpy.callCount).to.equal(0);
      });

      it("resets query when query is empty", () => {
        state.model.autocompleteSearch("");

        expect(state.model.get("query")).to.equal("");
      });

      it("resets error when query is empty", () => {
        state.model.autocompleteSearch("");

        expect(state.model.get("error")).to.equal("");
      });

      it("resets predictions when query is empty", () => {
        state.model.autocompleteSearch("");

        expect(state.model.get("predictions")).to.deep.equal([]);
      });

      it("resets focus index when query is empty", () => {
        state.model.autocompleteSearch("");

        expect(state.model.get("focusIndex")).to.equal(-1);
      });

      it("resets query when input could be a lat,long pair", () => {
        state.model.autocompleteSearch("1,23");

        expect(state.model.get("query")).to.equal("");
      });

      it("resets predictions when input could be a lat,long pair", () => {
        state.model.autocompleteSearch("1,23");

        expect(state.model.get("predictions")).to.deep.equal([]);
      });

      it("resets focus index when input could be a lat,long pair", () => {
        state.model.autocompleteSearch("1,23");

        expect(state.model.get("focusIndex")).to.equal(-1);
      });

      it("sets predictions from autocomplete search", async () => {
        const predictions = [
          new Prediction({
            description: "Some Other Location",
            googleMapsPlaceId: "someOtherId",
          }),
        ];
        state.autocompleteSpy.callsFake(() => predictions);

        state.model.autocompleteSearch("somewhere else");
        // Wait for new predictions to be set on model.
        await new Promise((resolve) => setTimeout(resolve, 0));

        expect(state.model.get("predictions").length).to.equal(1);
        expect(state.model.get("predictions")[0].get("description")).to.equal(
          "Some Other Location",
        );
      });

      it("shows permissions error if autocomplete search request is denied", () => {
        state.autocompleteSpy.callsFake(() => {
          const error = new Error("Request error");
          error.code = "REQUEST_DENIED";
          error.endpoint = "PLACES_AUTOCOMPLETE";
          throw error;
        });

        state.model.autocompleteSearch("somewhere else");

        expect(state.model.get("error")).to.match(/We're having trouble/);
      });

      it("shows 'no results' message if autocomplete search throws some other error", () => {
        state.autocompleteSpy.callsFake(() => {
          const error = new Error("Some other error");
          throw error;
        });

        state.model.autocompleteSearch("somewhere else");

        expect(state.model.get("error")).to.match(/No search results/);
      });

      it("shows 'no results' message if predictions are empty", async () => {
        state.autocompleteSpy.callsFake(() => []);

        state.model.autocompleteSearch("somewhere else");
        // Wait for new predictions to be set on model.
        await new Promise((resolve) => setTimeout(resolve, 0));

        expect(state.model.get("predictions").length).to.equal(0);
        expect(state.model.get("error")).to.match(/No search results/);
      });

      it("silently unsets the error before searching", () => {
        const unsetSpy = sinon.spy(state.model, "unset");

        state.model.autocompleteSearch("somewhere else");

        expect(unsetSpy.callCount).to.equal(1);
        expect(unsetSpy.getCall(0).args).to.deep.equal([
          "error",
          { silent: true },
        ]);
      });

      it("does not unset the error for possible lat,long values", () => {
        const unsetSpy = sinon.spy(state.model, "unset");

        state.model.autocompleteSearch("123");

        expect(unsetSpy.callCount).to.equal(0);
      });
    });

    describe("manages the focused prediction index", () => {
      it("increments focus index", () => {
        state.model.incrementFocusIndex();

        expect(state.model.get("focusIndex")).to.equal(1);
      });

      it("sets focus index to max if trying to increment beyond max", () => {
        state.model.set("focusIndex", 1);

        state.model.incrementFocusIndex();

        expect(state.model.get("focusIndex")).to.equal(1);
      });

      it("decrements focus index", () => {
        state.model.set("focusIndex", 1);

        state.model.decrementFocusIndex();

        expect(state.model.get("focusIndex")).to.equal(0);
      });

      it("sets focus index to 0 if trying to decrement from -1", () => {
        state.model.set("focusIndex", -1);

        state.model.decrementFocusIndex();

        expect(state.model.get("focusIndex")).to.equal(0);
      });

      it("resets focus index", () => {
        state.model.resetFocusIndex();

        expect(state.model.get("focusIndex")).to.equal(-1);
      });
    });

    describe("flying to a location on the map", () => {
      it("flies to a location on cesium map", () => {
        const geocodedLoc = new GeocodedLocation({
          box: { north: 1, south: 2, east: 3, west: 4 },
        });

        state.model.goToLocation(geocodedLoc);

        expect(state.zoomSpy.callCount).to.equal(1);
      });

      it("does nothing if geocoded location is falsy", () => {
        state.model.goToLocation();

        expect(state.zoomSpy.callCount).to.equal(0);
      });
    });

    describe("selecting a prediction", () => {
      it("geocodes the selected prediction", async () => {
        await state.model.selectPrediction(state.predictions[0]);

        expect(state.geocodeSpy.callCount).to.equal(1);
      });

      it("shows a 'no results' error message if there are not geocodings", async () => {
        await state.model.selectPrediction(state.predictions[0]);

        expect(state.model.get("error")).to.match(/No search results/);
      });

      it("triggers a 'selection-made' event", async () => {
        const triggerSpy = state.sandbox.stub(state.model, "trigger");
        state.geocodeSpy.returns([
          new GeocodedLocation({
            box: { north: 1, south: 2, east: 3, west: 4 },
          }),
        ]);

        await state.model.selectPrediction(state.predictions[0]);

        expect(triggerSpy.callCount).to.equal(1);
      });

      it("shows permissions error if geocoder request is denied", async () => {
        state.geocodeSpy.callsFake(() => {
          const error = new Error("Request error");
          error.code = "REQUEST_DENIED";
          error.endpoint = "GEOCODER_GEOCODE";
          throw error;
        });

        await state.model.selectPrediction(state.predictions[0]);

        expect(state.model.get("error")).to.match(/We're having trouble/);
      });

      it("shows 'no results' message if geocoder throws some other error", async () => {
        state.geocodeSpy.callsFake(() => {
          const error = new Error("Some other error");
          throw error;
        });

        await state.model.selectPrediction(state.predictions[0]);

        expect(state.model.get("error")).to.match(/No search results/);
      });

      it("navigates to the geocoded location", async () => {
        state.geocodeSpy.returns([
          new GeocodedLocation({
            box: { north: 1, south: 2, east: 3, west: 4 },
          }),
        ]);

        await state.model.selectPrediction(state.predictions[0]);

        expect(state.zoomSpy.callCount).to.equal(1);
      });

      it("does nothing if there is not prediction", async () => {
        await state.model.selectPrediction();

        expect(state.geocodeSpy.callCount).to.equal(0);
      });
    });

    describe("selecting a viewfinder card", () => {
      it("enables an out-of-range layer without selecting its cached feature", () => {
        const [layer] = state.model.mapModel.getAllLayers();
        layer.set({ maxCameraHeight: 100, visible: false });
        layer.updateCameraHeight(150);
        layer.getFeatureById = sinon.stub().returns({});
        state.model.selectViewfinderCard(
          new ViewfinderCardModel({
            enabledLayerIds: ["layer1"],
            featureLayer: layer,
            featureId: "bridge",
          }),
        );

        expect(layer.get("visible")).to.be.true;
        expect(layer.isVisible()).to.be.false;
        expect(layer.getFeatureById.called).to.be.false;
      });

      describe("map actions for compound layers", () => {
        let map, interactions, group, outlines, card;

        beforeEach(() => {
          map = state.model.mapModel;
          interactions = map.get("interactions");
          interactions.setCameraPosition({ height: 150 });
          group = map.addAsset({
            type: "CompoundLayer",
            layerId: "survey",
            label: "Survey",
            visible: false,
            assets: [
              {
                layerId: "outlines",
                label: "Outlines",
                maxCameraHeight: 100,
                status: "loading",
              },
              { label: "Coverage" },
              { layerId: "summary", label: "Summary", minCameraHeight: 100 },
            ],
          });
          outlines = group.assets.at(0);
          outlines.getFeatureById = sinon.stub().returns(null);
          outlines.getFeatureAttributes = () => ({
            mapAsset: outlines,
            featureID: "plot",
            properties: { id: "plot" },
          });
          card = new ViewfinderCards(
            [
              {
                featureLayerId: "outlines",
                featureId: "plot",
                buttons: [
                  {
                    type: "map",
                    layerIds: ["outlines", "summary"],
                    latitude: 48,
                    longitude: -123,
                    height: 50,
                  },
                  { type: "map", layerIds: ["survey"] },
                ],
              },
            ],
            { mapModel: map, parse: true },
          ).at(0);
        });

        function applyActionAndArrive() {
          state.model.applyMapAction(card, card.get("buttons")[0]);
          const target = interactions.get("zoomTarget");
          interactions.set("zoomTarget", null);
          interactions.setCameraPosition({ height: 50 });
          target.complete();
        }

        it("selects the feature when its view loads and keeps only the listed views enabled as you zoom", () => {
          expect(card.get("enabledLayerLabels")).to.deep.equal([
            "Survey · Outlines",
            "Survey · Summary",
          ]);
          expect(card.get("featureLayer")).to.equal(outlines);
          applyActionAndArrive();
          expect(map.getSelectedFeatures()).to.have.length(0);
          outlines.getFeatureById.withArgs("plot").returns({});
          outlines.setReady();
          expect(map.getSelectedFeatures().at(0).get("mapAsset")).to.equal(
            outlines,
          );
          interactions.setCameraPosition({ height: 100 });
          expect(group.assets.map((view) => view.isVisible())).to.deep.equal([
            false,
            false,
            true,
          ]);
          interactions.setCameraPosition({ height: 50 });
          expect(group.assets.map((view) => view.isVisible())).to.deep.equal([
            true,
            false,
            false,
          ]);
        });

        it("leaves all views off and skips feature lookup when the action lists only the dataset ID", () => {
          state.model.applyMapAction(card, card.get("buttons")[1]);
          expect(group.get("visible")).to.be.false;
          expect(group.assets.pluck("visible")).to.deep.equal([
            false,
            false,
            false,
          ]);
          expect(map.featureRestoreSession).to.be.null;
          expect(outlines.getFeatureById.called).to.be.false;
        });

        it("skips the card's feature lookup after the dataset is removed", () => {
          interactions.setCameraPosition({ height: 50 });
          group.show();
          outlines.getFeatureById.returns({});
          outlines.setReady();
          map.removeAsset(group);
          state.model.applyMapAction(card, {
            type: "map",
            layerIds: ["outlines"],
          });
          expect(outlines.getFeatureById.called).to.be.false;
          expect(map.getSelectedFeatures()).to.have.length(0);
        });

        for (const [reason, interrupt] of [
          ["the dataset is switched off", () => group.setVisibility(false)],
          ["the dataset is removed", () => map.removeAsset(group)],
          ["the camera flies home", () => map.flyHome()],
        ]) {
          it(`cancels the pending feature selection when ${reason}`, () => {
            applyActionAndArrive();
            expect(map.featureRestoreSession).to.exist;
            interrupt();
            expect(map.featureRestoreSession).to.be.null;
            outlines.getFeatureById.returns({});
            outlines.setReady();
            expect(map.getSelectedFeatures()).to.have.length(0);
            expect(map.get("isLoadingLayers")).to.be.false;
          });
        }
      });

      describe("selecting a feature at the card's destination", () => {
        let map, layer, card, interactions, feature;

        beforeEach(() => {
          map = state.model.mapModel;
          layer = map.addAsset({
            layerId: "roads",
            maxCameraHeight: 100,
            status: "loading",
          });
          interactions = map.get("interactions");
          interactions.setCameraPosition({ height: 200 });
          feature = {
            mapAsset: layer,
            featureID: "bridge",
            properties: { id: "bridge" },
          };
          layer.getFeatureById = sinon.stub().returns(null);
          layer.getFeatureAttributes = () => feature;
          card = new ViewfinderCardModel({
            enabledLayerIds: ["roads"],
            featureLayer: layer,
            featureId: "bridge",
            geoPoint: new GeoPoint({
              latitude: 48,
              longitude: -123,
              height: 50,
            }),
          });
        });

        function arrive() {
          const target = interactions.get("zoomTarget");
          // The widget clears its queued target as it starts the flight.
          interactions.set("zoomTarget", null);
          interactions.setCameraPosition({ height: 50 });
          target.complete();
        }

        it("waits for the camera to arrive in range before selecting a cached feature", () => {
          layer.setReady();
          layer.getFeatureById.returns(feature);
          state.model.applyMapAction(card);
          expect(layer.getFeatureById.called).to.be.false;
          arrive();
          expect(map.getSelectedFeatures().pluck("featureID")).to.deep.equal([
            "bridge",
          ]);
        });

        it("selects a GeoJSON feature that loads after arrival with URL sharing off", async () => {
          const response = Cesium.when.defer();
          const fetch = state.sandbox
            .stub(Cesium.Resource.prototype, "fetchJson")
            .returns(response.promise);
          const trees = map.addAsset({
            layerId: "trees",
            type: "GeoJsonDataSource",
            maxCameraHeight: 100,
            cesiumOptions: { data: "trees.geojson" },
          });
          card.set({ featureLayer: trees, featureId: "oak" });
          state.model.applyMapAction(card, {
            type: "map",
            layerIds: ["trees"],
            latitude: 48,
            longitude: -123,
            height: 50,
          });
          expect(fetch.called).to.be.false;
          arrive();
          expect(fetch.calledOnce).to.be.true;
          expect(map.getSelectedFeatures()).to.have.length(0);
          response.resolve({
            type: "Feature",
            properties: { id: "oak" },
            geometry: { type: "Point", coordinates: [-123, 48] },
          });
          await trees.whenReady();
          expect(map.getSelectedFeatures().pluck("featureID")).to.deep.equal([
            "oak",
          ]);
          expect(state.zoomSpy.calledOnce).to.be.true;
        });

        it("clears the shared feature from the URL until the card's feature loads", () => {
          const sync = state.sandbox.stub(SearchParams, "updateActiveFeatures");
          state.sandbox.stub(SearchParams, "updateStateInUrl");
          map.set("showShareUrl", true);
          map.set("restoreState", {
            activeFeatures: [{ layerId: "roads", featureId: "tunnel" }],
          });
          map.applyFeatureRestoreState();
          state.model.applyMapAction(card);
          arrive();
          expect(sync.lastCall.args[0]).to.deep.equal([]);
          layer.getFeatureById.withArgs("bridge").returns(feature);
          layer.setReady();
          expect(layer.getFeatureById.calledWith("tunnel")).to.be.false;
          expect(sync.lastCall.args[0]).to.deep.equal([
            { layerId: "roads", featureId: "bridge" },
          ]);
          map.set("showShareUrl", false);
        });

        it("starts the feature timeout when the camera arrives", () => {
          const clock = state.sandbox.useFakeTimers();
          map.set("featureRestoreTimeoutMs", 1000);
          state.model.applyMapAction(card);
          clock.tick(1500);
          arrive();
          clock.tick(999);
          layer.getFeatureById.returns(feature);
          layer.setReady();
          expect(map.getSelectedFeatures().pluck("featureID")).to.deep.equal([
            "bridge",
          ]);
        });

        it("waits for the matching tile after the manifest loads", () => {
          const cancel = sinon.spy();
          layer.waitForFeatureById = sinon.stub().returns(cancel);
          state.model.applyMapAction(card);
          arrive();
          expect(layer.waitForFeatureById.called).to.be.false;
          layer.setReady();
          expect(layer.waitForFeatureById.calledOnceWith("bridge")).to.be.true;
          layer.getFeatureById.returns(feature);
          layer.waitForFeatureById.firstCall.args[1](feature);
          expect(map.getSelectedFeatures().pluck("featureID")).to.deep.equal([
            "bridge",
          ]);
          expect(cancel.calledOnce).to.be.true;
        });

        it("checks current filters when the feature arrives", () => {
          state.model.applyMapAction(card);
          arrive();
          layer.getFeatureById.returns(feature);
          layer.featureIsVisible = sinon.stub().returns(false);
          layer.setReady();
          expect(layer.featureIsVisible.calledWith(feature.properties)).to.be
            .true;
          expect(map.getSelectedFeatures()).to.have.length(0);
        });

        it("ignores a flight that finishes after another destination is requested", () => {
          state.model.applyMapAction(card);
          const flight = interactions.get("zoomTarget");
          interactions.set("zoomTarget", null);
          map.zoomTo({ latitude: 49, longitude: -124, height: 50 });
          interactions.setCameraPosition({ height: 50 });
          layer.getFeatureById.returns(feature);
          layer.setReady();
          flight.complete();
          expect(map.getSelectedFeatures()).to.have.length(0);
        });

        it("keeps waiting for a layer without zoom limits when the widget clears its target", () => {
          layer.unset("maxCameraHeight");
          layer.updateCameraHeight(200);
          state.model.applyMapAction(card);
          interactions.set("zoomTarget", null);
          layer.getFeatureById.returns(feature);
          layer.setReady();
          expect(map.getSelectedFeatures().pluck("featureID")).to.deep.equal([
            "bridge",
          ]);
        });

        it("skips selection if the flight is cancelled before the layer loads", () => {
          state.model.applyMapAction(card);
          interactions.get("zoomTarget").cancel();
          expect(map.featureRestoreSession).to.be.null;
        });

        it("ignores a superseded flight even if the new card enables the same layer", () => {
          state.model.applyMapAction(card);
          state.model.applyMapAction(
            new ViewfinderCardModel({ enabledLayerIds: ["roads"] }),
          );
          layer.getFeatureById.returns(feature);
          layer.setReady();
          arrive();
          expect(map.getSelectedFeatures()).to.have.length(0);
        });

        for (const [reason, interrupt] of [
          [
            "the viewer chooses another card",
            () =>
              state.model.applyMapAction(
                new ViewfinderCardModel({ enabledLayerIds: ["roads"] }),
              ),
          ],
          [
            "the viewer selects a different feature",
            () =>
              map.selectFeatures([
                {
                  ...feature,
                  featureID: "tunnel",
                  properties: { id: "tunnel" },
                },
              ]),
          ],
          [
            "the viewer opens a visualization",
            () => state.model.openVisualization("https://example.org"),
          ],
          [
            "Reset returns home within the same zoom range",
            () => {
              map.set("homePosition", {
                latitude: 49,
                longitude: -124,
                height: 50,
              });
              map.flyHome();
              map.resetLayerVisibility();
            },
          ],
          ["the layer is switched off", () => layer.setVisibility(false)],
          ["the layer is removed", () => map.removeAsset(layer)],
          [
            "the camera leaves the range",
            () => interactions.setCameraPosition({ height: 100 }),
          ],
          ["the layer fails", () => layer.setError("Load failed")],
          [
            "the configured timeout expires",
            () => state.sandbox.clock.tick(1000),
          ],
        ]) {
          it(`stops waiting for tiles when ${reason}`, () => {
            state.sandbox.useFakeTimers();
            map.set("featureRestoreTimeoutMs", 1000);
            const cancel = sinon.spy();
            layer.setReady();
            layer.waitForFeatureById = sinon.stub().returns(cancel);
            state.model.applyMapAction(card);
            arrive();
            const onFound = layer.waitForFeatureById.firstCall.args[1];
            interrupt();
            expect(cancel.calledOnce).to.be.true;
            const selected = map.getSelectedFeatures().pluck("featureID");
            layer.getFeatureById.returns(feature);
            onFound(feature);
            expect(map.getSelectedFeatures().pluck("featureID")).to.deep.equal(
              selected,
            );
          });
        }
      });

      it("shows only enabled layers, restores cleared filters and raises 0% opacity to 50%", () => {
        const [enabled, excluded] = state.model.mapModel.getAllLayers();
        const filters = new VectorFilters([
          { property: "year", allValues: [2019, 2020], values: [2019] },
        ]);
        enabled.set("filters", filters);
        enabled.set("opacity", 0);
        filters.at(0).set("values", []);
        excluded.set("visible", true);

        state.model.selectViewfinderCard(
          new ViewfinderCardModel({ enabledLayerIds: ["layer1"] }),
        );

        expect(enabled.attributes).to.include({ visible: true, opacity: 0.5 });
        expect(filters.at(0).get("values")).to.deep.equal([2019, 2020]);
        expect(excluded.get("visible")).to.be.false;
      });

      it("zooms to the location on the map", () => {
        const geoPoint = new GeoPoint({
          latitude: 55,
          longitude: 66,
          height: 7777,
        });
        state.model.selectViewfinderCard(
          new ViewfinderCardModel(
            {
              enabledLayerIds: ["layer1"],
              position: { latitude: 55, longitude: 66, height: 7777 },
            },
            { parse: true },
          ),
        );

        expect(state.zoomSpy.callCount).to.equal(1);
        expect(state.zoomSpy.getCall(0).args[0].get("latitude")).to.eql(
          geoPoint.get("latitude"),
        );
      });
    });

    describe("searching for a location", () => {
      it("does nothing if the search string is null", async () => {
        await state.model.search();

        expect(state.zoomSpy.callCount).to.equal(0);
      });

      it("does nothing if the search string is empty", async () => {
        await state.model.search("");

        expect(state.zoomSpy.callCount).to.equal(0);
      });

      it("geocodes and selects the focused prediction", async () => {
        state.geocodeSpy.returns([
          new GeocodedLocation({
            box: { north: 1, south: 2, east: 3, west: 4 },
          }),
        ]);

        await state.model.search("somewhere");

        expect(state.zoomSpy.callCount).to.equal(1);
      });

      it("geocodes and selects the first prediction on search if no prediction is focused", async () => {
        state.model.set("focusIndex", -1);
        state.geocodeSpy.returns([
          new GeocodedLocation({
            box: { north: 1, south: 2, east: 3, west: 4 },
          }),
        ]);

        await state.model.search("somewhere");

        expect(state.zoomSpy.callCount).to.equal(1);
      });

      it("zooms to a lat, long pair", async () => {
        await state.model.search("45,135");

        expect(state.zoomSpy.callCount).to.equal(1);
      });

      it("clears errors when entering lat, long pair", async () => {
        await state.model.search("45,135");

        expect(state.model.get("error")).to.equal("");
      });

      it("sets an error if latitude value is bad", async () => {
        await state.model.search("91,135");

        expect(state.model.get("error")).to.match(/Invalid latitude/);
      });

      it("sets an error if longitude value is bad", async () => {
        await state.model.search("45,181");

        expect(state.model.get("error")).to.match(/Invalid longitude/);
      });

      it("sets an error if search string is not valid as a lat, long pair ", async () => {
        await state.model.search("45,");

        expect(state.model.get("error")).to.match(
          /Try entering a search query with two numerical/,
        );
      });

      it("silently unsets the error before searching", async () => {
        const unsetSpy = sinon.spy(state.model, "unset");

        await state.model.search("45,");

        expect(unsetSpy.callCount).to.equal(1);
        expect(unsetSpy.getCall(0).args).to.deep.equal([
          "error",
          { silent: true },
        ]);
      });
    });
  });
});
