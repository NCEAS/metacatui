"use strict";

define([
  "backbone",
  "underscore",
  "views/maps/legend/LayerLegendView",
  "text!templates/maps/legend/legend-container.html",
], (Backbone, _, LayerLegendView, Template) => {
  const BASE_CLASS = "legend-container";
  const CLASS_NAMES = {
    content: `${BASE_CLASS}__content`,
    header: `${BASE_CLASS}__header`,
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
          }),
        );

        this.updateLegend();
        this.listenTo(this.model, "change:allLayers", this.render);
        const allLayers =
          typeof this.model.getAllLayers === "function"
            ? this.model.getAllLayers()
            : this.model.get("allLayers")?.models || [];

        allLayers.forEach((layer) => {
          this.listenTo(
            layer,
            "change:visible change:hideInLegend",
            this.updateLegend,
          );

          const filter = this.getEditablePaletteFilter(layer);
          if (filter) {
            this.listenTo(filter, "change:values", this.updateLegend);
          }
        });
      },

      /**
       * Find the editable filter for the palette's property.
       * @param {MapAsset} layer The layer that supplies the palette
       * @returns {VectorFilter|undefined} The matching editable filter
       * @since 0.0.0
       */
      getEditablePaletteFilter(layer) {
        const property = layer.get("colorPalette")?.get("property");
        return layer
          .get("filters")
          ?.getEditableFilters?.()
          .find((filter) => filter.get("property") === property);
      },

      /**
       * Highlight swatches for the values selected in the filter.
       * @param {AssetColorPalette} colorPaletteModel The layer's color palette
       * @param {VectorFilter} filter The editable filter for that palette
       */
      updateColorPalette(colorPaletteModel, filter) {
        const selected = filter.get("values");
        colorPaletteModel.get("colors").forEach((color) => {
          color.set("filterActive", selected.includes(color.get("value")));
        });
      },

      /**
       * Toggles the expanded state of the legend container.
       */
      toggleExpanded() {
        this.$el.toggleClass(CLASS_NAMES.expanded);
      },

      /**
       * Updates the legend with the current color palettes.
       */
      updateLegend() {
        const content = this.$(`.${CLASS_NAMES.content}`).empty();
        const allLayers =
          typeof this.model.getAllLayers === "function"
            ? this.model.getAllLayers()
            : this.model.get("allLayers")?.models || [];

        allLayers.forEach((layer) => {
          const palette = layer.get("colorPalette");
          if (
            !layer.get("visible") ||
            layer.get("hideInLegend") ||
            !palette ||
            palette.get("colors").isEmpty()
          ) {
            return;
          }

          const filterModel = this.getEditablePaletteFilter(layer);

          if (filterModel) {
            this.updateColorPalette(palette, filterModel);
          }

          const layerLegendView = new LayerLegendView({
            filterModel,
            model: palette,
            layerName: layer.get("label"),
            layerModel: layer,
          });
          layerLegendView.render();
          content.append(layerLegendView.el);
        });
      },
    },
  );

  return LegendContainerView;
});
