"use strict";

define([
  "underscore",
  "backbone",
  "text!templates/maps/vector-filter-panel.html",
  "views/searchSelect/SearchSelectView",
], (_, Backbone, Template, SearchSelect) => {
  const CLASS_NAMES = {
    panelBody: "layer-details__body",
    filterPropertyDropdownContainer:
      "filter-by-attribute__attributes-container",
    valuesDropdownContainer: "filter-by-attribute__values-container",
  };
  // "downward" disables Fomantic's window-based positioning so we can
  // choose the direction inside Layer Details each time the menu opens.
  const MENU_SETTINGS = { direction: "downward", transition: "fade" };
  const MAX_MENU_HEIGHT = "8rem";
  const LABELS = {
    property: "Property",
    propertyPlaceholder: "Property name",
    values: "Value(s)",
    valuesPlaceholder: "Values",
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

      /** Start with the first filter the viewer can edit */
      initialize() {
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

      /** Show the layer's filterable properties in the dropdown */
      renderPropertySelect() {
        const options = this.editableFilters.map((filter) => {
          const property = filter.get("property");
          return { label: property, value: property };
        });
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
        const palette = this.model.get("colorPalette");
        const colors = this.filterModel.matchesPalette(palette)
          ? palette.get("colors")
          : null;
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
            placeholderText: LABELS.valuesPlaceholder,
            inputLabel: this.propertySelect
              ? LABELS.values
              : this.filterModel.get("property") || LABELS.values,
            showSelectionCount: true,
          },
        );
        if (!this.propertySelect) {
          // Move the label Fomantic linked to the search input.
          this.el
            .querySelector(`.${this.classes.filterPropertyDropdownContainer}`)
            .replaceChildren(this.valuesSelect.labelEl);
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
       * @returns {SearchSelectView} The property or values dropdown
       * @since 0.0.0
       */
      renderSelect(containerClass, settings) {
        const select = new SearchSelect({ ...settings, useListbox: true });
        this.el.querySelector(`.${containerClass}`).append(select.el);
        select.render();

        const body = this.el.closest(`.${CLASS_NAMES.panelBody}`);
        if (!body) return select;

        const { $selectUI, menuEl, selectContainerEl } = select;
        $selectUI.dropdown("setting", MENU_SETTINGS);
        this.listenTo(select, "open", () => {
          const panel = body.getBoundingClientRect();
          const field = selectContainerEl.getBoundingClientRect();
          const above = field.top - panel.top;
          const below = panel.bottom - field.bottom;
          $selectUI.dropdown(above > below ? "set upward" : "remove upward");
          const space = Math.max(above, below);
          menuEl.style.maxHeight = `min(${MAX_MENU_HEIGHT}, ${space}px)`;
        });
        return select;
      },

      /**
       * Stop listening to the dropdown and remove it.
       * @param {SearchSelectView|null} [select] The dropdown to remove
       * @since 0.0.0
       */
      removeSelect(select) {
        if (!select) return;
        this.stopListening(select);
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
