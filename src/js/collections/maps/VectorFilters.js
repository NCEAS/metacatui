"use strict";

define([
  "jquery",
  "underscore",
  "backbone",
  "models/maps/VectorFilter",
], function ($, _, Backbone, VectorFilter) {
  const CATEGORICAL = "categorical";

  /**
   * @class VectorFilters
   * @classdesc A VectorFilters collection is a set of conditions used to show or hide
   * features of a vector layer on a map.
   * @class VectorFilters
   * @classcategory Collections/Maps
   * @extends Backbone.Collection
   * @since 2.18.0
   * @constructor
   */
  var VectorFilters = Backbone.Collection.extend(
    /** @lends VectorFilters.prototype */ {
      /**
       * The class/model that this collection contains.
       * @type {Backbone.Model}
       */
      model: VectorFilter,

      /**
       * Get the filters the viewer can edit, in layer order.
       * @returns {VectorFilter[]} Categorical filters with at least two choices
       * @since 0.0.0
       */
      getEditableFilters() {
        return this.filter((filter) => filter.isEditable());
      },

      /**
       * Include fixed categories when resetting the layer or building its legend.
       * @returns {VectorFilter[]} Categorical filters with at least one choice
       * @since 0.0.0
       */
      getCategoricalFiltersWithChoices() {
        return this.filter((filter) => {
          const allValues = filter.get("allValues");
          return (
            filter.get("filterType") === CATEGORICAL &&
            Array.isArray(allValues) &&
            allValues.length > 0
          );
        });
      },

      /**
       * Checks if there are any active filters in the collection.
       * @returns {boolean} Returns true if there are active filters, false otherwise.
       */
      hasActiveFilters() {
        return this.some((filter) => filter.get("active"));
      },

      /**
       * This function is used to determine if a feature should be shown or hidden based
       * on the current filters.
       * @param {Object} properties The properties of the feature to be filtered.
       * (See the 'properties' attribute of {@link Feature#defaults}.)
       * @returns {boolean} Returns true if the feature passes all of the filters.
       */
      featureIsVisible: function (properties) {
        try {
          if (!properties) {
            properties = {};
          }
          let visible = true;
          this.each(function (filter) {
            visible = visible && filter.featureIsVisible(properties);
          });
          return visible;
        } catch (error) {
          console.log(
            "There was an error filtering a feature in a VectorFilters collection" +
              ". Error details: " +
              error +
              ". The feature will be visible.",
          );
          return true;
        }
      },
    },
  );

  return VectorFilters;
});
