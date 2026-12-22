define([
  "collections/maps/VectorFilters",
  "models/maps/Map",
  "models/maps/assets/MapAsset",
  "models/maps/assets/CesiumImagery",
  "models/maps/assets/CesiumVectorData",
  "models/maps/assets/Cesium3DTileset",
  "common/IconUtilities",
  "cesium",
], (
  VectorFilters,
  MapModel,
  MapAsset,
  CesiumImagery,
  CesiumVectorData,
  Cesium3DTileset,
  IconUtilities,
  Cesium,
) => {
  const expect = chai.expect;

  const colorPalettes = [
    {
      property: "count",
      label: "Count",
      paletteType: "continuous",
      colors: [
        { value: 0, color: "#000000" },
        { value: 100, color: "#0000ff" },
      ],
    },
    {
      property: "percent_cover",
      label: "Percent coverage (%)",
      paletteType: "continuous",
      colors: [
        { value: 0, color: "#000000" },
        { value: 10, color: "#00ff00" },
      ],
    },
  ];

  describe("MapAsset toConfig", () => {
    it("uses the configured layer ID as model identity and preserves the package ID", () => {
      const asset = new MapAsset({ layerId: "water", id: "package-id" });

      expect(asset.id).to.equal("water");
      expect(asset.toConfig()).to.include({
        layerId: "water",
        id: "package-id",
      });
    });

    it("uses edited config fields and excludes live objects", () => {
      const asset = new MapAsset({ type: "UnknownAsset", label: "Before" });
      const cesiumModel = new Cesium.Entity();
      cesiumModel.cycle = cesiumModel;
      asset.set({
        label: "After",
        mapModel: { asset },
        cesiumModel,
        selected: true,
        status: "ready",
        iconStatus: "success",
        thumbnail: "blob:thumbnail",
      });

      const config = asset.toConfig();
      expect(config).to.be.an("object");
      expect(config.label).to.equal("After");
      expect(config.type).to.equal("UnknownAsset");
      expect(config).not.to.have.any.keys(
        "mapModel",
        "cesiumModel",
        "selected",
        "status",
        "iconStatus",
        "thumbnail",
      );
      expect(JSON.parse(JSON.stringify(config)).label).to.equal("After");
    });

    it("preserves imagery aliases and their configured options", () => {
      // Provider creation expands these shortcuts without changing the source.
      ["NaturalEarthII", "USGSImageryTopo"].forEach((type) => {
        const options = { parameters: { custom: "configured" } };
        const asset = new CesiumImagery({
          type,
          label: "Imagery",
          visible: false,
          cesiumOptions: options,
        });

        expect(asset.get("type")).to.equal(type);
        expect(options).to.deep.equal({
          parameters: { custom: "configured" },
        });
        expect(asset.toConfig().type).to.equal(type);
        expect(asset.toConfig().cesiumOptions).to.deep.equal({
          parameters: { custom: "configured" },
        });
        expect(asset.toConfig().cesiumOptions).not.to.equal(options);
      });
    });

    it("exports imagery source edits during the normal model change event", () => {
      const asset = new CesiumImagery({
        type: "OpenStreetMapImageryProvider",
        visible: false,
      });
      let exported;
      asset.on("change", () => {
        exported = asset.toConfig();
      });

      asset.set(
        {
          type: "IonImageryProvider",
          cesiumOptions: { ionAssetId: "2" },
        },
        { validate: true },
      );

      expect(exported.type).to.equal("IonImageryProvider");
      expect(exported.cesiumOptions).to.deep.equal({ ionAssetId: "2" });
      exported.cesiumOptions.ionAssetId = "3";
      expect(asset.get("cesiumOptions").ionAssetId).to.equal("2");
      expect(asset.toConfig().cesiumOptions.ionAssetId).to.equal("2");
      asset.stopListening();
    });

    it("keeps an icon PID after the SVG is fetched", () => {
      const svg = '<svg viewBox="0 0 1 1"></svg>';
      const fetchIcon = sinon.stub(IconUtilities, "fetchIcon").resolves(svg);
      const asset = new MapAsset({
        type: "UnknownAsset",
        icon: "urn:uuid:icon",
      });

      return Promise.resolve()
        .then(() => {
          expect(asset.get("icon")).to.contain("<svg");
          expect(asset.toConfig().icon).to.equal("urn:uuid:icon");
        })
        .finally(() => fetchIcon.restore());
    });

    it("prefers a single entry in colorPalettes over colorPalette and saves both", () => {
      const config = {
        colorPalette: colorPalettes[1],
        colorPalettes: [colorPalettes[0]],
      };
      const asset = new MapAsset(config);
      expect(asset.getColorFields()).to.deep.equal(["count"]);
      expect(asset.getColor({ count: 50 }).blue).to.equal(0.5);
      expect(asset.toConfig()).to.deep.include(config);
    });

    it("fills in missing colour channels without changing the palette config", () => {
      const color = { red: 1 };
      const asset = new MapAsset({
        colorPalettes: [
          colorPalettes[0],
          { property: "year", colors: [{ value: 2020, color }] },
        ],
      });

      asset.set("colorPalette", asset.get("colorPalettes")[1]);
      expect(asset.getColor({ year: 2020 })).to.deep.equal({
        red: 1,
        green: 0,
        blue: 0,
        alpha: 1,
      });
      expect(color).to.deep.equal({ red: 1 });
    });

    it("falls back to the legacy palette for missing or duplicate property names", () => {
      const legacy = {
        property: "year",
        colors: [{ value: 2019, color: "#ff0000" }],
      };
      const warning = sinon.stub(console, "warn");
      try {
        for (const invalid of [
          [],
          [{}],
          [colorPalettes[0], colorPalettes[0]],
        ]) {
          const asset = new MapAsset({
            colorPalettes: invalid,
            colorPalette: legacy,
            filters: [{ property: "year" }],
          });
          expect(asset.has("colorPalettes")).to.be.false;
          expect(asset.getColorFields()).to.deep.equal(["year"]);
          expect(asset.get("filters").at(0).get("allValues")).to.deep.equal([
            2019,
          ]);
          expect(asset.toConfig().colorPalettes).to.deep.equal(invalid);
        }
        expect(warning.callCount).to.equal(3);
      } finally {
        warning.restore();
      }
    });

    it("keeps configured filters and palette before model normalization", () => {
      const filters = [
        { filterType: "categorical", property: "kind", values: ["forest"] },
      ];
      const colorPalette = {
        paletteType: "continuous",
        property: "kind",
        colors: [{ value: "forest", color: "#008800" }],
      };
      const asset = new CesiumVectorData({
        type: "GeoJsonDataSource",
        visible: false,
        filters,
        colorPalette,
      });

      expect(asset.toConfig().filters).to.deep.equal(filters);
      expect(asset.toConfig().colorPalette).to.deep.equal(colorPalette);
      expect(asset.toConfig().colorPalette.paletteType).to.equal("continuous");
      expect(asset.toConfig().filters[0]).not.to.have.property("defaultValues");
      expect(asset.toConfig().filters[0]).not.to.have.property("active");

      const projected = asset.toConfig();
      projected.filters[0].values.push("water");
      projected.colorPalette.colors[0].color = "#ffffff";
      expect(asset.toConfig().filters[0].values).to.deep.equal(["forest"]);
      expect(asset.toConfig().colorPalette.colors[0].color).to.equal("#008800");
    });

    it("applies and resets a single filter supplied as an object", () => {
      const filters = {
        property: "year",
        allValues: [2019, 2020],
        values: [2019],
      };
      for (const Layer of [CesiumVectorData, Cesium3DTileset]) {
        const asset = new Layer({
          visible: false,
          configuredVisibility: false,
          filters,
        });
        expect(asset.featureIsVisible({ year: 2020 })).to.be.false;

        asset.get("filters").at(0).set("values", [2020]);
        expect(asset.featureIsVisible({ year: 2020 })).to.be.true;
        expect(asset.toConfig().filters).to.deep.equal(filters);

        asset.resetVisibility();
        expect(asset.featureIsVisible({ year: 2019 })).to.be.true;
        expect(asset.featureIsVisible({ year: 2020 })).to.be.false;
      }
    });

    it("adds palette choices without changing the selection or saved config", () => {
      const asset = new CesiumVectorData({
        visible: false,
        filters: [{ property: "kind", values: ["tower"] }],
        colorPalette: {
          property: "kind",
          colors: [
            { value: "station", label: "Research Station", color: "#114477" },
            { value: "tower", color: "#337788" },
            { value: null, color: "#dddddd" },
          ],
        },
      });
      const filter = asset.get("filters").at(0);
      expect(filter.get("allValues")).to.deep.equal(["station", "tower"]);
      expect(asset.featureIsVisible({ kind: "station" })).to.be.false;
      expect(asset.featureIsVisible({ kind: "tower" })).to.be.true;
      filter.set("values", ["station"]);
      expect(asset.toConfig().filters).to.deep.equal([
        { property: "kind", values: ["tower"] },
      ]);
    });

    it("keeps selected values missing from the palette when allValues is empty", () => {
      const asset = new MapAsset({
        filters: [{ property: "kind", allValues: [], values: ["tower"] }],
        colorPalette: {
          property: "kind",
          colors: [{ value: "station", color: "#114477" }],
        },
      });
      const filter = asset.get("filters").at(0);
      expect(filter.get("allValues")).to.deep.equal(["station", "tower"]);
      expect(filter.get("values")).to.deep.equal(["tower"]);
    });

    it("selects all palette values, including zero, when a tileset filter gives only the property", () => {
      const colorPalette = {
        property: "class",
        colors: [
          { value: 0, color: "#114477" },
          { value: 1, color: "#337788" },
        ],
      };
      const asset = new Cesium3DTileset({
        visible: false,
        filters: [{ property: "class" }, { property: "region" }],
        colorPalette,
      });
      const filters = asset.get("filters");
      expect(filters.getEditableFilters()).to.deep.equal([filters.at(0)]);
      expect(filters.at(0).get("values")).to.deep.equal([0, 1]);
      expect(asset.featureIsVisible({ class: 0 })).to.be.true;
      expect(asset.featureIsVisible({ class: 2 })).to.be.false;
      expect(asset.featureIsVisible({})).to.be.false;

      const unfiltered = new Cesium3DTileset({ visible: false, colorPalette });
      expect(unfiltered.get("filters").length).to.equal(0);
      expect(unfiltered.featureIsVisible({ class: 2 })).to.be.true;
    });

    it("ignores continuous palettes when choosing categories", () => {
      const asset = new CesiumVectorData({
        visible: false,
        filters: [{ property: "height", values: [5] }],
        colorPalette: {
          property: "height",
          paletteType: "continuous",
          colors: [
            { value: 0, color: "#114477" },
            { value: 10, color: "#337788" },
          ],
        },
      });
      expect(asset.get("filters").at(0).get("allValues")).to.deep.equal([5]);
    });

    it("warns about invalid selections and resets to the valid defaults", () => {
      const filters = [
        {
          property: "kind",
          allValues: ["station", "tower"],
          values: ["tower", "misc"],
        },
        { property: "year", allValues: [2019, 2020], values: [2021] },
      ];
      const warn = sinon.stub(console, "warn");
      try {
        const asset = new CesiumVectorData({
          filters,
          visible: false,
          configuredVisibility: false,
        });
        const [kinds, years] = asset.get("filters").models;
        expect(kinds.get("values")).to.deep.equal(["tower"]);
        expect(years.get("values")).to.deep.equal([2019, 2020]);
        expect(warn.calledWithMatch(/kind.*misc/)).to.be.true;
        expect(warn.calledWithMatch(/year.*2021/)).to.be.true;
        kinds.set("values", ["station"]);
        years.set("values", [2019]);
        asset.resetVisibility();
        expect(kinds.get("values")).to.deep.equal(["tower"]);
        expect(years.get("values")).to.deep.equal([2019, 2020]);
        expect(asset.toConfig().filters).to.deep.equal(filters);
      } finally {
        warn.restore();
      }
    });

    it("keeps tileset filters as configured input", () => {
      const filters = [{ filterType: "numeric", property: "height", max: 10 }];
      const asset = new Cesium3DTileset({
        type: "Cesium3DTileset",
        visible: false,
        filters,
      });

      expect(asset.toConfig().filters).to.deep.equal(filters);
    });

    it("saves configured visibility instead of live visibility", () => {
      const asset = new MapAsset({
        type: "UnknownAsset",
        visible: true,
        configuredVisibility: false,
      });
      asset.set("visible", true);

      expect(asset.toConfig().visible).to.equal(false);
      expect(asset.toConfig()).not.to.have.property("configuredVisibility");
    });

    it("keeps viewer opacity and saturation changes out of config", () => {
      const asset = new MapAsset({
        type: "UnknownAsset",
        opacity: 0.4,
        saturation: 0.7,
      });
      asset.set({ opacity: 0.9, saturation: 0.2 });

      expect(asset.toConfig().opacity).to.equal(0.4);
      expect(asset.toConfig().saturation).to.equal(0.7);
    });

    it("saves numeric defaults and omits nullish optional values", () => {
      const asset = new MapAsset({
        type: "UnknownAsset",
        colorPalette: null,
        clickFeatureAction: null,
      });
      asset.set({ opacity: 0.4, saturation: 0.6 });

      const config = asset.toConfig();
      expect(config).to.include({ opacity: 1, saturation: 1, visible: true });
      expect(config).not.to.have.any.keys("colorPalette", "clickFeatureAction");

      const zeroConfig = new MapAsset({
        type: "UnknownAsset",
        opacity: 0,
        saturation: 0,
      }).toConfig();
      expect(zeroConfig).to.include({ opacity: 0, saturation: 0 });
    });

    it("saves asset defaults instead of later live changes", () => {
      const asset = new CesiumVectorData({
        type: "GeoJsonDataSource",
        visible: false,
      });
      asset.set({
        icon: '<svg viewBox="0 0 1 1"></svg>',
        cesiumOptions: { changed: true },
      });
      const config = asset.toConfig();

      expect(config).not.to.have.property("icon");
      expect(config.cesiumOptions).to.deep.equal({});
      expect(config.filters).to.deep.equal([]);
      expect(config.colorPalette).to.deep.include({
        paletteType: "categorical",
        colors: [],
      });
      expect(config.visible).to.equal(false);
      expect(new CesiumVectorData(config).toConfig()).to.deep.equal(config);
    });

    it("keeps a complex config the same after saving and reloading", () => {
      const config = {
        type: "GeoJsonDataSource",
        label: "Forest cover",
        layerId: "forest-cover",
        icon: '<svg viewBox="0 0 1 1"></svg>',
        visible: false,
        opacity: 0.6,
        cesiumOptions: { data: { type: "FeatureCollection", features: [] } },
        filters: [
          {
            filterType: "categorical",
            property: "kind",
            allValues: ["forest", "grass"],
            values: ["forest"],
          },
        ],
        colorPalette: {
          paletteType: "continuous",
          property: "area",
          colors: [{ value: 1, color: "#123456" }],
        },
        outlineColor: "#123456",
        highlightColor: "#abcdef",
        featureTemplate: { label: "name" },
        customProperties: { region: { type: "string", value: "North" } },
        notification: { badge: "New", message: "Recently added" },
        clickFeatureAction: "showDetails",
      };
      const originalConfig = JSON.parse(JSON.stringify(config));
      const asset = new CesiumVectorData(config);
      const savedConfig = JSON.parse(JSON.stringify(asset.toConfig()));

      Object.keys(originalConfig).forEach((field) => {
        expect(savedConfig[field], field).to.deep.equal(originalConfig[field]);
      });
      expect(config).to.deep.equal(originalConfig);

      const reloaded = new CesiumVectorData(
        JSON.parse(JSON.stringify(savedConfig)),
      );
      expect(reloaded.toConfig()).to.deep.equal(savedConfig);
    });
  });

  describe("MapAsset visibility", () => {
    it("fits the camera inside narrow ranges and leaves omitted limits open", () => {
      const layer = new MapAsset({
        minCameraHeight: 100,
        maxCameraHeight: 101,
      });
      expect(layer.getZoomHeight(50)).to.equal(100.5);
      expect(layer.getZoomHeight(200)).to.equal(100.5);
      const overview = new MapAsset({ minCameraHeight: 100 });
      expect(overview.getZoomHeight(500)).to.equal(500);
      const detail = new MapAsset({ maxCameraHeight: 100 });
      expect(detail.getZoomHeight(0.5)).to.equal(0.5);
      expect(detail.getZoomHeight(100)).to.be.below(100);
    });

    it("saves and reloads a vector layer's rectangle without loading its data", () => {
      const rectangle = [170, -5, -170, 5];
      const layer = new CesiumVectorData({
        maxCameraHeight: 20000,
        cesiumOptions: { data: "locations.geojson", rectangle },
      });
      layer.updateCameraHeight(20000);
      expect(layer.canZoomToExtent()).to.be.true;
      const saved = layer.toConfig();
      expect(saved.cesiumOptions.rectangle).to.deep.equal(rectangle);
      const reloaded = new CesiumVectorData(saved);
      expect(reloaded.getZoomRectangle()).to.deep.equal(rectangle);
      expect(reloaded.has("cesiumModel")).to.be.false;
    });

    it("keeps Zoom unavailable when loaded vector data has no geometry", () => {
      const layer = new CesiumVectorData({
        maxCameraHeight: 100,
        cesiumModel: new Cesium.GeoJsonDataSource(),
        status: "ready",
      });
      layer.updateCameraHeight(100);
      expect(layer.canZoomToExtent()).to.be.false;
    });

    it("keeps Zoom unavailable for an unloaded vector layer with invalid bounds", () => {
      const layer = new CesiumVectorData({
        minCameraHeight: 100,
        cesiumOptions: { rectangle: [-124, 48, -122, 92] },
      });
      layer.updateCameraHeight(99);
      expect(layer.canZoomToExtent()).to.be.false;
    });

    it("reports a nonnumeric camera height before imagery can load", () => {
      const layer = new CesiumImagery({
        type: "OpenStreetMapImageryProvider",
        maxCameraHeight: "20 km",
      });
      layer.updateCameraHeight(1000);
      expect(layer.get("status")).to.equal("error");
      expect(layer.get("statusDetails")).to.include("numbers in metres");
      expect(layer.has("cesiumModel")).to.be.false;
      expect(layer.toConfig().maxCameraHeight).to.equal("20 km");
    });

    it("includes the minimum height and excludes the maximum", () => {
      const asset = new MapAsset({ minCameraHeight: 0, maxCameraHeight: 200 });
      expect(asset.isVisible()).to.be.false;
      asset.updateCameraHeight(-1);
      expect(asset.get("zoomRangeStatus")).to.equal("tooLow");
      asset.updateCameraHeight(0);
      expect(asset.isVisible()).to.be.true;
      asset.updateCameraHeight(199.9);
      expect(asset.isVisible()).to.be.true;
      asset.updateCameraHeight(200);
      expect(asset.get("zoomRangeStatus")).to.equal("tooHigh");
      expect(asset.isVisible()).to.be.false;
      expect(asset.get("visible")).to.be.true;
    });

    it("restores only enabled layers and keeps their opacity and filters", () => {
      const asset = new MapAsset({
        maxCameraHeight: 100,
        filters: [{ property: "year", allValues: [2019, 2020] }],
      });
      const filter = asset.get("filters").at(0);
      asset.updateCameraHeight(50);
      asset.set("opacity", 0.4);
      asset.setFilterValues(filter, [2020]);
      asset.updateCameraHeight(100);
      asset.updateCameraHeight(50);
      expect(asset.isVisible()).to.be.true;
      expect(asset.get("opacity")).to.equal(0.4);
      expect(filter.get("values")).to.deep.equal([2020]);

      asset.setVisibility(false);
      asset.updateCameraHeight(100);
      asset.updateCameraHeight(50);
      expect(asset.isVisible()).to.be.false;
      expect(filter.get("values")).to.deep.equal([2020]);
    });

    it("keeps a recovered layer hidden until it returns to range", () => {
      const asset = new MapAsset({ minCameraHeight: 100 });
      asset.updateCameraHeight(100);
      asset.setError("Failed to load");
      asset.updateCameraHeight(50);
      asset.setReady();
      expect(asset.get("visible")).to.be.true;
      expect(asset.isVisible()).to.be.false;
      asset.updateCameraHeight(100);
      expect(asset.isVisible()).to.be.true;
    });

    it("leaves a transparent layer hidden without emitting a visibility change", () => {
      const asset = new MapAsset({ opacity: 0, visible: true });
      const visibilityChanges = [];
      asset.on("change:visible", (_asset, visible) => {
        visibilityChanges.push(visible);
      });

      asset.set("visible", true);
      asset.set({ opacity: 0, visible: true });

      expect(asset.get("visible")).to.be.false;
      expect(visibilityChanges).to.be.empty;

      asset.set({ opacity: 0.5, visible: true });
      expect(visibilityChanges).to.deep.equal([true]);
    });

    it("sets visibility before notifying listeners that opacity reached zero", () => {
      const asset = new MapAsset({ visible: true });
      const observedVisibility = [];
      asset.on("change:opacity", (model) => {
        observedVisibility.push(model.get("visible"));
      });

      asset.set("opacity", 0);

      expect(asset.get("visible")).to.be.false;
      expect(observedVisibility).to.deep.equal([false]);
    });

    it("raises a layer shown from 0% to 50% and keeps a positive opacity", () => {
      const transparent = new MapAsset({ opacity: 0 });
      const faint = new MapAsset({ visible: false, opacity: 0.01 });

      transparent.setVisibility(true);
      faint.setVisibility(true);

      expect(transparent.attributes).to.include({
        visible: true,
        opacity: 0.5,
      });
      expect(faint.attributes).to.include({ visible: true, opacity: 0.01 });
    });

    it("applies a given opacity whether the layer is shown or hidden", () => {
      const shown = new MapAsset({ visible: false, opacity: 0.1 });
      const hidden = new MapAsset({ visible: true, opacity: 0.3 });

      shown.setVisibility(true, 0.6);
      hidden.setVisibility(false, 0.8);

      expect(shown.attributes).to.include({ visible: true, opacity: 0.6 });
      expect(hidden.attributes).to.include({ visible: false, opacity: 0.8 });
    });

    it("restores cleared filters and keeps partial selections when showing a layer", () => {
      const filters = new VectorFilters([
        {
          filterType: "categorical",
          property: "year",
          allValues: [2019, 2020],
          values: [2019],
        },
        {
          filterType: "categorical",
          property: "sector",
          allValues: ["North", "South"],
          values: ["North"],
        },
      ]);
      const [years, sectors] = filters.models;
      const asset = new MapAsset({ visible: true, opacity: 0.4, filters });
      asset.setVisibility(false);
      years.set("values", []);
      sectors.set("values", ["South"]);

      asset.setVisibility(true, 0);
      expect(asset.isVisible()).to.be.false;
      expect(years.get("values")).to.deep.equal([]);

      let selectionOnShow;
      asset.once("change:visible", () => {
        selectionOnShow = years.get("values");
      });
      asset.setVisibility(true, 0.4);

      expect(asset.attributes).to.include({ visible: true, opacity: 0.4 });
      expect(selectionOnShow).to.deep.equal([2019, 2020]);
      expect(sectors.get("values")).to.deep.equal(["South"]);
      expect(asset.featureIsVisible({ year: 2020, sector: "South" })).to.be
        .true;
      expect(asset.featureIsVisible({ year: 2021, sector: "South" })).to.be
        .false;
    });

    it("keeps a failed layer hidden and applies the visibility when it recovers", () => {
      const wasHidden = new MapAsset({ visible: false, opacity: 0 });
      const wasShown = new MapAsset({ visible: true, opacity: 0.8 });
      wasHidden.setError("Layer unavailable");
      wasShown.setError("Layer unavailable");

      wasHidden.setVisibility(true);
      wasShown.setVisibility(false);
      expect(wasHidden.get("visible")).to.be.false;

      wasHidden.setReady();
      wasShown.setReady();

      expect(wasHidden.attributes).to.include({ visible: true, opacity: 0.5 });
      expect(wasShown.attributes).to.include({ visible: false, opacity: 0.8 });
    });

    it("restores cleared choices only if recovery actually shows the layer", () => {
      const filters = new VectorFilters([
        {
          filterType: "categorical",
          property: "year",
          allValues: [2019, 2020],
        },
      ]);
      const years = filters.at(0);
      const asset = new MapAsset({ visible: false, opacity: 0.4, filters });
      years.set("values", []);

      asset.setError("Layer unavailable");
      asset.show();
      expect(asset.isVisible()).to.be.false;
      expect(years.get("values")).to.deep.equal([]);
      asset.setVisibility(false);
      asset.setReady();
      expect(asset.isVisible()).to.be.false;
      expect(years.get("values")).to.deep.equal([]);

      asset.setError("Layer unavailable again");
      asset.show();
      asset.setReady();

      expect(asset.attributes).to.include({ visible: true, opacity: 0.4 });
      expect(years.get("values")).to.deep.equal([2019, 2020]);
    });

    it("signals an opacity or visibility change once, after nested updates", () => {
      const asset = new MapAsset({ visible: false, opacity: 0.4 });
      const signaledOpacity = [];
      asset.on(MapAsset.OPACITY_OR_VISIBILITY_CHANGED, () => {
        signaledOpacity.push(asset.get("opacity"));
      });

      asset.set({ opacity: 0.5, visible: true });
      asset.once("change:visible", () => asset.set("opacity", 0.7));
      asset.set("visible", false);

      expect(signaledOpacity).to.deep.equal([0.5, 0.7]);
    });
  });

  describe("Rendering map assets", () => {
    it("renders imagery once when an opacity change shows the layer", () => {
      const cesiumModel = { alpha: 0.4, show: false };
      const asset = new CesiumImagery({
        visible: false,
        opacity: 0.4,
        cesiumModel,
      });
      const appearanceChanged = sinon.spy();
      asset.on("appearanceChanged", appearanceChanged);

      asset.set({ opacity: 0.7, visible: true });

      expect(cesiumModel).to.include({ alpha: 0.7, show: true });
      expect(appearanceChanged.callCount).to.equal(1);
    });

    it("recolours vector entities from the new property without changing filters or opacity", () => {
      const cesiumModel = new Cesium.CustomDataSource();
      const entities = [2019, 2020].map((year) =>
        cesiumModel.entities.add({
          properties: { year, count: 25, percent_cover: 5 },
          point: { pixelSize: 10 },
        }),
      );
      const asset = new CesiumVectorData({
        type: "CustomDataSource",
        cesiumModel,
        visible: false,
        opacity: 0.6,
        colorPalettes,
        filters: [{ property: "year", values: [2019] }],
      });
      sinon.stub(asset, "runVisualizers");
      asset.show();
      const [visible, hidden] = entities;
      expect(visible.point.color.getValue()).to.deep.include({
        blue: 0.25,
        alpha: 0.6,
      });
      const count = sinon.spy(visible.properties.count, "getValue");
      const cover = sinon.spy(visible.properties.percent_cover, "getValue");

      asset.set("colorPalette", asset.get("colorPalettes")[1]);

      expect(count.called).to.be.false;
      expect(cover.calledOnce).to.be.true;
      expect(visible.point.color.getValue()).to.deep.include({
        green: 0.5,
        blue: 0,
        alpha: 0.6,
      });
      expect(visible.show).to.be.true;
      expect(hidden.show).to.be.false;
    });

    it("keeps styling other features when a selected marker becomes transparent", () => {
      const cesiumModel = new Cesium.CustomDataSource();
      const marker = cesiumModel.entities.add({
        properties: { count: 100, year: 2019 },
        billboard: {},
      });
      const other = cesiumModel.entities.add({
        properties: { count: 100, year: 2020 },
        point: { pixelSize: 10 },
      });
      const year = {
        property: "year",
        colors: [
          { value: 2019, color: "#ffffff00" },
          { value: 2020, color: "#00ff00" },
        ],
      };
      const map = new MapModel({
        layers: [
          {
            type: "CustomDataSource",
            cesiumModel,
            colorPalettes: [colorPalettes[0], year],
          },
        ],
      });
      const [asset] = map.getAllLayers();
      sinon.stub(asset, "runVisualizers");
      map.selectFeatures([marker]);
      const [countPalette, yearPalette] = asset.get("colorPalettes");
      expect(other.point.color.getValue().blue).to.equal(1);

      asset.set("colorPalette", yearPalette);
      expect(marker.show).to.be.false;
      expect(other.point.color.getValue().green).to.equal(1);

      asset.set("colorPalette", countPalette);
      expect(marker.show).to.be.true;
      expect(asset.featureIsSelected(marker)).to.be.true;
    });

    it("waits for the widget to draw a newly visible vector layer", () => {
      const asset = new CesiumVectorData({
        type: "CustomDataSource",
        visible: false,
        colorPalettes,
      });
      const render = sinon.spy(asset, "runVisualizers");
      asset.set("colorPalette", asset.get("colorPalettes")[1]);
      asset.show();

      expect(asset.get("status")).to.equal("ready");
      expect(render.called).to.be.false;
    });

    it("finishes drawing a reloaded layer when a shared feature is restored", async () => {
      const url = window.location.href;
      const header = { id: "document", version: "1.0" };
      const map = new MapModel({
        showShareUrl: true,
        layers: [
          {
            type: "CzmlDataSource",
            layerId: "roads",
            cesiumOptions: { data: [header] },
          },
        ],
      });
      try {
        const [layer] = map.getAllLayers();
        await layer.whenReady();
        const update = sinon.stub().returns(true);
        layer.get("cesiumModel")._visualizers = [{ update }];
        layer.runVisualizers();

        map.set("restoreState", {
          activeFeatures: [{ layerId: "roads", featureId: "main" }],
        });
        layer.set("cesiumOptions", {
          data: [header, { id: "main", properties: { id: "main" } }],
        });
        await layer.whenReady();

        expect(map.getSelectedFeatures().pluck("featureID")).to.deep.equal([
          "main",
        ]);
        expect(layer.get("displayReady")).to.be.true;
        expect(map.get("isLoadingLayers")).to.be.false;
        expect(update.calledTwice).to.be.true;
      } finally {
        map.set("showShareUrl", false);
        window.history.replaceState(null, "", url);
      }
    });

    it("hides features without waiting for the next visualizer retry", () => {
      const clock = sinon.useFakeTimers();
      try {
        const asset = new CesiumVectorData({ type: "CustomDataSource" });
        const source = asset.get("cesiumModel");
        source.entities.add({ id: "site" });
        const visibility = [];
        let ready = false;
        source._visualizers = [
          {
            update() {
              visibility.push(source.entities.show);
              return true;
            },
          },
          { update: () => ready },
        ];

        asset.runVisualizers();
        asset.setVisibility(false);
        expect(visibility).to.deep.equal([true, false]);

        ready = true;
        clock.tick(300);
        expect(visibility).to.deep.equal([true, false, false]);
        expect(asset.get("displayReady")).to.be.true;
      } finally {
        clock.restore();
      }
    });

    it("styles vector entities once when an opacity change shows the layer", () => {
      const cesiumModel = new Cesium.CustomDataSource();
      cesiumModel.entities.add({ id: "site" });
      cesiumModel.entities.show = false;
      const asset = new CesiumVectorData({
        type: "CustomDataSource",
        visible: false,
        opacity: 0.4,
        cesiumModel,
      });
      sinon.stub(asset, "runVisualizers");
      const styleEntities = sinon.spy(asset, "styleEntities");

      asset.set({ opacity: 0.41, visible: true });

      expect(cesiumModel.entities.show).to.be.true;
      expect(styleEntities.callCount).to.equal(1);

      asset.set("opacity", 0.42);
      expect(styleEntities.callCount).to.equal(2);
    });

    it("keeps GeoJSON features filtered through load, filter edits, and opacity changes", async () => {
      const asset = new CesiumVectorData({
        visible: false,
        filters: [
          {
            filterType: "categorical",
            property: "year",
            allValues: [2019, 2020],
            values: [2019],
          },
        ],
        cesiumOptions: {
          data: {
            type: "FeatureCollection",
            features: [2019, 2020].map((year, index) => ({
              type: "Feature",
              id: String(year),
              properties: { year, name: `Outline ${year}` },
              geometry: {
                type: "LineString",
                coordinates: [
                  [-150, 68 + index],
                  [-149, 68 + index],
                ],
              },
            })),
          },
        },
      });
      sinon.stub(asset, "runVisualizers");
      asset.show();
      await asset.whenReady();

      const { entities } = asset.get("cesiumModel");
      const outline2019 = entities.getById("2019");
      const outline2020 = entities.getById("2020");
      expect([outline2019.show, outline2020.show]).to.deep.equal([true, false]);

      asset.get("filters").at(0).set("values", [2020]);
      expect([outline2019.show, outline2020.show]).to.deep.equal([false, true]);

      const yearReads = sinon.spy(outline2020.properties.year, "getValue");
      const nameReads = sinon.spy(outline2020.properties.name, "getValue");
      asset.set("opacity", 0.5);
      expect([outline2019.show, outline2020.show]).to.deep.equal([false, true]);
      // Styling reads only the filtered property, once per feature
      expect([yearReads.callCount, nameReads.callCount]).to.deep.equal([1, 0]);

      asset
        .get("filters")
        .reset([
          { filterType: "categorical", property: "year", values: [2019] },
        ]);
      expect([outline2019.show, outline2020.show]).to.deep.equal([true, false]);
    });

    it("styles a tileset once when a change to full opacity shows it", () => {
      const asset = new Cesium3DTileset({
        visible: false,
        opacity: 0.4,
        cesiumModel: {},
      });
      const appearanceChanged = sinon.spy();
      asset.on("appearanceChanged", appearanceChanged);

      asset.set({ opacity: 1, visible: true });

      expect(asset.get("opacity")).to.equal(0.996);
      expect(appearanceChanged.callCount).to.equal(1);
    });

    it("keeps a hidden tileset hidden when its filter changes", () => {
      const cesiumModel = {};
      const asset = new Cesium3DTileset({
        visible: true,
        opacity: 0.4,
        cesiumModel,
      });
      const filter = asset.get("filters").add({
        filterType: "categorical",
        property: "year",
        values: [2019],
      });

      asset.setVisibility(false);
      expect(cesiumModel.style.show.evaluate()).to.be.false;

      filter.set("values", []);
      expect(cesiumModel.style.show.evaluate()).to.be.false;
    });

    it("keeps tileset filters when the layer comes back into range", () => {
      const cesiumModel = { statistics: {} };
      const content = { tileset: cesiumModel };
      content.batchTable = new Cesium.Cesium3DTileBatchTable(content, 1, {
        year: [2019],
      });
      const feature = new Cesium.Cesium3DTileFeature(content, 0);
      const asset = new Cesium3DTileset({
        visible: true,
        minCameraHeight: 100,
        opacity: 0.4,
        cesiumModel,
        filters: [
          {
            filterType: "categorical",
            property: "year",
            allValues: [2019, 2020],
            values: [2020],
          },
        ],
      });

      asset.updateCameraHeight(100);
      asset.set("opacity", 0.5);
      const initialStyle = cesiumModel.style;
      expect(initialStyle.show.evaluate(feature)).to.be.false;

      asset.get("filters").at(0).set("values", [2019]);
      expect(cesiumModel.style).to.not.equal(initialStyle);
      expect(cesiumModel.style.show.evaluate(feature)).to.be.true;

      asset.updateCameraHeight(99);
      expect(cesiumModel.show).to.be.false;
      asset.updateCameraHeight(100);
      expect(cesiumModel.show).to.be.true;
      expect(cesiumModel.style.show.evaluate(feature)).to.be.true;
      expect(asset.get("filters").at(0).get("values")).to.deep.equal([2019]);
    });

    it("recolours tileset features by the new property and keeps filtered features hidden", () => {
      const cesiumModel = { statistics: {} };
      const content = { tileset: cesiumModel };
      content.batchTable = new Cesium.Cesium3DTileBatchTable(content, 1, {
        count: [25],
        percent_cover: [5],
        year: [2019],
      });
      const feature = new Cesium.Cesium3DTileFeature(content, 0);
      const asset = new Cesium3DTileset({
        cesiumModel,
        visible: false,
        opacity: 0.4,
        colorPalettes,
        filters: [{ property: "year", values: [2020] }],
      });
      asset.show();
      const read = sinon.spy(feature, "getProperty");
      expect(cesiumModel.style.color.evaluateColor(feature).blue).to.equal(
        0.25,
      );
      expect(read.args).to.deep.equal([["count"]]);
      read.resetHistory();

      asset.set("colorPalette", asset.get("colorPalettes")[1]);

      expect(cesiumModel.style.color.evaluateColor(feature)).to.deep.include({
        green: 0.5,
        blue: 0,
        alpha: 0.4,
      });
      expect(read.args).to.deep.equal([["percent_cover"]]);
      expect(cesiumModel.style.show.evaluate(feature)).to.be.false;
      asset.setVisibility(false);
      asset.set("colorPalette", asset.get("colorPalettes")[0]);
      expect(asset.isVisible()).to.be.false;
      expect(cesiumModel.style.show.evaluate()).to.be.false;
    });

    it("combines palette and layer opacity except for selected features", () => {
      const cesiumModel = { statistics: {} };
      const content = { tileset: cesiumModel };
      content.batchTable = new Cesium.Cesium3DTileBatchTable(content, 2, {
        year: [2019, 2020],
      });
      const feature = new Cesium.Cesium3DTileFeature(content, 0);
      const transparent = new Cesium.Cesium3DTileFeature(content, 1);
      const asset = new Cesium3DTileset({
        cesiumModel,
        opacity: 0.5,
        colorPalette: {
          property: "year",
          colors: [
            { value: 2019, color: "#17c0d366" },
            { value: 2020, color: "#ff000000" },
          ],
        },
      });
      const evaluate = asset.getColorFunction();
      expect(evaluate(feature).alpha).to.equal(0.2);
      expect(evaluate(transparent).alpha).to.equal(0);

      sinon.stub(asset, "featureIsSelected").withArgs(feature).returns(true);
      expect(evaluate(feature).alpha).to.equal(0.996);
    });

    it("reads only the tile properties that styling needs", () => {
      const cesiumModel = { statistics: {} };
      const content = { tileset: cesiumModel };
      content.batchTable = new Cesium.Cesium3DTileBatchTable(content, 1, {
        cover: ["forest"],
        date: ["2019-06-01"],
        name: ["Plot 1"],
      });
      const feature = new Cesium.Cesium3DTileFeature(content, 0);
      const asset = new Cesium3DTileset({
        visible: true,
        opacity: 0.4,
        cesiumModel,
        customProperties: {
          surveyYear: { type: "date", property: "date", format: "YYYY" },
        },
        colorPalette: {
          paletteType: "categorical",
          property: "cover",
          colors: [{ value: "forest", color: "#00ff00" }],
        },
        filters: [
          {
            filterType: "categorical",
            property: "surveyYear",
            allValues: ["2019", "2020"],
            values: ["2019"],
          },
        ],
      });
      asset.set("opacity", 0.5);
      const { color, show } = cesiumModel.style;
      const getProperty = sinon.spy(feature, "getProperty");

      const { red, green, blue } = asset.getColor({ cover: "forest" });
      expect(color.evaluateColor(feature)).to.deep.include({
        red,
        green,
        blue,
      });
      expect(getProperty.args).to.deep.equal([["cover"]]);

      getProperty.resetHistory();
      // The custom year is computed from its raw date
      expect(show.evaluate(feature)).to.be.true;
      expect(getProperty.args).to.deep.equal([["date"]]);
    });

    it("styles tile content that has no features", () => {
      const cesiumModel = {};
      const asset = new Cesium3DTileset({
        visible: true,
        opacity: 0.4,
        cesiumModel,
        customProperties: { region: { type: "string", value: "North" } },
        colorPalette: {
          paletteType: "continuous",
          property: "depth",
          colors: [
            { value: 0, color: "#0000ff" },
            { value: 10, color: "#ff0000" },
          ],
        },
        filters: [
          {
            filterType: "categorical",
            property: "region",
            allValues: ["North", "South"],
            values: ["North"],
          },
        ],
      });
      asset.set("opacity", 0.5);

      // Cesium styles featureless content without passing a feature
      const { color, show } = cesiumModel.style;
      const { red, green, blue } = asset.get("colorPalette").getDefaultColor();
      expect(color.evaluateColor(undefined)).to.deep.include({
        red,
        green,
        blue,
      });
      // Static custom properties don't describe a missing feature
      expect(show.evaluate(undefined)).to.be.false;
    });

    it("resumes entity events when styling fails", () => {
      const dataSource = new Cesium.CustomDataSource();
      dataSource.entities.add({ id: "outline" });
      const asset = new CesiumVectorData({
        visible: true,
        cesiumModel: dataSource,
      });
      sinon.stub(asset, "styleEntities").throws(new Error("Bad style"));
      const resumeEvents = sinon.spy(asset, "resumeEvents");

      asset.updateAppearance();

      expect(resumeEvents.calledOnce).to.be.true;
    });

    it("reads an unset CZML entity property as undefined", () => {
      const asset = new CesiumVectorData({ visible: false });
      const entity = new Cesium.Entity({ properties: { year: 2019 } });
      // Cesium keeps an unset property's name registered with no value
      entity.properties.year = undefined;

      expect(
        asset.getFieldsFromFeature(entity, ["year"], ["year"]),
      ).to.deep.equal({ year: undefined });
    });

    it("maps styling fields to the raw properties they need", () => {
      const asset = new Cesium3DTileset({
        visible: false,
        filters: [{ filterType: "categorical", property: "", values: ["a"] }],
        colorPalette: { property: "" },
        customProperties: {
          surveyYear: { type: "date", property: "", format: "YYYY" },
          region: { type: "string", value: "North" },
        },
      });

      // An empty string is a valid property name
      expect(asset.getFilterFields()).to.deep.equal([""]);
      expect(asset.getColorFields()).to.deep.equal([""]);
      expect(
        asset.getSourceFields(["surveyYear", "region", "depth", "date"]),
      ).to.deep.equal(["", "depth", "date"]);
    });

    it("restyles a tileset when filters are added or reset", () => {
      const cesiumModel = {};
      const asset = new Cesium3DTileset({
        visible: true,
        opacity: 0.4,
        cesiumModel,
      });
      const filters = asset.get("filters");

      filters.add({ filterType: "categorical", property: "year", values: [] });
      const filteredStyle = cesiumModel.style;
      expect(filteredStyle).to.be.instanceOf(Cesium.Cesium3DTileStyle);

      filters.reset();
      expect(cesiumModel.style).to.not.equal(filteredStyle);
      expect(cesiumModel.style.show.evaluate()).to.be.true;
    });
  });
});
