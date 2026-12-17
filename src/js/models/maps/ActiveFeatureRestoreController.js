"use strict";

define([
  "backbone",
  "common/SearchParams",
  "models/maps/LayerLoadingCoordinator",
], (Backbone, SearchParams, LayerLoadingCoordinator) => {
  /**
   * @param {unknown} value Candidate id.
   * @returns {string|null} Trimmed id string or null.
   * @since 2.40.0
   */
  function normalizeId(value) {
    if (typeof value !== "string") return null;
    const trimmed = value.trim();
    return trimmed.length ? trimmed : null;
  }

  /**
   * Extract a feature id from either a Feature model or plain attrs object.
   * @param {Backbone.Model|object} feature Feature model or attrs object.
   * @returns {string|undefined} Stable feature id when present.
   * @since 2.40.0
   */
  function getFeatureId(feature) {
    if (feature instanceof Backbone.Model) {
      return feature.get("featureID");
    }
    return feature?.featureID;
  }

  /**
   * Extract map layer id from either a Feature model or plain attrs object.
   * @param {Backbone.Model|object} feature Feature model or attrs object.
   * @returns {string|null} Layer id if available.
   * @since 2.40.0
   */
  function getLayerId(feature) {
    const mapAsset =
      feature instanceof Backbone.Model
        ? feature.get("mapAsset")
        : feature?.mapAsset;
    if (!mapAsset || typeof mapAsset.get !== "function") return null;
    return normalizeId(mapAsset.get("layerId"));
  }

  /**
   * Build a stable key for a feature selection entry.
   * @param {{featureId: string, layerId: (string|null)}} featureState Entry.
   * @returns {string} Stable serialization key.
   * @since 2.40.0
   */
  function getFeatureStateKey(featureState) {
    return JSON.stringify(featureState);
  }

  /**
   * Normalize a single feature entry into feature/layer form.
   * @param {unknown} entry Candidate feature state entry.
   * @returns {{featureId: string, layerId: (string|null)}|null} Normalized entry.
   * @since 2.40.0
   */
  function normalizeFeatureStateEntry(entry) {
    if (typeof entry === "string") {
      const featureId = normalizeId(entry);
      if (!featureId) return null;
      return { featureId, layerId: null };
    }

    if (!entry || typeof entry !== "object") return null;

    const featureId = normalizeId(entry.featureId || entry.featureID);
    if (!featureId) return null;

    return {
      featureId,
      layerId: normalizeId(entry.layerId) || null,
    };
  }

  /**
   * Normalize and deduplicate feature state entries.
   * @param {unknown[]} entries Candidate entries.
   * @returns {Array.<{featureId: string, layerId: (string|null)}>} Normalized entries.
   * @since 2.40.0
   */
  function normalizeFeatureState(entries) {
    if (!Array.isArray(entries)) return [];
    const normalized = [];
    const seen = new Set();

    entries.forEach((entry) => {
      const normalizedEntry = normalizeFeatureStateEntry(entry);
      if (!normalizedEntry) return;

      const key = getFeatureStateKey(normalizedEntry);
      if (seen.has(key)) return;

      seen.add(key);
      normalized.push(normalizedEntry);
    });

    return normalized;
  }

  /**
   * Create a feature state entry from a selected feature model/attrs object.
   * @param {Backbone.Model|object} feature Selected feature entry.
   * @returns {{featureId: string, layerId: (string|null)}|null} Feature state entry.
   * @since 2.40.0
   */
  function getFeatureStateFromSelection(feature) {
    const featureId = normalizeId(getFeatureId(feature));
    if (!featureId) return null;

    return {
      featureId,
      layerId: getLayerId(feature),
    };
  }

  /**
   * Convert selected features to normalized feature state entries.
   * @param {Array<Backbone.Model|object>} features Selected features.
   * @returns {Array.<{featureId: string, layerId: (string|null)}>} Normalized entries.
   * @since 2.40.0
   */
  function getFeatureStateFromSelections(features = []) {
    return normalizeFeatureState(
      features
        .map((feature) => getFeatureStateFromSelection(feature))
        .filter((featureState) => featureState != null),
    );
  }

  /**
   * Whether a resolved feature satisfies a requested feature state.
   * @param {{featureId: string, layerId: (string|null)}} requestedFeature Requested entry.
   * @param {{featureId: string, layerId: (string|null)}} resolvedFeature Resolved entry.
   * @returns {boolean} True when resolved entry satisfies request.
   * @since 2.40.0
   */
  function matchesRequestedFeature(requestedFeature, resolvedFeature) {
    if (!requestedFeature || !resolvedFeature) return false;
    if (requestedFeature.featureId !== resolvedFeature.featureId) return false;
    if (!requestedFeature.layerId) return true;
    return requestedFeature.layerId === resolvedFeature.layerId;
  }

  /**
   * Check whether a requested feature is resolved by any resolved entry.
   * @param {{featureId: string, layerId: (string|null)}} requestedFeature Requested entry.
   * @param {Array.<{featureId: string, layerId: (string|null)}>} resolvedFeatures Resolved entries.
   * @returns {boolean} True when request is resolved.
   * @since 2.40.0
   */
  function isFeatureResolved(requestedFeature, resolvedFeatures = []) {
    return resolvedFeatures.some((resolvedFeature) =>
      matchesRequestedFeature(requestedFeature, resolvedFeature),
    );
  }

  /**
   * Merge current and newly found features without duplicating feature ids.
   * @param {Array<Backbone.Model|object>} currentFeatures Currently selected features.
   * @param {Array<Backbone.Model|object>} newFeatures Newly resolved features.
   * @returns {Array<Backbone.Model|object>} Merged feature list.
   * @since 2.40.0
   */
  function mergeFeatureSelections(currentFeatures = [], newFeatures = []) {
    const merged = [];
    const seenKeys = new Set();

    currentFeatures.concat(newFeatures).forEach((feature) => {
      if (!feature) return;

      const featureState = getFeatureStateFromSelection(feature);
      if (featureState) {
        const featureKey = getFeatureStateKey(featureState);
        if (seenKeys.has(featureKey)) return;
        seenKeys.add(featureKey);
      }

      merged.push(feature);
    });

    return merged;
  }

  /**
   * Serialize a feature-restore scope without ambiguity between ids that may
   * contain separator characters.
   * @param {string[]} featureKeys Requested feature scope keys.
   * @param {string[]} layerIds Searchable visible layer ids.
   * @returns {string} Stable scope key.
   * @since 2.41.0
   */
  function serializeRestoreScopeKey(featureKeys, layerIds) {
    return JSON.stringify({
      featureKeys: [...new Set(featureKeys)].sort(),
      layerIds: [...new Set(layerIds)].sort(),
    });
  }

  /**
   * Manage asynchronous feature restore state for a map model.
   * @param {object} options Controller options.
   * @param {MapModel} options.mapModel Owning map model.
   * @class MapFeatureRestoreController
   * @since 2.40.0
   */
  function MapFeatureRestoreController({ mapModel }) {
    this.mapModel = mapModel;
  }

  /**
   * Check whether a layer supports Backbone-style event listening.
   * @param {object} layer Candidate layer object.
   * @returns {boolean} True when the layer has on/off event functions.
   * @since 2.41.0
   */
  function isObservableLayer(layer) {
    return (
      layer && typeof layer.on === "function" && typeof layer.off === "function"
    );
  }

  MapFeatureRestoreController.prototype = {
    /**
     * Get the current restore session from the owning map.
     * @returns {object|null} Current restore session.
     * @since 2.40.0
     */
    getSession() {
      return this.mapModel.featureRestoreSession || null;
    },

    /**
     * Set the current restore session on the owning map.
     * @param {object|null} session Restore session.
     * @returns {object|null} The assigned session.
     * @since 2.40.0
     */
    setSession(session) {
      this.mapModel.featureRestoreSession = session;
      return session;
    },

    /**
     * Merge selected features with in-flight restore entries for URL sync.
     * @param {Array.<{featureId: string, layerId: (string|null)}>} selectedFeatures
     * Currently selected feature state entries.
     * @returns {Array.<{featureId: string, layerId: (string|null)}>}
     * Feature state entries to write to URL.
     * @since 2.40.0
     */
    getRequestedFeaturesForUrlSync(selectedFeatures = []) {
      const normalizedSelected = normalizeFeatureState(selectedFeatures);
      const restoringFeatures = normalizeFeatureState(
        this.getSession()?.requestedFeatures,
      );
      if (!restoringFeatures.length) return normalizedSelected;

      const merged = restoringFeatures.slice();
      normalizedSelected.forEach((selectedFeature) => {
        const selectedKey = getFeatureStateKey(selectedFeature);
        if (
          merged.some(
            (featureState) => getFeatureStateKey(featureState) === selectedKey,
          )
        ) {
          return;
        }

        const replaceIndex =
          selectedFeature.layerId &&
          merged.findIndex(
            (featureState) =>
              featureState.featureId === selectedFeature.featureId &&
              featureState.layerId == null,
          );

        if (replaceIndex >= 0) {
          merged[replaceIndex] = selectedFeature;
        } else {
          merged.push(selectedFeature);
        }
      });

      return normalizeFeatureState(merged);
    },

    /**
     * Cancel and clear any in-flight asynchronous feature restore waiters.
     * @since 2.40.0
     */
    clearSession() {
      const session = this.getSession();
      if (!session) return;

      this.setSession(null);
      session.cancelers.forEach((cancel) => {
        if (typeof cancel === "function") cancel();
      });
    },

    /**
     * Stop restoring features from a hidden layer.
     * @param {MapAsset} layer The layer that was hidden
     * @returns {boolean} Whether any requests were removed
     * @since 2.41.0
     */
    clearFeatureRestoreEntriesForLayer(layer) {
      const layerId = normalizeId(
        layer?.get ? layer.get("layerId") : layer?.layerId,
      );
      if (!layerId) return false;
      return this.removeRestoreEntries((entry) => entry.layerId === layerId);
    },

    /**
     * Keep a pending URL restore from selecting features hidden by Reset.
     * @param {Feature[]} features The features that are no longer visible
     * @since 0.0.0
     */
    clearHiddenFeatures(features) {
      const hidden = getFeatureStateFromSelections(features);
      this.removeRestoreEntries((entry) => isFeatureResolved(entry, hidden));
    },

    /**
     * Remove matching requests from the share URL and keep waiting for the rest.
     * @param {Function} matches Returns true for each request to remove
     * @returns {boolean} Whether any requests were removed
     * @since 0.0.0
     */
    removeRestoreEntries(matches) {
      const activeFeatures = this.getRestoreFeatures();
      const remainingFeatures = activeFeatures.filter(
        (entry) => !matches(entry),
      );
      if (remainingFeatures.length === activeFeatures.length) return false;

      const restoreState = this.mapModel.get("restoreState") || {};
      this.mapModel.set("restoreState", {
        ...restoreState,
        activeFeatures: remainingFeatures,
      });
      SearchParams.updateActiveFeatures(remainingFeatures);
      this.clearSession();
      this.mapModel.applyFeatureRestoreState();
      return true;
    },

    /**
     * Start a new feature restore session, canceling any previous one.
     * @param {Array.<{featureId: string, layerId: (string|null)}>} activeFeatures
     * The features being restored.
     * @param {string[]} [searchableLayerIds] Current searchable visible layers.
     * @returns {object} The active restore session.
     * @since 2.40.0
     */
    beginSession(activeFeatures, searchableLayerIds = []) {
      const normalizedFeatures = normalizeFeatureState(activeFeatures);
      const sessionKey = serializeRestoreScopeKey(
        normalizedFeatures.map((feature) => getFeatureStateKey(feature)),
        searchableLayerIds,
      );
      if (this.getSession()?.key === sessionKey) {
        return this.getSession();
      }

      this.clearSession();
      const session = this.setSession({
        cancelers: [],
        key: sessionKey,
        requestedFeatures: normalizedFeatures.slice(),
      });

      // Ensure restores have a bounded lifetime so unresolved waits do not
      // persist forever when no matching feature ever arrives.
      const timeoutMs = this.mapModel.get("featureRestoreTimeoutMs") || 15000;
      const timeoutId = setTimeout(() => {
        if (!this.isActiveSession(session)) return;
        this.clearSession();
        LayerLoadingCoordinator.updateLayerLoadingState(this.mapModel);
      }, timeoutMs);
      this.addWaiter(() => clearTimeout(timeoutId), session);

      return session;
    },

    /**
     * Track a cancel function for in-flight feature restore waiting.
     * @param {Function} cancel Cancel function returned by a waiter.
     * @param {object} session The restore session that owns the waiter.
     * @since 2.40.0
     */
    addWaiter(cancel, session = this.getSession()) {
      if (typeof cancel !== "function" || !session) return;
      if (this.getSession() !== session) {
        cancel();
        return;
      }

      session.cancelers.push(cancel);
    },

    /**
     * Check whether a restore session is still active.
     * @param {object} session The restore session to check.
     * @returns {boolean} True if the session is still current.
     * @since 2.40.0
     */
    isActiveSession(session) {
      return this.getSession() === session;
    },

    /**
     * Check the layer's current filters when a requested feature loads.
     * @param {Array<{featureId: string, layerId: ?string}>} requests
     * Features still to restore
     * @param {MapAsset[]} layers Visible layers that support feature lookup
     * @returns {object} Visible feature attributes, hidden request keys and
     * requests that haven't loaded yet
     * @since 2.40.0
     */
    findFeatureAttributes(requests, layers) {
      const found = [];
      const hiddenKeys = new Set();
      const missing = [];
      requests.forEach((request) => {
        const attrs = layers.reduce((match, layer) => {
          if (match) return match;
          if (
            request.layerId &&
            normalizeId(layer.get("layerId")) !== request.layerId
          ) {
            return null;
          }
          const feature = layer.getFeatureById(request.featureId);
          return feature ? layer.getFeatureAttributes?.(feature) : null;
        }, null);

        if (!attrs) {
          missing.push(request);
        } else if (
          attrs.mapAsset?.featureIsVisible?.(attrs.properties) === false
        ) {
          hiddenKeys.add(getFeatureStateKey(request));
        } else {
          found.push(attrs);
        }
      });
      return { found, hiddenKeys, missing };
    },

    /**
     * Read normalized feature state from restoreState.
     * @returns {Array.<{featureId: string, layerId: (string|null)}>} Restore entries.
     * @since 2.40.0
     */
    getRestoreFeatures() {
      const restoreState = this.mapModel.get("restoreState") || {};
      const stateFeatures = restoreState.activeFeatures;
      return normalizeFeatureState(stateFeatures);
    },

    /**
     * Open the feature info panel for any feature ids stored in restoreState.
     * Called after other state is restored so the feature panel appears last.
     * Searches all map layers for a matching feature and selects it directly
     * without simulating a user click. If entities are not yet loaded,
     * waits for each layer's status to become 'ready' before retrying.
     * @since 2.40.0
     */
    applyRestoreState() {
      const { mapModel } = this;
      if (!mapModel.shouldSyncUrlState()) {
        this.clearSession();
        return;
      }

      const activeFeatures = this.getRestoreFeatures();
      if (!activeFeatures.length) {
        this.clearSession();
        return;
      }

      const selectedFeatures = mapModel.getSelectedFeatures();
      const selected = getFeatureStateFromSelections(selectedFeatures?.models);
      const pending = activeFeatures.filter(
        (request) => !isFeatureResolved(request, selected),
      );
      const allSearchableLayers = mapModel
        .getAllLayers()
        .filter(
          (layer) =>
            layer.get("visible") !== false &&
            typeof layer.getFeatureById === "function" &&
            layer.get("status") !== "error",
        );
      const { found, hiddenKeys, missing } = this.findFeatureAttributes(
        pending,
        allSearchableLayers,
      );
      if (hiddenKeys.size) {
        // Removing requests restarts the restore for the remaining features.
        this.removeRestoreEntries((entry) =>
          hiddenKeys.has(getFeatureStateKey(entry)),
        );
        return;
      }
      const searchableLayerIds = allSearchableLayers
        .map(
          (layer) =>
            normalizeId(layer.get("layerId")) || normalizeId(layer.cid),
        )
        .filter((layerId) => typeof layerId === "string" && layerId.length);
      const canResolveAsynchronously = allSearchableLayers.some(
        (layer) =>
          layer.get("status") !== "ready" ||
          typeof layer.waitForFeatureById === "function",
      );
      const existingSession = this.getSession();
      const restoreSession =
        missing.length && canResolveAsynchronously
          ? this.beginSession(activeFeatures, searchableLayerIds)
          : null;

      if (found.length) {
        mapModel.selectFeatures(
          mergeFeatureSelections(selectedFeatures?.models || [], found),
        );
      }

      if (!missing.length || !allSearchableLayers.length) {
        this.clearSession();
        return;
      }

      if (!restoreSession) {
        this.clearSession();
        mapModel.syncSelectedFeaturesToUrl();
        return;
      }

      if (restoreSession === existingSession) return;

      const selectIfFound = () => {
        if (this.isActiveSession(restoreSession)) this.applyRestoreState();
      };

      const registerTileWaiters = (layer) => {
        if (!this.isActiveSession(restoreSession)) return;
        if (layer.get("status") === "error") return;
        if (typeof layer.waitForFeatureById !== "function") return;

        const layerId = normalizeId(layer.get("layerId"));
        const selectedFeatureStates = getFeatureStateFromSelections(
          mapModel.getSelectedFeatures()?.models || [],
        );
        const missingFeatures = activeFeatures.filter((featureState) => {
          if (featureState.layerId && featureState.layerId !== layerId) {
            return false;
          }
          return !isFeatureResolved(featureState, selectedFeatureStates);
        });

        missingFeatures.forEach((featureState) => {
          const cancel = layer.waitForFeatureById(
            featureState.featureId,
            selectIfFound,
          );
          this.addWaiter(cancel, restoreSession);
        });
      };

      allSearchableLayers.forEach((layer) => {
        const layerId = normalizeId(layer.get("layerId"));
        const isRelevantLayer = missing.some(
          (featureState) =>
            !featureState.layerId || featureState.layerId === layerId,
        );
        if (!isRelevantLayer) return;

        if (layer.get("status") !== "ready") {
          if (!isObservableLayer(layer)) {
            registerTileWaiters(layer);
            return;
          }

          const statusListener = () => {
            if (!this.isActiveSession(restoreSession)) {
              mapModel.stopListening(layer, "change:status", statusListener);
              return;
            }
            if (layer.get("status") !== "ready") return;

            mapModel.stopListening(layer, "change:status", statusListener);
            selectIfFound();
            registerTileWaiters(layer);
          };

          mapModel.listenTo(layer, "change:status", statusListener);
          this.addWaiter(() => {
            mapModel.stopListening(layer, "change:status", statusListener);
          }, restoreSession);
        } else if (typeof layer.waitForFeatureById === "function") {
          registerTileWaiters(layer);
        }
      });
    },
  };

  return MapFeatureRestoreController;
});
