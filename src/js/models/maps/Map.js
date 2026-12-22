"use strict";

define([
  "jquery",
  "underscore",
  "backbone",
  "collections/maps/MapAssets",
  "models/maps/ActiveFeatureRestoreController",
  "models/maps/MapInteraction",
  "collections/maps/AssetCategories",
  "collections/maps/viewfinder/ViewfinderCardCategories",
  "common/SearchParams",
  "models/maps/LayerLoadingCoordinator",
  "models/maps/featureIdHelpers",
], (
  $,
  _,
  Backbone,
  MapAssets,
  ActiveFeatureRestoreController,
  Interactions,
  AssetCategories,
  ViewfinderCardCategories,
  SearchParams,
  LayerLoadingCoordinator,
  { getIdFromProperties },
) => {
  const COMPOUND_LAYER_TYPE = "CompoundLayer";
  const LAYER_LOADING_EVENTS =
    "change:status change:displayReady change:tilesLoading viewLoadingChanged";
  const LAYER_VISIBILITY_EVENTS = "change:visible viewVisibilityChanged";
  const LAYER_RANGE_EVENTS = "change:zoomRangeStatus viewRangeChanged";
  const URL_LAYER_EVENTS = `${LAYER_VISIBILITY_EVENTS} update reset`;

  // Copy these map-wide config fields from the current model. Layers, terrains,
  // and viewfinder input need separate handling below.
  const MAP_CONFIG_FIELDS_TO_COPY = [
    "homePosition",
    "showToolbar",
    "showLayerList",
    "showHomeButton",
    "showViewfinder",
    "showShareUrl",
    "toolbarOpen",
    "showScaleBar",
    "showFeatureInfo",
    "showDownloadPanel",
    "clickFeatureAction",
    "showNavHelp",
    "showFeedback",
    "feedbackText",
    "globeBaseColor",
    "debug",
    "show3DTilesInspector",
    "featureRestoreTimeoutMs",
  ];

  /**
   * Determine if array is empty.
   * @param {Array} a The array in question.
   * @returns {boolean} Whether the array is empty.
   */
  function isNonEmptyArray(a) {
    return a && a.length && Array.isArray(a);
  }

  /**
   * Ensure layer config entries are plain objects, not preconstructed models.
   * @param {Array<object>} layers Candidate layer config entries.
   * @param {string} configKey Name of the config property being validated.
   * @throws {Error} When a Backbone model instance is provided.
   * @since 2.38.0
   */
  function assertPlainLayerConfigs(layers, configKey) {
    if (layers.some((layer) => layer instanceof Backbone.Model)) {
      throw new Error(
        `Map configuration ${configKey} must contain plain MapAssetConfig objects, not Backbone model instances.`,
      );
    }
  }

  /**
   * Check whether the URL's `el` parameter enables this layer.
   * @param {string|undefined} layerId The layer ID, if configured
   * @param {{enabledLayerIds: string[], enabledLayerStateProvided: boolean}} [visibilityState]
   * Parsed URL visibility
   * @returns {boolean|undefined} Whether `el` includes the layer, or undefined
   * if `el` or the layer ID is missing
   * @since 2.38.0
   */
  function getUrlVisibilityOverride(layerId, visibilityState) {
    if (!visibilityState?.enabledLayerStateProvided || !layerId) {
      return undefined;
    }
    return visibilityState.enabledLayerIds.includes(layerId);
  }

  /**
   * Keep configured visibility separate from any URL override.
   * @param {object} layer A layer config
   * @param {{enabledLayerIds: string[], enabledLayerStateProvided: boolean}} [visibilityState]
   * Parsed URL visibility
   * @returns {object|CompoundLayer} The layer config or dataset with the URL choices applied
   * @since 2.38.0
   */
  function normalizeLayerVisibility(layer, visibilityState) {
    if (layer.type === COMPOUND_LAYER_TYPE) {
      return visibilityState?.enabledLayerStateProvided
        ? MapAssets.createCompoundLayer(layer, visibilityState.enabledLayerIds)
        : layer;
    }
    const { configuredVisibility: configured, visible } = layer;
    const configuredVisibility = (configured ?? visible ?? true) === true;
    const urlVisible = getUrlVisibilityOverride(layer.layerId, visibilityState);

    return {
      ...layer,
      configuredVisibility,
      visible: (urlVisible ?? visible ?? configuredVisibility) === true,
    };
  }

  /**
   * Normalize layer visibility for a list of layer configs/models.
   * @param {Array<object>} layers Layer config objects.
   * @param {{enabledLayerIds: string[], enabledLayerStateProvided: boolean}} visibilityState
   * Parsed URL visibility state.
   * @returns {Array<object>} Normalized layer configs.
   * @since 2.38.0
   */
  function normalizeLayerListVisibility(layers, visibilityState) {
    return layers
      .filter((layer) => layer !== null)
      .map((layer) => normalizeLayerVisibility(layer, visibilityState));
  }

  /**
   * Normalize visibility for each layer in each configured category.
   * @param {Array<Backbone.Model|object>} layerCategories Category configs/models.
   * @param {{enabledLayerIds: string[], enabledLayerStateProvided: boolean}} visibilityState
   * Parsed URL visibility state.
   * @returns {Array<Backbone.Model|object>} Category configs with normalized layers.
   * @since 2.38.0
   */
  function normalizeLayerCategoryVisibility(layerCategories, visibilityState) {
    return layerCategories.map((category) => {
      const categoryLayers =
        category instanceof Backbone.Model
          ? category.get("layers")
          : category?.layers;
      if (!isNonEmptyArray(categoryLayers)) return category;

      const normalizedLayers = normalizeLayerListVisibility(
        categoryLayers,
        visibilityState,
      );

      if (category instanceof Backbone.Model) {
        category.set("layers", normalizedLayers);
        return category;
      }

      return {
        ...category,
        layers: normalizedLayers,
      };
    });
  }

  /**
   * Check whether a camera/destination object has complete coordinates.
   * @param {object} position The position to validate.
   * @returns {boolean} Whether longitude, latitude, and height are present.
   * @since 2.38.0
   */
  function isCompletePosition(position) {
    return (
      position &&
      typeof position.longitude === "number" &&
      typeof position.latitude === "number" &&
      typeof position.height === "number"
    );
  }

  /**
   * @class MapModel
   * @classdesc The Map Model contains all of the settings and options for a
   * required to render a map view.
   * @classcategory Models/Maps
   * @name MapModel
   * @since 2.18.0
   * @augments Backbone.Model
   */
  const MapModel = Backbone.Model.extend(
    /** @lends MapModel.prototype */ {
      /**
       * Configuration options for a {@link MapModel} that control the
       * appearance of the map, the data/imagery displayed, and which UI
       * components are rendered. A MapConfig object can be used when
       * initializing a Map model, e.g. `new Map(myMapConfig)`
       * @namespace {object} MapConfig
       * @property {CameraPosition} [homePosition] - A set of coordinates that
       * give the (3D) starting point of the Viewer. This position is also where
       * the "home" button in the Cesium widget will navigate to when clicked.
       * @property {MapAssetConfig[]} [layers] - A collection of imagery, tiles,
       * vector data, etc. to display on the map. Layers wil be displayed in the
       * order they appear. The array of the layer MapAssetConfigs are passed to
       * a {@link MapAssets} collection. When layerCategories exist, this
       * property will be ignored.
       * @property {MapAssetConfig[]} [layerCategories] - A collection of layer
       * categories to display in the tool bar. Categories wil be displayed in
       * the order they appear. The array of the AssetCategoryConfig are passed
       * to a {@link AssetCategories} collection. When layerCategories exist,
       * the layers property will be ignored.
       * @property {MapConfig#MapAssetConfig[]} [terrains] - Configuration for
       * one or more digital elevation models (DEM) for the surface of the
       * earth. Note: Though multiple terrains are supported, currently only the
       * first terrain is used in the CesiumWidgetView and there is not yet a UI
       * for switching terrains in the map. The array of the terrain
       * MapAssetConfigs are passed to a {@link MapAssets} collection.
       * @property {boolean} [showToolbar=true] - Whether or not to show the
       * side bar with layer list, etc. If true, the {@link MapView} will render
       * a {@link ToolbarView}.
       * @property {boolean} [showLayerList=true] - Whether or not to show the
       * layer list in the toolbar. If true, the {@link ToolbarView} will render
       * a {@link LayerListView}.
       * @property {boolean} [showHomeButton=true] - Whether or not to show the
       * home button in the toolbar.
       * @property {boolean} [showViewfinder=false] - Whether or not to show the
       * viewfinder UI and viewfinder button in the toolbar. The ViewfinderView
       * requires a Google Maps API key present in the AppModel. In order to
       * work properly the Geocoding API and Places API must be enabled.
       * @property {boolean} [showShareUrl=false] - Whether or not to show the
       * share as URL UI in the toolbar and update the URL as the user interacts
       * with the map. This feature requires a `layerId` field on any layers
       * that are expected to be saved to the URL search parameter, as that is
       * the only unique identifier which can be used to turn the layer
       * visibility on or off.
       * @property {boolean} [toolbarOpen=false] - Whether or not the toolbar is
       * open when the map is initialized. Set to false by default, so that the
       * toolbar is hidden by default.
       * @property {boolean} [showScaleBar=true] - Whether or not to show a
       * scale bar. If true, the {@link MapView} will render a
       * {@link ScaleBarView}.
       * @property {boolean} [showFeatureInfo=true] - Whether or not to allow
       * users to click on map features to show more information about them. If
       * true, the {@link MapView} will render a {@link FeatureInfoView} and
       * will initialize "picking" in the {@link CesiumWidgetView}.
       * @property {boolean} [showDownloadPanel=false] - Set to true to enable
       * the partial download panel, see {@link DownloadPanelView}.
       * `showLayerList` must also be set to true.
       * @property {string} [clickFeatureAction="showDetails"] - The default
       * action to take when a user clicks on a feature on the map. The
       * available options are "showDetails" (show the feature details in the
       * sidebar) or "zoom" (zoom to the feature's location).
       * @property {boolean} [showNavHelp=true] - Whether or not to show
       * navigation instructions in the toolbar.
       * @property {boolean} [showFeedback=false] - Whether or not to show a
       * feedback section in the toolbar with the text specified in
       * feedbackText.
       * @property {string} [feedbackText=null] - The text to show in the
       * feedback section. showFeedback must be true for this to be shown.
       * @property {string} [globeBaseColor=null] - The base color of the globe
       * when no layer is shown.
       * @property {boolean} [debug=false] - Enables Cesium's built-in map
       * debugging aids, such as tile coordinate and grid imagery overlays, an
       * FPS counter, and a camera position overlay. This does not automatically
       * enable layer-specific debug flags like 3D Tiles
       * `debugShowGeometricError`; those can still be passed directly through a
       * layer's `cesiumOptions`. `cesiumOptions`.
       * @property {boolean} [show3DTilesInspector=false] - Whether or not to
       * show Cesium's built-in 3D Tiles inspector widget for tileset debugging.
       * @property {number} [featureRestoreTimeoutMs=15000] How long to wait
       * in milliseconds for features requested by a shared link or Viewfinder.
       * @property {MapConfig#ZoomPresets} [zoomPresets] @deprecated use
       * ViewfinderCards instead.
       * @property {MapConfig#ZoomPresetCategory[]} [zoomPresetCategories] @deprecated
       * use ViewfinderCardCategories instead.
       * @property {MapConfig#ViewfinderCards} [viewfinderCards=null] - A
       * predefined list of ViewfinderCards to be shown in the viewfinder UI, or
       * an object with a URL to fetch the cards from. Requires `showViewfinder`
       * to be true as this UI appears within the ViewfinderView. Viewfinder
       * Cards were generalized from zoom presets so this also accepts the
       * legacy key `zoomPresets` for backward compatibility.
       * @property {MapConfig#ViewfinderCardCategory[]} [viewfinderCardCategories=null]
       * Instead of a simple list of viewfinder cards, an array that groups
       * cards into categories with a label and optional icon. Also accepts the
       * legacy key `zoomPresetCategories` for backward compatibility.
       * @example
       * {
       *   "homePosition": {
       *     "latitude": 74.23,
       *     "longitude": -105.7
       *   },
       *   "layers": [
       *     {
       *       "label": "My 3D Tile layer",
       *       "type": "Cesium3DTileset",
       *       "description": "This is an example 3D tileset. This description will be visible in the LayerDetailsView. It will be the default color, since to colorPalette is specified.",
       *       "cesiumOptions": {
       *         "ionAssetId": "555"
       *       },
       *     }
       *   ],
       *   "terrains": [
       *     {
       *       "label": "Arctic DEM",
       *       "type": "CesiumTerrainProvider",
       *       "cesiumOptions": {
       *         "ionAssetId": "3956",
       *         "requestVertexNormals": true
       *       }
       *     }
       *   ],
       *   "showToolbar": true,
       *   "showScaleBar": false,
       *   "showFeatureInfo": false
       * }
       */

      /**
       * Coordinates that describe a camera position for Cesium. Requires at
       * least a longitude and latitude.
       * @typedef {object} MapConfig#CameraPosition
       * @property {number} longitude - Longitude of the central home point
       * @property {number} latitude - Latitude of the central home point
       * @property {number} [height] - Height above sea level (meters)
       * @property {number} [heading] -  The rotation about the negative z axis
       * (degrees)
       * @property {number} [pitch] - The rotation about the negative y axis
       * (degrees)
       * @property {number} [roll] - The rotation about the positive x axis
       * (degrees)
       * @example
       * {
       *  longitude: -119.8489,
       *  latitude: 34.4140
       * }
       * @example
       * {
       *  longitude: -65,
       *  latitude: 56,
       *  height: 10000000,
       *  heading: 1,
       *  pitch: -90,
       *  roll: 0
       * }
       */

      /**
       * The type of model this is.
       * @type {string}
       * @default "MapModel"
       * @since 2.25.0
       */
      type: "MapModel",

      /**
       * Overrides the default Backbone.Model.defaults() function to specify
       * default attributes for the Map
       * @name MapModel#defaults
       * @type {object}
       * @property {MapConfig#CameraPosition} [homePosition={longitude: -65, latitude: 56, height: 10000000, heading: 1, pitch: -90, roll: 0}]
       * A set of coordinates that give the (3D) starting point of the Viewer.
       * This position is also where the "home" button in the Cesium viewer will
       * navigate to when clicked.
       * @property {MapAssets} [terrains = new MapAssets()] - The terrain
       * options to show in the map.
       * @property {MapConfig#MapAssetConfig[]} layers Default layer configs,
       * converted to a MapAssets collection during initialization. Ignored
       * when layerCategories exist.
       * @property {AssetCategories} [layerCategories = new AssetCategories()] -
       * A collection of layer categories to display in the tool bar. Categories
       * will be displayed in the order they appear. The array of the
       * AssetCategoryConfig are passed to a {@link AssetCategories} collection.
       * When layerCategories exist, the layers property will be ignored.
       * @property {boolean} [showToolbar=true] - Whether or not to show the
       * side bar with layer list and other tools. True by default.
       * @property {boolean} [showLayerList=true] - Whether or not to include
       * the layer list in the toolbar. True by default.
       * @property {boolean} [showHomeButton=true] - Whether or not to show the
       * home button in the toolbar. True by default.
       * @property {boolean} [showViewfinder=false] - Whether or not to show the
       * viewfinder UI and viewfinder button in the toolbar. Defaults to false.
       * @property {boolean} [showShareUrl=false] - Whether or not to show the
       * share as URL UI. Defaults to false.
       * @property {boolean} [toolbarOpen=false] - Whether or not the toolbar is
       * open when the map is initialized. Set to false by default, so that the
       * toolbar is hidden by default.
       * @property {boolean} [showScaleBar=true] - Whether or not to show a
       * scale bar.
       * @property {boolean} [showFeatureInfo=true] - Whether or not to allow
       * users to click on map features to show more information about them.
       * @property {boolean} [showDownloadPanel=false] Whether or not to show
       * users the panel that allows partial download of data. `showLayerList`
       * must also be set to true.
       * @property {string} [clickFeatureAction="showDetails"] - The default
       * action to take when a user clicks on a feature on the map. The
       * available options are "showDetails" (show the feature details in the
       * sidebar) or "zoom" (zoom to the feature's location).
       * @property {boolean} [showNavHelp=true] - Whether or not to show
       * navigation instructions in the toolbar.
       * @property {boolean} [showFeedback=false] - Whether or not to show a
       * feedback section in the toolbar.
       * @property {string} [feedbackText=null] - The text to show in the
       * feedback section.
       * @property {string} [globeBaseColor=null] - The base color of the globe
       * when no layer is shown.
       * @property {boolean} [debug=false] - Enables Cesium's built-in map
       * debugging aids and overlays for development.
       * @property {boolean} [show3DTilesInspector=false] - Whether or not to
       * show Cesium's built-in 3D Tiles inspector widget.
       * @property {number} [featureRestoreTimeoutMs=15000] How long to wait
       * for all requested features to load, in milliseconds. The clock starts
       * when the lookup begins and retries share the same deadline.
       * @property {ZoomPresets} [zoomPresets] - @deprecated use ViewfinderCards instead.
       * @property {ViewfinderCards} [viewfinderCards=null] - A
       * Backbone.Collection of a predefined list of locations with an enabled
       * list of layer IDs, content to open in an embedded iframe, or links to
       * external content to be shown in a new tab. Requires
       * `showViewfinder` to be true as this UI appears within the
       * ViewfinderView. Viewfinder Cards were generalized from zoom presets
       * so this also accepts the legacy key `zoomPresets` for backward compatibility.
       */
      defaults() {
        return {
          homePosition: {
            longitude: -65,
            latitude: 56,
            height: 10000000,
            heading: 1,
            pitch: -90,
            roll: 0,
          },
          layers: [
            {
              type: "OpenStreetMapImageryProvider",
              label: "Base layer",
            },
          ],
          terrains: new MapAssets(),
          showToolbar: true,
          showLayerList: true,
          showHomeButton: true,
          showViewfinder: false,
          showShareUrl: false,
          toolbarOpen: false,
          showScaleBar: true,
          showFeatureInfo: true,
          showDownloadPanel: false,
          clickFeatureAction: "showDetails",
          showNavHelp: true,
          showFeedback: false,
          feedbackText: null,
          globeBaseColor: null,
          debug: false,
          show3DTilesInspector: false,
          featureRestoreTimeoutMs: 15000,
          viewfinderCards: null,
          activeVisualizationAction: null,
          activeVisualizationActionId: null,
          activeVisualizationUrl: null,
          isLoadingLayers: false,
          loadingLayersMessage: null,
        };
      },

      /**
       * Build layer collections and restore map state.
       * @param {MapConfig|null} [options] Map config, or null to use defaults
       * @throws {Error} When a layer config contains a Backbone model
       */
      initialize(options = {}) {
        const config = options || {};

        if (config instanceof Object) {
          const visibilityState = SearchParams.parseStateFromUrl();
          if (isNonEmptyArray(config.layerCategories)) {
            config.layerCategories.forEach((category) => {
              if (isNonEmptyArray(category?.layers)) {
                assertPlainLayerConfigs(
                  category.layers,
                  "layerCategories[].layers",
                );
              }
            });
            const normalizedCategories = normalizeLayerCategoryVisibility(
              config.layerCategories,
              visibilityState,
            );
            const assetCategories = new AssetCategories(normalizedCategories);
            assetCategories.setMapModel(this);
            this.set("layerCategories", assetCategories);
            this.unset("layers");
          } else {
            const layerConfigs = this.get("layers");
            assertPlainLayerConfigs(layerConfigs, "layers");
            const normalizedLayers = normalizeLayerListVisibility(
              layerConfigs,
              visibilityState,
            );
            const layers = new MapAssets(normalizedLayers);
            this.set("layers", layers);
            this.get("layers").setMapModel(this);
            this.unset("layerCategories");
          }

          // Restore layers the shared link enables after their 0% opacity
          // config initially hides them.
          if (visibilityState.enabledLayerIds.length) {
            this.getAllLayers().forEach((layer) => {
              if (
                !layer.assets &&
                layer.startsTransparent() &&
                getUrlVisibilityOverride(layer.get("layerId"), visibilityState)
              ) {
                layer.show();
              }
            });
          }

          if (Array.isArray(config.terrains)) {
            this.set("terrains", new MapAssets(config.terrains));
          }

          // Viewfinder cards can be config'd as a simple array of cards (or a
          // URL to fetch), or as an array of grouped cards with label, icon,
          // etc. Convert simple cards to a category, if present. Then handle
          // everything consistently as categories.
          // Support both new keys (viewfinderCards / viewfinderCardCategories)
          // and legacy keys (zoomPresets / zoomPresetCategories) for backward
          // compatibility with existing portal configurations.
          const simpleCards = config.viewfinderCards ?? config.zoomPresets;
          let categoryCards =
            config.viewfinderCardCategories ?? config.zoomPresetCategories;

          if (!isNonEmptyArray(categoryCards) && simpleCards) {
            const category = {
              // Use default label & icon from original implementation.
              label: "Zoom to...",
              icon: "plane",
              expanded: true,
              viewfinderCards: simpleCards,
            };
            categoryCards = [category];
          }
          if (categoryCards?.length) {
            const opts = { mapModel: this, parse: true };
            this.set(
              "viewfinderCardsCollection",
              new ViewfinderCardCategories(categoryCards, opts),
            );
          }
          // Remove attrs automatically set by Backbone from the config
          this.unset("viewfinderCards");
          this.unset("viewfinderCardCategories");
          this.unset("zoomPresets");
          this.unset("zoomPresetCategories");
        }
        this.setUpInteractions();
        this.listenTo(
          this,
          "change:showShareUrl",
          this.handleShowShareUrlChange,
        );
        this.set("restoreState", SearchParams.parseStateFromUrl(), {
          silent: true,
        });
        this.debouncedUpdateSearchParams = _.debounce(() => {
          this.updateSearchParams();
        }, 150 /* milliseconds */);
        this.featureRestoreController = new ActiveFeatureRestoreController({
          mapModel: this,
        });
        this.featureRestoreSession = null;
        this.loadingStateLayerGroups = [];
        this.setUpLayerLoadingStateListeners();
        this.setUpUrlStateListeners();
        this.applyRestoreState();
      },

      /**
       * Keep legacy allLayers attribute in sync for backward compatibility.
       * @returns {MapAssets} Flattened layer collection.
       * @since 2.38.0
       */
      refreshAllLayers() {
        // Remove the old collection's layer listeners before replacing it.
        const previousLayers = this.get("allLayers");
        if (previousLayers instanceof MapAssets) {
          previousLayers.reset([], { silent: true });
        }
        const layers = this.getAllLayers();
        /**
         * Layers to check when the camera moves.
         * @type {MapAsset[]}
         * @since 0.0.0
         */
        this.heightLimitedLayers = this.getRenderLayers().filter((layer) =>
          layer.hasZoomRange(),
        );
        this.updateLayerZoomRanges();
        const allLayers = new MapAssets(layers);
        this.set("allLayers", allLayers);
        return allLayers;
      },

      /**
       * Set or replace the MapInteraction model on the map.
       * @returns {MapInteraction} The new interactions model.
       * @since 2.27.0
       */
      setUpInteractions() {
        this.stopListening(
          this.get("interactions"),
          "change:cameraPosition",
          this.updateLayerZoomRanges,
        );
        const interactions = new Interactions({
          mapModel: this,
        });
        this.listenTo(
          interactions,
          "change:cameraPosition",
          this.updateLayerZoomRanges,
        );
        this.set("interactions", interactions);
        return interactions;
      },

      /**
       * Update layer visibility when the camera moves or layers change.
       * @since 0.0.0
       */
      updateLayerZoomRanges() {
        const height = this.get("interactions")?.get("cameraPosition")?.height;
        if (!Number.isFinite(height)) return;
        this.heightLimitedLayers.forEach((layer) =>
          layer.updateCameraHeight(height),
        );
      },

      /**
       * Select features on the map. Updates the selectedFeatures attribute on
       * the MapInteraction model.
       * @param {Feature[]} features - An array of Feature models to select.
       * since 2.28.0
       */
      selectFeatures(features) {
        this.get("interactions")?.selectFeatures(features);
      },

      /**
       * Get the currently selected features on the map.
       * @returns {Features} The selected Feature collection.
       * @since 2.27.0
       */
      getSelectedFeatures() {
        return this.get("interactions")?.get("selectedFeatures");
      },

      /**
       * Clear picks and pending URL selections for a hidden or removed layer.
       * @param {MapAsset} layer The affected layer or dataset
       * @since 2.41.0
       */
      clearLayerFeatures(layer) {
        const views = MapAssets.renderLayersFor(layer);
        const belongsToLayer = (feature) =>
          views.includes(feature.get("mapAsset"));
        const hovered = this.get("interactions").get("hoveredFeatures");
        hovered.remove(hovered.filter(belongsToLayer));
        const selected = this.getSelectedFeatures();
        const removed = selected.remove(selected.filter(belongsToLayer));
        if (
          this.shouldSyncUrlState() &&
          this.get("restoreState")?.activeFeatures?.length
        ) {
          this.featureRestoreController.clearFeatureRestoreEntriesForLayers(
            views,
            removed,
          );
        }
      },

      /**
       * Deselect features hidden by their layer or its filters.
       * Reset checks all layers and their filters.
       * @param {MapAsset} [hiddenLayer] Check only this layer when it leaves
       * its zoom range
       * @since 0.0.0
       */
      deselectHiddenFeatures(hiddenLayer) {
        const selected = this.getSelectedFeatures();
        const hidden = selected.filter((feature) => {
          const layer = feature.get("mapAsset");
          if (hiddenLayer) return layer === hiddenLayer;
          if (!layer) return false;
          return (
            !layer.isVisible() ||
            !layer.featureIsVisible(feature.get("properties"))
          );
        });
        if (!hidden.length) return;

        // Closing the feature panel can end a restore that's still in progress.
        const restoring = this.featureRestoreSession;
        selected.remove(hidden);
        if (restoring) {
          this.featureRestoreController.clearHiddenFeatures(hidden);
        }
      },

      /**
       * Find a feature by id, optionally scoped to a single layer id.
       * @param {string} featureId Feature id to find.
       * @param {string} [layerId] Optional layer id to constrain search.
       * @returns {{layer: MapAsset, feature: object, attributes: object}|null}
       * Matching feature result or null when not found.
       * @since 2.40.0
       */
      findFeature(featureId, layerId) {
        const normalizedFeatureId =
          typeof featureId === "string" ? featureId.trim() : "";
        if (!normalizedFeatureId.length) return null;

        const normalizedLayerId =
          typeof layerId === "string" && layerId.trim().length
            ? layerId.trim()
            : null;

        const searchableLayers = this.getRenderLayers().filter(
          (layer) => typeof layer.getFeatureById === "function",
        );
        const candidateLayers = normalizedLayerId
          ? searchableLayers.filter(
              (layer) => layer.get("layerId") === normalizedLayerId,
            )
          : searchableLayers;

        return (
          candidateLayers.reduce((match, layer) => {
            if (match) return match;

            const feature = layer.getFeatureById(normalizedFeatureId);
            if (!feature || typeof layer.getFeatureAttributes !== "function") {
              return match;
            }

            const attributes = layer.getFeatureAttributes(feature);
            if (!attributes) return match;

            return {
              layer,
              feature,
              attributes,
            };
          }, null) || null
        );
      },

      /**
       * Ignore late layer and camera updates while the map is closed.
       * @type {boolean}
       * @since 0.0.0
       */
      urlSyncPaused: false,

      /**
       * Pause or resume URL updates without changing the map's share setting.
       * @param {boolean} paused Whether to pause URL updates
       * @since 0.0.0
       */
      setUrlSyncPaused(paused) {
        if (this.urlSyncPaused === paused) return;
        this.urlSyncPaused = paused;
        if (paused) this.clearFeatureRestoreSession();
        this.setUpUrlStateListeners();
      },

      /**
       * Check whether the map can read or update the URL.
       * @returns {boolean} Whether URL sync is enabled
       * @since 2.38.0
       */
      shouldSyncUrlState() {
        return !this.urlSyncPaused && this.get("showShareUrl") === true;
      },

      /**
       * Re-apply restore state when share URL syncing is toggled on.
       * @param {MapModel} _model The model that changed.
       * @param {boolean} showShareUrl Whether URL syncing is enabled.
       * @since 2.38.0
       */
      handleShowShareUrlChange(_model, showShareUrl) {
        if (showShareUrl) {
          this.applyRestoreState();
        } else {
          this.clearFeatureRestoreSession();
        }
        this.setUpUrlStateListeners();
      },

      /**
       * Set up listeners that aggregate visible-layer and restore-session loading state.
       * @since 2.41.0
       */
      setUpLayerLoadingStateListeners() {
        this.stopListening(
          this,
          "change:layers change:layerCategories",
          this.setUpLayerLoadingStateListeners,
        );

        if (this.loadingStateLayerGroups?.length) {
          this.loadingStateLayerGroups.forEach((layers) => {
            this.stopListening(
              layers,
              LAYER_LOADING_EVENTS,
              this.handleLayerLoadingStateChange,
            );
            this.stopListening(
              layers,
              LAYER_VISIBILITY_EVENTS,
              this.handleLayerVisibilityChange,
            );
            this.stopListening(
              layers,
              LAYER_RANGE_EVENTS,
              this.handleLayerZoomRangeChange,
            );
            this.stopListening(layers, "remove", this.handleLayerRemoval);
            this.stopListening(
              layers,
              "update reset",
              this.handleLayerGroupMutation,
            );
          });
        }

        this.loadingStateLayerGroups = this.getLayerGroups().filter(Boolean);
        this.listenTo(
          this,
          "change:layers change:layerCategories",
          this.setUpLayerLoadingStateListeners,
        );

        this.loadingStateLayerGroups.forEach((layers) => {
          this.listenTo(
            layers,
            LAYER_LOADING_EVENTS,
            this.handleLayerLoadingStateChange,
          );
          this.listenTo(
            layers,
            LAYER_VISIBILITY_EVENTS,
            this.handleLayerVisibilityChange,
          );
          this.listenTo(
            layers,
            LAYER_RANGE_EVENTS,
            this.handleLayerZoomRangeChange,
          );
          this.listenTo(layers, "remove", this.handleLayerRemoval);
          this.listenTo(layers, "update reset", this.handleLayerGroupMutation);
        });

        this.handleLayerGroupMutation();
      },

      /**
       * Close the removed row's panel and disconnect its views from the map.
       * @param {MapAsset} layer The removed layer or dataset
       * @since 0.0.0
       */
      handleLayerRemoval(layer) {
        this.clearLayerFeatures(layer);
        layer.set({ selected: false, mapModel: null });
        MapAssets.renderLayersFor(layer).forEach((view) =>
          view.set("isLoadingLayer", false),
        );
      },

      /**
       * Rebuild flattened layers after collection mutations and recalculate
       * aggregate loading state.
       * @since 2.41.0
       */
      handleLayerGroupMutation() {
        this.refreshAllLayers();
        LayerLoadingCoordinator.updateLayerLoadingState(this);
      },

      /**
       * Recalculate aggregate loading state when layer readiness metadata changes.
       * @since 2.41.0
       */
      handleLayerLoadingStateChange() {
        const activeFeatures = this.get("restoreState")?.activeFeatures;
        if (this.shouldSyncUrlState() && isNonEmptyArray(activeFeatures)) {
          this.applyFeatureRestoreState();
        }
        LayerLoadingCoordinator.updateLayerLoadingState(this);
      },

      /**
       * Clear hovered and selected features when their layer leaves its
       * zoom range. The camera may still be moving to a shared location.
       * @param {MapAsset} layer The layer that crossed a height limit
       * @since 0.0.0
       */
      handleLayerZoomRangeChange(layer) {
        if (layer.has("zoomRangeStatus")) {
          // A click after scrolling uses the last hover until the mouse moves.
          const hovered = this.get("interactions").get("hoveredFeatures");
          hovered.remove(hovered.where({ mapAsset: layer }));
          this.deselectHiddenFeatures(layer);
        }
        this.handleLayerLoadingStateChange();
      },

      /**
       * Reconcile restore-session waiters when a layer is toggled.
       * Hidden layers should not keep map loading state active.
       * @param {MapAsset} layer The layer whose visibility changed.
       * @param {boolean} visible The layer's new visible value.
       * @since 2.41.0
       */
      handleLayerVisibilityChange(layer, visible) {
        if (visible) {
          this.handleLayerLoadingStateChange();
        } else {
          this.clearLayerFeatures(layer);
          LayerLoadingCoordinator.updateLayerLoadingState(this);
        }
      },

      /**
       * Move to the shared location before looking up its features.
       * @since 2.38.0
       */
      applyRestoreState() {
        if (!this.shouldSyncUrlState()) return;
        const { destination, activeFeatures } = this.get("restoreState");
        const target = isCompletePosition(destination) ? destination : null;
        if (isNonEmptyArray(activeFeatures)) {
          this.featureRestoreController.restoreAtDestination(target);
        } else if (target) {
          this.zoomTo(target);
        }
      },

      /**
       * Set up listeners that keep URL state in sync with the map model.
       * @since 2.38.0
       */
      setUpUrlStateListeners() {
        const interactions = this.get("interactions");
        const selectedFeatures = interactions?.get("selectedFeatures");

        this.stopListening(
          this,
          "change:layers change:layerCategories",
          this.setUpUrlStateListeners,
        );

        if (this.urlStateLayerGroups?.length) {
          this.urlStateLayerGroups.forEach((layers) => {
            this.stopListening(
              layers,
              URL_LAYER_EVENTS,
              this.debouncedUpdateSearchParams,
            );
          });
        }
        this.urlStateLayerGroups = [];

        if (interactions) {
          this.stopListening(
            interactions,
            "change:cameraPosition",
            this.debouncedUpdateSearchParams,
          );
        }

        if (selectedFeatures) {
          this.stopListening(
            selectedFeatures,
            "update",
            this.syncSelectedFeaturesToUrl,
          );
        }

        if (!this.shouldSyncUrlState() || !interactions) {
          return;
        }

        this.listenTo(
          this,
          "change:layers change:layerCategories",
          this.setUpUrlStateListeners,
        );
        this.listenTo(
          interactions,
          "change:cameraPosition",
          this.debouncedUpdateSearchParams,
        );

        const layerGroups = this.getLayerGroups();
        this.urlStateLayerGroups = layerGroups;
        layerGroups.forEach((layers) => {
          if (layers) {
            this.listenTo(
              layers,
              URL_LAYER_EVENTS,
              this.debouncedUpdateSearchParams,
            );
          }
        });

        if (selectedFeatures) {
          this.listenTo(
            selectedFeatures,
            "update",
            this.syncSelectedFeaturesToUrl,
          );
        }
      },

      /**
       * Get selected feature/layer entries from current map interaction state
       * for URL sync.
       * @returns {Array.<{featureId: string, layerId: (string|null)}>}
       * Selected feature state entries.
       * @since 2.40.0
       */
      getSelectedFeatureStateForUrlState() {
        const selectedFeatures = this.getSelectedFeatures();
        const seen = new Set();
        const selected = [];

        (selectedFeatures?.models || []).forEach((feature) => {
          const featureId = getIdFromProperties(feature?.get("properties"));
          if (!featureId) {
            return;
          }

          const mapAsset = feature.get("mapAsset");
          const layerId =
            mapAsset && typeof mapAsset.get === "function"
              ? mapAsset.get("layerId")
              : null;
          const entry = {
            featureId,
            layerId:
              typeof layerId === "string" && layerId.trim().length
                ? layerId.trim()
                : null,
          };
          const dedupeKey = JSON.stringify(entry);
          if (seen.has(dedupeKey)) return;

          seen.add(dedupeKey);
          selected.push(entry);
        });

        return selected;
      },

      /**
       * Write the currently selected feature ids to the URL. Called when
       * selectedFeatures changes. Managed independently from updateSearchParams
       * so that camera/layer syncs cannot inadvertently clear the f param.
       * @since 2.40.0
       */
      syncSelectedFeaturesToUrl() {
        if (!this.shouldSyncUrlState()) return;
        const selectedFeatures = this.getSelectedFeatureStateForUrlState();
        const activeFeatures =
          this.featureRestoreController.getRequestedFeaturesForUrlSync(
            selectedFeatures,
          );
        SearchParams.updateActiveFeatures(activeFeatures);

        const restoreState = this.get("restoreState") || {};
        this.set("restoreState", {
          ...restoreState,
          activeFeatures,
        });
      },

      /**
       * Cancel and clear any in-flight asynchronous feature restore waiters.
       * @since 2.40.0
       */
      clearFeatureRestoreSession() {
        this.featureRestoreController.clearSession();
      },

      /**
       * Get enabled layer ids from live layer groups for URL state sync.
       * @returns {string[]} A normalized list of visible layer ids.
       * @since 2.38.0
       */
      getEnabledLayerIdsForUrlState() {
        return this.getRenderLayers()
          .filter((layer) =>
            layer.compoundLayer
              ? layer.compoundLayer.get("visible") && layer.isSwitchedOn()
              : layer.get("visible"),
          )
          .map((layer) => layer.get("layerId"))
          .filter((layerId) => typeof layerId === "string" && layerId.length);
      },

      /**
       * Update the search parameters related to the current map position and
       * visible layers.
       * @since 2.38.0
       */
      updateSearchParams() {
        if (!this.shouldSyncUrlState()) return;

        const interactions = this.get("interactions");
        const cameraPosition = interactions?.get("cameraPosition");
        const restoreState = this.get("restoreState") || {};
        const partialState = {
          enabledLayerIds: this.getEnabledLayerIdsForUrlState(),
          openPanel: restoreState.openPanel ?? null,
        };

        if (isCompletePosition(cameraPosition)) {
          partialState.destination = cameraPosition;
        }

        SearchParams.updateStateInUrl(partialState);
      },

      /**
       * Retry shared feature lookups as layer data becomes available.
       * @since 2.40.0
       */
      applyFeatureRestoreState() {
        this.featureRestoreController.applyRestoreState();
      },

      /**
       * Indicate that the map widget view should navigate to a given target.
       * This is accomplished by setting the zoom target on the MapInteraction
       * model. The map widget listens to this change and updates the camera
       * position accordingly.
       * @param {Feature|MapAsset|GeoBoundingBox|object} target The target to
       * zoom to. See {@link CesiumWidgetView#flyTo} for more details on types
       * of targets.
       */
      zoomTo(target) {
        this.get("interactions")?.set("zoomTarget", target);
      },

      /**
       * Indicate that the map widget view should navigate to the home position.
       */
      flyHome() {
        this.zoomTo(this.get("homePosition"));
      },

      /** Restore the initial layer settings and deselect features they hide */
      resetLayerVisibility() {
        // Filters, opacity and selection can each trigger a full layer redraw.
        const layersToRedraw = new Set();
        this.layersToRedraw = layersToRedraw;
        try {
          this.getAllLayers().forEach((layer) => layer.resetVisibility());
          this.deselectHiddenFeatures();
        } finally {
          this.layersToRedraw = null;
        }
        layersToRedraw.forEach((layer) => layer.updateAppearance());
      },

      /**
       * Restore the default layers in a new collection.
       * @returns {MapAssets} The new layers collection
       * @since 2.25.0
       */
      resetLayers() {
        const newLayers = new MapAssets(this.defaults().layers);
        this.set("layers", newLayers);
        return newLayers;
      },

      /**
       * @returns {MapAssets[]} When layerCategories are configured, each MapAssets
       * represets layers from one category. When layerCategories doesn't exist, flat
       * layers are used and the array includes exactly one MapAssets with all
       * the layers. Returns an empty array if no layer are found.
       */
      getLayerGroups() {
        if (this.has("layerCategories")) {
          return this.get("layerCategories").getMapAssets();
        }
        if (this.has("layers")) {
          return [this.get("layers")];
        }
        return [];
      },

      /**
       * @returns {MapAsset[]} A flat list of all layer models across all layer
       * groups.
       */
      getAllLayers() {
        return this.getLayerGroups().flatMap((group) => group?.models || []);
      },

      /**
       * Expand each dataset into its views in layer order.
       * @returns {MapAsset[]} Standalone layers and the original view models
       * @since 0.0.0
       */
      getRenderLayers() {
        return this.getAllLayers().flatMap(MapAssets.renderLayersFor);
      },

      /**
       * Move a layer within its list or to another category.
       * @param {MapAsset} asset An existing layer in this map
       * @param {MapAssets} targetLayers An existing layer collection in this map
       * @param {number} index The final zero-based position in the destination
       * @returns {boolean} Whether the layer moved
       * @since 2.41.0
       */
      moveAsset(asset, targetLayers, index) {
        // Get the assets collection that currently contains the asset.
        const source = this.getLayerGroups().find((layers) =>
          layers.get(asset),
        );
        if (!source) {
          throw new Error("Asset not found in any layer group.");
        }
        // If the asset already at desired position do nothing
        if (source === targetLayers && source.indexOf(asset) === index)
          return false;
        const previousSource = source.models.slice();
        const previousTarget =
          source === targetLayers
            ? previousSource
            : targetLayers.models.slice();
        const targetModels = previousTarget.filter((model) => model !== asset);
        targetModels.splice(index, 0, asset);
        if (source !== targetLayers) {
          source.reset(
            previousSource.filter((model) => model !== asset),
            { silent: true },
          );
        }
        targetLayers.reset(targetModels, { silent: true });
        // MapAssets' model factory can leave collection pointing to allLayers.
        Object.assign(asset, { collection: targetLayers });
        // Notify only after both collections contain their completed state.
        if (source !== targetLayers) {
          source.trigger("reset", source, { previousModels: previousSource });
        }
        targetLayers.trigger("reset", targetLayers, {
          previousModels: previousTarget,
        });
        return true;
      },

      /**
       * Add a layer or other asset to the map. This is the best way to add a
       * layer to the map because it will ensure that this map model is set on
       * the layer model. If the map is using layer categories, the layer
       * will be added to the first category.
       * @todo Enable adding a terrain asset.
       * @param {object | MapAsset} asset - A map asset model or object with
       * attributes to set on a new map asset model.
       * @returns {MapAsset} The new layer model.
       * @since 2.25.0
       */
      addAsset(asset) {
        const categories = this.get("layerCategories");
        let layers = categories?.at(0)?.get("mapAssets");
        if (!layers) {
          layers = this.get("layers") || this.resetLayers();
        }
        return layers.addAsset(asset, this);
      },

      /**
       * Remove a layer from the map.
       * @param {MapAsset} asset - The layer model to remove from the map.
       * @since 2.27.0
       */
      removeAsset(asset) {
        if (!asset) return;
        const layerGroups = this.getLayerGroups();
        // Remove by ID because the model is passed directly. Not sure if this
        // is a bug in the MapAssets collection or Backbone?
        layerGroups.forEach((layers) => {
          if (layers) layers.remove(asset.cid);
        });
      },

      /**
       * Validate the map model.
       * @returns {object|null} Null if map is valid, otherwise errors keyed by
       * attribute names.
       */
      validate() {
        // TODO: Minimum required validation logic.
        return null;
      },

      /** @returns {boolean} True if map is valid, otherwise false. */
      isValid() {
        return this.validate() === null;
      },

      /**
       * Return the current map config for saving, for example, into a portal
       * document.
       * @returns {MapConfig} A plain object of settings to save
       * @since 2.41.0
       */
      toConfig() {
        const config = Object.fromEntries(
          MAP_CONFIG_FIELDS_TO_COPY.map((field) => [
            field,
            this.get(field),
          ]).filter(([, value]) => value != null),
        );

        const categories = this.get("layerCategories");

        if (categories?.length) {
          config.layerCategories = categories.map((category) =>
            category.toConfig(),
          );
        } else {
          config.layers = categories ? [] : this.get("layers").toConfig();
        }

        config.terrains = this.get("terrains").toConfig();

        config.viewfinderCardCategories =
          this.get("viewfinderCardsCollection")?.map((category) =>
            category.toConfig(),
          ) || [];

        return JSON.parse(JSON.stringify(config));
      },
    },
  );

  return MapModel;
});
