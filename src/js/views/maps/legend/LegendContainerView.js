"use strict";

define([
  "backbone",
  "underscore",
  "views/maps/legend/LayerLegendView",
  "text!templates/maps/legend/legend-container.html",
], (Backbone, _, LayerLegendView, Template) => {
  const BASE_CLASS = "legend-container";
  const LEGEND_LABEL = "Legend";
  const LOADING_STATUS = "loading";
  const LAYER_EVENTS =
    "change:visible change:zoomRangeStatus change:hideInLegend change:colorPalette";
  const VIEW_EVENTS = `${LAYER_EVENTS} parentVisibilityChanged change:status`;
  const CLASS_NAMES = {
    content: `${BASE_CLASS}__content`,
    header: `${BASE_CLASS}__header`,
    headerIcon: `${BASE_CLASS}__header-icon`,
    headerName: `${BASE_CLASS}__header-name`,
    listIcon: "icon-list-ul",
    caretIcon: "icon-caret-down",
    expandIcon: `${BASE_CLASS}__header-expand`,
    expanded: `${BASE_CLASS}--expanded`,
  };

  /**
   * @class LegendContainerView
   * @classdesc A container for the legend overlay on the map.
   * @classcategory Views/Maps/Legend
   * @name LegendContainerView
   * @augments Backbone.View
   * @screenshot views/maps/legend/LegendContainerView.png
   * @since 2.30.0
   * @constructs
   */
  const LegendContainerView = Backbone.View.extend(
    /** @lends LegendContainerView.prototype */ {
      /** @inheritdoc */
      className: BASE_CLASS,

      /**
       * The model that this view uses
       * @type {Map}
       */
      model: null,

      /** @inheritdoc */
      template: _.template(Template),

      /** @inheritdoc */
      events() {
        return { [`click .${CLASS_NAMES.header}`]: "toggleExpanded" };
      },

      /** @inheritdoc */
      render() {
        this.onClose();
        this.$el.html(
          this.template({
            classNames: CLASS_NAMES,
            label: LEGEND_LABEL,
            expanded: this.el.classList.contains(CLASS_NAMES.expanded),
          }),
        );

        this.listenTo(this.model, "change:allLayers", this.render);
        this.model.getRenderLayers().forEach((layer, index) => {
          const update = () => this.updateLayerLegend(layer, index);
          const events = layer.compoundLayer ? VIEW_EVENTS : LAYER_EVENTS;
          this.listenTo(layer, events, update);
          update();
        });
      },

      /** Open or close the legend */
      toggleExpanded() {
        const expanded = this.el.classList.toggle(CLASS_NAMES.expanded);
        this.$(`.${CLASS_NAMES.header}`).attr("aria-expanded", expanded);
      },

      /**
       * Update one layer's legend without disturbing the other swatches.
       * @param {MapAsset} layer The layer that changed
       * @param {number} index The layer's position in the map
       * @since 0.0.0
       */
      updateLayerLegend(layer, index) {
        const previous = this.legendViews[index];
        if (previous) {
          if (previous.el.contains(document.activeElement)) {
            this.el.querySelector(`.${CLASS_NAMES.header}`).focus();
          }
          previous.remove();
          this.legendViews[index] = null;
        }

        const palette = layer.get("colorPalette");
        if (
          !layer.isEnabledAtCurrentHeight() ||
          (layer.compoundLayer && layer.get("status") === LOADING_STATUS) ||
          layer.get("hideInLegend") ||
          !palette ||
          palette.get("colors").isEmpty()
        ) {
          return;
        }

        const filterModel = layer
          .get("filters")
          ?.getCategoricalFiltersWithChoices()
          .find((filter) => filter.matchesPalette(palette));
        const label = layer.get("label");
        const view = new LayerLegendView({
          filterModel,
          model: palette,
          layerName: layer.compoundLayer
            ? `${layer.compoundLayer.get("label")} · ${label}`
            : label,
          layerModel: layer,
        });
        view.render();
        if (!view.el.childElementCount) return;

        // Keep the map's layer order when a layer comes back into range.
        let next = index + 1;
        while (next < this.legendViews.length && !this.legendViews[next]) {
          next += 1;
        }
        const content = this.el.querySelector(`.${CLASS_NAMES.content}`);
        content.insertBefore(view.el, this.legendViews[next]?.el ?? null);
        this.legendViews[index] = view;
      },

      /**
       * Stop listening for layer and filter changes when the map closes.
       * @since 0.0.0
       */
      onClose() {
        this.stopListening();
        this.legendViews?.forEach((view) => view?.remove());
        this.legendViews = [];
      },

      /**
       * Remove the layer legends and the legend container.
       * @returns {LegendContainerView} This view
       * @since 0.0.0
       */
      remove() {
        this.onClose();
        return Backbone.View.prototype.remove.call(this);
      },
    },
  );

  return LegendContainerView;
});
