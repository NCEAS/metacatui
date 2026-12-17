"use strict";

define([
  "backbone",
  "underscore",
  "views/maps/legend/LayerLegendView",
  "text!templates/maps/legend/legend-container.html",
], (Backbone, _, LayerLegendView, Template) => {
  const BASE_CLASS = "legend-container";
  const LEGEND_LABEL = "Legend";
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
        this.stopListening();
        this.$el.html(
          this.template({
            classNames: CLASS_NAMES,
            label: LEGEND_LABEL,
            expanded: this.el.classList.contains(CLASS_NAMES.expanded),
          }),
        );

        this.listenTo(this.model, "change:allLayers", this.render);
        this.layers =
          typeof this.model.getAllLayers === "function"
            ? this.model.getAllLayers()
            : this.model.get("allLayers")?.models || [];

        this.layers.forEach((layer) => {
          this.listenTo(
            layer,
            "change:visible change:zoomRangeStatus change:hideInLegend change:colorPalette",
            this.updateLegend,
          );
        });
        this.updateLegend();
      },

      /** Open or close the legend */
      toggleExpanded() {
        const expanded = this.el.classList.toggle(CLASS_NAMES.expanded);
        this.$(`.${CLASS_NAMES.header}`).attr("aria-expanded", expanded);
      },

      /** Show the palettes for visible layers */
      updateLegend() {
        const content = this.el.querySelector(`.${CLASS_NAMES.content}`);
        // Move focus to the header before removing the focused swatch.
        if (content.contains(document.activeElement)) {
          this.el.querySelector(`.${CLASS_NAMES.header}`).focus();
        }
        this.legendViews?.forEach((view) => view.remove());
        this.legendViews = [];
        this.layers.forEach((layer) => {
          const palette = layer.get("colorPalette");
          if (
            !layer.isEnabledAtCurrentHeight() ||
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
          const layerLegendView = new LayerLegendView({
            filterModel,
            model: palette,
            layerName: layer.get("label"),
            layerModel: layer,
          });
          layerLegendView.render();
          if (layerLegendView.el.childElementCount) {
            this.legendViews.push(layerLegendView);
            content.append(layerLegendView.el);
          }
        });
      },

      /**
       * Stop listening for layer and filter changes when the map closes.
       * @since 0.0.0
       */
      onClose() {
        this.stopListening();
        this.legendViews?.forEach((view) => view.remove());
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
