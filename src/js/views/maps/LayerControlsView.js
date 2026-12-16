"use strict";

define([
  "underscore",
  "backbone",
  "views/uiElements/ExpandableTextView",
  "views/maps/VectorFilterView",
  "views/maps/LayerOpacityView",
  "text!templates/maps/layer-controls.html",
], (
  _,
  Backbone,
  ExpandableTextView,
  VectorFilterView,
  LayerOpacityView,
  Template,
) => {
  const BASE_CLASS = "layer-controls";
  const PALETTE_ID_SUFFIX = "palette";
  const PREVIEW_LINES = 3;
  const CLASS_NAMES = {
    base: BASE_CLASS,
    notification: `${BASE_CLASS}__notification`,
    description: `${BASE_CLASS}__description`,
    settings: `${BASE_CLASS}__settings`,
    colorBy: `${BASE_CLASS}__color-by`,
    colorIcon: "icon-tint",
    palette: `${BASE_CLASS}__palette`,
    preview: `${BASE_CLASS}__preview`,
    filter: `${BASE_CLASS}__filter`,
    filterIcon: "icon-filter",
    opacity: `${BASE_CLASS}__opacity`,
    opacityIcon: "icon-adjust",
    label: `${BASE_CLASS}__label`,
  };
  const LABELS = {
    colorBy: "Color by",
    filter: "Filter by",
    opacity: "Opacity",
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
      events: {
        [`change select.${CLASS_NAMES.palette}`]: "selectPalette",
      },

      /** @inheritdoc */
      render() {
        this.onClose();
        const { model } = this;
        const description = model.get("description");
        const hasEditableFilters = model
          .get("filters")
          ?.getEditableFilters().length;
        this.$el.html(
          this.template({
            classNames: CLASS_NAMES,
            labels: LABELS,
            notice: model.get("notification"),
            palettes: model.get("colorPalettes"),
            paletteId: `${this.cid}-${PALETTE_ID_SUFFIX}`,
            hasEditableFilters,
          }),
        );

        const settings = this.el.querySelector(`.${CLASS_NAMES.settings}`);
        if (description) {
          this.description = new ExpandableTextView({
            content: description,
            maxLines: PREVIEW_LINES,
          });
          this.description.el.classList.add(CLASS_NAMES.description);
          settings.before(this.description.el);
          this.description.render();
        }

        const select = settings.querySelector(`.${CLASS_NAMES.palette}`);
        if (select) {
          const preview = settings.querySelector(`.${CLASS_NAMES.preview}`);
          const updatePalette = () => {
            const palette = model.get("colorPalette");
            const stops = palette.getGradientStops();
            select.value = palette.get("property");
            preview.style.backgroundImage = stops
              ? `linear-gradient(to right, ${stops})`
              : "";
          };
          updatePalette();
          this.listenTo(model, "change:colorPalette", updatePalette);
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

      /**
       * Apply the selected property's palette without rebuilding the controls.
       * @param {Event} event The change event from the Color by menu
       */
      selectPalette({ currentTarget }) {
        const palettes = this.model.get("colorPalettes");
        this.model.set("colorPalette", palettes[currentTarget.selectedIndex]);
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
