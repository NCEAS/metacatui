"use strict";

define([
  "backbone",
  "underscore",
  "models/maps/AssetColor",
  "showdownXssFilter",
  "views/maps/legend/CategoricalSwatchView",
  "views/maps/legend/ContinuousSwatchView",
  "text!templates/maps/legend/layer-legend.html",
], (
  Backbone,
  _,
  AssetColor,
  sanitizeHTML,
  CategoricalSwatchView,
  ContinuousSwatchView,
  Template,
) => {
  const BASE_CLASS = "layer-legend";
  const CLASS_NAMES = {
    palette: `${BASE_CLASS}__palette`,
    icon: "list-item__icon",
    filterIcon: "list-item__filter-icon",
    filterIconActive: "list-item__filter-icon--active",
    layerName: `${BASE_CLASS}__layer-name`,
  };

  /**
   * @class LayerLegendView
   * @classdesc A legend view for a particular layer that contains the layer name and the color
   * details.
   * @classcategory Views/Maps/Legend
   * @name LayerLegendView
   * @augments Backbone.View
   * @screenshot views/maps/legend/LayerLegendView.png
   * @since 2.30.0
   * @constructs
   */
  const LayerLegendView = Backbone.View.extend(
    /** @lends LayerLegendView.prototype */ {
      /** @inheritdoc */
      className: BASE_CLASS,

      /**
       * The palette model that this view uses
       * @type {AssetColorPalette}
       */
      model: null,

      /**
       * The name of the layer that this legend applies to.
       * @type {string}
       */
      layerName: null,

      /** @inheritdoc */
      template: _.template(Template),

      /** @inheritdoc */
      initialize(options) {
        this.filterModel = options.filterModel;
        this.model = options.model;
        this.layerName = options.layerName;
        this.layerModel = options.layerModel;
      },

      /** @inheritdoc */
      render() {
        const paletteType = this.model.get("paletteType");
        if (paletteType === "categorical") {
          this.renderCategoricalPalette();
        } else if (paletteType === "continuous") {
          this.renderContinuousPalette();
        }
      },

      /**
       * Render the legend heading and palette container.
       * @param {boolean} [showFilterIcon] Whether the viewer can toggle categories
       */
      renderTemplate(showFilterIcon = false) {
        let name;
        const property = this.model.get("label") || this.model.get("property");
        if (this.layerName && property) {
          name = `${this.layerName} (${property})`;
        } else {
          name = this.layerName || property;
        }

        this.$el.html(
          this.template({
            classNames: CLASS_NAMES,
            name: sanitizeHTML(name),
          }),
        );

        const heading = this.el.querySelector(`.${CLASS_NAMES.layerName}`);
        if (showFilterIcon && heading) {
          const filterIconEl = document.createElement("span");
          const classes = [
            CLASS_NAMES.icon,
            CLASS_NAMES.filterIcon,
            CLASS_NAMES.filterIconActive,
          ];
          filterIconEl.classList.add(...classes);
          filterIconEl.title = "Filter by property"; // add tooltip
          filterIconEl.innerHTML = `<i class="icon icon-filter"></i>`;
          heading.prepend(filterIconEl);
        }
      },

      /** Show a swatch for each allowed category */
      renderCategoricalPalette() {
        const colors = [];
        const remainingChoices = new Set(this.filterModel?.get("allValues"));
        this.model.get("colors").forEach((color) => {
          const value = color.get("value");
          if (this.filterModel && !remainingChoices.has(value)) return;
          colors.push(color);
          remainingChoices.delete(value);
        });

        // Keep choices independently selectable when they share the fallback colour.
        remainingChoices.forEach((value) => {
          colors.push(
            new AssetColor({ value, color: this.model.getDefaultColor() }),
          );
        });
        if (!colors.length) return;

        const editable = this.filterModel?.isEditable();
        this.renderTemplate(editable);
        const palette = this.el.querySelector(`.${CLASS_NAMES.palette}`);
        this.swatches = colors.map((color) => {
          const swatch = new CategoricalSwatchView({
            tagName: editable ? "button" : "div",
            model: color,
            filterModel: editable ? this.filterModel : undefined,
            layerModel: this.layerModel,
          });
          swatch.render();
          palette.append(swatch.el);
          return swatch;
        });
      },

      /** Show the continuous colour scale */
      renderContinuousPalette() {
        this.renderTemplate();
        const swatch = new ContinuousSwatchView({
          model: this.model,
        });
        swatch.render();

        this.$(`.${CLASS_NAMES.palette}`).append(swatch.el);
        this.swatches = [swatch];
      },

      /**
       * Remove the swatches and their listeners with the layer legend.
       * @returns {LayerLegendView} This view
       * @since 0.0.0
       */
      remove() {
        this.swatches?.forEach((swatch) => swatch.remove());
        return Backbone.View.prototype.remove.call(this);
      },
    },
  );

  return LayerLegendView;
});
