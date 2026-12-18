define([
  "models/maps/assets/MapAsset",
  "models/maps/assets/CesiumImagery",
  "models/maps/assets/CesiumVectorData",
  "models/maps/assets/Cesium3DTileset",
  "common/IconUtilities",
  "cesium",
], (
  MapAsset,
  CesiumImagery,
  CesiumVectorData,
  Cesium3DTileset,
  IconUtilities,
  Cesium,
) => {
  const expect = chai.expect;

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

      expect(config.icon).to.contain('viewBox="0 0 448 512"');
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

  describe("MapAsset getProviderCredit", () => {
    it("returns the imagery provider's credit, or an empty string", () => {
      const credited = new MapAsset({
        cesiumModel: { imageryProvider: { credit: { html: "<b>Credit</b>" } } },
      });
      expect(credited.getProviderCredit()).to.equal("<b>Credit</b>");
      expect(new MapAsset({}).getProviderCredit()).to.equal("");
      expect(
        new MapAsset({
          cesiumModel: { imageryProvider: {} },
        }).getProviderCredit(),
      ).to.equal("");
    });
  });

  describe("MapAsset visibility", () => {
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
  });
});
