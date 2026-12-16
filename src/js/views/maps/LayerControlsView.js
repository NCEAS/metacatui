"use strict";

define([
  "underscore",
  "backbone",
  "showdownXssFilter",
  "views/uiElements/ExpandableTextView",
  "views/maps/VectorFilterView",
  "views/maps/LayerOpacityView",
  "text!templates/maps/layer-controls.html",
], (
  _,
  Backbone,
  sanitizeHTML,
  ExpandableTextView,
  VectorFilterView,
  LayerOpacityView,
  Template,
) => {
  const BASE_CLASS = "layer-controls";
  const PREVIEW_LINES = 3;
  const CLASS_NAMES = {
    base: BASE_CLASS,
    notification: `${BASE_CLASS}__notification`,
    description: `${BASE_CLASS}__description`,
    attribution: `${BASE_CLASS}__attribution`,
    settings: `${BASE_CLASS}__settings`,
    filter: `${BASE_CLASS}__filter`,
    filterIcon: "icon-filter",
    opacity: `${BASE_CLASS}__opacity`,
    opacityIcon: "icon-adjust",
    label: `${BASE_CLASS}__label`,
  };
  const LABELS = { filter: "Filter by", opacity: "Opacity" };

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
        const description = model.get("description");
        const attribution = model.get("attribution");
        const hasEditableFilters = model
          .get("filters")
          ?.getEditableFilters().length;
        this.$el.html(
          this.template({
            classNames: CLASS_NAMES,
            labels: LABELS,
            notice: model.get("notification"),
            hasEditableFilters,
          }),
        );

        const settings = this.el.querySelector(`.${CLASS_NAMES.settings}`);
        // Parse each field separately so an unclosed link can't wrap the controls.
        if (description) {
          this.description = new ExpandableTextView({
            content: description,
            maxLines: PREVIEW_LINES,
          });
          this.description.el.classList.add(CLASS_NAMES.description);
          settings.before(this.description.el);
          this.description.render();
        }
        if (attribution) {
          const block = document.createElement("div");
          block.className = CLASS_NAMES.attribution;
          block.innerHTML = sanitizeHTML(attribution);
          settings.before(block);
        }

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

        this.settingsEl = settings;
        return this;
      },

      /** Remove the layer's description and controls */
      onClose() {
        this.stopListening();
        this.description?.remove();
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
