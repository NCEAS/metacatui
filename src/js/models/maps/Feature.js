"use strict";

define(["jquery", "underscore", "backbone"], function ($, _, Backbone) {
  /**
   * @classdesc A Feature Model organizes information about a single feature of
   * a vector layer in a map.
   * @classcategory Models/Maps
   * @class Feature
   * @name Feature
   * @extends Backbone.Model
   * @since 2.18.0
   * @constructor
   */
  var Feature = Backbone.Model.extend(
    /** @lends Feature.prototype */ {
      /**
       * The name of this type of model
       * @type {string}
       */
      type: "Feature",

      /**
       * Default attributes for Feature models
       * @name Feature#defaults
       * @type {Object}
       * @property {Object} properties Property names (keys) and property values
       * (values) for properties set on this feature. For example, the
       * properties that would be in an attributes table for a shapefile.
       * @property {MapAsset} mapAsset If the feature is part of a Map Asset,
       * then the model for that asset. For example, if this is a feature if a
       * 3D tileset, then the Cesium3DTileset map asset model.
       * @property {string|number} featureID An ID that's used to identify this
       * feature in the map. It should be unique among all map features. (In
       * Cesium, this is the Pick ID key.)
       * @property {*} featureObject The object that a Map widget uses to
       * represent this feature in the map. For example, in Cesium this could be
       * a Cesium.Cesium3DTileFeature or a Cesium.Entity.
       * @property {string} label An optional friendly label or name for this
       * feature.
       */
      defaults: function () {
        return {
          properties: {},
          mapAsset: null,
          featureID: null,
          featureObject: null,
          label: null,
        };
      },

      /**
       * Checks if the attributes for this model are only the default
       * attributes.
       * @returns {boolean} Returns true if all of the attributes are equal to
       * the default attributes, false otherwise.
       */
      isDefault: function () {
        try {
          var defaults = this.defaults();
          var current = this.attributes;
          return _.isEqual(defaults, current);
        } catch (error) {
          console.log(
            "Failed to check if a Feature model is the default.",
            error,
          );
        }
      },

      /**
       * Clears all the model attributes and sets them to the default values.
       * This will trigger a change event. No event is triggered if all of the
       * value are already set to default.
       */
      setToDefault: function () {
        try {
          // Don't make changes if model is already the default
          if (!this.isDefault()) {
            this.clear({ silent: true });
            this.set(this.defaults());
          }
        } catch (error) {
          console.log(
            "There was an error reset a Feature model to default" +
              ". Error details: " +
              error,
          );
        }
      },

      /**
       * Extract feature attributes from the layer that owns the picked object.
       * @param {*} feature A feature model, its attributes or a picked object
       * @param {MapAsset[]} assets The rendered layers, including dataset views
       * @returns {object|null|undefined} Feature attributes if available
       * @since 2.27.0
       */
      attrsFromFeatureObject(feature, assets) {
        if (feature instanceof Feature) {
          return feature.clone().attributes;
        }
        if (typeof feature !== "object") return null;
        if (_.has(feature, "mapAsset") && _.has(feature, "properties")) {
          return feature;
        }
        const owner = assets.find((asset) => asset.containsFeature(feature));
        return owner?.getFeatureAttributes(feature);
      },

      /**
       * Populate the model from the picked feature and its owner.
       * @param {object} input Feature data from the map
       * @param {object} [options] Backbone parse options
       * @param {MapAsset[]} [options.assets] Layers to search for the feature
       * @returns {object|null} The feature attributes
       */
      parse(input, options) {
        try {
          if (!input) return null;
          if (!input.featureObject || !options?.assets) return input;
          const attrs = this.attrsFromFeatureObject(
            input.featureObject,
            options.assets,
          );
          return { ...input, ...attrs };
        } catch (error) {
          console.log("Failed to parse a Feature model", error);
          return null;
        }
      },
    },
  );

  return Feature;
});
