"use strict";

define([
  "backbone",
  "underscore",
  "common/Utilities",
  "showdownXssFilter",
  "text!templates/maps/legend/categorical-swatch.html",
], (Backbone, _, Utilities, sanitizeHTML, Template) => {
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

      /** @inheritdoc */
      events: { click: "onLegendItemClick" },

      /** @inheritdoc */
      initialize(options) {
        this.model = options.model;
        this.filterModel = options.filterModel;
        this.layer = options.layerModel;
        if (this.filterModel) {
          this.el.type = "button";
          this.el.classList.add(CLASS_NAMES.listItem);
          this.listenTo(
            this.filterModel,
            "change:values",
            this.showFilterStatus,
          );
        }
      },

      /** @inheritdoc */
      render() {
        this.$el.html(this.template({ classNames: CLASS_NAMES }));
        const caption = this.el.querySelector(`.${CLASS_NAMES.value}`);
        const label = this.model.get("label");
        if (label && !this.filterModel) {
          caption.innerHTML = sanitizeHTML(label);
        } else {
          Utilities.setInlineLabel(caption, label, this.model.get("value"));
        }

        this.$(`.${CLASS_NAMES.swatch}`).css(
          "background-color",
          this.model.getCss(),
        );

        if (this.filterModel) this.showFilterStatus();
      },

      /** Update the selection without moving keyboard focus */
      showFilterStatus() {
        const selected = this.filterModel
          .get("values")
          .includes(this.model.get("value"));
        this.el.setAttribute("aria-pressed", String(selected));
      },

      /** Toggle the category by its stored value */
      onLegendItemClick() {
        if (!this.filterModel) return;

        const selectedValue = this.model.get("value");
        const oldFilterValues = this.filterModel.get("values");
        const wasSelected = oldFilterValues.includes(selectedValue);
        const newFilterValues = wasSelected
          ? oldFilterValues.filter((value) => value !== selectedValue)
          : [...oldFilterValues, selectedValue];
        this.layer.setFilterValues(this.filterModel, newFilterValues);
      },
    },
  );

  return CategoricalSwatchView;
});
