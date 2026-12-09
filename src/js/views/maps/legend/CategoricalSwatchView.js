"use strict";

define([
  "backbone",
  "underscore",
  "text!templates/maps/legend/categorical-swatch.html",
], (Backbone, _, Template) => {
  const BASE_CLASS = "categorical-swatch";
  const CLASS_NAMES = {
    listItem: "list-item",
    swatch: `${BASE_CLASS}__swatch`,
    value: `${BASE_CLASS}__value`,
  };

  /**
   * @class CategoricalSwatchView
   * @classdesc A view for a categorical swatch-value pair in a legend.
   * @classcategory Views/Maps/Legend
   * @name CategoricalSwatchView
   * @augments Backbone.View
   * @screenshot views/maps/legend/CategoricalSwatchView.png
   * @since 2.30.0
   * @constructs
   */
  const CategoricalSwatchView = Backbone.View.extend(
    /** @lends CategoricalSwatchView.prototype */ {
      /** @inheritdoc */
      className: BASE_CLASS,

      /** @inheritdoc */
      template: _.template(Template),

      /**
       * The model that this view uses
       * @type {AssetColor}
       */
      model: null,

      /**
       * A function that gives the events this view will listen to and the associated
       * function to call.
       * @returns {object} Returns an object with events in the format 'event selector':
       * 'function'
       */
      events() {
        return {
          click: "onLegendItemClick", // fires when you click anywhere on each legend swatch element
        };
      },

      /** @inheritdoc */
      initialize(options) {
        this.model = options.model;
        this.filterModel = options.filterModel;
        this.layer = options.layerModel;
      },

      /** @inheritdoc */
      render() {
        this.$el.html(
          this.template({
            classNames: CLASS_NAMES,
            value: this.model.get("label") || this.model.get("value"),
          }),
        );

        this.$(`.${CLASS_NAMES.swatch}`).css(
          "background-color",
          this.model.getCss(),
        );

        if (this.filterModel) {
          this.el.classList.add(CLASS_NAMES.listItem);
          this.showFilterStatus();
        }
      },

      /** Dim the swatch and label when its value is unselected */
      showFilterStatus() {
        const opacity = this.model.get("filterActive") ? 1 : 0.25;
        this.$(`.${CLASS_NAMES.swatch}`).css("opacity", opacity);
        this.$(`.${CLASS_NAMES.value}`).css("opacity", opacity);
      },

      /** Toggle this value and hide the layer when the last value is cleared */
      onLegendItemClick() {
        if (!this.filterModel) return;

        const selectedValue = this.model.get("value");
        const oldFilterValues = this.filterModel.get("values") || [];
        const wasSelected = oldFilterValues.includes(selectedValue);
        const newFilterValues = wasSelected
          ? oldFilterValues.filter((value) => value !== selectedValue)
          : [...oldFilterValues, selectedValue];
        this.model.set("filterActive", !wasSelected);

        // Hide before clearing because an empty filter matches every value.
        if (!newFilterValues.length) {
          this.layer.setVisibility(false);
        }
        this.filterModel.set("values", newFilterValues);
        this.showFilterStatus();
      },
    },
  );

  return CategoricalSwatchView;
});
