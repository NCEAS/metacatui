"use strict";

define(["cesium", "models/maps/assets/MapAsset"], (Cesium, MapAsset) => {
  const MODEL_TYPE = "CesiumImagery";
  const LOADING_STATUS = "loading";
  const PROVIDER_TYPES = {
    WMTS: "WebMapTileServiceImageryProvider",
    WMS: "WebMapServiceImageryProvider",
    TMS: "TileMapServiceImageryProvider",
    ION: "IonImageryProvider",
    OSM: "OpenStreetMapImageryProvider",
    BING: "BingMapsImageryProvider",
    NATURAL_EARTH: "NaturalEarthII",
    USGS: "USGSImageryTopo",
  };
  const OSM_DEFAULT_URL = "https://tile.openstreetmap.org/";
  const BING_DEFAULT_URL = "https://dev.virtualearth.net";
  const NATURAL_EARTH_TILE_PATH = "Assets/Textures/NaturalEarthII";
  const GEOGRAPHIC_TILING_SCHEME = "GeographicTilingScheme";
  const USGS_WMS = {
    url: "https://basemap.nationalmap.gov:443/arcgis/services/USGSImageryTopo/MapServer/WmsServer",
    layers: "0",
    format: "image/png",
  };
  const USGS_METADATA = {
    moreInfoLink:
      "https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryTopo/MapServer",
    attribution:
      "USGS The National Map: Orthoimagery and US Topo. Data refreshed January, 2022.",
    description:
      "USGS Imagery Topo is a tile cache base map of orthoimagery in The National Map and US Topo vectors visible to the 1:9,028 scale.",
    label: "USGS Imagery Topo",
  };
  const APPEARANCE_CHANGED = "appearanceChanged";
  const WMTS_TILE_PLACEHOLDERS = ["{TileMatrix}", "{TileCol}", "{TileRow}"];
  const WMTS_SUBDOMAIN_PLACEHOLDER = "{s}";
  const WMTS_KVP_REQUIRED_OPTIONS = ["layer", "style", "tileMatrixSetID"];
  const VALIDATION_FIELDS = {
    URL: "cesiumOptions.url",
    ION_ASSET_ID: "cesiumOptions.ionAssetId",
    LAYERS: "cesiumOptions.layers",
    RECTANGLE: "cesiumOptions.rectangle",
  };
  const IMAGERY_LOAD_ERROR = "The imagery provider could not load this layer.";
  const UNSUPPORTED_IMAGERY_TYPE_MESSAGE = "is not a supported imagery type.";
  const VALIDATION_MESSAGES = {
    WMTS_URL: "Enter a tile URL with {TileMatrix}, {TileCol}, and {TileRow}.",
    ION_ID: "Enter a Cesium Ion asset ID as a whole number greater than 0.",
    SERVICE_URL: "Enter the URL of the imagery service.",
    WMS_LAYERS:
      "Enter at least one layer name from the WMS service. Separate multiple names with commas.",
    RECTANGLE:
      "Enter all four coordinates in degrees, or leave all four blank. Longitudes must be between -180 and 180; latitudes between -90 and 90. South must be less than or equal to north.",
  };

  /**
   * @classdesc Loads image tiles from Cesium imagery providers, including
   * Cesium Ion and Bing Maps, and controls how they appear on the map.
   * @classcategory Models/Maps/Assets
   * @class CesiumImagery
   * @name CesiumImagery
   * @augments MapAsset
   * @since 2.18.0
   */
  const CesiumImagery = MapAsset.extend(
    /** @lends CesiumImagery.prototype */ {
      /**
       * The name of this type of model
       * @type {string}
       */
      type: MODEL_TYPE,

      /**
       * Options for the Cesium imagery provider. Pass any options supported by
       * the provider's constructor. See
       * {@link https://cesium.com/learn/cesiumjs/ref-doc/BingMapsImageryProvider.html#.ConstructorOptions}
       * and
       * {@link https://cesium.com/learn/cesiumjs/ref-doc/IonImageryProvider.html#.ConstructorOptions}.
       * @typedef {object} CesiumImagery#cesiumOptions
       * @property {string|number} ionAssetId The asset ID for Cesium Ion
       * imagery
       * @property {string|number} key The provider's access key. Bing Maps uses
       * `MetacatUI.AppConfig.bingMapsKey` when no key is set
       * @property {'GeographicTilingScheme'|'WebMercatorTilingScheme'} tilingScheme
       *  The tiling scheme to use. Unknown names use Web Mercator
       * @property {number[]} rectangle Optional imagery bounds in degrees,
       * ordered west, south, east, north
       */

      /**
       * Default attributes for CesiumImagery models
       * @name CesiumImagery#defaults
       * @augments MapAsset#defaults
       * @type {object}
       * @property {string} type The imagery provider name or preset. See
       * {@link https://cesium.com/learn/cesiumjs-learn/cesiumjs-imagery/#more-imagery-providers}
       * @property {Cesium.ImageryLayer|null} cesiumModel The Cesium layer, or
       * null before it loads. See
       * {@link https://cesium.com/learn/cesiumjs/ref-doc/ImageryLayer.html?classFilter=ImageryLayer}
       * and
       * {@link https://cesium.com/learn/cesiumjs/ref-doc/?classFilter=ImageryProvider}
       * @property {CesiumImagery#cesiumOptions} cesiumOptions The imagery
       * provider options
       */
      defaults() {
        return Object.assign(this.constructor.__super__.defaults(), {
          cesiumModel: null,
          cesiumOptions: {},
        });
      },

      /**
       * Load visible imagery and request its thumbnail when ready.
       * @param {MapConfig#MapAssetConfig} [assetConfig] The initial layer
       * config
       */
      initialize(assetConfig) {
        MapAsset.prototype.initialize.call(this, assetConfig);
        if (this.get("type") === PROVIDER_TYPES.USGS) {
          this.initUSGSImageryTopo(assetConfig);
        }
        this.createCesiumModelWhenVisible();
        this.getThumbnail();
      },

      /**
       * Return the layer config with the source as configured.
       * @returns {MapConfig#MapAssetConfig} A copy of the settings to save
       * @since 2.41.0
       */
      toConfig() {
        return {
          ...MapAsset.prototype.toConfig.call(this),
          type: this.get("type"),
          cesiumOptions: this.getCesiumOptions(),
        };
      },

      /**
       * Set default metadata for the USGS Imagery Topo asset.
       * @param {MapConfig#MapAssetConfig} [assetConfig] The initial layer
       * config
       */
      initUSGSImageryTopo(assetConfig = {}) {
        Object.entries(USGS_METADATA).forEach(([attribute, fallback]) => {
          if (!assetConfig[attribute]) this.set(attribute, fallback);
        });
      },

      /**
       * Load the imagery provider, or reuse the current layer if it exists.
       * @param {boolean} [recreate] Whether to replace an existing layer
       * @returns {Cesium.ImageryLayer|undefined} The existing layer if reused
       */
      createCesiumModel(recreate = false) {
        const layer = this.get("cesiumModel");
        if (!recreate && (layer || this.get("status") === LOADING_STATUS)) {
          return layer;
        }

        this.resetStatus();
        this.loadImageryLayer();
        return undefined;
      },

      /**
       * Create the imagery layer and report provider errors on the asset.
       * @returns {Promise<void>} Resolves when the load attempt finishes
       * @since 0.0.0
       */
      async loadImageryLayer() {
        // A replaced provider can still finish or fail after its replacement.
        const load = Symbol("imagery load");
        this.currentImageryLoad = load;
        try {
          const cesiumOptions = this.getCesiumOptions() || {};
          let type = this.get("type");

          if (type === PROVIDER_TYPES.NATURAL_EARTH) {
            type = PROVIDER_TYPES.TMS;
            cesiumOptions.url = Cesium.buildModuleUrl(NATURAL_EARTH_TILE_PATH);
          } else if (type === PROVIDER_TYPES.USGS) {
            type = PROVIDER_TYPES.WMS;
            cesiumOptions.url = USGS_WMS.url;
            cesiumOptions.layers = USGS_WMS.layers;
            cesiumOptions.parameters = {
              transparent: true,
              format: USGS_WMS.format,
            };
          } else if (type === PROVIDER_TYPES.BING) {
            cesiumOptions.url = cesiumOptions.url || BING_DEFAULT_URL;
            cesiumOptions.key =
              cesiumOptions.key || MetacatUI.AppConfig.bingMapsKey;
          } else if (type === PROVIDER_TYPES.ION) {
            cesiumOptions.assetId = Number(cesiumOptions.ionAssetId);
            delete cesiumOptions.ionAssetId;
            cesiumOptions.accessToken =
              cesiumOptions.cesiumToken ||
              MetacatUI.appModel.get("cesiumToken");
          } else if (type === PROVIDER_TYPES.OSM) {
            cesiumOptions.url = cesiumOptions.url || OSM_DEFAULT_URL;
          }
          if (cesiumOptions.tilingScheme) {
            cesiumOptions.tilingScheme =
              cesiumOptions.tilingScheme === GEOGRAPHIC_TILING_SCHEME
                ? new Cesium.GeographicTilingScheme()
                : new Cesium.WebMercatorTilingScheme();
          }

          if (cesiumOptions.rectangle) {
            cesiumOptions.rectangle = Cesium.Rectangle.fromDegrees(
              ...cesiumOptions.rectangle,
            );
          }

          const Provider = Cesium[type];
          if (typeof Provider !== "function") {
            this.setError(`${type} ${UNSUPPORTED_IMAGERY_TYPE_MESSAGE}`);
            return;
          }
          const provider = new Provider(cesiumOptions);
          // Keep already-ready imagery available on the widget's first render.
          if (!provider.ready) {
            await provider.readyPromise;
          }
          if (this.currentImageryLoad !== load) return;
          const layer = new Cesium.ImageryLayer(provider, {
            alpha: this.get("opacity"),
            show: this.isVisible(),
            saturation: this.get("saturation"),
          });
          layer.mapAssetModel = this;
          this.set("cesiumModel", layer);
          this.setReady();
        } catch (error) {
          if (this.currentImageryLoad === load) {
            this.setError(error?.message || error || IMAGERY_LOAD_ERROR);
          }
        }
      },

      /** Sync the Cesium layer's opacity and visibility with this asset */
      setListeners() {
        const appearanceEvent = MapAsset.OPACITY_OR_VISIBILITY_CHANGED;
        this.off(appearanceEvent, this.updateLayerAppearance);
        this.on(appearanceEvent, this.updateLayerAppearance);
      },

      /**
       * Apply appearance changes to the current layer and request a map render.
       * @since 0.0.0
       */
      updateLayerAppearance() {
        const layer = this.get("cesiumModel");
        if (!layer) return;
        layer.alpha = this.get("opacity");
        layer.show = this.isVisible();
        this.trigger(APPEARANCE_CHANGED);
      },

      /**
       * Check if the layer is shown in the scene and has a drawable tile.
       * @param {Cesium.Scene} scene The scene where this imagery is drawn
       * @returns {boolean} Whether the layer is shown and ready to draw
       * @since 2.41.0
       */
      isDisplayReadyInScene(scene) {
        const imageryLayer = this.get("cesiumModel");
        if (
          !imageryLayer?.show ||
          !scene?.imageryLayers?.contains(imageryLayer)
        ) {
          return false;
        }

        const imageryCache = imageryLayer._imageryCache;
        if (!imageryCache || typeof imageryCache !== "object") {
          return false;
        }

        const imageryState = Cesium.ImageryState;
        return Object.values(imageryCache).some(
          (entry) =>
            entry?.state === imageryState.READY ||
            entry?.state === imageryState.TEXTURE_LOADED,
        );
      },

      /**
       * Count tile requests until their promises settle. Cesium can leave
       * abandoned tiles marked as loading in its cache.
       * @param {Cesium.ImageryProvider} provider The provider to wrap
       * @param {Function} onPendingCountChange Receives the pending request
       * count each time it changes
       * @returns {Function} Restores the original `requestImage` method
       * @since 2.41.0
       */
      wrapRequestImageForPendingCount(provider, onPendingCountChange) {
        if (!provider || typeof provider.requestImage !== "function") {
          return () => {};
        }

        const originalRequestImage = provider.requestImage;
        let pendingCount = 0;
        let isUnwrapped = false;

        const onSettled = () => {
          if (isUnwrapped) return;
          pendingCount -= 1;
          onPendingCountChange(pendingCount);
        };

        const requestImage = (...args) => {
          const result = originalRequestImage.apply(provider, args);
          if (!isUnwrapped && typeof result?.then === "function") {
            pendingCount += 1;
            onPendingCountChange(pendingCount);
            result.then(onSettled, onSettled);
          }
          return result;
        };
        Object.assign(provider, { requestImage });

        return function unwrap() {
          isUnwrapped = true;
          if (provider.requestImage === requestImage) {
            Object.assign(provider, { requestImage: originalRequestImage });
          }
        };
      },

      /**
       * Set `displayReady` when the first tile can draw. Keep `tilesLoading` up
       * to date as panning or zooming requests more tiles.
       * @param {object} context The map view context
       * @param {Cesium.Scene} context.scene The scene where imagery is drawn
       * @since 2.41.0
       */
      startLoadingStateTracking(context) {
        const scene = context?.scene;
        this.stopLoadingStateTracking();

        const imageryLayer = this.get("cesiumModel");
        if (!scene || !imageryLayer) {
          return;
        }

        this.set("tilesLoading", false);

        let isCanceled = false;
        const unwrapRequestImage = this.wrapRequestImageForPendingCount(
          imageryLayer.imageryProvider,
          (pendingCount) => this.set("tilesLoading", pendingCount > 0),
        );
        let removePostRenderListener;
        const cleanupListeners = () => {
          if (isCanceled) return;
          isCanceled = true;
          removePostRenderListener();
          unwrapRequestImage();
          this.loadingStateTrackerCancel = null;
        };

        const checkDisplayReady = () => {
          if (isCanceled) {
            return;
          }
          if (this.get("status") === "error") {
            this.set("tilesLoading", false);
            cleanupListeners();
            return;
          }
          if (
            this.get("displayReady") !== true &&
            this.isDisplayReadyInScene(scene)
          ) {
            this.set("displayReady", true);
          }
        };

        removePostRenderListener =
          scene.postRender.addEventListener(checkDisplayReady);
        this.loadingStateTrackerCancel = cleanupListeners;

        checkDisplayReady();
      },

      /**
       * Stop watching for drawable tiles and pending tile requests.
       * @since 2.41.0
       */
      stopLoadingStateTracking() {
        this.loadingStateTrackerCancel?.();
        this.set("tilesLoading", null);
      },

      /**
       * Load the imagery provider so Zoom can use its rectangle.
       * @since 0.0.0
       */
      loadZoomExtent() {
        this.createCesiumModel();
      },

      /**
       * Use the provider's bounds before the imagery is on the map.
       * @returns {Cesium.Rectangle} The imagery extent
       * @since 0.0.0
       */
      getZoomBounds() {
        return this.get("cesiumModel").imageryProvider.rectangle;
      },

      /**
       * Get the sphere the map can zoom to for the full imagery extent.
       * @returns {Promise<Cesium.BoundingSphere>} The imagery bounds when ready
       */
      getBoundingSphere() {
        return this.whenReady()
          .then((model) => model.get("cesiumModel").getViewableRectangle())
          .then((rectangle) =>
            Cesium.BoundingSphere.fromRectangle3D(rectangle),
          );
      },

      /**
       * Use the centre tile at the provider's minimum level as the thumbnail.
       * @returns {Promise<void>} Resolves after the request, or immediately if
       * the provider is still loading
       */
      async getThumbnail() {
        if (this.get("status") !== "ready") {
          this.once("change:status", this.getThumbnail);
          return;
        }

        const layer = this.get("cesiumModel");
        let thumbnail;
        try {
          const provider = layer.imageryProvider;
          const rectangle = await layer.getViewableRectangle();
          if (!rectangle) return;

          const level = provider.minimumLevel;
          const tile = provider.tilingScheme.positionToTileXY(
            Cesium.Rectangle.center(rectangle),
            level,
          );
          if (!tile) return;

          const image = await provider.requestImage(tile.x, tile.y, level);
          if (!image || this.get("cesiumModel") !== layer) return;
          if (image.blob) {
            thumbnail = URL.createObjectURL(image.blob);
          } else if (
            typeof ImageBitmap !== "undefined" &&
            image instanceof ImageBitmap
          ) {
            thumbnail = this.getDataUriFromBitmap(image);
          }
        } catch {
          // The layer can still draw if its preview tile fails to load or
          // convert.
          return;
        }
        if (thumbnail) this.set("thumbnail", thumbnail);
      },

      /**
       * Convert a Cesium tile bitmap to a thumbnail.
       * @param {ImageBitmap} imageBitmap The tile to convert
       * @returns {string} The thumbnail's data URI
       */
      getDataUriFromBitmap(imageBitmap) {
        const canvas = document.createElement("canvas");
        canvas.width = imageBitmap.width;
        canvas.height = imageBitmap.height;
        const ctx = canvas.getContext("2d");
        // Flip the bitmap so Natural Earth II tiles appear upright.
        ctx.translate(0, imageBitmap.height);
        ctx.scale(1, -1);
        ctx.drawImage(imageBitmap, 0, 0);
        return canvas.toDataURL();
      },

      /**
       * Validate candidate imagery source options without changing them.
       * @param {object} attrs The candidate model attributes
       * @returns {object|undefined} Field messages, or no error when valid
       * @since 2.41.0
       */
      validate(attrs) {
        const source = attrs.cesiumOptions || {};
        const errors = {};

        if (attrs.type === PROVIDER_TYPES.WMTS) {
          const isTileTemplate =
            typeof source.url === "string" &&
            WMTS_TILE_PLACEHOLDERS.every((placeholder) =>
              source.url.includes(placeholder),
            );
          const isKvpService =
            typeof source.url === "string" &&
            source.url.trim() &&
            // Cesium also supports a single {s} subdomain token in KVP URLs.
            !source.url.replace(WMTS_SUBDOMAIN_PLACEHOLDER, "").includes("{") &&
            WMTS_KVP_REQUIRED_OPTIONS.every(
              (key) => typeof source[key] === "string",
            );
          if (!isTileTemplate && !isKvpService) {
            errors[VALIDATION_FIELDS.URL] = VALIDATION_MESSAGES.WMTS_URL;
          }
        }

        if (attrs.type === PROVIDER_TYPES.ION) {
          const id =
            typeof source.ionAssetId === "number" ||
            typeof source.ionAssetId === "string"
              ? Number(source.ionAssetId)
              : NaN;
          if (!Number.isInteger(id) || id <= 0) {
            errors[VALIDATION_FIELDS.ION_ASSET_ID] = VALIDATION_MESSAGES.ION_ID;
          }
        }

        const url =
          attrs.type === PROVIDER_TYPES.BING
            ? source.url || BING_DEFAULT_URL
            : source.url;
        if (
          [
            PROVIDER_TYPES.WMS,
            PROVIDER_TYPES.TMS,
            PROVIDER_TYPES.BING,
          ].includes(attrs.type) &&
          (typeof url !== "string" || !url.trim())
        ) {
          errors[VALIDATION_FIELDS.URL] = VALIDATION_MESSAGES.SERVICE_URL;
        }

        if (
          attrs.type === PROVIDER_TYPES.WMS &&
          (typeof source.layers !== "string" || !source.layers.trim())
        ) {
          errors[VALIDATION_FIELDS.LAYERS] = VALIDATION_MESSAGES.WMS_LAYERS;
        }

        if (source.rectangle !== undefined && !this.getZoomRectangle(source)) {
          errors[VALIDATION_FIELDS.RECTANGLE] = VALIDATION_MESSAGES.RECTANGLE;
        }

        return Object.keys(errors).length ? errors : undefined;
      },
    },
  );

  /**
   * Imagery source type identifiers shared by the model and editor.
   * @type {Object<string, string>}
   * @since 2.41.0
   */
  CesiumImagery.PROVIDER_TYPES = PROVIDER_TYPES;

  /**
   * Standard OpenStreetMap tile server URL shared by the model and editor.
   * @type {string}
   * @since 2.41.0
   */
  CesiumImagery.OSM_DEFAULT_URL = OSM_DEFAULT_URL;

  /**
   * Standard Bing Maps service URL shared by the model and editor.
   * @type {string}
   * @since 2.41.0
   */
  CesiumImagery.BING_DEFAULT_URL = BING_DEFAULT_URL;

  return CesiumImagery;
});
