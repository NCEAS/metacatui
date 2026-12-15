"use strict";

define([
  "underscore",
  "backbone",
  "showdownXssFilter",
  "views/maps/VectorFilterView",
  "views/maps/LayerOpacityView",
  "text!templates/maps/layer-controls.html",
], (
  _,
  Backbone,
  sanitizeHTML,
  VectorFilterView,
  LayerOpacityView,
  Template,
) => {
  const BASE_CLASS = "layer-controls";
  const CLASS_NAMES = {
    base: BASE_CLASS,
    notification: `${BASE_CLASS}__notification`,
    description: `${BASE_CLASS}__description`,
    attribution: `${BASE_CLASS}__attribution`,
    settings: `${BASE_CLASS}__settings`,
    filter: `${BASE_CLASS}__filter`,
    opacity: `${BASE_CLASS}__opacity`,
    label: `${BASE_CLASS}__label`,
  };

  /**
   * @class LayerControlsView
   * @classdesc Description, notice and interactive controls for one map asset.
   * @classcategory Views/Maps
   * @name LayerControlsView
   * @augments Backbone.View
   * @since 0.0.0
   * @constructs
   */
  const LayerControlsView = Backbone.View.extend(
    /** @lends LayerControlsView.prototype */ {
      type: "LayerControlsView",
      className: CLASS_NAMES.base,
      classes: CLASS_NAMES,
      template: _.template(Template),

      /** @inheritdoc */
      render() {
        this.onClose();
        const { model } = this;
        const hasEditableFilters = model
          .get("filters")
          ?.getEditableFilters().length;
        this.$el.html(
          this.template({
            classNames: CLASS_NAMES,
            notice: model.get("notification"),
            hasEditableFilters,
          }),
        );

        const settings = this.el.querySelector(`.${CLASS_NAMES.settings}`);
        // Parse each field separately so an unclosed link can't wrap the controls.
        ["description", "attribution"].forEach((field) => {
          const value = model.get(field);
          if (!value) return;
          const block = document.createElement("div");
          block.className = CLASS_NAMES[field];
          block.innerHTML = sanitizeHTML(value);
          settings.before(block);
        });

        if (hasEditableFilters) {
          this.filter = new VectorFilterView({ model });
          settings
            .querySelector(`.${CLASS_NAMES.filter}`)
            .append(this.filter.el);
          this.filter.render();
        }
        this.opacity = new LayerOpacityView({ model });
        settings
          .querySelector(`.${CLASS_NAMES.opacity}`)
          .append(this.opacity.el);
        this.opacity.render();

        const updateStatus = () => {
          settings.hidden = model.get("status") === "error";
        };
        updateStatus();
        this.listenTo(model, "change:status", updateStatus);
        return this;
      },

      /** Remove the dropdowns and slider before replacing their elements. */
      onClose() {
        this.stopListening();
        this.filter?.remove();
        this.opacity?.remove();
      },

      /** @inheritdoc */
      remove() {
        this.onClose();
        return Backbone.View.prototype.remove.call(this);
      },
    },
  );

  return LayerControlsView;
});
