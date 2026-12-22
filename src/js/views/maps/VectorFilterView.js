"use strict";

define([
  "underscore",
  "backbone",
  "common/Utilities",
  "text!templates/maps/vector-filter-panel.html",
  "views/maps/LayerSelectView",
], (_, Backbone, Utilities, Template, LayerSelectView) => {
  const CLEAR_BUTTON_ID_SUFFIX = "clear";
  const CLASS_NAMES = {
    filterPropertyDropdownContainer:
      "filter-by-attribute__attributes-container",
    valuesDropdownContainer: "filter-by-attribute__values-container",
  };
  const LABELS = {
    property: "Property",
    propertyPlaceholder: "Property name",
    values: "Values",
  };

  /**
   * @class VectorFilterView
   * @classdesc VectorFilterView is a shared component for visualizing data
   * based on the "filter" attributes set up in the map configuration file. The
   * initial implementation of this component focuses on time-series data
   * visualization.
   * @classcategory Views/Maps
   * @name VectorFilterView
   * @augments Backbone.View
   * @since 2.34.0
   * @constructs VectorFilterView
   */

  const VectorFilterView = Backbone.View.extend(
    /** @lends VectorFilterView.prototype */ {
      /**
       * The type of View this is
       * @type {string}
       */
      type: "VectorFilterView",

      /**
       * The model that this view uses
       * @type {MapAsset|undefined}
       */
      model: undefined,

      /**
       * The primary HTML template for this view
       * @type {Underscore.template}
       */
      template: _.template(Template),

      /**
       * Classes that are used to identify the HTML elements that comprise this
       * view.
       * @type {object}
       */
      classes: CLASS_NAMES,

      /**
       * Start with the first filter the viewer can edit.
       * @param {object} [options] View options
       * @param {string} [options.viewLabelId] ID of the element with the view's name
       */
      initialize({ viewLabelId } = {}) {
        /**
         * Include the view name in the labels for its filter controls.
         * @type {string|undefined}
         * @since 0.0.0
         */
        this.viewLabelId = viewLabelId;
        this.editableFilters =
          this.model?.get("filters")?.getEditableFilters() ?? [];
        [this.filterModel] = this.editableFilters;
      },

      /** @inheritdoc */
      render() {
        this.onClose();
        if (!this.filterModel) {
          this.$el.empty();
          return this;
        }

        this.$el.html(this.template({}));
        if (this.editableFilters.length > 1) this.renderPropertySelect();
        this.showFilter(this.filterModel);
        return this;
      },

      /**
       * Find the label shown in Color by for this property. Continuous
       * palettes can supply labels even though they don't supply filter values.
       * @param {VectorFilter} filter The filter to label
       * @returns {string|null|undefined} The configured palette label, if any
       * @since 0.0.0
       */
      getPaletteLabel(filter) {
        const property = filter.get("property");
        const palettes = this.model.get("colorPalettes") || [
          this.model.get("colorPalette"),
        ];
        const palette = palettes.find(
          (item) => item?.get("property") === property,
        );
        return palette?.get("label");
      },

      /** Show the layer's filterable properties in the dropdown */
      renderPropertySelect() {
        const options = this.editableFilters.map((filter) => ({
          label: this.getPaletteLabel(filter),
          value: filter.get("property"),
          allowLabelFormatting: true,
        }));
        const property = this.filterModel.get("property");
        this.propertySelect = this.renderSelect(
          this.classes.filterPropertyDropdownContainer,
          {
            options,
            allowMulti: false,
            inputLabel: LABELS.property,
            placeholderText: LABELS.propertyPlaceholder,
            clearable: false,
            selected: property ? [property] : [],
          },
        );

        this.listenTo(
          this.propertySelect.model,
          "change:selected",
          (_model, [selectedProperty]) => {
            const filter = this.editableFilters.find(
              (candidate) => candidate.get("property") === selectedProperty,
            );
            if (filter && filter !== this.filterModel) this.showFilter(filter);
          },
        );
      },

      /**
       * Bind the value selector to the chosen property's filter.
       * @param {VectorFilter} filter The filter to edit
       * @since 0.0.0
       */
      showFilter(filter) {
        this.stopListening(this.filterModel);
        this.filterModel = filter;
        this.renderValueSelect();
        this.listenTo(filter, "change:allValues", this.renderValueSelect);
        this.listenTo(filter, "change:values", (_filter, values) => {
          const { model } = this.valuesSelect;
          if (_.isEqual(model.get("selected"), values)) return;
          model.set("selected", values, { silent: true });
          this.valuesSelect.showSelected();
        });
      },

      /** Show the values for the selected property */
      renderValueSelect() {
        this.removeSelect(this.valuesSelect);
        const colors = this.filterModel.getPalette(this.model)?.get("colors");
        const options = this.filterModel.get("allValues").map((value) => ({
          value,
          label: colors?.findWhere({ value })?.get("label"),
          allowLabelFormatting: true,
        }));
        this.valuesSelect = this.renderSelect(
          this.classes.valuesDropdownContainer,
          {
            options,
            selected: this.filterModel.get("values"),
            placeholderText: LABELS.values,
            inputLabel: LABELS.values,
            showSelectionCount: true,
          },
        );
        if (!this.propertySelect) {
          const { labelEl } = this.valuesSelect;
          Utilities.setInlineLabel(
            labelEl,
            this.getPaletteLabel(this.filterModel),
            this.filterModel.get("property") || LABELS.values,
          );
          // Move the label Fomantic linked to the search input.
          this.el
            .querySelector(`.${this.classes.filterPropertyDropdownContainer}`)
            .replaceChildren(labelEl);
        }
        this.listenTo(
          this.valuesSelect.model,
          "change:selected",
          (_model, selected) =>
            this.model.setFilterValues(this.filterModel, selected),
        );
      },

      /**
       * Render the property or values dropdown.
       * @param {string} containerClass The container for the dropdown
       * @param {object} settings Options for the search select view
       * @returns {LayerSelectView} The property or values dropdown
       * @since 0.0.0
       */
      renderSelect(containerClass, settings) {
        const select = new LayerSelectView(settings);
        this.el.querySelector(`.${containerClass}`).append(select.el);
        select.render();
        if (this.viewLabelId) {
          const ids = `${this.viewLabelId} ${select.labelEl.id}`;
          select.$search.attr("aria-labelledby", ids);
          select.menuEl.setAttribute("aria-labelledby", ids);
          const { clearButton } = select;
          if (clearButton) {
            clearButton.id = `${select.cid}-${CLEAR_BUTTON_ID_SUFFIX}`;
            clearButton.setAttribute(
              "aria-labelledby",
              `${this.viewLabelId} ${clearButton.id}`,
            );
          }
        }
        return select;
      },

      /**
       * Stop listening to the dropdown and remove it.
       * @param {LayerSelectView|null} [select] The dropdown to remove
       * @since 0.0.0
       */
      removeSelect(select) {
        if (!select) return;
        this.stopListening(select.model);
        select.remove();
      },

      /**
       * Remove both dropdowns and stop listening to the filter.
       * @since 0.0.0
       */
      onClose() {
        this.removeSelect(this.propertySelect);
        this.removeSelect(this.valuesSelect);
        this.propertySelect = null;
        this.valuesSelect = null;
        this.stopListening();
      },

      /**
       * Remove the dropdowns and the filter view.
       * @returns {VectorFilterView} This view
       * @since 0.0.0
       */
      remove() {
        this.onClose();
        return Backbone.View.prototype.remove.call(this);
      },
    },
  );

  return VectorFilterView;
});
