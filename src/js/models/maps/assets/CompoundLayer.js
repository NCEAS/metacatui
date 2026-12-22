"use strict";

define(["underscore", "models/maps/assets/MapAsset", "common/EventLog"], (
  _,
  MapAsset,
  EventLog,
) => {
  const COMPOUND_LAYER_TYPE = "CompoundLayer";
  const INVALID_VIEWS =
    "Set assets to a non-empty array of layer configs. A view cannot be another compound layer.";
  const APPEARANCE_CHANGED = "appearanceChanged";
  const PARENT_VISIBILITY_CHANGED = "parentVisibilityChanged";
  const VIEW_VISIBILITY_CHANGED = "viewVisibilityChanged";
  const VIEW_RANGE_CHANGED = "viewRangeChanged";
  const VIEW_LOADING_CHANGED = "viewLoadingChanged";

  /**
   * @class CompoundLayer
   * @classdesc One dataset in the list and editor, with independently rendered views.
   * @classcategory Models/Maps/Assets
   * @augments MapAsset
   * @since 0.0.0
   */
  const CompoundLayer = MapAsset.extend(
    /** @lends CompoundLayer.prototype */ {
      type: COMPOUND_LAYER_TYPE,

      /**
       * Keep the original config so saving preserves unknown settings and
       * leaves out defaults the author didn't specify.
       * @param {object} config Dataset config
       * @returns {object} Attributes for the dataset row
       */
      parse(config) {
        this.config = JSON.parse(JSON.stringify(config));
        return _.pick(
          config,
          "type",
          "layerId",
          "label",
          "icon",
          "description",
          "attribution",
          "notification",
          "moreInfoLink",
          "downloadLink",
          "hideInLayerList",
          "opacity",
          "visible",
          "zoomToLayerId",
        );
      },

      /**
       * Build the views with the dataset's opacity and any shared URL choices.
       * @param {object} config Original dataset config
       * @param {object} options Collection constructor from the asset factory
       * @param {Function} options.MapAssets The ordinary asset collection
       * @param {string[]} [options.enabledLayerIds] Explicit choices from a shared URL
       */
      initialize(config, { MapAssets, enabledLayerIds }) {
        this.set("configuredVisibility", config.visible ?? true);
        // Only load an icon supplied by the author. The attributes include defaults.
        MapAsset.prototype.initialize.call(this, {
          ...this.attributes,
          icon: config.icon,
        });

        const { assets } = config;
        const hasValidViews =
          Array.isArray(assets) &&
          assets.length > 0 &&
          assets.every(
            (view) =>
              _.isObject(view) &&
              !Array.isArray(view) &&
              view.type !== COMPOUND_LAYER_TYPE,
          );
        if (!hasValidViews) {
          this.assets = new MapAssets();
          this.setError(INVALID_VIEWS);
          return;
        }

        // Apply explicit choices before any unlisted view can start loading.
        if (enabledLayerIds) this.set("visible", false);
        this.hasSharedOpacity = config.opacity !== undefined;
        const views = assets.map((asset) => ({
          ...asset,
          configuredVisibility: asset.visible ?? true,
          // A shared zero hides the dataset, never its individual views.
          ...(this.hasSharedOpacity ? { opacity: config.opacity || 1 } : {}),
        }));
        this.assets = new MapAssets(views, { compoundLayer: this });
        this.bindViews();
        if (enabledLayerIds) {
          this.applyLayerIds(enabledLayerIds, { fromUrl: true });
        }

        if (config.zoomToLayerId !== undefined) {
          this.zoomTarget = this.assets.findWhere({
            layerId: config.zoomToLayerId,
          });
          if (!this.zoomTarget) {
            new EventLog().consoleLog(
              `Ignored zoomToLayerId "${config.zoomToLayerId}" outside compound layer "${config.layerId}".`,
              config.label,
              "warning",
            );
          }
        }
      },

      /** Apply shared settings to views and relay their changes to the map */
      bindViews() {
        this.on("change:mapModel", (_dataset, map) =>
          this.assets.setMapModel(map),
        );
        this.on(MapAsset.OPACITY_OR_VISIBILITY_CHANGED, () => {
          const opacity = this.get("opacity");
          const visibilityChanged = this.hasChanged("visible");
          this.assets.each((view) => {
            // Setting opacity already triggers a redraw at the new visibility.
            if (
              this.hasSharedOpacity &&
              opacity > 0 &&
              view.get("opacity") !== opacity
            ) {
              view.set("opacity", opacity);
            } else if (visibilityChanged) {
              view.trigger(MapAsset.OPACITY_OR_VISIBILITY_CHANGED);
            }
            if (visibilityChanged) view.trigger(PARENT_VISIBILITY_CHANGED);
          });
        });
        this.listenTo(this.assets, APPEARANCE_CHANGED, () =>
          this.trigger(APPEARANCE_CHANGED),
        );
        this.listenTo(
          this.assets,
          "change:visible change:visibilityBeforeError",
          (view) => {
            this.trigger(VIEW_VISIBILITY_CHANGED, view, view.get("visible"));
          },
        );
        this.listenTo(this.assets, "change:zoomRangeStatus", (view) => {
          this.trigger(VIEW_RANGE_CHANGED, view);
        });
        this.listenTo(
          this.assets,
          "change:status change:displayReady change:tilesLoading",
          () => {
            this.trigger(VIEW_LOADING_CHANGED);
          },
        );
      },

      /**
       * Apply the views selected by a shared link or Viewfinder card.
       * @param {string[]} ids Enabled layer IDs across the map
       * @param {object} [options] Selection options
       * @param {boolean} [options.fromUrl] Keep the defaults for views without IDs
       */
      applyLayerIds(ids, { fromUrl = false } = {}) {
        this.assets.each((view) => {
          const id = view.get("layerId");
          if (fromUrl && !id) return;
          view.applyVisibility(ids.includes(id));
        });
        const showDataset = this.assets.some((view) => {
          if (!view.isSwitchedOn()) return false;
          if (view.get("layerId")) return true;
          // A view without an ID can't switch on a dataset that starts hidden.
          return this.get("configuredVisibility") && !this.startsTransparent();
        });
        this.applyVisibility(showDataset);
      },

      /**
       * When the last view was switched off, show all views on reactivation.
       * @param {boolean} visible Whether to show the dataset
       * @param {number} [opacity] Shared opacity to apply
       */
      setVisibility(visible, opacity) {
        if (visible && !this.assets.some((view) => view.isSwitchedOn())) {
          this.assets.each((view) => view.applyVisibility(true));
        }
        this.applyVisibility(visible, opacity);
      },

      /** Restore the original choices for the dataset and each view */
      resetVisibility() {
        // Keep newly reset views from starting a load under a disabled default.
        if (!this.get("configuredVisibility") || this.startsTransparent()) {
          this.applyVisibility(false);
        }
        this.assets.each((view) => view.resetVisibility());
        MapAsset.prototype.resetVisibility.call(this);
      },

      /**
       * Save edits to the dataset without changing the nested view config.
       * @returns {object} Dataset config for the portal
       */
      toConfig() {
        const config = JSON.parse(JSON.stringify(this.config));
        ["layerId", "label", "description"].forEach((field) => {
          if (field in config || this.get(field))
            config[field] = this.get(field);
        });
        return config;
      },
    },
  );

  return CompoundLayer;
});
