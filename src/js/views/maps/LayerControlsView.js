"use strict";

define([
  "underscore",
  "backbone",
  "views/uiElements/ExpandableTextView",
  "views/maps/LayerSelectView",
  "views/maps/VectorFilterView",
  "views/maps/LayerOpacityView",
  "text!templates/maps/layer-controls.html",
], (
  _,
  Backbone,
  ExpandableTextView,
  LayerSelectView,
  VectorFilterView,
  LayerOpacityView,
  Template,
) => {
  const BASE_CLASS = "layer-controls";
  const PALETTE_ID_SUFFIX = "palette";
  const PALETTE_INDEX_ATTRIBUTE = "data-palette-index";
  const PREVIEW_DIRECTION = "to right";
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

      /** @inheritdoc */
      render() {
        this.onClose();
        const { model } = this;
        const description = model.get("description");
        const hasPaletteChoices = model.get("colorPalettes")?.length > 1;
        const paletteId = `${this.cid}-${PALETTE_ID_SUFFIX}`;
        const hasEditableFilters = model
          .get("filters")
          ?.getEditableFilters().length;
        this.$el.html(
          this.template({
            classNames: CLASS_NAMES,
            labels: LABELS,
            notice: model.get("notification"),
            hasPaletteChoices,
            paletteId,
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

        if (hasEditableFilters) {
          this.filter = new VectorFilterView({ model });
          settings
            .querySelector(`.${CLASS_NAMES.filter}`)
            .append(this.filter.el);
          this.filter.render();
        }
        if (hasPaletteChoices) this.renderPaletteSelect(settings, paletteId);

        this.opacity = new LayerOpacityView({ model });
        settings
          .querySelector(`.${CLASS_NAMES.opacity}`)
          .append(this.opacity.el);
        this.opacity.render();

        this.settingsEl = settings;
        return this;
      },

      /**
       * Keep the selected property and its preview in sync with the layer.
       * @param {HTMLElement} settings The layer's controls
       * @param {string} paletteId The input ID referenced by the Color by label
       */
      renderPaletteSelect(settings, paletteId) {
        const { model } = this;
        const palettes = model.get("colorPalettes");
        const options = palettes.map((palette) => ({
          value: palette.get("property"),
          label: palette.get("label"),
          allowLabelFormatting: true,
        }));
        const select = new LayerSelectView({
          options,
          allowMulti: false,
          clearable: false,
          inputLabel: null,
        });
        this.paletteSelect = select;
        settings.querySelector(`.${CLASS_NAMES.palette}`).append(select.el);
        select.render();
        select.$search[0].id = paletteId;
        select.menuEl.setAttribute("aria-label", LABELS.colorBy);
        select.$selectUI.dropdown("setting", "match", "text");

        // Fomantic copies the selected preview into the closed field.
        // The palette index lets us update both copies without changing focus.
        const items = select.menuEl.querySelectorAll('[role="option"]');
        items.forEach((item, index) => {
          // Keep the flex gap between the whole label and its preview.
          const label = document.createElement("span");
          label.append(...item.childNodes);
          item.append(label);

          const palette = palettes[index];
          if (!palette.get("colors").length) return;
          const preview = document.createElement("span");
          preview.className = CLASS_NAMES.preview;
          preview.setAttribute(PALETTE_INDEX_ATTRIBUTE, index);
          preview.setAttribute("aria-hidden", "true");
          item.append(preview);

          const updatePreview = () => {
            select
              .$(`[${PALETTE_INDEX_ATTRIBUTE}="${index}"]`)
              .css(palette.getGradientStyle(PREVIEW_DIRECTION));
          };
          updatePreview();
          this.listenTo(palette, "change:minVal change:maxVal", updatePreview);
        });

        this.listenTo(
          select.model,
          "change:selected",
          (_select, [property]) => {
            const palette = palettes.find(
              (item) => item.get("property") === property,
            );
            if (palette) model.set("colorPalette", palette);
          },
        );
        const updatePalette = () => {
          const property = model.get("colorPalette").get("property");
          if (select.model.get("selected")[0] === property) return;
          select.model.set("selected", [property], { silent: true });
          select.showSelected();
        };
        updatePalette();
        this.listenTo(model, "change:colorPalette", updatePalette);
      },

      /** Remove the layer's description and controls */
      onClose() {
        this.stopListening();
        this.description?.remove();
        this.paletteSelect?.remove();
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
