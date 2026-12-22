"use strict";

define([
  "backbone",
  "underscore",
  "common/ValueUtilities",
  "text!templates/maps/legend/continuous-swatch.html",
], (Backbone, _, ValueUtilities, Template) => {
  const BASE_CLASS = "continuous-swatch";
  const CLASS_NAMES = {
    swatch: `${BASE_CLASS}__swatch`,
  };

  /**
   * @class ContinuousSwatchView
   * @classdesc A view for a continuous swatch-value pair in a legend.
   * @classcategory Views/Maps/Legend
   * @name ContinuousSwatchView
   * @augments Backbone.View
   * @screenshot views/maps/legend/ContinuousSwatchView.png
   * @since 2.30.0
   * @constructs
   */
  const ContinuousSwatchView = Backbone.View.extend(
    /** @lends ContinuousSwatchView.prototype */ {
      /** @inheritdoc */
      className: BASE_CLASS,

      /** @inheritdoc */
      template: _.template(Template),

      /**
       * The palette model that this view uses
       * @type {AssetColorPalette}
       */
      model: null,

      /** @inheritdoc */
      initialize(options) {
        this.model = options.model;

        this.stopListening(this.model, "change:minVal change:maxVal");
        this.listenTo(this.model, "change:minVal change:maxVal", this.render);
      },

      /** @inheritdoc */
      render() {
        const values = this.model.getContinuousValues();
        const min = values[0];
        const max = values.at(-1);
        const hasRange = min != null && max != null;
        this.el.style.display = hasRange ? "" : "none";
        if (!hasRange) return;

        const mid = (min + max) / 2;
        const range = max - min;
        this.$el.html(
          this.template({
            classNames: CLASS_NAMES,
            min: ValueUtilities.formatNumber(min, range),
            mid: ValueUtilities.formatNumber(mid, range),
            max: ValueUtilities.formatNumber(max, range),
          }),
        );

        this.$(`.${CLASS_NAMES.swatch}`).css(this.model.getGradientStyle());
      },
    },
  );

  return ContinuousSwatchView;
});
