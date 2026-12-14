"use strict";

define([
  "underscore",
  "backbone",
  "text!templates/maps/vector-filter-panel.html",
  "views/searchSelect/SearchSelectView",
], (_, Backbone, Template, SearchSelect) => {
  const CLASS_NAMES = {
    filterPropertyDropdownContainer:
      "filter-by-attribute__attributes-container",
    valuesDropdownContainer: "filter-by-attribute__values-container",
  };
  const LABELS = {
    property: "Select property",
    propertyPlaceholder: "Property name",
    values: "Select value(s)",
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
          this.model?.get("filters")?.getEditableFilters?.() ?? [];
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
        this.propertySelect = new SearchSelect({
          options,
          allowMulti: false,
          inputLabel: LABELS.property,
          placeholderText: LABELS.propertyPlaceholder,
          clearable: false,
          selected: property ? [property] : [],
        });

        const container = this.el.querySelector(
          `.${this.classes.filterPropertyDropdownContainer}`,
        );
        container.append(this.propertySelect.el);
        this.propertySelect.render();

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
          // For dropdown edits the selection already matches, so Backbone
          // skips the change:selected event.
          this.valuesSelect.model.set("selected", values || [], {
            fromFilter: true,
          });
        });
      },

      /** Show the values for the selected property */
      renderValueSelect() {
        this.removeSelect(this.valuesSelect);
        const allValues = this.filterModel.get("allValues");
        this.valuesSelect = new SearchSelect({
          options: Array.isArray(allValues)
            ? allValues.map((value) => ({ label: value, value }))
            : [],
          selected: this.filterModel.get("values") || [],
          placeholderText: LABELS.valuesPlaceholder,
          inputLabel: this.propertySelect
            ? LABELS.values
            : this.filterModel.get("property") || LABELS.values,
          showSelectionCount: true,
        });
        const container = this.el.querySelector(
          `.${this.classes.valuesDropdownContainer}`,
        );
        container.append(this.valuesSelect.el);
        this.valuesSelect.render();
        if (!this.propertySelect) {
          // Move the label Fomantic linked to the search input.
          this.el
            .querySelector(`.${this.classes.filterPropertyDropdownContainer}`)
            .replaceChildren(this.valuesSelect.labelEl);
        }
        this.listenTo(
          this.valuesSelect.model,
          "change:selected",
          (_model, selected, { fromFilter }) => {
            if (fromFilter) this.valuesSelect.showSelected();
            else this.handleValueChange(selected);
          },
        );
      },

      /**
       * Set the filter values. Show the layer when any values are selected and
       * hide it when the selection is cleared.
       * @param {string[]|number[]} selectedValues Values selected in the dropdown
       */
      handleValueChange(selectedValues) {
        this.model.setFilterValues(
          this.filterModel,
          selectedValues.filter((value) => value !== ""),
        );
      },

      /**
       * Destroy the dropdown and remove its view.
       * @param {SearchSelectView|null} [select] The dropdown to remove
       * @since 0.0.0
       */
      removeSelect(select) {
        if (!select) return;
        this.stopListening(select.model);
        select.$selectUI.dropdown("destroy");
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
