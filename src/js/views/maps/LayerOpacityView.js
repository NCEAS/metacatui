"use strict";

define([
  "jquery",
  "underscore",
  "backbone",
  "text!templates/maps/layer-opacity.html",
  "jqueryui",
], ($, _, Backbone, Template) => {
  const CLASS_NAMES = {
    sliderContainer: "layer-opacity__slider",
    handle: "layer-opacity__handle",
    range: "layer-opacity__range",
    label: "layer-opacity__label",
  };

  /**
   * @class LayerOpacityView
   * @classdesc A number slider that shows and updates the opacity in a MapAsset
   * model. Moving the slider above zero shows the layer. Moving it to zero
   * hides the layer.
   * @classcategory Views/Maps
   * @name LayerOpacityView
   * @augments Backbone.View
   * @screenshot views/maps/LayerOpacityView.png
   * @since 2.18.0
   * @constructs
   */
  const LayerOpacityView = Backbone.View.extend(
    /** @lends LayerOpacityView.prototype */ {
      /**
       * The type of View this is
       * @type {string}
       */
      type: "LayerOpacityView",

      /**
       * The HTML classes to use for this view's element
       * @type {string}
       */
      className: "layer-opacity",

      /**
       * The model that this view uses
       * @type {MapAsset|undefined|null}
       */
      model: undefined,

      /**
       * The primary HTML template for this view
       * @type {Underscore.template}
       */
      template: _.template(Template),

      /**
       * CSS classes assigned to the HTML elements that make up this view
       * @type {object}
       * @property {string} sliderContainer The element that will be converted
       * by this view into a number slider widget. An element with this class
       * must exist in the template.
       * @property {string} handle The class given to the element that acts as a
       * handle for the slider UI. The handle is created during render and the
       * class is set by the jquery slider widget.
       * @property {string} range The class given to the element that shades the
       * slider from 0 to the current opacity. The range is created during
       * render and the class is set by the jquery slider widget.
       * @property {string} label The element that displays the current opacity
       * value as a percentage. This element is created during render.
       */
      classes: CLASS_NAMES,

      /**
       * Executed when a new LayerOpacityView is created
       * @param {object} [options] A literal object with options to pass to the
       * view
       */
      initialize(options) {
        if (typeof options === "object") {
          Object.assign(this, options);
        }
      },

      /**
       * Renders this view
       * @returns {LayerOpacityView} This view
       */
      render() {
        // Ensure the view's main element has the given class name
        this.el.classList.add(this.className);

        // jQuery UI destroys the previous slider when jQuery removes its element.
        this.$el.html(this.template({}));

        const startOpacity = this.model?.get("opacity") ?? 1;

        // Find the element that will contain the slider
        this.sliderContainer = $(
          this.el.querySelector(`.${this.classes.sliderContainer}`),
        );

        // The model opacity may be updated by this or other views or models.
        // Make sure that the UI reflects any of these changes.
        this.stopListening(this.model, "change:opacity");
        this.listenTo(this.model, "change:opacity", this.updateSlider);

        this.sliderContainer.slider({
          min: 0,
          max: 1,
          range: "min",
          value: startOpacity,
          step: 0.01,
          // classes to add to the slider elements
          classes: {
            "ui-slider": "",
            "ui-slider-handle": this.classes.handle,
            "ui-slider-range": this.classes.range,
          },
          slide: (event, { value }) => {
            if (this.model?.get("status") === "error") {
              event.preventDefault();
            } else {
              this.model?.set({ opacity: value, visible: value > 0 });
            }
          },
        });

        // jQuery UI 1.12 doesn't give the handle slider semantics.
        this.handle = this.sliderContainer.slider("instance").handle.get(0);
        this.handle.setAttribute("role", "slider");
        this.handle.setAttribute("aria-label", "Opacity");
        this.handle.setAttribute("aria-valuemin", "0");
        this.handle.setAttribute("aria-valuemax", "100");

        // Create the element that will display the current opacity value as a
        // percentage. Insert it into the slider handle so that it can be easily
        // positioned just below the handle, even as the handle moves.
        this.opacityLabel = document.createElement("div");
        this.opacityLabel.className = this.classes.label;
        this.handle.append(this.opacityLabel);
        // Show the initial opacity value
        this.updateLabel(startOpacity);

        return this;
      },

      /** Sync the slider handle and label with the layer's opacity */
      updateSlider() {
        const opacity = this.model.get("opacity");
        this.updateLabel(opacity);
        this.sliderContainer.slider("value", opacity);
      },

      /**
       * Update the label with the newOpacity displayed as a percentage
       * @param {number} newOpacity A number between 0 and 1 indicating the new
       * opacity value for the MapAsset model
       */
      updateLabel(newOpacity) {
        if (!this.opacityLabel || typeof newOpacity !== "number") {
          return;
        }
        const opacityPercent = Math.round(newOpacity * 100);
        this.opacityLabel.innerText = `${opacityPercent}%`;
        this.handle.setAttribute("aria-valuenow", opacityPercent);
        this.handle.setAttribute("aria-valuetext", `${opacityPercent}%`);
      },

      /** Stop listening for changes to the layer's opacity */
      onClose() {
        this.stopListening(this.model, "change:opacity");
      },
    },
  );

  return LayerOpacityView;
});
