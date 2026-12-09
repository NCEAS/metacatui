define([
  "models/maps/assets/CesiumImagery",
  "cesium",
  "/test/js/specs/shared/clean-state.js",
], function (CesiumImagery, Cesium, cleanState) {
  var expect = chai.expect;
  const { PROVIDER_TYPES } = CesiumImagery;
  let imagery;
  let boundingBox;

  describe("CesiumImagery Test Suite", function () {
    /* Set up */
    beforeEach(function () {
      boundingBox = [-143.9, 69.65, -143.7, 69.75];
      imagery = new CesiumImagery({
        type: PROVIDER_TYPES.WMTS,
        cesiumOptions: {
          url: "/test/data/models/maps/assets/CesiumImagery/WorldCRS84Quad/{TileMatrix}/{TileCol}/{TileRow}.png",
          tilingScheme: "GeographicTilingScheme",
          rectangle: boundingBox,
        },
        saturation: 0.5,
      });
    });

    /* Tear down */
    afterEach(function () {
      imagery = undefined;
      boundingBox = undefined;
    });

    describe("Creating the Cesium Model", function () {
      it("should convert list of degrees to a Cesium rectangle", function (done) {
        imagery.whenReady().then(
          function (model) {
            const rect = model.get("cesiumModel").imageryProvider.rectangle;
            expect([
              rect.west,
              rect.south,
              rect.east,
              rect.north,
            ]).to.deep.equal(
              boundingBox.map((coordinate) => coordinate * (Math.PI / 180)),
            );
            expect(model.toConfig().cesiumOptions.rectangle).to.deep.equal(
              boundingBox,
            );
            expect(model.toConfig().cesiumOptions.tilingScheme).to.equal(
              "GeographicTilingScheme",
            );
            done();
          },
          function (error) {
            done(error);
          },
        );
      });

      it("should use saturation from the imagery model", function (done) {
        imagery.whenReady().then(
          function (model) {
            expect(model.get("cesiumModel").saturation).to.equal(0.5);
            done();
          },
          function (error) {
            done(error);
          },
        );
      });
    });
  });

  describe("CesiumImagery provider errors", () => {
    const state = cleanState(() => {
      const sandbox = sinon.createSandbox();
      const providerReady = Cesium.when.defer();
      sandbox.stub(CesiumImagery.prototype, "getThumbnail");
      sandbox
        .stub(Cesium, PROVIDER_TYPES.WMTS)
        .returns({ readyPromise: providerReady.promise });
      const model = new CesiumImagery({
        type: PROVIDER_TYPES.WMTS,
        visible: true,
      });
      return { sandbox, providerReady, model };
    }, beforeEach);

    afterEach(() => {
      state.model.stopListening();
      state.sandbox.restore();
    });

    const cases = [
      {
        name: "hides a visible layer when its provider fails and shows it on recovery",
        visibleBeforeError: true,
      },
      {
        name: "keeps a layer hidden on recovery if it was hidden before its provider failed",
        visibleBeforeError: false,
      },
    ];

    cases.forEach(({ name, visibleBeforeError }) => {
      it(name, async () => {
        const { model, providerReady } = state;
        expect(model.get("status")).to.equal("loading");
        const ready = model.whenReady();
        model.set("visible", visibleBeforeError);

        const failed = new Promise((resolve) => {
          model.once("change:status", resolve);
        });
        providerReady.reject({ statusCode: 404 });
        await failed;

        expect(model.get("status")).to.equal("error");
        expect(model.get("statusDetails")).to.equal(
          "The resource was not found (error code 404).",
        );
        expect(model.get("visible")).to.equal(false);

        model.setReady();
        await ready;
        expect(model.get("visible")).to.equal(visibleBeforeError);
      });
    });

    it("keeps the layer hidden when an old provider finishes after a replacement fails", async () => {
      const { model, providerReady } = state;
      const error = new Error("Invalid imagery source");
      Cesium[PROVIDER_TYPES.WMTS].throws(error);
      model.createCesiumModel(true);
      expect(model.get("status")).to.equal("error");
      expect(model.isVisible()).to.be.false;

      providerReady.resolve();
      await providerReady.promise;
      expect(model.get("statusDetails")).to.equal("Invalid imagery source");
      expect(model.get("cesiumModel")).to.be.null;
    });

    it("uses a default message when the provider fails without details", async () => {
      const { model, providerReady } = state;
      const failed = new Promise((resolve) => {
        model.once("change:status", resolve);
      });
      providerReady.reject();
      await failed;

      expect(model.get("status")).to.equal("error");
      expect(model.get("statusDetails")).to.equal(
        "The imagery provider could not load this layer.",
      );
    });
  });

  describe("CesiumImagery thumbnails", () => {
    const state = cleanState(() => {
      const requestImage = sinon.stub();
      const layer = {
        getViewableRectangle: () =>
          Cesium.Rectangle.fromDegrees(10, 10, 20, 20),
        imageryProvider: {
          tilingScheme: new Cesium.GeographicTilingScheme(),
          minimumLevel: 2,
          requestImage,
        },
      };
      const model = new CesiumImagery({ visible: false, thumbnail: "old.png" });
      model.set({ cesiumModel: layer, status: "ready" }, { silent: true });
      return { model, requestImage };
    }, beforeEach);

    afterEach(() => state.model.off("change:status", state.model.getThumbnail));

    it("uses the tile that covers the centre of the imagery", async () => {
      state.requestImage.resolves({ blob: new Blob(["tile"]) });
      await state.model.getThumbnail();

      expect(state.requestImage.calledOnceWithExactly(4, 1, 2)).to.be.true;
      const thumbnail = state.model.get("thumbnail");
      expect(thumbnail).to.match(/^blob:/);
      URL.revokeObjectURL(thumbnail);
    });

    it("keeps the previous thumbnail and ready status when the tile is unavailable", async () => {
      state.requestImage.onFirstCall().returns(undefined);
      state.requestImage.onSecondCall().rejects(new Error("Tile unavailable"));
      await state.model.getThumbnail();
      await state.model.getThumbnail();

      expect(state.model.get("thumbnail")).to.equal("old.png");
      expect(state.model.get("status")).to.equal("ready");
    });
  });

  describe("CesiumImagery source shortcuts", () => {
    const state = cleanState(() => {
      const sandbox = sinon.createSandbox();
      sandbox.stub(CesiumImagery.prototype, "getThumbnail");
      return { sandbox };
    }, beforeEach);

    afterEach(() => {
      state.model?.stopListening();
      state.sandbox.restore();
    });

    it("expands Natural Earth only for the provider constructor", async () => {
      state.sandbox
        .stub(Cesium, "buildModuleUrl")
        .returns("/src/components/cesium/Assets/Textures/NaturalEarthII");
      const cesiumOptions = { minimumLevel: 1 };
      state.model = new CesiumImagery({
        type: PROVIDER_TYPES.NATURAL_EARTH,
        visible: false,
        cesiumOptions,
      });
      // Listen before creation so the test catches the change:cesiumModel event.
      const ready = new Promise((resolve) => {
        state.model.once("change:cesiumModel", resolve);
      });
      state.model.createCesiumModel();
      await ready;

      const provider = state.model.get("cesiumModel").imageryProvider;
      expect(provider).to.be.instanceof(Cesium.TileMapServiceImageryProvider);
      expect(provider.url).to.contain(
        "/src/components/cesium/Assets/Textures/NaturalEarthII",
      );
      expect(state.model.toConfig().type).to.equal("NaturalEarthII");
      expect(state.model.toConfig().cesiumOptions).to.deep.equal(cesiumOptions);
    });

    it("uses the Bing URL default at runtime without adding it to saved options", async () => {
      state.sandbox
        .stub(Cesium.BingMapsImageryProvider, "_metadataCache")
        .value({});
      state.sandbox
        .stub(Cesium.Resource.prototype, "fetchJsonp")
        .callsFake(() =>
          Cesium.when.resolve({
            resourceSets: [
              {
                resources: [
                  {
                    imageWidth: 256,
                    imageHeight: 256,
                    zoomMax: 20,
                    imageUrl:
                      "https://tiles.example.org/{subdomain}/{quadkey}.jpeg",
                    imageUrlSubdomains: ["t0"],
                    imageryProviders: [],
                  },
                ],
              },
            ],
          }),
        );
      const cesiumOptions = { key: "fixture-key" };
      state.model = new CesiumImagery({
        type: PROVIDER_TYPES.BING,
        visible: false,
        cesiumOptions,
      });
      state.model.createCesiumModel();
      await state.model.whenReady();
      const provider = state.model.get("cesiumModel").imageryProvider;
      expect(provider.url).to.equal("https://dev.virtualearth.net/");
      expect(state.model.toConfig().cesiumOptions).to.deep.equal({
        key: "fixture-key",
      });
    });

    it("uses Imagery Only WMS while keeping the saved USGS config", async () => {
      const createProvider = state.sandbox.spy(
        Cesium,
        "WebMapServiceImageryProvider",
      );
      const cesiumOptions = { parameters: { custom: "configured" } };
      state.model = new CesiumImagery({
        type: PROVIDER_TYPES.USGS,
        visible: false,
        cesiumOptions,
      });
      state.model.createCesiumModel();
      await state.model.whenReady();

      expect(createProvider.calledOnce).to.equal(true);
      expect(createProvider.firstCall.args[0]).to.deep.equal({
        url: "https://basemap.nationalmap.gov:443/arcgis/services/USGSImageryOnly/MapServer/WmsServer",
        layers: "0",
        parameters: { transparent: true, format: "image/png" },
      });
      const config = state.model.toConfig();
      expect(config.type).to.equal("USGSImageryTopo");
      expect(config.cesiumOptions).to.deep.equal(cesiumOptions);
      expect(config.label).to.equal("USGS Imagery");
      expect(config.attribution).to.equal(
        "USDA, USGS The National Map: Orthoimagery.",
      );
      expect(config.description).to.contain(
        "without topographic features or labels",
      );
      expect(config.moreInfoLink).to.equal(
        "https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer",
      );

      const customMetadata = {
        label: "Study area imagery",
        description: "Imagery selected for this study.",
        attribution: "Study team imagery credit",
        moreInfoLink: "https://example.org/study-imagery",
      };
      state.model.set(customMetadata);
      const savedConfig = state.model.toConfig();
      state.model.stopListening();
      state.model = new CesiumImagery(savedConfig);
      expect(state.model.toConfig()).to.include({
        ...customMetadata,
        type: "USGSImageryTopo",
      });
      expect(state.model.toConfig().cesiumOptions).to.deep.equal(cesiumOptions);
    });
  });

  describe("CesiumImagery source validation", () => {
    const state = cleanState(() => {
      const sandbox = sinon.createSandbox();
      sandbox.stub(CesiumImagery.prototype, "createCesiumModelWhenVisible");
      const url = "/tiles/{TileMatrix}/{TileCol}/{TileRow}.png";
      const model = new CesiumImagery({
        type: PROVIDER_TYPES.WMTS,
        label: "Original",
        cesiumOptions: { url },
      });
      return { sandbox, model, url };
    }, beforeEach);

    afterEach(() => {
      state.model.stopListening();
      state.sandbox.restore();
    });

    it("accepts tile templates with either row/column order", () => {
      [state.url, "/tiles/{TileMatrix}/{TileRow}/{TileCol}"].forEach((url) => {
        expect(
          state.model.validate({
            type: PROVIDER_TYPES.WMTS,
            cesiumOptions: { url },
          }),
        ).to.equal(undefined);
      });
    });

    it("accepts WMTS service URLs with complete KVP settings", () => {
      const cesiumOptions = {
        url: "/wmts",
        layer: "canopy",
        style: "",
        tileMatrixSetID: "EPSG:3857",
      };
      const attrs = { type: PROVIDER_TYPES.WMTS, cesiumOptions };
      ["/wmts", "https://{s}.example.test/wmts"].forEach((url) => {
        expect(
          state.model.validate({
            ...attrs,
            cesiumOptions: { ...cesiumOptions, url },
          }),
        ).to.equal(undefined);
      });
      ["layer", "style", "tileMatrixSetID"].forEach((key) => {
        expect(
          state.model.validate({
            ...attrs,
            cesiumOptions: { ...cesiumOptions, [key]: undefined },
          }),
        ).to.have.property("cesiumOptions.url");
      });
    });

    it("requires every WMTS tile placeholder", () => {
      [
        undefined,
        "",
        " ",
        ...["{TileMatrix}", "{TileCol}", "{TileRow}"].map((placeholder) =>
          state.url.replace(placeholder, ""),
        ),
      ].forEach((url) => {
        expect(
          state.model.validate({
            type: PROVIDER_TYPES.WMTS,
            cesiumOptions: {
              url,
              layer: "canopy",
              style: "default",
              tileMatrixSetID: "EPSG:3857",
            },
          }),
        ).to.have.property("cesiumOptions.url");
      });
    });

    it("accepts numeric and numeric-string Ion IDs without rewriting them", () => {
      [2, "2"].forEach((ionAssetId) => {
        const attrs = {
          type: PROVIDER_TYPES.ION,
          cesiumOptions: { ionAssetId },
        };
        expect(state.model.validate(attrs)).to.equal(undefined);
        expect(attrs.cesiumOptions.ionAssetId).to.equal(ionAssetId);
      });
    });

    it("rejects missing, non-integer, and non-positive Ion IDs", () => {
      [undefined, "", 0, -1, 1.5, "invalid", Infinity, true].forEach(
        (ionAssetId) => {
          expect(
            state.model.validate({
              type: PROVIDER_TYPES.ION,
              cesiumOptions: { ionAssetId },
            }),
          ).to.have.property("cesiumOptions.ionAssetId");
        },
      );
    });

    it("accepts omitted or complete extents, including the antimeridian", () => {
      [undefined, [-143.9, 69.65, -143.7, 69.75], [170, -20, -170, 20]].forEach(
        (rectangle) => {
          const cesiumOptions = { url: state.url };
          if (rectangle !== undefined) cesiumOptions.rectangle = rectangle;
          expect(
            state.model.validate({
              type: PROVIDER_TYPES.WMTS,
              cesiumOptions,
            }),
          ).to.equal(undefined);
        },
      );
    });

    it("rejects partial, non-finite, and out-of-range extents", () => {
      [
        [-140, 60],
        [-140, NaN, -130, 70],
        [-140, 60, Infinity, 70],
        [-181, 60, -130, 70],
        [-140, -91, -130, 70],
        [-140, 60, 181, 70],
        [-140, 60, -130, 91],
      ].forEach((rectangle) => {
        expect(
          state.model.validate({
            type: PROVIDER_TYPES.WMTS,
            cesiumOptions: { url: state.url, rectangle },
          }),
        ).to.have.property("cesiumOptions.rectangle");
      });
    });

    it("requires a WMS URL and at least one layer name", () => {
      [
        [{ layers: "canopy" }, "cesiumOptions.url"],
        [{ url: " ", layers: "canopy" }, "cesiumOptions.url"],
        [{ url: "/wms" }, "cesiumOptions.layers"],
        [{ url: "/wms", layers: " " }, "cesiumOptions.layers"],
      ].forEach(([cesiumOptions, expected]) => {
        const errors = state.model.validate({
          type: PROVIDER_TYPES.WMS,
          cesiumOptions,
        });
        expect(errors).to.have.property(expected);
      });
      ["canopy,water", "0"].forEach((layers) => {
        expect(
          state.model.validate({
            type: PROVIDER_TYPES.WMS,
            cesiumOptions: { url: "/wms", layers },
          }),
        ).to.equal(undefined);
      });
    });

    it("accepts Bing URL defaults and rejects a URL containing only spaces", () => {
      [undefined, "", "/custom-bing-service"].forEach((url) => {
        expect(
          state.model.validate({
            type: PROVIDER_TYPES.BING,
            cesiumOptions: { url },
          }),
        ).to.equal(undefined);
      });
      expect(
        state.model.validate({
          type: PROVIDER_TYPES.BING,
          cesiumOptions: { url: " " },
        }),
      ).to.have.property("cesiumOptions.url");
    });

    it("requires a TMS tile service URL", () => {
      [undefined, "", " "].forEach((url) => {
        expect(
          state.model.validate({
            type: PROVIDER_TYPES.TMS,
            cesiumOptions: { url },
          }),
        ).to.have.property("cesiumOptions.url");
      });
      expect(
        state.model.validate({
          type: PROVIDER_TYPES.TMS,
          cesiumOptions: { url: "/tile-service" },
        }),
      ).to.equal(undefined);
    });

    it("permits omitted options for OSM and preset sources", () => {
      expect(state.model.validate({ type: PROVIDER_TYPES.OSM })).to.equal(
        undefined,
      );
      [PROVIDER_TYPES.NATURAL_EARTH, PROVIDER_TYPES.USGS].forEach((type) => {
        expect(state.model.validate({ type, cesiumOptions: {} })).to.equal(
          undefined,
        );
      });
    });

    it("rejects an invalid candidate atomically using candidate provider values", () => {
      const before = { ...state.model.attributes };
      const result = state.model.set(
        {
          label: "Draft",
          type: PROVIDER_TYPES.ION,
          cesiumOptions: { ionAssetId: 0 },
        },
        { validate: true },
      );
      expect(result).to.equal(false);
      expect(state.model.attributes).to.deep.equal(before);
      expect(state.model.validationError).to.have.property(
        "cesiumOptions.ionAssetId",
      );
    });
  });
});
