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
  const PALETTE_LABEL_ID_SUFFIX = "label";
  const DESCRIPTION_ID_SUFFIX = "description";
  const OPACITY_ID_SUFFIX = "opacity";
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
    previewFrame: `${BASE_CLASS}__preview-frame`,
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

      /**
       * Show the layer settings and label each view's controls with its name.
       * @param {string} [viewLabelId] ID of the element with the view's name
       * @returns {LayerControlsView} This view
       */
      render(viewLabelId) {
        this.onClose();
        const { model } = this;
        const description = model.get("description");
        const showOpacity = model.assets
          ? model.hasSharedOpacity
          : !model.compoundLayer?.hasSharedOpacity;
        const hasPaletteChoices = model.get("colorPalettes")?.length > 1;
        const paletteId = `${this.cid}-${PALETTE_ID_SUFFIX}`;
        const hasEditableFilters = model
          .get("filters")
          ?.getEditableFilters().length;
        this.$el.html(
          this.template({
            classNames: CLASS_NAMES,
            labels: LABELS,
            notice: model.compoundLayer ? null : model.get("notification"),
            showOpacity,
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
          this.filter = new VectorFilterView({ model, viewLabelId });
          settings
            .querySelector(`.${CLASS_NAMES.filter}`)
            .append(this.filter.el);
          this.filter.render();
        }
        if (hasPaletteChoices) this.renderPaletteSelect(settings, paletteId);

        if (showOpacity) {
          this.opacity = new LayerOpacityView({ model });
          settings
            .querySelector(`.${CLASS_NAMES.opacity}`)
            .append(this.opacity.el);
          this.opacity.render();
        }

        if (viewLabelId) {
          if (this.description) {
            // Include the button so its label follows Read more and Read less.
            const { button } = this.description;
            button.id = `${this.cid}-${DESCRIPTION_ID_SUFFIX}`;
            button.setAttribute(
              "aria-labelledby",
              `${viewLabelId} ${button.id}`,
            );
          }
          if (this.opacity) {
            const label = settings.querySelector(
              `.${CLASS_NAMES.opacity} .${CLASS_NAMES.label}`,
            );
            label.id = `${this.cid}-${OPACITY_ID_SUFFIX}`;
            this.opacity.handle.setAttribute(
              "aria-labelledby",
              `${viewLabelId} ${label.id}`,
            );
          }
          if (this.paletteSelect) {
            const label = settings.querySelector(`label[for="${paletteId}"]`);
            label.id = `${paletteId}-${PALETTE_LABEL_ID_SUFFIX}`;
            const ids = `${viewLabelId} ${label.id}`;
            this.paletteSelect.$search.attr("aria-labelledby", ids);
            this.paletteSelect.menuEl.setAttribute("aria-labelledby", ids);
          }
        }

        if (!settings.childElementCount) settings.remove();
        this.settingsEl = settings;
        return this;
      },

      /**
       * Build the Color by dropdown and keep it in sync with the layer.
       * @param {HTMLElement} settings The layer's controls
       * @param {string} paletteId The input ID referenced by the Color by label
       */
      renderPaletteSelect(settings, paletteId) {
        const layer = this.model;
        const palettes = layer.get("colorPalettes");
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
        this.renderPalettePreviews(select, palettes);

        const syncLayerFromSelection = (_model, [selectedProperty]) => {
          const palette = palettes.find(
            (candidate) => candidate.get("property") === selectedProperty,
          );
          if (!palette || palette === layer.get("colorPalette")) return;
          layer.set("colorPalette", palette);
          layer.show();
        };
        this.listenTo(select.model, "change:selected", syncLayerFromSelection);

        const syncSelectionFromLayer = () => {
          const layerProperty = layer.get("colorPalette").get("property");
          const [selectedProperty] = select.model.get("selected");
          if (selectedProperty === layerProperty) return;

          select.model.set("selected", [layerProperty], { silent: true });
          select.showSelected();
        };
        syncSelectionFromLayer();
        this.listenTo(layer, "change:colorPalette", syncSelectionFromLayer);
      },

      /**
       * Show a preview beside each label and update it when the range changes.
       * @param {LayerSelectView} select The Color by dropdown
       * @param {AssetColorPalette[]} palettes The palettes in menu order
       */
      renderPalettePreviews(select, palettes) {
        const options = select.menuEl.querySelectorAll('[role="option"]');
        options.forEach((option, index) => {
          // Keep the flex gap between the whole label and its preview.
          const label = document.createElement("span");
          label.append(...option.childNodes);
          option.append(label);

          const palette = palettes[index];
          if (!palette.get("colors").length) return;

          const preview = document.createElement("span");
          preview.className = CLASS_NAMES.preview;
          preview.setAttribute(PALETTE_INDEX_ATTRIBUTE, index);
          preview.setAttribute("aria-hidden", "true");

          // Keep the border outside the gradient's opacity mask.
          const frame = document.createElement("span");
          frame.className = CLASS_NAMES.previewFrame;
          frame.append(preview);
          option.append(frame);

          // Fomantic copies the selected preview into the closed field.
          // Find both copies again each time the range changes.
          const previewSelector = `[${PALETTE_INDEX_ATTRIBUTE}="${index}"]`;
          const updatePreview = () => {
            const $previews = select.$(previewSelector);
            $previews.css(palette.getGradientStyle(PREVIEW_DIRECTION));
          };
          updatePreview();
          this.listenTo(palette, "change:minVal change:maxVal", updatePreview);
        });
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
