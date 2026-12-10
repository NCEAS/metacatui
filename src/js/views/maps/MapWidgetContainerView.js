"use strict";

define([
  "backbone",
  "views/maps/CesiumWidgetView",
  "views/maps/legend/LegendContainerView",
  "views/maps/MapStatusBarView",
  "views/maps/export/surface/CesiumExportSurface",
], (
  Backbone,
  CesiumWidgetView,
  LegendContainerView,
  MapStatusBarView,
  CesiumExportSurface,
) => {
  /**
   * @class MapWidgetContainerView
   * @classdesc A container for CesiumWidgetView and other map overlays, e.g. lat/lng, legends, etc.
   * @classcategory Views/Maps
   * @name MapWidgetContainerView
   * @augments Backbone.View
   * @since 2.30.0
   * @constructs
   */
  const MapWidgetContainerView = Backbone.View.extend(
    /** @lends MapWidgetContainerView.prototype */ {
      /**
       * The model that this view uses
       * @type {Map}
       */
      model: null,

      /** @inheritdoc */
      el: null,

      /** @inheritdoc */
      initialize(options) {
        this.el = options.el;
        this.model = options.model;
      },

      /** @inheritdoc */
      render() {
        this.renderMapWidget();
        this.renderLegendContainer();

        if (this.model.get("showScaleBar")) {
          this.renderStatusBar();
        }
      },

      /** Renders Cesium map. Currently, this uses the MapWidgetContainerView, but this function could be modified to use an alternative map widget in the future. */
      renderMapWidget() {
        const mapWidget = new CesiumWidgetView({
          el: this.el,
          model: this.model,
        });
        mapWidget.render();
        this.mapWidget = mapWidget;
      },

      /** Renders legend overlay. */
      renderLegendContainer() {
        const legendContainerView = new LegendContainerView({
          model: this.model,
        });
        legendContainerView.render();
        this.$el.append(legendContainerView.el);
        this.legendContainerView = legendContainerView;
      },

      /**
       * Renders the status bar, which shows the scale bar (current mouse position
       * and map scale) along with a loading indicator that appears beneath it while
       * map layers are loading.
       */
      renderStatusBar() {
        const interactions = this.model.get("interactions");
        if (!interactions) {
          this.listenToOnce(
            this.model,
            "change:interactions",
            this.renderStatusBar,
          );
          return;
        }

        if (this.statusBar) {
          if (typeof this.statusBar.onClose === "function") {
            this.statusBar.onClose();
          }
          this.statusBar.remove();
          this.statusBar = null;
        }

        const statusBar = new MapStatusBarView({
          model: this.model,
          scaleModel: interactions.get("scale"),
          pointModel: interactions.get("mousePosition"),
        });
        statusBar.render();
        this.statusBar = statusBar;
        this.$el.append(statusBar.el);

        // If the interaction model or relevant sub-models are ever completely
        // replaced for any reason, re-render the status bar.
        this.listenToOnce(
          interactions,
          "change:scale change:mousePosition",
          this.renderStatusBar,
        );
        this.listenToOnce(
          this.model,
          "change:interactions",
          this.renderStatusBar,
        );
      },

      /**
       * Gets the map, wrapped in the interface that the map export tool uses.
       * When the map widget is replaced by another, return that widget's
       * adapter here; see {@link ExportSurface}.
       * @returns {ExportSurface|null} The map, or null if it has not been
       * rendered.
       * @since 0.0.0
       */
      getExportSurface() {
        if (!this.mapWidget?.scene) return null;
        return new CesiumExportSurface(this.mapWidget);
      },

      /** Call the onClose method of each subview. */
      onClose() {
        const subViews = [
          this.statusBar,
          this.legendContainerView,
          this.mapWidget,
        ];
        subViews.forEach((subView) => {
          if (subView && typeof subView.onClose === "function") {
            subView.onClose();
          }
        });
      },
    },
  );

  return MapWidgetContainerView;
});
