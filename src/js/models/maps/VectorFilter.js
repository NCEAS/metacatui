"use strict";

define(["backbone", "common/ValueUtilities"], (Backbone, ValueUtilities) => {
  const CATEGORICAL = "categorical";
  const FILTER_EVENTS =
    "change:values change:allValues change:min change:max change:filterType";

  /**
   * @classdesc A VectorFilter Model represents one condition used to show or hide
   * specific features of a vector layer on a map. The filter defines rules used to show
   * features conditionally based on properties of the feature. For example, it could
   * specify hiding all vectors for an asset that have an area greater than 10 km2.
   * @classcategory Models/Maps
   * @class VectorFilter
   * @name VectorFilter
   * @extends Backbone.Model
   * @since 2.18.0
   * @constructor
   */
  var VectorFilter = Backbone.Model.extend(
    /** @lends VectorFilter.prototype */ {
      /**
       * The name of this type of model
       * @type {string}
       */
      type: "VectorFilter",

      /**
       * A VectorFilterConfig specifies conditions under which specific features of a
       * vector layer on a map should be visible. The filter defines rules used to show
       * features conditionally based on properties of the feature. For example, it
       * could specify hiding all vectors for an asset that have an area greater than
       * 10km2. This configuration is passed to the {@link VectorFilter} model.
       * @typedef {Object} VectorFilterConfig
       * @name MapConfig#VectorFilterConfig
       * @property {('categorical'|'numeric')} [filterType='categorical'] Match a
       * selected value for categorical filters or a range for numeric filters
       * @property {string} property The property (attribute) of the {@link MapAsset}
       * feature to filter on.
       * @property {(string[]|number[])} [values] Initial selection for a categorical
       * filter. If none of the values are valid, all choices start selected.
       * @property {(string[]|number[])} [allValues] Allowed categories. If the
       * list is missing or empty, use the matching palette and any initial
       * values. With no choices, the filter allows all features.
       * @property {number} max Only used for numeric filters. The property's value must
       * be less than the value set here for the feature to be visible. If the filter
       * type is numeric, and max is set, then the max is infinite.
       * @property {number} min Only used for numeric filters. The property's value must
       * be greater than the value set here for the feature to be visible. If the filter
       * type is numeric, and min is set, then the min is minus infinity.
       *
       * @example
       * // Only show vectors with an 'area' property set to less than 10
       * {
       *   filterType: 'numeric'
       *   property: 'area'
       *   max: 10
       * }
       *
       * @example
       * // Show only features that have the 'boreal' or 'tropical' property set on their 'forestType' attribute
       * {
       *   filterType: 'categorical'
       *   property: 'forestType'
       *   values: ['boreal', 'tropical']
       * }
       */

      /**
       * Default attributes for VectorFilter models
       * @name VectorFilter#defaults
       * @type {Object}
       * @property {('categorical'|'numeric')} [filterType='categorical'] If
       * categorical, then a feature will be visible when its property value exactly
       * matches one of those listed in the values attribute. If numerical, then a
       * feature will be visible when its property value is between the min and max.
       * @property {string} property The property (attribute) of the feature to filter
       * on.
       * @property {(string[]|number[])} values Only used for categorical filters. If
       * the property matches one of the values listed, the feature will be displayed.
       * If the filter type is categorical and no values are set, then features will not
       * be filtered on this property.
       * @property {number} max Only used for numeric filters. The property's value must
       * be less than the value set here for the feature to be visible. If the filter
       * type is numeric, and max is set, then the max is infinite.
       * @property {number} min Only used for numeric filters. The property's value must
       * be greater than the value set here for the feature to be visible. If the filter
       * type is numeric, and min is set, then the min is minus infinity.
       *
       */
      defaults: function () {
        return {
          filterType: CATEGORICAL,
          property: null,
          values: [],
          max: null,
          min: null,
        };
      },

      /**
       * Set the choices and initial selection for a categorical filter.
       * Keep the first occurrence of each value in both lists.
       * @param {MapConfig#VectorFilterConfig} [config] The layer's filter config
       * @param {object} [options] Options from the filters collection
       * @param {MapAsset} [options.layer] Layer supplying category choices
       */
      initialize(config, { layer } = {}) {
        if (this.get("filterType") !== CATEGORICAL) return;

        const palette = layer && this.getPalette(layer);
        let choices = ValueUtilities.dedupeArray(config?.allValues);
        let selection = ValueUtilities.dedupeArray(config?.values);

        if (choices.length) {
          const invalid = selection.filter((value) => !choices.includes(value));
          if (invalid.length) {
            console.warn(
              `Map filter "${this.get("property")}" ignored values outside allValues (${invalid.join(", ")}).`,
            );
            selection = selection.filter((value) => choices.includes(value));
          }
        } else if (palette) {
          // The default colour doesn't represent a specific category.
          const categories = palette
            .get("colors")
            .pluck("value")
            .filter((value) => value != null);
          choices = ValueUtilities.dedupeArray([...categories, ...selection]);
        } else {
          choices = selection;
        }

        if (!selection.length) selection = choices;
        this.set({
          allValues: choices,
          values: [...selection],
          defaultValues: [...selection],
        });
        this.listenTo(this, FILTER_EVENTS, this.setActiveState);
        this.setActiveState();
      },

      /**
       * Count the categories available for this filter.
       * @returns {number} The number of choices, or 0 for a numeric filter
       * @since 0.0.0
       */
      getChoiceCount() {
        return this.get("filterType") === CATEGORICAL
          ? this.get("allValues").length
          : 0;
      },

      /**
       * Check whether the viewer can choose between categories.
       * @returns {boolean} True for a categorical filter with at least two choices
       * @since 0.0.0
       */
      isEditable() {
        return this.getChoiceCount() > 1;
      },

      /**
       * Find the palette for this filter's property, even when the layer
       * uses another property for colour.
       * @param {MapAsset} layer The filtered layer
       * @returns {AssetColorPalette|undefined} The matching categorical palette
       * @since 0.0.0
       */
      getPalette(layer) {
        const palettes = layer.get("colorPalettes") || [
          layer.get("colorPalette"),
        ];
        return palettes.find((palette) => this.matchesPalette(palette));
      },

      /**
       * Check whether the palette defines categories for this property.
       * @param {AssetColorPalette} [palette] The layer's colour palette
       * @returns {boolean} True if the palette matches this filter
       * @since 0.0.0
       */
      matchesPalette(palette) {
        return (
          this.has("property") &&
          palette?.get("paletteType") === CATEGORICAL &&
          palette.get("property") === this.get("property")
        );
      },

      /**
       * Sets the active state of the filter based values (for categorical
       * filters) or min/max (for numeric filters).
       * @since 2.34.0
       */
      setActiveState() {
        this.set("active", this.isActive() === true);
      },

      /**
       * This function checks if a feature is visible based on the filter's rules.
       * @param {Object} properties The properties of the feature to be filtered. (See
       * the 'properties' attribute of {@link Feature#defaults}.)
       * @returns {boolean} Returns true if the feature properties pass this filter
       */
      featureIsVisible: function (properties) {
        try {
          if (!properties) {
            properties = {};
          }
          var visible = true;
          if (this.get("filterType") === CATEGORICAL) {
            var values = this.get("values");
            if (values.length > 0) {
              visible = values.includes(properties[this.get("property")]);
            }
          } else if (this.get("filterType") === "numeric") {
            var max = this.get("max");
            var min = this.get("min");
            if (max !== null) {
              visible = properties[this.get("property")] < max;
            }
            if (min !== null) {
              visible = properties[this.get("property")] > min && visible;
            }
          }
          return visible;
        } catch (error) {
          console.log(
            "There was an error checking feature visibility in a VectorFilter" +
              ". Error details: " +
              error,
          );
        }
      },

      /**
       * A categorical filter is active when the selection includes at least one
       * choice and leaves at least one out.
       * A numeric filter is active when it has a min or max set.
       * @returns {boolean} Whether the filter is active
       * @since 2.34.0
       */
      isActive() {
        const isDefinedNumber = (num) => num && num !== 0;
        const type = this.get("filterType");
        if (type === CATEGORICAL) {
          const values = this.get("values");
          return (
            Array.isArray(values) &&
            values.length > 0 &&
            values.length < this.getChoiceCount()
          );
        }
        if (type === "numeric") {
          // A numeric filter is active if it has a min or max set
          const min = this.get("min");
          const max = this.get("max");
          return isDefinedNumber(min) || isDefinedNumber(max);
        }
        return false; // If filterType is not recognized, return false
      },
    },
  );

  return VectorFilter;
});
