"use strict";

define([
  "underscore",
  "backbone",
  "models/maps/Map",
  "text!templates/maps/map.html",
  // SubViews
  "views/maps/MapWidgetContainerView",
  "views/maps/ToolbarView",
  "views/maps/FeatureInfoView",
  "views/maps/LayerDetailsView",
  "views/maps/VisualizationPanelView",
  "views/maps/export/MapExportController",
  // CSS
  `text!${MetacatUI.root}/css/map-view.css`,
], (
  _,
  Backbone,
  Map,
  Template,
  // SubViews
  MapWidgetContainerView,
  ToolbarView,
  FeatureInfoView,
  LayerDetailsView,
  VisualizationPanelView,
  MapExportController,
  // CSS
  MapCSS,
) => {
  const CLASS_NAMES = {
    mapWidgetContainer: "map-view__map-widget-container",
    featureInfoContainer: "map-view__feature-info-container",
    toolbarContainer: "map-view__toolbar-container",
    layerDetailsContainer: "map-view__layer-details-container",
    portalIndicator: "map-view__portal",
  };

  /**
   * @class MapView
   * @classdesc An interactive 2D or 3D map for geospatial data.
   * @classcategory Views/Maps
   * @name MapView
   * @augments Backbone.View
   * @screenshot views/maps/MapView.png
   * @since 2.18.0
   * @constructs
   */
  const MapView = Backbone.View.extend(
    /** @lends MapView.prototype */ {
      /**
       * The type of View this is
       * @type {string}
       */
      type: "MapView",

      /**
       * The HTML classes to use for this view's element
       * @type {string}
       */
      className: "map-view",

      /**
       * The model that this view uses
       * @type {Map|null}
       */
      model: null,

      /**
       * The primary HTML template for this view
       * @type {Underscore.template}
       */
      template: _.template(Template),

      /**
       * @typedef {object} MapViewOptions
       * @property {Map} [model] The map model that contains the configs for
       * this map view.
       * @property {boolean} [isPortalMap] Indicates whether the map view is a
       * part of a portal, which is styled differently.
       * @property {Portal} [portalModel] The portal that contains the map, used
       * for the logo and name on exported images.
       */

      /**
       * Load the map styles and use the supplied map or create one.
       * @param {MapViewOptions} [options] View options
       */
      initialize(options) {
        // Add the CSS required for this view and its sub-views.
        MetacatUI.appModel.addCSS(MapCSS, "mapView");

        this.model = options?.model || new Map();
        this.isPortalMap = options?.isPortalMap;
        this.portalModel = options?.portalModel;
      },

      /**
       * Renders this view
       * @returns {MapView} This view
       */
      render() {
        // Let jQuery clean up the toolbar and layer widgets on re-render.
        this.$el.html(this.template());

        // Ensure the view's main element has the given class name
        this.el.classList.add(this.className);
        if (this.isPortalMap) {
          this.el.classList.add(CLASS_NAMES.portalIndicator);
        }

        // Select the elements that will be updatable
        this.subElements = {};
        Object.entries(CLASS_NAMES).forEach(([element, className]) => {
          this.subElements[element] = this.el.querySelector(`.${className}`);
        });

        // Render the (Cesium) map
        this.renderMapWidget();

        // Optionally add the toolbar, layer details, and feature info box.
        if (this.model.get("showToolbar")) {
          this.renderToolbar();
          this.renderLayerDetails();
        }
        if (this.model.get("showFeatureInfo")) {
          this.renderFeatureInfo();
        }
        this.renderVisualizationPanel();
        return this;
      },

      /**
       * Render the visualization panel and open it when the map has an active
       * visualization URL.
       * @returns {VisualizationPanelView} Returns the rendered panel view
       * @since 2.37.0
       */
      renderVisualizationPanel() {
        const view = this;
        view.visualizationPanel = new VisualizationPanelView();
        view.visualizationPanel.render();
        view.subElements.mapWidgetContainer.appendChild(
          view.visualizationPanel.el,
        );

        view.stopListening(view.model, "change:activeVisualizationUrl");
        view.listenTo(
          view.model,
          "change:activeVisualizationUrl",
          (model, url) => {
            if (url) {
              view.visualizationPanel.open({
                action: model.get("activeVisualizationAction"),
                url,
              });
            } else {
              view.visualizationPanel.close();
            }
          },
        );

        const activeVisualizationUrl = view.model.get("activeVisualizationUrl");
        if (activeVisualizationUrl) {
          view.visualizationPanel.open({
            action: view.model.get("activeVisualizationAction"),
            url: activeVisualizationUrl,
          });
        }

        view.stopListening(view.visualizationPanel, "mcui:state");
        view.listenTo(view.visualizationPanel, "mcui:state", (payload) => {
          view.model.trigger("visualization:state", payload);
        });

        // Keep map model in sync when the panel is closed via its own button or
        // the Escape key (which triggers the "close" event on the panel).
        view.stopListening(view.visualizationPanel, "close");
        view.listenTo(view.visualizationPanel, "close", () => {
          view.model.set({
            activeVisualizationAction: null,
            activeVisualizationActionId: null,
            activeVisualizationUrl: null,
          });
        });

        return view.visualizationPanel;
      },

      /**
       * Render the map widget and its geospatial data.
       * @returns {MapWidgetContainerView} Returns the rendered view
       */
      renderMapWidget() {
        this.mapWidgetContainer = new MapWidgetContainerView({
          el: this.subElements.mapWidgetContainer,
          model: this.model,
        });
        this.mapWidgetContainer.render();
        return this.mapWidgetContainer;
      },

      /**
       * Renders the toolbar element that contains sections for viewing and
       * editing the layer list.
       * @returns {ToolbarView} Returns the rendered view
       */
      renderToolbar() {
        const initialOpenPanelId =
          this.model.get("restoreState")?.openPanel || null;
        this.toolbar = new ToolbarView({
          el: this.subElements.toolbarContainer,
          model: this.model,
          initialOpenPanelId,
        });
        this.stopListening(this.toolbar, "toolbar:activePanelChanged");
        this.listenTo(this.toolbar, "toolbar:activePanelChanged", (panelId) => {
          const restoreState = this.model.get("restoreState") || {};
          if (restoreState.openPanel === panelId) return;

          this.model.set("restoreState", {
            ...restoreState,
            openPanel: panelId,
          });
          this.model.updateSearchParams();
        });
        this.toolbar.render();
        this.renderExportController();
        return this.toolbar;
      },

      /**
       * Creates the controller that runs the "Export Map" tool, if the map is
       * configured to show it and the toolbar has the export section.
       * @returns {MapExportController|null} The controller, or null if the tool
       * is not available.
       * @since 0.0.0
       */
      renderExportController() {
        this.exportController?.onClose();
        this.exportController = null;
        const surface = this.mapWidgetContainer?.getExportSurface?.();
        const exportSection = this.toolbar?.getSectionByKey("export");
        if (!this.model.get("showExportMap") || !exportSection || !surface) {
          // Without a controller, pinning the section would trap the toolbar.
          if (exportSection) exportSection.linkEl.hidden = true;
          return null;
        }
        exportSection.linkEl.hidden = false;
        this.exportController = new MapExportController({
          model: this.model,
          toolbar: this.toolbar,
          surface,
          rootEl: this.el,
          portalModel: this.portalModel,
          repository: {
            name: MetacatUI.appModel.get("repositoryName"),
            url: `${window.location.origin}${MetacatUI.root}`,
            portalTerm: MetacatUI.appModel.get("portalTermPlural"),
          },
        });
        return this.exportController;
      },

      /**
       * Show the first selected feature. When the selection changes, show the
       * last feature in the updated collection.
       * @returns {FeatureInfoView} The feature info panel
       */
      renderFeatureInfo() {
        const view = this;
        const interactions = view.model.get("interactions");
        const features = view.model.getSelectedFeatures();

        view.featureInfo = new FeatureInfoView({
          el: view.subElements.featureInfoContainer,
          mapModel: view.model,
          model: features.at(0),
        }).render();

        // When the selectedFeatures collection changes, update the feature info
        // view
        view.stopListening(features, "update");
        view.listenTo(features, "update", () => {
          view.featureInfo.changeModel(features.at(-1));
        });

        // Rebuild the panel if the map replaces the selected features
        // collection.
        const event = "change:selectedFeatures";
        view.stopListening(interactions, event);
        view.listenTo(interactions, event, view.renderFeatureInfo);
        return view.featureInfo;
      },

      /**
       * Renders the layer details view that is displayed when a user clicks on
       * a layer in the toolbar.
       * @returns {LayerDetailsView} Returns the rendered view
       */
      renderLayerDetails() {
        this.layerDetails = new LayerDetailsView({
          el: this.subElements.layerDetailsContainer,
        });
        this.layerDetails.render();

        // Selecting a layer can deselect the previous layer after this panel
        // has switched. Only close the panel for the layer it still shows.
        this.model.getLayerGroups().forEach((layers) => {
          this.stopListening(layers);
          this.listenTo(layers, "change:selected", (layerModel, selected) => {
            if (selected === false) {
              if (this.layerDetails.model !== layerModel) return;
              this.layerDetails.updateModel(null);
              this.layerDetails.close();
            } else {
              this.layerDetails.updateModel(layerModel);
              this.layerDetails.open();
            }
          });
        });

        return this.layerDetails;
      },

      /**
       * Get a list of the views that this view contains.
       * @returns {Array<(Backbone.View|undefined)>} Child views, including
       * undefined entries for views that have yet to render
       * @since 2.27.0
       */
      getSubViews() {
        return [
          this.exportController,
          this.mapWidgetContainer,
          this.toolbar,
          this.featureInfo,
          this.layerDetails,
          this.visualizationPanel,
        ];
      },

      /**
       * Executed when the view is closed. This will close all of the sub-views.
       * @since 2.27.0
       */
      onClose() {
        const subViews = this.getSubViews();
        subViews.forEach((subView) => {
          if (subView && typeof subView.onClose === "function") {
            subView.onClose();
          }
        });
      },
    },
  );

  /**
   * CSS classes used by MapView.
   * @type {Object<string, string>}
   * @since 0.0.0
   */
  MapView.CLASS_NAMES = CLASS_NAMES;

  return MapView;
});
