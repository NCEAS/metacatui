"use strict";

define([
  "underscore",
  "backbone",
  "models/maps/AssetColorPalette",
  "collections/maps/VectorFilters",
  "common/EventLog",
  "common/IconUtilities",
  `${MetacatUI.root}/components/dayjs.min.js`,
], (
  _,
  Backbone,
  AssetColorPalette,
  VectorFilters,
  EventLog,
  IconUtilities,
  dayjs,
) => {
  const TERRAIN_MODEL_TYPE = "CesiumTerrain";
  const ERROR_STATUS = "error";
  // Cesium can report a height a few micrometres below the target.
  const HEIGHT_TOLERANCE_METERS = 1e-5;
  const ZOOM_RANGE_STATUS = {
    PENDING: "pending",
    TOO_LOW: "tooLow",
    TOO_HIGH: "tooHigh",
  };
  const ZOOM_RANGE_ERRORS = {
    INVALID_HEIGHT:
      "Invalid zoom range. Camera heights must be numbers in metres.",
    INVALID_ORDER:
      "Invalid zoom range. The minimum camera height must be less than the maximum camera height.",
  };
  const OPACITY_OR_VISIBILITY_CHANGED = "opacityOrVisibilityChanged";
  const LOAD_EVENTS =
    "change:visible change:zoomRangeStatus parentVisibilityChanged";
  const INVALID_PALETTES_WARNING =
    "Ignored colorPalettes. Supply a non-empty array with a distinct property for each palette.";

  // These settings stay the same while someone uses the map. Read them from
  // the model so changes to a label or link appear in the saved config.
  const CONFIG_FIELDS_FROM_MODEL = [
    "label",
    "layerId",
    "minCameraHeight",
    "maxCameraHeight",
    "description",
    "attribution",
    "moreInfoLink",
    "downloadLink",
    "id",
    "featureTemplate",
    "customProperties",
    "notification",
    "hideInLayerList",
    "showOpacitySlider",
    "showLabels",
    "maxGeoHashes",
  ];

  // Some settings change when the map loads or when someone uses it. Keep the
  // config values so saving uses the original name, icon ID, and chosen settings.
  const CONFIG_FIELDS_FROM_INPUT = [
    "type",
    "cesiumOptions",
    "icon",
    "colorPalette",
    "colorPalettes",
    "filters",
    "opacity",
    "saturation",
    "visible",
    "configuredVisibility",
    "outlineColor",
    "highlightColor",
    "clickFeatureAction",
  ];

  /**
   * Each Color by choice needs a distinct property to match its filter and legend.
   * @param {MapConfig#ColorPaletteConfig[]} [palettes] Configured palettes
   * @returns {boolean} Whether the layer can use the configured choices
   */
  function hasDistinctPaletteProperties(palettes) {
    if (!Array.isArray(palettes) || !palettes.length) return false;
    const properties = palettes.map((palette) => palette?.property);
    return (
      properties.every((name) => typeof name === "string" && name.trim()) &&
      new Set(properties).size === properties.length
    );
  }

  /**
   * @classdesc A MapAsset Model comprises information required to fetch source data for
   * some asset or resource that is displayed in a map, such as imagery (raster) tiles,
   * vector data, a 3D tileset, or a terrain model. This model also contains metadata
   * about the source data, like an attribution and a description. It represents the
   * most generic type of asset, and can be extended to support specific assets that are
   * compatible with a given map widget.
   *
   * A layer at 0% opacity is always hidden, so `set("visible", true)` has no
   * effect on it. Use {@link MapAsset#show} or {@link MapAsset#setVisibility}
   * to show or hide a layer.
   * @classcategory Models/Maps/Assets
   * @class MapAsset
   * @name MapAsset
   * @augments Backbone.Model
   * @since 2.18.0
   * @class
   */
  const MapAsset = Backbone.Model.extend(
    /** @lends MapAsset.prototype */ {
      /**
       * The name of this type of model
       * @type {string}
       */
      type: "MapAsset",

      /**
       * Use layerId as Backbone identity; id remains the DataONE package ID.
       * @type {string}
       * @since 2.41.0
       */
      idAttribute: "layerId",

      /**
       * Default attributes for MapAsset models
       * @name MapAsset#defaults
       * @type {object}
       * @property {('Cesium3DTileset'|'BingMapsImageryProvider'|'IonImageryProvider'|'WebMapTileServiceImageryProvider'|'TileMapServiceImageryProvider'|'CesiumTerrainProvider')} type
       * The format of the data. Must be one of the supported types.
       * @property {string} label A user friendly name for this asset, to be displayed
       * in a map.
       * @property {string} [layerId] A unique layer identifier, preserved in the
       * saved map config. The map editor assigns one when missing.
       * @property {string} [icon] Lists without categories show the layer type's
       * default SVG beside the name until a custom icon loads.
       * @property {string} [description = ''] A brief description about the asset, e.g.
       * which area it covers, the resolution, etc.
       * @property {string} [attribution = ''] A credit or attribution to display along
       * with this map resource.
       * @property {string} [moreInfoLink = ''] A link to show in a map where a user can
       * find more information about this resource.
       * @property {string} [downloadLink = ''] A link to show in a map where a user can
       * go to download the source data.
       * @property {string} [id = ''] If this asset's data is archived in a DataONE
       * repository, the ID of the data package.
       * @property {boolean} [selected = false] Set to true when this asset has been
       * selected by the user in the layer list.
       * @property {number} [opacity = 1] A number between 0 and 1 indicating the
       * opacity of the layer on the map, with 0 representing fully transparent and 1
       * representing fully opaque. This applies to raster (imagery) and vector assets,
       * not to terrain assets.
       * @property {number} [saturation = 1] A number that indicates the saturation of
       * the layer on the map. Less than 1.0 reduces the saturation while greater than
       * 1.0 increases it. This applies to raster (imagery) only.
       * @property {boolean} [visible = true] Whether the layer is switched on,
       * regardless of camera height.
       * @property {'pending'|'tooHigh'|'tooLow'|null} [zoomRangeStatus] Why
       * the camera height hides the layer, or null when it's in range.
       * @property {boolean} [loadingZoomExtent] Whether Zoom is waiting for
       * the layer's bounds.
       * @property {boolean} [configuredVisibility = true] Tracks the original
       * visibility value according to the portal configuration and ignoring any
       * search query parameters in the URL which can affect the layer's initial
       * visibility.
       * @property {AssetColorPalette} [colorPalette] The color or colors mapped to
       * attributes of this asset. This applies to raster/imagery and vector assets. For
       * imagery, the colorPalette will be used to create a legend. For vector assets
       * (e.g. 3Dtilesets), it will also be used to style the features.
       * @property {AssetColorPalette[]} [colorPalettes] Ordered Color by choices.
       * The active model is stored in colorPalette.
       * @property {MapConfig#FeatureTemplate} [featureTemplate] Configuration for
       * content and layout of the Feature Info panel - the panel that shows information
       * about a selected feature from a vector asset ({@link FeatureInfoView}).
       * @property {Cesium.Entity|Cesium.Cesium3DTilesetFeature} [featureType] For vector
       * and 3d tileset assets, the object type that cesium uses to represent features
       * from the asset. Null for imagery and terrain assets.
       * @property {MapConfig#CustomProperties} [customProperties] Configuration that
       * allows for the definition of custom feature properties, potentially based on
       * other properties. For example, a custom property could be a formatted version
       * of an existing date property.
       * @property {MapConfig#Notification} [notification] A custom badge and message to
       * display about the layer in the Layer list. For example, this could highlight
       * the layer if it is new, give a warning if they layer is under development, etc.
       * @property {'loading'|'ready'|'error'|null} [status = null] Set to
       * 'loading' while the resource is being requested, 'ready' when it can
       * be rendered in a map view, and 'error' when the asset is not
       * supported or there was a problem requesting the resource.
       * @property {string} [statusDetails = null] Any further details about the status,
       * especially when there was an error.
       * @property {boolean} [hideInLayerList = false] Set to true to hide this asset
       * from the layer list.
       * @property {boolean} [hideInLegend = false] Set to true to hide this asset
       * from the map legend without hiding it on the map.
       * @property {boolean} [showOpacitySlider = true] Set to true to show opacity slider
       * for the layer.
       * @property {"showDetails"|"zoom"} [clickFeatureAction = null] The action to take when a user clicks on a feature on the layer. The
       * available options are "showDetails" (show the feature details in the
       * sidebar) or "zoom" (zoom to the feature's location).
       * @property {boolean} [renderAboveOtherLayers = false] Set to true to
       * keep this layer's vector data rendered above all other vector layers
       * on the map, e.g. for a layer that a user is actively drawing on.
       */
      defaults() {
        return {
          type: "",
          label: "",
          icon: '<svg xmlns="http://www.w3.org/2000/svg" fill="currentColor" viewBox="0 0 24 24"><path d="m3.2 7.3 8.6 4.6a.5.5 0 0 0 .4 0l8.6-4.6a.4.4 0 0 0 0-.8L12.1 3a.5.5 0 0 0-.4 0L3.3 6.5a.4.4 0 0 0 0 .8Z"></path><path d="M20.7 10.7 19 9.9l-6.7 3.6a.5.5 0 0 1-.4 0L5 9.9l-1.8.8a.5.5 0 0 0 0 .8l8.5 5a.5.5 0 0 0 .5 0l8.5-5a.5.5 0 0 0 0-.8Z"></path><path d="m20.7 15.1-1.5-.7-7 3.8a.5.5 0 0 1-.4 0l-7-3.8-1.5.7a.5.5 0 0 0 0 .9l8.5 5a.5.5 0 0 0 .5 0l8.5-5a.5.5 0 0 0 0-.9Z"></path></svg>',
          description: "",
          attribution: "",
          moreInfoLink: "",
          downloadLink: "",
          selected: false,
          opacity: 1,
          saturation: 1,
          visible: true,
          zoomRangeStatus: null,
          loadingZoomExtent: false,
          configuredVisibility: true,
          colorPalette: null,
          customProperties: {},
          featureTemplate: {},
          featureType: null,
          notification: {},
          status: null,
          statusDetails: null,
          displayReady: null,
          // Whether this layer currently has pending tile requests/processing
          // (network or GPU work in flight). Null for asset types that don't
          // track this (e.g. vector data), which fall back to displayReady.
          tilesLoading: null,
          hideInLayerList: false,
          hideInLegend: false,
          showOpacitySlider: true,
          clickFeatureAction: null,
          renderAboveOtherLayers: false,
        };
      },

      /**
       * The source of a specific asset (i.e. layer or terrain data) to show on the map,
       * as well as metadata and display properties of the asset. Some properties listed
       * here do not apply to all asset types, but this is specified in the property
       * description.
       * @typedef {object} MapAssetConfig
       * @name MapConfig#MapAssetConfig
       * @property {('Cesium3DTileset'|'BingMapsImageryProvider'|'IonImageryProvider'|'WebMapTileServiceImageryProvider'|'WebMapServiceImageryProvider'|'TileMapServiceImageryProvider'|'NaturalEarthII'|'CesiumTerrainProvider'|'GeoJsonDataSource'|'USGSImageryTopo'|'OpenStreetMapImageryProvider')} type -
       * A string indicating the format of the data. Some of these types correspond
       * directly to Cesium classes. The NaturalEarthII type is a special imagery layer
       * that automatically sets the cesiumOptions to load the Natural Earth II imagery
       * that is shipped with Cesium/MetacatUI. If this type is set, then no other
       * cesiumOptions are required. The same is true for USGSImageryTopo, which pulls
       * imagery directly from USGS.
       * @property {(Cesium3DTileset#cesiumOptions|CesiumImagery#cesiumOptions|CesiumTerrain#cesiumOptions|CesiumVectorData#cesiumOptions)} [cesiumOptions] -
       * For MapAssets that are configured for Cesium, like
       * Cesium3DTilesets, an object with options to pass to the Cesium constructor
       * function that creates the Cesium model. Options are specific to each type of
       * asset. For details, see documentation for each of the types.
       * @property {number[]} [cesiumOptions.rectangle] West, south, east and
       * north in degrees. For layers with zoom limits, Zoom can use these
       * bounds before the data loads. They also limit the imagery extent.
       * @property {string} label - A user friendly name for this asset, to be displayed
       * in a map.
       * @property {string} [layerId] A unique layer identifier, preserved in the
       * saved map config. The map editor assigns one when missing.
       * @property {string} [icon] An SVG string or the PID of an SVG data object.
       * The icon appears beside the layer name in lists without categories.
       * Use a viewBox instead of fixed dimensions and omit fills, borders and
       * styles so the map CSS can colour the icon.
       * @property {number} [opacity=1] - A number between 0 and 1 indicating the
       * opacity of the layer on the map, with 0 representing fully transparent and 1
       * representing fully opaque. This applies to raster (imagery) and vector assets,
       * not to terrain assets.
       * @property {number} [saturation=1] - A number that indicates the saturation of
       * the layer on the map. Less than 1.0 reduces the saturation while greater than
       * 1.0 increases it. This applies to raster (imagery) only.
       * @property {boolean} [visible=true] Whether the layer starts switched on.
       * @property {number} [minCameraHeight] Inclusive minimum camera height
       * in metres. Omit for no lower limit.
       * @property {number} [maxCameraHeight] Exclusive maximum camera height
       * in metres. Omit for no upper limit. When both limits are set, the
       * maximum must be greater than the minimum.
       * @property {string} [description] - A brief description about the asset, e.g.
       * which area it covers, the resolution, etc.
       * @property {string} [attribution] A credit or attribution to display along with
       * this asset.
       * @property {string} [moreInfoLink] A complete URL used to create a link to show
       * in a map where a user can find more information about this resource.
       * @property {string} [downloadLink]  A complete URL used to show a link in a map
       * where a user can go to download the source data.
       * @property {string} [id] If this asset's data is archived in a DataONE
       * repository, the ID of the data package.
       * @property {MapConfig#ColorPaletteConfig} [colorPalette] The color or colors
       * mapped to attributes of this asset. This applies to raster/imagery and vector
       * assets. For imagery, the colorPalette will be used to create a legend. For
       * vector assets (e.g. 3Dtilesets), it will also be used to style the features.
       * @property {MapConfig#ColorPaletteConfig[]} [colorPalettes] Ordered palettes,
       * one per property. The first overrides colorPalette on load. Multiple
       * entries enable Color by in Layer Details.
       * @property {MapConfig#FeatureTemplate} [featureTemplate] Configuration for the
       * content and layout of the Feature Info panel ({@link FeatureInfoView}) - the
       * panel that shows information about a selected feature from a vector asset. If
       * no feature template is set, then the default table layout is used.
       * @property {MapConfig#CustomProperties} [customProperties] Definitions of custom
       * properties of features, potentially based on existing properties. For example,
       * a custom property could be a formatted version of another date property. These
       * custom properties can be used in the filters, colorPalette, or featureTemplate.
       * So far, custom strings and formatted dates are supported. Eventually, the
       * custom properties may be expanded to support formatted numbers and booleans.
       * @property {(MapConfig#VectorFilterConfig|MapConfig#VectorFilterConfig[])} [filters]
       * A single filter or an array of filters that determine which features to show.
       * @property {MapConfig#Notification} [notification] A custom badge and message to
       * display about the layer in the Layer list. For example, this could highlight
       * the layer if it is new, give a warning if they layer is under development, etc.
       * @property {boolean} [hideInLayerList] - Set to true to hide this asset from the
       * layer list.
       * @property {boolean} [hideInLegend] - Set to true to hide this asset from the
       * legend.
       */

      /**
       * A feature template configures the format and content of information displayed
       * in the Feature Info panel ({@link FeatureInfoView}). The Feature Info panel is
       * displayed in a map when a user clicks on a vector feature in a map.
       * @typedef {object} FeatureTemplate
       * @name MapConfig#FeatureTemplate
       * @since 2.19.0
       * @property {'story'|'table'} [template='table'] The name/ID of the template to
       * use. This must match the name of one of the templates available in
       * {@link FeatureInfoView#contentTemplates}.
       * @property {string} [label] Sets which of the feature properties to use as the
       * title for the FeatureInfoView. The string must exactly match the key for a
       * property that exists in the feature.
       * @property {MapConfig#StoryTemplateOptions} [options] A list of key-value pairs
       * that map the template variable to a property/attribute of the the feature. Keys
       * are the template variable names and values are the names of properties in the
       * feature. Template variable names are specific to each template. Currently only
       * the 'story' template allows variables. These are specified in the
       * {@link FeatureInfoView#contentTemplates}.
       * @example
       * // Use the "story" template, which shows a secondary title, image, description,
       * // and link.
       * {
       *   "template": "story",
       *   "label": "title",
       *   "options": {
       *     "subtitle": "formattedDate",
       *     "description": "summary",
       *     "thumbnail": "imageSrc",
       *     "url": "newsLink",
       *     "urlText": "newsTitle",
       *   }
       * }
       * @example
       * // Use the default template (a table), but use the "forestName" attribute for
       * // the FeatureInfo panel label
       * {
       *   "label": "forestName"
       * }
       */

      /**
       * An object that maps template variable to feature properties for the "story"
       * template.
       * @typedef {object} StoryTemplateOptions
       * @name MapConfig#StoryTemplateOptions
       * @since 2.19.0
       * @property {string} subtitle The name of a feature property to use for a
       * secondary title in the template
       * @property {string} description The name of a feature property that contains a
       * brief summary or description of the feature; displayed as a paragraph.
       * @property {string} thumbnail The name of a feature property that contains a URL
       * for an image. Displayed as a thumbnail next to the description.
       * @property {string} url The name of a feature property with a URL to use to
       * create a link (e.g. to learn more information about the given feature)
       * @property {string} urlText The name of a feature property that has text to
       * display for the url. Defaults to 'Read More' if none is set.
       */

      /**
       * An object where the keys indicate the name/ID of the new custom property to
       * create, and the values are an object that defines the new property.
       * @typedef {{string: (MapConfig#CustomDateProperty|MapConfig#CustomStringProperty)}} CustomProperties
       * @name MapConfig#CustomProperties
       * @since 2.19.0
       * @example
       * {
       *   "year": {
       *     "type": "date",
       *     "property": "dateTime",
       *     "format": "YYYY",
       *   },
       *   "urlText": {
       *     "type": "string",
       *     "value": "Click here to learn more about this feature"
       *   }
       * }
       */

      /**
       * An object that defines a formatted date to use as a property in a feature. Used
       * in the {@link MapConfig#CustomProperties} object.
       * @typedef {object} CustomDateProperty
       * @name MapConfig#CustomDateProperty
       * @since 2.19.0
       * @property {'date'} type Must be set to 'date' to indicate that this is a custom
       * date property
       * @property {string} property The name/ID of the existing date property to format
       * @property {string} format A string that indicates the new format to use.
       * Follows the syntax used by Day.JS, see
       * {@link https://day.js.org/docs/en/display/format}
       */

      /**
       * An object that defines a custom string to use as a property in a feature. Used
       * in the {@link MapConfig#CustomProperties} object.
       * @typedef {object} CustomStringProperty
       * @name MapConfig#CustomStringProperty
       * @since 2.19.0
       * @property {'string'} type Must be set to 'string' to indicate that this is a
       * custom string property
       * @property {string} value The new string to use. So far only static strings are
       * available. In the future, templates that include other properties may be
       * supported.
       */

      /**
       * A notification displays a badge in the {@link LayerListView} and a message in
       * the {@link LayerDetailsView}. This is useful for indicating some special status
       * of the layer: "new", "under development", etc.
       * @typedef {object} Notification
       * @name MapConfig#Notification
       * @since 2.22.0
       * @property {'yellow'|'green'|'blue'|'contrast'} [style] - The badge and message
       * color. If none is set, then notification elements will be similar to the
       * background colour (subtle).
       * @property {string} badge - The text to display in the badge element next to the
       * layer label in the list. This badge should be as few characters as possible.
       * @property {string} message - A longer message to display explaining the status.
       */

      /**
       * Executed when a new MapAsset model is created.
       * @param {MapConfig#MapAssetConfig} [assetConfig] The initial values of the
       * attributes, which will be set on the model.
       */
      initialize(assetConfig) {
        const model = this;
        this.compoundLayer = this.collection?.compoundLayer;

        const assetConfigCopy =
          !assetConfig || typeof assetConfig !== "object" ? {} : assetConfig;

        const { colorPalette, colorPalettes, filters } = assetConfigCopy;
        const hasPaletteChoices = hasDistinctPaletteProperties(colorPalettes);
        if (colorPalettes !== undefined && !hasPaletteChoices) {
          this.unset("colorPalettes");
          new EventLog().consoleLog(
            INVALID_PALETTES_WARNING,
            this.get("label"),
            "warning",
          );
        }

        const defaults = this.defaults();
        // Don't save a vector layer's default palette alongside the choices.
        if (hasPaletteChoices && colorPalette === undefined) {
          delete defaults.colorPalette;
        }

        const configValues = {};
        CONFIG_FIELDS_FROM_INPUT.forEach((field) => {
          // Type may be normalized, and the URL may override live visibility.
          // A saved default icon would appear as a custom icon on reload.
          const defaultValue =
            field === "type" ||
            field === "icon" ||
            field === "visible" ||
            field === "configuredVisibility"
              ? undefined
              : defaults[field];
          const inputValue = assetConfigCopy[field];
          const value = inputValue === undefined ? defaultValue : inputValue;

          // Null is needed only when it overrides a non-null default.
          if (value == null && defaultValue == null) return;

          if (
            inputValue === undefined &&
            (field === "outlineColor" || field === "highlightColor") &&
            value instanceof Backbone.Model
          ) {
            configValues[field] = value.get("color");
          } else {
            configValues[field] = value;
          }
        });
        this._configValues = JSON.parse(JSON.stringify(configValues));

        if (hasPaletteChoices) {
          const palettes = colorPalettes.map(
            (config) => new AssetColorPalette(config),
          );
          this.set({ colorPalettes: palettes, colorPalette: palettes[0] });
        } else if (colorPalette) {
          this.set("colorPalette", new AssetColorPalette(colorPalette));
        }

        if (filters && !(filters instanceof VectorFilters)) {
          this.set("filters", new VectorFilters(filters, { layer: this }));
        }

        // Fetch the icon, if there is one
        if (assetConfigCopy.icon) {
          try {
            if (IconUtilities.isSVG(assetConfigCopy.icon)) {
              model.updateIcon(assetConfigCopy.icon);
            } else {
              model.set("iconStatus", "fetching");
              // If the string is not an SVG then assume it is a PID and try to fetch
              // the SVG file.
              IconUtilities.fetchIcon(assetConfigCopy.icon).then((icon) =>
                model.updateIcon(icon),
              );
            }
          } catch (error) {
            model.set("iconStatus", "error");
          }
        }

        // Use on() so stopListening() leaves the error listener in place.
        this.on("change:status", (_model, status) => {
          if (status === "error") this.handleError();
        });

        // Check the zoom limits before the layer starts loading.
        const min = this.get("minCameraHeight");
        const max = this.get("maxCameraHeight");
        if (
          (min != null && !Number.isFinite(min)) ||
          (max != null && !Number.isFinite(max))
        ) {
          this.setError(ZOOM_RANGE_ERRORS.INVALID_HEIGHT);
        } else if (min != null && max != null && min >= max) {
          this.setError(ZOOM_RANGE_ERRORS.INVALID_ORDER);
        } else if (this.hasZoomRange()) {
          this.set("zoomRangeStatus", ZOOM_RANGE_STATUS.PENDING);
        }

        // Flush once after the attribute listeners, including any nested writes.
        let appearanceNeedsUpdate = false;
        this.on("change:opacity change:visible", () => {
          appearanceNeedsUpdate = true;
        });
        this.on("change:zoomRangeStatus", () => {
          // A layer that hasn't loaded yet applies its styling when ready.
          if (this.has("cesiumModel")) appearanceNeedsUpdate = true;
        });
        this.on("change", () => {
          if (!appearanceNeedsUpdate) return;
          appearanceNeedsUpdate = false;
          this.trigger(OPACITY_OR_VISIBILITY_CHANGED);
        });
        // A removed view can finish loading after it has left the map.
        // Bind selection to map membership, independently of load completion.
        if (typeof this.updateAppearance === "function") {
          this.on("change:mapModel", () => {
            const previous = this.previous("mapModel");
            if (previous) {
              this.stopListening(previous);
              this.stopListening(previous.get("interactions"));
              this.stopListening(previous.getSelectedFeatures());
            }
            this.listenToSelectedFeatures();
          });
          this.listenToSelectedFeatures();
        }
        this.setListeners();
      },

      /**
       * Keep zero-opacity layers hidden before Backbone emits change events.
       * Any write to `opacity` or `visible` while opacity is 0 sets `visible`
       * to false, so `set("visible", true)` on a 0% layer is ignored. Terrain
       * is exempt.
       * @inheritdoc
       */
      set(key, value, options) {
        if (key == null) return this;

        const isAttributeMap = typeof key === "object";
        let attributes = isAttributeMap ? key : { [key]: value };
        const setOptions = isAttributeMap ? value : options;
        const updatesOpacity = _.has(attributes, "opacity");
        const opacity = updatesOpacity
          ? attributes.opacity
          : this.get("opacity");
        if (
          this.type !== TERRAIN_MODEL_TYPE &&
          opacity === 0 &&
          (updatesOpacity || _.has(attributes, "visible"))
        ) {
          attributes = { ...attributes, visible: false };
        }

        return Backbone.Model.prototype.set.call(this, attributes, setOptions);
      },

      /**
       * Check if the layer starts at 0% opacity. Terrain ignores opacity.
       * @returns {boolean} Whether the layer config starts it at 0% opacity
       * @since 0.0.0
       */
      startsTransparent() {
        return (
          this.type !== TERRAIN_MODEL_TYPE && this._configValues.opacity === 0
        );
      },

      /**
       * Keep the viewer's choice while a load error hides the layer.
       * @returns {boolean} Whether the viewer has the layer switched on
       * @since 0.0.0
       */
      isSwitchedOn() {
        return this.get("status") === ERROR_STATUS
          ? this.get("visibilityBeforeError")
          : this.get("visible");
      },

      /**
       * Apply a selection from the filter dropdown or legend.
       * @param {VectorFilter} filter The categorical filter being edited
       * @param {(string[]|number[])} values The viewer's selected categories
       * @since 0.0.0
       */
      setFilterValues(filter, values) {
        // Hide before clearing because an empty filter matches every value.
        if (!values.length) this.setVisibility(false);
        filter.set("values", values);
        if (values.length && !this.isVisible()) this.show();
      },

      /**
       * Show or hide the layer. Restore cleared filter choices before showing it.
       * When showing a layer at 0%, use 50% unless the caller supplies opacity.
       * Failed layers apply the requested visibility when they recover.
       * @param {boolean} visible Whether the layer should be visible
       * @param {number} [opacity] The opacity to apply with the visibility
       * @since 0.0.0
       */
      setVisibility(visible, opacity) {
        this.applyVisibility(visible, opacity);
        const dataset = this.compoundLayer;
        if (!dataset) return;
        if (visible) dataset.show();
        else if (!dataset.assets.some((view) => view.isSwitchedOn())) {
          dataset.setVisibility(false);
        }
      },

      /**
       * Apply a choice without activating the dataset during Reset or recovery.
       * @param {boolean} visible The requested on/off choice
       * @param {number} [opacity] Opacity supplied by the slider or Reset
       * @since 0.0.0
       */
      applyVisibility(visible, opacity) {
        const attributes = { visible };
        if (opacity !== undefined) {
          attributes.opacity = opacity;
        } else if (visible && this.get("opacity") === 0) {
          attributes.opacity = 0.5;
        }

        if (this.get("status") === "error") {
          attributes.visible = false;
          attributes.visibilityBeforeError = visible;
        }

        const nextOpacity = _.has(attributes, "opacity")
          ? attributes.opacity
          : this.get("opacity");
        if (attributes.visible && !this.get("visible") && nextOpacity > 0) {
          this.get("filters")
            ?.getCategoricalFiltersWithChoices()
            .forEach((filter) => {
              if (!filter.get("values").length) {
                filter.set("values", [...filter.get("allValues")]);
              }
            });
        }
        this.set(attributes);
      },

      /**
       * Restore the initial palette, filter selections, visibility and opacity.
       * Failed layers stay hidden until they recover.
       * @since 0.0.0
       */
      resetVisibility() {
        const palettes = this.get("colorPalettes");
        if (palettes?.length) this.set("colorPalette", palettes[0]);
        this.get("filters")
          ?.getCategoricalFiltersWithChoices()
          .forEach((filter) => {
            filter.set("values", [...filter.get("defaultValues")]);
          });
        this.applyVisibility(
          this.get("configuredVisibility") && !this.startsTransparent(),
          this._configValues.opacity,
        );
      },

      /**
       * Return the asset settings to save in mapConfig. For settings the map
       * changes while loading or in use, return the originally configured value
       * rather than the live value.
       * @returns {MapConfig#MapAssetConfig} A plain object of settings to save.
       * @since 2.41.0
       */
      toConfig() {
        const config = JSON.parse(
          JSON.stringify({
            ...this._configValues,
            ...this.pick(...CONFIG_FIELDS_FROM_MODEL),
          }),
        );
        config.type = config.type || this.get("type");
        config.visible = Object.prototype.hasOwnProperty.call(
          this._configValues,
          "configuredVisibility",
        )
          ? this.get("configuredVisibility")
          : this._configValues.visible ?? this.get("configuredVisibility");
        delete config.configuredVisibility;
        CONFIG_FIELDS_FROM_MODEL.forEach((field) => {
          if (config[field] == null) delete config[field];
        });
        return config;
      },

      /**
       * Wait until the layer is on and in range to create its Cesium model.
       * @since 2.36.0
       */
      createCesiumModelWhenVisible() {
        if (this.get("cesiumModel")) return;
        const loadWhenVisible = () => {
          if (!this.isEnabledAtCurrentHeight()) return;
          this.off(LOAD_EVENTS, loadWhenVisible);
          if (!this.get("cesiumModel")) this.createCesiumModel();
        };
        this.on(LOAD_EVENTS, loadWhenVisible);
        loadWhenVisible();
      },

      /**
       * Set an error status and message for this asset.
       * @param {object | string} error - An error object with a status code
       * attribute or or string with details about the error.
       * @since 2.27.0
       */
      setError(error) {
        // See https://cesium.com/learn/cesiumjs/ref-doc/RequestErrorEvent.html
        let details = error;
        // Write a helpful error message
        switch (error.statusCode) {
          case 404:
            details = "The resource was not found (error code 404).";
            break;
          case 500:
            details = "There was a server error (error code 500).";
            break;
          default:
        }
        this.set({ status: "error", statusDetails: details });
      },

      /**
       * Set a ready status for this asset.
       * @since 2.27.0
       */
      setReady() {
        this.set("status", "ready");
        this.set("statusDetails", null);
      },

      /**
       * When the asset can't be loaded, hide it from the map and show an error.
       * @since 2.27.0
       */
      handleError() {
        const visibilityBeforeError = this.get("visible");
        this.set({ visible: false, visibilityBeforeError });
        let errorListener = new Backbone.Model();
        errorListener.listenTo(this, "change:status", () => {
          if (this.get("status") !== "error") {
            this.applyVisibility(
              this.get("visibilityBeforeError"),
              this.get("opacity"),
            );
            this.setListeners();
            errorListener.stopListening(this);
            errorListener = null;
          }
        });
      },

      /**
       * Set all of the listeners for this model
       * @since 2.27.0
       */
      setListeners() {
        if (this.get("status") === "error") return;

        // Listen for changes to the cesiumOptions object
        this.stopListening(this, "change:cesiumOptions");
        this.listenTo(this, "change:cesiumOptions", () => {
          this.createCesiumModel(true);
        });

        // When any filter models in the filters collection change, then trigger
        // an event on the asset model that allows models & views to easily
        // react to filter changes, including replacement of the filter
        // collection itself.
        this.stopListening(this.get("filters"), "change");
        this.listenTo(this.get("filters"), "change", () => {
          this.trigger("change:filters", this);
        });
      },

      /**
       * Redraw the layer now or once at the end of Reset.
       * @since 0.0.0
       */
      requestAppearanceUpdate() {
        const layersToRedraw = this.get("mapModel")?.layersToRedraw;
        if (layersToRedraw) layersToRedraw.add(this);
        else this.updateAppearance();
      },

      /**
       * Update the appearance of features from this asset when they are
       * selected or deselected in the map widget.
       * @since 2.27.0
       */
      listenToSelectedFeatures() {
        const mapModel = this.get("mapModel");
        if (!mapModel) return;
        const interactions = mapModel.get("interactions");

        if (!interactions) {
          this.listenToOnce(
            mapModel,
            "change:interactions",
            this.listenToSelectedFeatures,
          );
          return;
        }

        const selectedFeatures = mapModel.getSelectedFeatures();

        if (selectedFeatures) {
          this.stopListening(selectedFeatures, "update");
          this.listenTo(selectedFeatures, "update", (_features, options) => {
            const { added, removed } = options.changes;
            const inLayer = (feature) => feature.get("mapAsset") === this;
            if (added.some(inLayer) || removed.some(inLayer)) {
              this.requestAppearanceUpdate();
            }
          });
        }

        // Reset the listeners if the selectedFeatures collection or the
        // interactions model is replaced
        this.listenToOnce(interactions, "change:selectedFeatures", () => {
          this.updateAppearance();
          this.listenToSelectedFeatures();
        });

        this.listenToOnce(mapModel, "change:interactions", () => {
          this.updateAppearance();
          this.listenToSelectedFeatures();
        });
      },

      /**
       * Get the asset config's cesiumOptions, if it has any. This will return
       * a copy of the cesiumOptions object, so that changes made to the
       * returned object will not affect the original cesiumOptions object.
       * @returns {object} A copy of the cesiumOptions object, or null if there
       * are no cesiumOptions.
       * @since 2.26.0
       */
      getCesiumOptions() {
        const cesiumOptions = this.get("cesiumOptions");
        if (!cesiumOptions) {
          return null;
        }
        return JSON.parse(JSON.stringify(cesiumOptions));
      },

      /**
       * Given a feature object from a Feature model, checks if it is part of the
       * selectedFeatures collection. See featureObject property from
       * {@link Feature#defaults}. For vector and 3d tile models only.
       * @param {*} feature - An object that a Map widget uses to represent this feature
       * in the map, e.g. a Cesium.Entity or a Cesium.Cesium3DTileFeature
       * @returns {boolean} Returns true if the given feature is part of the
       * selectedFeatures collection in this asset
       */
      featureIsSelected(feature) {
        const map = this.get("mapModel");
        if (!map) {
          return false;
        }
        const selectedFeatures = map.getSelectedFeatures();
        if (!selectedFeatures) {
          return false;
        }
        const isSelected = selectedFeatures.containsFeature(feature);
        return isSelected;
      },

      /**
       * Checks if a feature from the map (a Cesium object) is the type of
       * feature that this map asset model contains. For example, if a
       * Cesium3DTilesetFeature is passed to this function, this function
       * will return true if it is a Cesium3DTileset model, and false if it
       * is a CesiumVectorData model.
       * @param {Cesium.Cesium3DTilesetFeature|Cesium.Entity} feature feature to be checked.
       * @returns {boolean} true if the feature is an instance of the feature
       * type set on the asset model, false otherwise.
       * @since 2.25.0
       */
      usesFeatureType(feature) {
        const ft = this.get("featureType");
        if (!feature || !ft) return false;
        if ((!feature) instanceof ft) return false;
        return true;
      },

      /**
       * Given a feature object from a Feature model, checks if it is part of the
       * selectedFeatures collection. See featureObject property from
       * {@link Feature#defaults}. For vector and 3d tile models only.
       * @param {*} feature - An object that a Map widget uses to represent this feature
       * in the map, e.g. a Cesium.Entity or a Cesium.Cesium3DTileFeature
       * @returns {boolean} Returns true if the given feature is part of the
       * selectedFeatures collection in this asset
       * @since 2.25.0
       */
      containsFeature(feature) {
        if (!this.usesFeatureType(feature)) return false;
        if (!this.getCesiumModelFromFeature) return false;
        const cesiumModel = this.getCesiumModelFromFeature(feature);
        if (!cesiumModel) return false;
        if (this.get("cesiumModel") === cesiumModel) return true;
        return false;
      },

      /**
       * Given a feature object from a Feature model, returns the attributes
       * needed to create a Feature model. For vector and 3d tile models only.
       * @param {*} feature - An object that a Map widget uses to represent this feature
       * in the map, e.g. a Cesium.Entity or a Cesium.Cesium3DTileFeature
       * @returns {object} An object with properties, mapAsset, featureID, featureObject,
       * and label properties. Returns null if the feature is not the correct type
       * for this asset model.
       */
      getFeatureAttributes(feature) {
        if (!this.usesFeatureType(feature)) return null;
        if (!this.getCesiumModelFromFeature) return null;
        return {
          properties: this.getPropertiesFromFeature(feature),
          mapAsset: this,
          featureID: this.getIDFromFeature(feature),
          featureObject: feature,
          label: this.getLabelFromFeature(feature),
        };
      },

      /**
       * Given a set of properties from a Feature from this Map Asset model, add any
       * custom properties to the properties object and return it.
       * @since 2.19.0
       * @param {object} properties A set of key-value pairs representing the existing
       * properties of a feature from this asset.
       * @param {string[]} [fields] Only add the custom properties with these
       * names. All custom properties are added when omitted.
       * @returns {object} The properties object with any custom properties added.
       */
      addCustomProperties(properties, fields) {
        const model = this;
        const customProperties = model.get("customProperties");
        const formattedProperties = {};

        if (!customProperties || !Object.keys(customProperties).length) {
          return properties;
        }

        const propertiesCopy =
          properties && typeof properties === "object" ? properties : {};

        if (customProperties) {
          _.each(customProperties, (config, key) => {
            if (fields && !fields.includes(key)) return;
            let formattedValue = "";
            if (config.type === "date") {
              formattedValue = model.formatDateProperty(config, propertiesCopy);
              // TODO: support formatted numbers and booleans...
              // } else if (config.type === 'number') {
              //   formattedValue = model.formatNumberProperty(config, properties)
              // } else if (config.type === 'boolean') {
              //   formattedValue = model.formatBooleanProperty(config, properties)
            } else {
              formattedValue = model.formatStringProperty(config);
            }
            formattedProperties[key] = formattedValue;
          });
        }
        // merge the properties with the formatted properties
        return Object.assign(propertiesCopy, formattedProperties);
      },

      /**
       * Given a definition for a new date property, and the properties that already
       * exist on a specific feature, returns a new string with the formatted date.
       * @since 2.19.0
       * @param {MapConfig#CustomDateProperty} config - An object that defines the new
       * date property to create
       * @param {object} properties key-value pairs representing existing properties in
       * a Feature
       * @returns {string} The value for the new date property, formatted as defined by
       * config, for the given feature
       */
      formatDateProperty(config, properties) {
        const propertiesCopy = properties || {};
        let formattedDate = "";
        if (!config || !config.format) {
          return formattedDate;
        }
        const value = propertiesCopy[config.property];
        if (value) {
          formattedDate = dayjs(value).format(config.format);
        }
        return formattedDate;
      },

      /**
       * For a given set of Feature properties and a definition for a new sting
       * property, returns the value of the custom property. Note that since only static
       * strings are supported so far, this function essentially just returns the value
       * of config.value. This function exists to allow support of dynamic strings in
       * the future (e.g. combining strings from existing properties)
       * @since 2.19.0
       * @param {MapConfig#CustomStringProperty} config The object the defines the new
       * custom property
       * @returns {string} The new string for the given Feature property
       */
      formatStringProperty(config) {
        let formattedString = "";
        if (!config || !config.value) {
          return formattedString;
        }
        formattedString = config.value;
        return formattedString;
      },

      // formatNumberProperty: function (config, properties) {
      //   try {
      //     if (!properties) {
      //       properties = {}
      //     }
      //     let formattedNumber = ''
      //     // TODO...
      //   }
      //   catch (error) {
      //     console.log(
      //       'There was an error formatting a number for a Feature model' +
      //       '. Error details: ' + error
      //     );
      //     return '';
      //   }
      // },

      // formatBooleanProperty: function (config, properties) {
      //   try {
      //     if (!properties) {
      //       properties = {}
      //     }
      //     let formattedBoolean = ''
      //     // TODO...
      //   }
      //   catch (error) {
      //     console.log(
      //       'There was an error formatting a boolean for a Feature model' +
      //       '. Error details: ' + error
      //     );
      //     return '';
      //   }
      // },

      /**
       * Sanitizes an SVG string and updates the model's 'icon' attribute the sanitized
       * string. Also sets the 'iconStatus' attribute to 'success'.
       * @param {string} icon An SVG string to use for the MapAsset icon
       */
      updateIcon(icon) {
        if (!icon) return;

        this.set("icon", IconUtilities.sanitizeIcon(icon));
        this.set("iconStatus", "success");
      },

      /**
       * Resets the Map Asset's status and statusDetails attributes to their default
       * values.
       * @since 2.21.0
       */
      resetStatus() {
        this.stopLoadingStateTracking();
        this.set("status", "loading");
        this.set("statusDetails", null);
        this.set("displayReady", false);
        this.set("tilesLoading", null);
      },

      /**
       * Start tracking when the asset is actually displayed in the active map
       * scene, and whether it currently has pending tile requests/processing.
       * Subclasses can override to attach Cesium-type-specific listeners that
       * set displayReady after the first visual content is on screen, and
       * keep tilesLoading in sync with real, ongoing loading work so the map
       * loading indicator doesn't get stuck (e.g. when a visible layer has no
       * tiles in the current view) or stop tracking after the first tile
       * (e.g. while panning).
       * @param {object} _context Optional map-view context (e.g. scene).
       * @since 2.41.0
       */
      startLoadingStateTracking(_context) {},

      /**
       * Stop any in-flight listeners started by startLoadingStateTracking.
       * @since 2.41.0
       */
      stopLoadingStateTracking() {},

      /**
       * Checks if the asset information has been fetched and is ready to use.
       * @returns {Promise} Returns a promise that resolves to this model when ready.
       */
      whenReady() {
        const model = this;
        return new Promise((resolve) => {
          if (model.get("status") === "ready") {
            resolve(model);
            return;
          }
          model.stopListening(model, "change:status");
          model.listenTo(model, "change:status", () => {
            if (model.get("status") === "ready") {
              model.stopListening(model, "change:status");
              resolve(model);
            }
          });
        });
      },

      /**
       * Given properties of a Feature model from this MapAsset, returns the color
       * associated with that feature.
       * @param {object} properties The properties of the feature to get the color for;
       * An object containing key-value mapping of property names to properties. (See
       * the 'properties' attribute of {@link Feature#defaults}.)
       * @returns {AssetColor#Color} The color associated with the given set of
       * properties.
       */
      getColor(properties) {
        const model = this;
        const colorPalette = model.get("colorPalette");
        return (
          colorPalette?.getColor(properties) ||
          new AssetColorPalette().getDefaultColor()
        );
      },

      /**
       * This function checks whether a feature from the MapAsset is visible on the map
       * based on the properties of the feature and the MapAsset's filter settings.
       * @param {object} properties The properties of the feature to be filtered. (See
       * the 'properties' attribute of {@link Feature#defaults}.)
       * @returns {boolean} Returns true if the feature passes all the filters, or if
       * there are no filters set for this MapAsset. Returns false if the feature fails
       * any of the filters.
       */
      featureIsVisible(properties) {
        const model = this;
        const filters = model.get("filters");
        if (filters && filters.length) {
          return filters.featureIsVisible(properties);
        }
        return true;
      },

      /**
       * Names of the feature properties that the layer filters check.
       * @returns {string[]} Property names, which may include custom properties
       * @since 0.0.0
       */
      getFilterFields() {
        const properties = this.get("filters")?.pluck("property") || [];
        return _.uniq(properties.filter((name) => name != null));
      },

      /**
       * Names of the feature properties that the color palette reads.
       * @returns {string[]} Property names, which may include custom properties
       * @since 0.0.0
       */
      getColorFields() {
        const property = this.get("colorPalette")?.get("property");
        return property != null ? [property] : [];
      },

      /**
       * Map property names to the raw feature properties needed to compute
       * them. A custom date property needs its source property, and a custom
       * string property needs none.
       * @param {string[]} fields Property names, which may include custom
       * properties
       * @returns {string[]} Raw property names to read from a feature
       * @since 0.0.0
       */
      getSourceFields(fields) {
        const customProperties = this.get("customProperties") || {};
        const sources = fields.map((field) => {
          if (!_.has(customProperties, field)) return field;
          const config = customProperties[field];
          return config?.type === "date" ? config.property : null;
        });
        return _.uniq(sources.filter((name) => name != null));
      },

      /**
       * Indicate that the map widget should navigate to a given target from
       * this MapAsset.
       * @param {MapConfig#CameraPosition} target The target to navigate to.
       * @since 2.27.0
       */
      zoomTo(target) {
        this.get("mapModel")?.zoomTo(target);
      },

      /**
       * Check for a lower or upper camera height limit.
       * @returns {boolean} Whether the layer has either limit
       * @since 0.0.0
       */
      hasZoomRange() {
        return this.has("minCameraHeight") || this.has("maxCameraHeight");
      },

      /**
       * Read the layer's bounds without copying or loading its data.
       * @param {object} [options] Cesium options to check
       * @returns {number[]|undefined} West, south, east and north in degrees
       * if the rectangle is valid
       * @since 0.0.0
       */
      getZoomRectangle(options = this.get("cesiumOptions")) {
        const rectangle = options?.rectangle;
        if (
          Array.isArray(rectangle) &&
          rectangle.length === 4 &&
          rectangle.every(Number.isFinite) &&
          Math.abs(rectangle[0]) <= 180 &&
          Math.abs(rectangle[1]) <= 90 &&
          Math.abs(rectangle[2]) <= 180 &&
          Math.abs(rectangle[3]) <= 90 &&
          rectangle[1] <= rectangle[3]
        ) {
          return rectangle;
        }
        return undefined;
      },

      /**
       * Imagery providers and tileset manifests can supply bounds before
       * the layer appears. Vector layers need a rectangle or loaded geometry.
       * @returns {boolean} Whether Zoom can find a destination at this height
       * @since 0.0.0
       */
      canZoomToExtent() {
        if (this.get("status") === ERROR_STATUS) return false;
        return (
          !this.has("zoomRangeStatus") ||
          !!this.getZoomRectangle() ||
          typeof this.loadZoomExtent === "function"
        );
      },

      /**
       * Keep the camera inside the layer's zoom range. Leave up to a metre
       * at each end so rounding can't hide the layer after the flight.
       * @param {number} height Height in metres that fits the full extent
       * @returns {number} Destination height in metres
       * @since 0.0.0
       */
      getZoomHeight(height) {
        const min = this.get("minCameraHeight") ?? -Infinity;
        const max = this.get("maxCameraHeight") ?? Infinity;
        const margin = Math.min(1, (max - min) / 2);
        return Math.max(min + margin, Math.min(height, max - margin));
      },

      /**
       * Check the camera height without changing the viewer's on/off choice.
       * @param {number} height Camera height in metres
       * @since 0.0.0
       */
      updateCameraHeight(height) {
        const min = this.get("minCameraHeight");
        const max = this.get("maxCameraHeight");
        let status = null;
        if (min != null && height < min - HEIGHT_TOLERANCE_METERS) {
          status = ZOOM_RANGE_STATUS.TOO_LOW;
        } else if (max != null && height >= max - HEIGHT_TOLERANCE_METERS) {
          status = ZOOM_RANGE_STATUS.TOO_HIGH;
        }
        if (status !== this.get("zoomRangeStatus")) {
          this.set("zoomRangeStatus", status);
        }
      },

      /**
       * A search can hide features while it refreshes. The layer stays
       * enabled in the list and legend during that time.
       * @returns {boolean} Whether the layer is on and in range
       * @since 0.0.0
       */
      isEnabledAtCurrentHeight() {
        return (
          this.get("visible") &&
          this.compoundLayer?.get("visible") !== false &&
          !this.has("zoomRangeStatus")
        );
      },

      /** @returns {boolean} Whether the layer can currently be drawn */
      isVisible() {
        return (
          this.isEnabledAtCurrentHeight() &&
          this.get("temporarilyHidden") !== true &&
          this.get("opacity") > 0
        );
      },

      /**
       * Show the layer, raising its opacity to 50% if it is at 0%. A failed
       * layer stays hidden and is shown when it recovers.
       */
      show() {
        this.setVisibility(true);
      },
    },
  );

  /**
   * Triggered once per change to a layer's opacity or visibility, after all
   * attribute listeners and nested updates have run.
   * @type {string}
   * @since 0.0.0
   */
  MapAsset.OPACITY_OR_VISIBILITY_CHANGED = OPACITY_OR_VISIBILITY_CHANGED;

  return MapAsset;
});
